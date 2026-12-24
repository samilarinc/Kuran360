import {
    collection, deleteDoc, doc, documentId, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, Timestamp, where,
} from '@/services/firestore';
import { ensureAuthorKeys } from '@/services/authorKeys';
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
    id: string;
    /** Random key of the author (services/authorKeys.ts), to block them by */
    authorKey: string;
    text: string;
    updatedAt: number;
}

export interface MyMosqueReview {
    rating: MosqueRating;
    comment: string;
    /** Which of the mosque's comments is the user's own; the rating holds it, since comments don't say who wrote them */
    commentId: string | null;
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
    const rating = await getDoc(doc(db, COLLECTION, id, 'ratings', uid));
    if (!rating.exists()) return null;
    const commentId: string | null = rating.data().commentId ?? null;
    const comment = commentId ? await fetchMosqueComment(id, commentId) : null;
    return { rating: mosqueRatingFromDocument(rating.data()), comment: comment?.text ?? '', commentId: comment && commentId };
};

const toComment = (id: string, data: any): MosqueComment =>
    ({ id, authorKey: data.authorKey ?? '', text: data.text ?? '', updatedAt: millis(data.updatedAt) });

/** The newest comments first */
export const fetchMosqueComments = async (id: string): Promise<MosqueComment[]> => {
    const snapshot = await getDocs(query(collection(db, COLLECTION, id, 'comments'), orderBy('updatedAt', 'desc'), limit(COMMENTS_LIMIT)));
    return snapshot.docs.map(item => toComment(item.id, item.data()));
};

export const fetchMosqueComment = async (id: string, commentId: string): Promise<MosqueComment | null> => {
    const snapshot = await getDoc(doc(db, COLLECTION, id, 'comments', commentId));
    return snapshot.exists() ? toComment(snapshot.id, snapshot.data()) : null;
};

/**
 * Saves the user's rating and comment in one transaction: the rating, the mosque's sums moved by the difference
 * from their previous one (the mosque document is made with the first rating), the comment written, changed or
 * removed when emptied, and one step of the quota. Throws 'limit' or 'too-soon' when the quota says no.
 */
export const saveMosqueReview = async (id: string, uid: string, rating: MosqueRating, commentText: string) => {
    const text = cleanComment(commentText);
    const authorKey = text ? (await ensureAuthorKeys(uid)).mosque : '';
    await runTransaction(db, async transaction => {
        const mosqueRef = doc(db, COLLECTION, id);
        const ratingRef = doc(db, COLLECTION, id, 'ratings', uid);
        const quotaRef = doc(db, QUOTA_COLLECTION, uid);
        const [mosque, previous, quota] = await Promise.all([
            transaction.get(mosqueRef), transaction.get(ratingRef), transaction.get(quotaRef),
        ]);
        const comments = collection(db, COLLECTION, id, 'comments');
        const oldId: string | null = previous.data()?.commentId ?? null;
        const found = oldId ? await transaction.get(doc(comments, oldId)) : null;
        const comment = found?.exists() ? found : null;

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
        // A removed comment's id is never used again (firestore.rules), so a new comment gets a new one
        const commentRef = comment?.ref ?? doc(comments);
        transaction.set(ratingRef, { ...stored, commentId: text ? commentRef.id : null, updatedAt: serverTimestamp() });
        if (mosque.exists()) transaction.update(mosqueRef, { stats, updatedAt: serverTimestamp() });
        else transaction.set(mosqueRef, { stats, updatedAt: serverTimestamp() });

        if (!comment) {
            if (text) transaction.set(commentRef, { text, authorKey, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        } else if (!text) transaction.delete(commentRef);
        else if (text !== comment.data()?.text) transaction.update(commentRef, { text, updatedAt: serverTimestamp() });
    });
};

/**
 * Takes back everything the user wrote on mosques (account deletion). Reviews carry no list of who wrote where, so
 * every reviewed mosque is asked.
 */
export const deleteMyMosqueReviews = async (uid: string) => {
    const mosques = await getDocs(collection(db, COLLECTION));
    await inChunks(mosques.docs, async mosque => {
        const ratingRef = doc(db, COLLECTION, mosque.id, 'ratings', uid);
        const rating = await getDoc(ratingRef);
        if (!rating.exists()) return;
        // The comment first: only the rating says whose it is
        const commentId = rating.data().commentId;
        if (commentId) await deleteMosqueComment(mosque.id, commentId);
        await runTransaction(db, async transaction => {
            const [current, own] = await Promise.all([transaction.get(mosque.ref), transaction.get(ratingRef)]);
            if (!own.exists()) return;
            transaction.delete(ratingRef);
            if (current.exists()) transaction.update(mosque.ref, { stats: nextMosqueStats(current.data().stats, own.data(), null), updatedAt: serverTimestamp() });
        }).catch(error => console.error('Error taking back a mosque rating:', error));
    });
};

/** Deletes a comment (its author or the admin); the rating stays */
export const deleteMosqueComment = (id: string, commentId: string) => deleteDoc(doc(db, COLLECTION, id, 'comments', commentId));

/** Report target id of a comment, and back */
export const commentReportId = (mosqueId: string, commentId: string) => `${mosqueId}/${commentId}`;
export const parseCommentReportId = (targetId: string): { mosqueId: string; commentId: string } | null => {
    const [mosqueId, commentId, ...rest] = targetId.split('/');
    return mosqueId && commentId && !rest.length ? { mosqueId, commentId } : null;
};
