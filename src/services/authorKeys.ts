import { collection, deleteDoc, doc, getDoc, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';

/**
 * Public şadırvans and mosque comments don't say who wrote them: a uid leads to the public profile and so to a name.
 * They carry a random key of the author instead, which is enough to block them. Only the user and the admin can read
 * which key is whose. One key for each kind, so a person's şadırvans and comments can't be matched either.
 */
export interface AuthorKeys {
    sadirvan: string;
    mosque: string;
}

const COLLECTION = 'authorKeys';

const randomId = () => doc(collection(db, COLLECTION)).id;

export const fetchAuthorKeys = async (uid: string): Promise<AuthorKeys | null> => {
    const snapshot = await getDoc(doc(db, COLLECTION, uid));
    return snapshot.exists() ? (snapshot.data() as AuthorKeys) : null;
};

/** The user's keys, made the first time they publish something */
export const ensureAuthorKeys = async (uid: string): Promise<AuthorKeys> => {
    const existing = await fetchAuthorKeys(uid);
    if (existing) return existing;
    const keys = { sadirvan: randomId(), mosque: randomId() };
    await setDoc(doc(db, COLLECTION, uid), keys);
    return keys;
};

export const deleteAuthorKeys = (uid: string) => deleteDoc(doc(db, COLLECTION, uid));
