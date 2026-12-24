import { collectionGroup, getDocs } from '@/services/firestore';
import { db } from '@/services/firebase';

/** One signed-in user as the admin's user list shows it (from users/{uid}/profile/info and profile/public) */
export interface DirectoryUser {
    uid: string;
    name: string;
    email: string;
    /** When the profile was last written (sign-in, name change); 0 when unknown */
    updatedAt: number;
}

/**
 * Admin only: every user that has a profile. Reads the `profile` collection group (the rules let only the admin do it),
 * newest first. Small enough to fetch whole and filter on the device.
 */
export const fetchUserDirectory = async (): Promise<DirectoryUser[]> => {
    const snapshot = await getDocs(collectionGroup(db, 'profile'));
    const users = new Map<string, DirectoryUser>();
    snapshot.forEach((d) => {
        // Users can write anything under their own path, so a deeper "profile" collection may name someone else's uid
        const [root, uid, , id, ...rest] = d.ref.path.split('/');
        if (root !== 'users' || rest.length || (id !== 'info' && id !== 'public')) return;
        const data = d.data();
        const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
        const current = users.get(uid) ?? { uid, name: '', email: '', updatedAt: 0 };
        // profile/info carries the email and date; profile/public only the name
        users.set(uid, {
            uid,
            name: current.name || text(data.displayName),
            email: current.email || text(data.email),
            updatedAt: Math.max(current.updatedAt, Number.isFinite(data.updatedAt) ? data.updatedAt : 0),
        });
    });
    return [...users.values()].sort((a, b) => b.updatedAt - a.updatedAt);
};

/** Matches a search against name, email and uid, ignoring case and Turkish dotted/dotless i */
export const matchesUser = (user: DirectoryUser, search: string): boolean => {
    const fold = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
    const q = fold(search.trim());
    if (!q) return true;
    return fold(user.name).includes(q) || fold(user.email).includes(q) || user.uid.toLowerCase().startsWith(q.toLowerCase());
};
