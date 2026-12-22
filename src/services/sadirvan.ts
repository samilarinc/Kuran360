import {
    collection, deleteDoc, doc, endAt, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAt, Timestamp,
    updateDoc, writeBatch,
} from '@/services/firestore';
import { geohashForLocation, geohashQueryBounds } from 'geofire-common';
import { db } from '@/services/firebase';
import { distanceM, LinkedMosque } from '@/services/places';
import { initialStats, nextStats, normalizeStats, ratingDocument, SadirvanRating, SadirvanStats } from '@/utils/sadirvanStats';

export * from '@/utils/sadirvanStats';
export * from '@/services/places';

/**
 * Şadırvans (ablution fountains) added and rated by users. A rating is one document per user under the şadırvan,
 * and the şadırvan carries running sums of them so lists can show averages without reading every rating.
 * There are no Cloud Functions: the client updates the sums in the same write, and firestore.rules checks the change
 * matches the rating. Adding is rate limited through sadirvanQuota/{uid}, also enforced by the rules.
 */

const COLLECTION = 'sadirvans';
const QUOTA_COLLECTION = 'sadirvanQuota';

export const MAX_NAME_LENGTH = 80;
/** Nearby şadırvans are listed within this radius */
export const NEARBY_RADIUS_M = 10_000;
/** Closer than this to an existing one, a new şadırvan is probably the same */
export const DUPLICATE_RADIUS_M = 40;
/** Matches sadirvanQuota in firestore.rules: additions per rolling day, at least a minute apart */
const MAX_ADDS_PER_DAY = 10;

export interface Sadirvan {
    id: string;
    name: string;
    lat: number;
    lng: number;
    mosque: LinkedMosque | null;
    creatorId: string;
    createdAt: number;
    stats: SadirvanStats;
}

const toSadirvan = (id: string, data: any): Sadirvan => ({
    id,
    name: data.name,
    lat: data.lat,
    lng: data.lng,
    mosque: data.mosque ?? null,
    creatorId: data.creatorId,
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0,
    stats: normalizeStats(data.stats),
});

/** Şadırvans within radiusM of the point, nearest first */
export const fetchNearby = async (center: { lat: number; lng: number }, radiusM = NEARBY_RADIUS_M): Promise<(Sadirvan & { distanceM: number })[]> => {
    const bounds = geohashQueryBounds([center.lat, center.lng], radiusM);
    const snapshots = await Promise.all(bounds.map(([start, end]) =>
        getDocs(query(collection(db, COLLECTION), orderBy('geohash'), startAt(start), endAt(end), limit(300))),
    ));
    const seen = new Set<string>();
    const found: (Sadirvan & { distanceM: number })[] = [];
    for (const snapshot of snapshots) {
        for (const item of snapshot.docs) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            const sadirvan = toSadirvan(item.id, item.data());
            const distance = distanceM(center, sadirvan);
            if (distance <= radiusM) found.push({ ...sadirvan, distanceM: distance });
        }
    }
    return found.sort((a, b) => a.distanceM - b.distanceM);
};

export const fetchSadirvan = async (id: string): Promise<Sadirvan | null> => {
    const snapshot = await getDoc(doc(db, COLLECTION, id));
    return snapshot.exists() ? toSadirvan(snapshot.id, snapshot.data()) : null;
};

export const fetchMyRating = async (id: string, uid: string): Promise<SadirvanRating | null> => {
    const snapshot = await getDoc(doc(db, COLLECTION, id, 'ratings', uid));
    if (!snapshot.exists()) return null;
    const data = snapshot.data();
    return {
        cleanliness: data.cleanliness, comfort: data.comfort, hotWater: data.hotWater ?? null, women: data.women ?? null, indoor: data.indoor ?? null,
        towel: data.towel ?? null,
    };
};

/**
 * Adds a şadırvan with no ratings yet. The quota document is updated in the same batch: firestore.rules allows
 * a few additions a day per user, with a pause between them.
 */
export const addSadirvan = async (uid: string, name: string, point: { lat: number; lng: number }, mosque: LinkedMosque | null): Promise<string> => {
    const quotaRef = doc(db, QUOTA_COLLECTION, uid);
    const quota = await getDoc(quotaRef);
    const windowStart = quota.exists() ? (quota.data().windowStart as Timestamp) : null;
    const inWindow = windowStart && Date.now() - windowStart.toMillis() < 24 * 60 * 60 * 1000;
    // The same limits firestore.rules enforces, checked first so the user gets a clear reason
    if (inWindow && quota.data()!.adds >= MAX_ADDS_PER_DAY) throw new Error('limit');
    const lastAt = quota.exists() ? (quota.data().lastAt as Timestamp | undefined) : undefined;
    if (lastAt && Date.now() - lastAt.toMillis() < 60 * 1000) throw new Error('too-soon');

    const ref = doc(collection(db, COLLECTION));
    const batch = writeBatch(db);
    batch.set(quotaRef, inWindow
        ? { windowStart, adds: (quota.data()!.adds as number) + 1, lastAt: serverTimestamp(), lastId: ref.id }
        : { windowStart: serverTimestamp(), adds: 1, lastAt: serverTimestamp(), lastId: ref.id });
    batch.set(ref, {
        name: name.trim().slice(0, MAX_NAME_LENGTH),
        lat: point.lat,
        lng: point.lng,
        geohash: geohashForLocation([point.lat, point.lng]),
        mosque,
        creatorId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        stats: initialStats(),
    });
    await batch.commit();
    return ref.id;
};

/** Saves the user's rating and moves the şadırvan's sums by the difference from their previous one */
export const rateSadirvan = (id: string, uid: string, rating: SadirvanRating) =>
    runTransaction(db, async transaction => {
        const ref = doc(db, COLLECTION, id);
        const ratingRef = doc(db, COLLECTION, id, 'ratings', uid);
        const [sadirvan, previous] = await Promise.all([transaction.get(ref), transaction.get(ratingRef)]);
        if (!sadirvan.exists()) throw new Error('not-found');
        const old = previous.exists() ? previous.data() : null;
        const next = nextStats(sadirvan.data().stats, old, rating);

        transaction.set(ratingRef, { ...ratingDocument(rating), updatedAt: serverTimestamp() });
        transaction.update(ref, { stats: next, updatedAt: serverTimestamp() });
    });

/** Renames a şadırvan (its creator or the admin) */
export const renameSadirvan = (id: string, name: string) =>
    updateDoc(doc(db, COLLECTION, id), { name: name.trim().slice(0, MAX_NAME_LENGTH), updatedAt: serverTimestamp() });

/** Deletes a şadırvan and its ratings (its creator or the admin) */
export const deleteSadirvan = async (id: string) => {
    const ratings = await getDocs(collection(db, COLLECTION, id, 'ratings'));
    // A batch holds at most 500 writes: delete the ratings in chunks, the şadırvan last
    for (let i = 0; i < ratings.docs.length; i += 400) {
        const chunk = writeBatch(db);
        ratings.docs.slice(i, i + 400).forEach(item => chunk.delete(item.ref));
        await chunk.commit();
    }
    await deleteDoc(doc(db, COLLECTION, id));
};
