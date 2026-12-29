/**
 * Roles the owner gives in the app, in roles/{uid}. firestore.rules is what enforces them; here they only decide what is
 * shown. The signed-in user's own role is followed live, so a change reaches an open app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isOwnerUid } from '@/constants/admin';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch } from '@/services/firestore';
import { db } from '@/services/firebase';

export type Role = 'user' | 'tester' | 'admin';
export const ROLES: Role[] = ['user', 'tester', 'admin'];

export interface TesterRequest {
    uid: string;
    /** Written by the user, as is everything in their profile */
    name: string;
    /** Checked by firestore.rules against the account they signed in with; '' without one */
    email: string;
    createdAt: number;
}

export interface GivenRole {
    role: Role;
    /** The verified email from their request; '' when the role was given without one */
    email: string;
}

/** The last known role, so testers keep their pages offline: "uid:role" */
const CACHE_KEY = 'role.v1';

const toRole = (value: unknown): Role => (value === 'admin' || value === 'tester' ? value : 'user');

let current: { uid: string | null; role: Role } = { uid: null, role: 'user' };
const listeners = new Set<() => void>();

const setCurrent = (uid: string | null, role: Role) => {
    if (current.uid === uid && current.role === role) return;
    current = { uid, role };
    listeners.forEach(listener => listener());
};

export const subscribeRole = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

/** Known only for the signed-in user; anyone else counts as a plain user */
export const roleOf = (uid?: string | null): Role => {
    if (isOwnerUid(uid)) return 'admin';
    return uid && uid === current.uid ? current.role : 'user';
};

export const isAdminUid = (uid?: string | null) => roleOf(uid) === 'admin';

/** Follows a user's role until the returned function is called */
export const watchRole = (uid: string | null): (() => void) => {
    setCurrent(uid, 'user');
    if (!uid || isOwnerUid(uid)) return () => { };
    let answered = false;
    let stopped = false;
    void AsyncStorage.getItem(CACHE_KEY).then(cached => {
        const [cachedUid, role] = cached?.split(':') ?? [];
        if (!stopped && !answered && cachedUid === uid) setCurrent(uid, toRole(role));
    }).catch(() => { });
    const unsubscribe = onSnapshot(doc(db, 'roles', uid), snapshot => {
        // Offline, a missing document only means it isn't on this device
        if (!snapshot.exists() && snapshot.metadata.fromCache) return;
        answered = true;
        const role = toRole(snapshot.data()?.role);
        setCurrent(uid, role);
        AsyncStorage.setItem(CACHE_KEY, `${uid}:${role}`).catch(() => { });
    }, error => console.warn('Could not follow the role:', error));
    return () => {
        stopped = true;
        unsubscribe();
    };
};

/** Owner only: everyone with a role */
export const fetchRoles = async (): Promise<Map<string, GivenRole>> => {
    const snapshot = await getDocs(collection(db, 'roles'));
    return new Map(snapshot.docs.map(d => [d.id, { role: toRole(d.data().role), email: String(d.data().email ?? '') }]));
};

/** Owner only; also answers the user's request to be a tester */
export const giveRole = async (uid: string, { role, email }: GivenRole) => {
    const batch = writeBatch(db);
    if (role === 'user') batch.delete(doc(db, 'roles', uid));
    else batch.set(doc(db, 'roles', uid), { role, email, updatedAt: Date.now() });
    batch.delete(doc(db, 'testerRequests', uid));
    await batch.commit();
};

export const fetchTesterRequests = async (): Promise<TesterRequest[]> => {
    const snapshot = await getDocs(collection(db, 'testerRequests'));
    return snapshot.docs
        .map(d => ({ uid: d.id, name: String(d.data().name ?? ''), email: String(d.data().email ?? ''), createdAt: Number(d.data().createdAt) || 0 }))
        .sort((a, b) => a.createdAt - b.createdAt);
};

export const hasTesterRequest = async (uid: string) => (await getDoc(doc(db, 'testerRequests', uid))).exists();

export const requestTesting = (uid: string, name: string, verifiedEmail: string) =>
    setDoc(doc(db, 'testerRequests', uid), { name: name.trim().slice(0, 100) || uid.slice(0, 8), email: verifiedEmail, createdAt: Date.now() });

/** Taken back by the user, or turned down by the owner */
export const removeTesterRequest = (uid: string) => deleteDoc(doc(db, 'testerRequests', uid));
