import {
    collection, deleteDoc, doc, documentId, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, Timestamp, where,
} from '@/services/firestore';
import { db } from '@/services/firebase';
import {
    MAX_COMMENT_LENGTH, MosqueRating, mosqueRatingDocument, mosqueRatingFromDocument, MosqueStats, nextMosqueStats, normalizeMosqueStats,
} from '@/utils/mosqueReviewStats';

import { inChunks } from '@/utils/inChunks';

export * from '@/utils/mosqueReviewStats';

/**
 * Mosque reviews: users rate a mosque's services (hutbe, vaaz, recitation, cleanliness and a few features) and may
 * leave one short comment each. Mosques come from OpenStreetMap: a review document is keyed by the mosque's OSM id
 * and made with its first rating, so it holds no free text of its own. Like şadırvans, the mosque carries running
 * sums of its ratings that the client updates in the same transaction and firestore.rules checks; every save takes
 * a step of mosqueReviewQuota/{uid}, which the rules limit too. No person is named or rated.
 */

const COLLECTION = 'mosqueReviews';
const QUOTA_COLLECTION = 'mosqueReviewQuota';
/** Matches mosqueReviewQuota in firestore.rules: saves per rolling day, at least 10 seconds apart */
const MAX_SAVES_PER_DAY = 30;
const MIN_SAVE_GAP_MS = 10 * 1000;
const COMMENTS_LIMIT = 100;
/** Firestore's "in" filter takes at most 30 values */
const IN_CHUNK = 30;

export interface MosqueComment {
    /** The author's uid: one comment per user */
    authorId: string;
    text: string;
    updatedAt: number;
}

export interface MyMosqueReview {
    rating: MosqueRating;
    comment: string;
}

const millis = (value: unknown) => (value instanceof Timestamp ? value.toMillis() : 0);

/** Comment text as saved: trimmed, runs of blank lines folded, cut to the limit */
export const cleanComment = (text: string) =>
    text.trim().replace(/\n{3,}/g, '\n\n').slice(0, MAX_COMMENT_LENGTH);

/** Stats of the given mosques (document ids) that have been rated; the rest are absent */
export const fetchMosqueStats = async (ids: string[]): Promise<Record<string, MosqueStats>> => {
    const unique = [...new Set(ids)];
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += IN_CHUNK) chunks.push(unique.slice(i, i + IN_CHUNK));
    const snapshots = await Promise.all(chunks.map(chunk =>
        getDocs(query(collection(db, COLLECTION), where(documentId(), 'in', chunk))),
    ));
    const found: Record<string, MosqueStats> = {};
    for (const snapshot of snapshots) {
        for (const item of snapshot.docs) found[item.id] = normalizeMosqueStats(item.data().stats);
    }
    return found;
};

export const fetchMosqueStatsOne = async (id: string): Promise<MosqueStats | null> => {
    const snapshot = await getDoc(doc(db, COLLECTION, id));
    return snapshot.exists() ? normalizeMosqueStats(snapshot.data().stats) : null;
};

export const fetchMyMosqueReview = async (id: string, uid: string): Promise<MyMosqueReview | null> => {
    const [rating, comment] = await Promise.all([
        getDoc(doc(db, COLLECTION, id, 'ratings', uid)),
        getDoc(doc(db, COLLECTION, id, 'comments', uid)),
    ]);
    if (!rating.exists()) return null;
    return { rating: mosqueRatingFromDocument(rating.data()), comment: comment.exists() ? comment.data().text ?? '' : '' };
};

/** The newest comments first */
export const fetchMosqueComments = async (id: string): Promise<MosqueComment[]> => {
    const snapshot = await getDocs(query(collection(db, COLLECTION, id, 'comments'), orderBy('updatedAt', 'desc'), limit(COMMENTS_LIMIT)));
    return snapshot.docs.map(item => ({ authorId: item.id, text: item.data().text ?? '', updatedAt: millis(item.data().updatedAt) }));
};

/** One user's comment on a mosque, or null */
export const fetchMosqueComment = async (id: string, authorId: string): Promise<string | null> => {
    const snapshot = await getDoc(doc(db, COLLECTION, id, 'comments', authorId));
    return snapshot.exists() ? snapshot.data().text ?? '' : null;
};

/**
 * Saves the user's rating and comment in one transaction: the rating, the mosque's sums moved by the difference
 * from their previous one (the mosque document is made with the first rating), the comment written, changed or
 * removed when emptied, and one step of the quota. Throws 'limit' or 'too-soon' when the quota says no.
 */
export const saveMosqueReview = (id: string, uid: string, rating: MosqueRating, commentText: string) =>
    runTransaction(db, async transaction => {
        const mosqueRef = doc(db, COLLECTION, id);
        const ratingRef = doc(db, COLLECTION, id, 'ratings', uid);
        const commentRef = doc(db, COLLECTION, id, 'comments', uid);
        const quotaRef = doc(db, QUOTA_COLLECTION, uid);
        const [mosque, previous, comment, quota] = await Promise.all([
            transaction.get(mosqueRef), transaction.get(ratingRef), transaction.get(commentRef), transaction.get(quotaRef),
        ]);

        // The same limits firestore.rules enforces, checked first so the user gets a clear reason
        const q = quota.exists() ? quota.data() : null;
        const windowStart = q?.windowStart as Timestamp | undefined;
        const inWindow = !!windowStart && Date.now() - windowStart.toMillis() < 24 * 60 * 60 * 1000;
        if (inWindow && q!.saves >= MAX_SAVES_PER_DAY) throw new Error('limit');
        const lastAt = q?.lastAt as Timestamp | undefined;
        if (lastAt && Date.now() - lastAt.toMillis() < MIN_SAVE_GAP_MS) throw new Error('too-soon');

        const stored = mosqueRatingDocument(rating);
        const old = previous.exists() ? previous.data() : null;
        const stats = nextMosqueStats(mosque.exists() ? mosque.data().stats : null, old, mosqueRatingFromDocument(stored));

        transaction.set(quotaRef, inWindow
            ? { windowStart, saves: (q!.saves as number) + 1, lastAt: serverTimestamp(), lastId: id }
            : { windowStart: serverTimestamp(), saves: 1, lastAt: serverTimestamp(), lastId: id });
        transaction.set(ratingRef, { ...stored, updatedAt: serverTimestamp() });
        if (mosque.exists()) transaction.update(mosqueRef, { stats, updatedAt: serverTimestamp() });
        else transaction.set(mosqueRef, { stats, updatedAt: serverTimestamp() });

        const text = cleanComment(commentText);
        const before = comment.exists() ? comment.data().text : '';
        if (!text && comment.exists()) transaction.delete(commentRef);
        else if (text && !comment.exists()) transaction.set(commentRef, { text, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        else if (text && text !== before) transaction.update(commentRef, { text, updatedAt: serverTimestamp() });
    });

/**
 * Takes back everything the user wrote on mosques (account deletion). Reviews carry no list of who wrote where, so
 * every reviewed mosque is asked.
 */
export const deleteMyMosqueReviews = async (uid: string) => {
    const mosques = await getDocs(collection(db, COLLECTION));
    await inChunks(mosques.docs, async mosque => {
        const ratingRef = doc(db, COLLECTION, mosque.id, 'ratings', uid);
        const commentRef = doc(db, COLLECTION, mosque.id, 'comments', uid);
        const [rating, comment] = await Promise.all([getDoc(ratingRef), getDoc(commentRef)]);
        if (comment.exists()) await deleteDoc(commentRef);
        if (!rating.exists()) return;
        await runTransaction(db, async transaction => {
            const [current, own] = await Promise.all([transaction.get(mosque.ref), transaction.get(ratingRef)]);
            if (!own.exists()) return;
            transaction.delete(ratingRef);
            if (current.exists()) transaction.update(mosque.ref, { stats: nextMosqueStats(current.data().stats, own.data(), null), updatedAt: serverTimestamp() });
        }).catch(error => console.error('Error taking back a mosque rating:', error));
    });
};

/** Deletes a comment (its author or the admin); the rating stays */
export const deleteMosqueComment = (id: string, authorId: string) => deleteDoc(doc(db, COLLECTION, id, 'comments', authorId));

/** Report target id of a comment, and back */
export const commentReportId = (mosqueId: string, authorId: string) => `${mosqueId}/${authorId}`;
export const parseCommentReportId = (targetId: string): { mosqueId: string; authorId: string } | null => {
    const [mosqueId, authorId, ...rest] = targetId.split('/');
    return mosqueId && authorId && !rest.length ? { mosqueId, authorId } : null;
};
