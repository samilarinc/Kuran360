/** What testers should try (testItems, written by the admin) and what they answered (testResults, one document each) */
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, writeBatch } from '@/services/firestore';
import { db } from '@/services/firebase';

export type TestAnswer = 'ok' | 'problem';
export type TestAnswers = Record<string, TestAnswer>;

export interface TestItem {
    id: string;
    text: string;
    createdAt: number;
}

export interface TesterAnswers {
    uid: string;
    name: string;
    answers: TestAnswers;
}

/** Matches testItems in firestore.rules */
export const MAX_TEST_ITEM_LENGTH = 300;

/** Only the two known answers; the rules can't check the values one by one */
export const readAnswers = (value: unknown): TestAnswers =>
    Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).filter(([, answer]) => answer === 'ok' || answer === 'problem'));

/** One item per line, as pasted into the box */
export const splitTestItems = (text: string): string[] =>
    text.split('\n').map(line => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim().slice(0, MAX_TEST_ITEM_LENGTH)).filter(Boolean);

/** Newest first; those added together keep their order */
export const fetchTestItems = async (): Promise<TestItem[]> => {
    const snapshot = await getDocs(collection(db, 'testItems'));
    return snapshot.docs
        .map(d => ({ id: d.id, text: String(d.data().text ?? ''), createdAt: Number(d.data().createdAt) || 0 }))
        .sort((a, b) => b.createdAt - a.createdAt);
};

export const addTestItems = async (texts: string[]) => {
    const batch = writeBatch(db);
    const now = Date.now();
    texts.forEach((text, i) => batch.set(doc(collection(db, 'testItems')), { text, createdAt: now - i }));
    await batch.commit();
};

export const removeTestItem = (id: string) => deleteDoc(doc(db, 'testItems', id));

export const fetchMyAnswers = async (uid: string): Promise<TestAnswers> =>
    readAnswers((await getDoc(doc(db, 'testResults', uid))).data()?.results);

export const saveMyAnswers = (uid: string, name: string, results: TestAnswers) =>
    setDoc(doc(db, 'testResults', uid), { name: name.slice(0, 100), results, updatedAt: Date.now() });

/** Admin only */
export const fetchAllAnswers = async (): Promise<TesterAnswers[]> => {
    const snapshot = await getDocs(collection(db, 'testResults'));
    return snapshot.docs.map(d => ({ uid: d.id, name: String(d.data().name ?? ''), answers: readAnswers(d.data().results) }));
};
