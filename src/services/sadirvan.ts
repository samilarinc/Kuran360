import {
    collection, doc, endAt, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, startAt, Timestamp, where,
    updateDoc, writeBatch,
} from '@/services/firestore';
import { geohashForLocation, geohashQueryBounds } from 'geofire-common';
import { isOwnerUid } from '@/constants/admin';
import i18n from '@/i18n';
import { ensureAuthorKeys, fetchAuthorKeys } from '@/services/authorKeys';
import { auth, db } from '@/services/firebase';
import { distanceM, LinkedMosque } from '@/services/places';
import { inChunks } from '@/utils/inChunks';
import { initialStats, nextStats, normalizeStats, ratingDocument, SadirvanRating, SadirvanStats } from '@/utils/sadirvanStats';
import { titleCaseName } from '@/utils/titleCaseName';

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
const storedName = (name: string) => titleCaseName(name.trim(), i18n.language).slice(0, MAX_NAME_LENGTH);
/** How far fetchNearby looks unless told otherwise */
const NEARBY_RADIUS_M = 10_000;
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
    /** Random key of whoever added it (services/authorKeys.ts); empty when they deleted their account */
    authorKey: string;
    createdAt: number;
    stats: SadirvanStats;
}

const toSadirvan = (id: string, data: any): Sadirvan => ({
    id,
    name: data.name,
    lat: data.lat,
    lng: data.lng,
    mosque: data.mosque ?? null,
    authorKey: data.authorKey ?? '',
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0,
    stats: normalizeStats(data.stats),
});

/** Who added a şadırvan: only they and the admin may read it */
const ownerRef = (id: string) => doc(db, COLLECTION, id, 'private', 'owner');

/** Whether this user added the şadırvan; firestore.rules refuses the read to everyone else */
export const isSadirvanCreator = async (id: string, uid: string): Promise<boolean> => {
    const owner = await getDoc(ownerRef(id)).catch(() => null);
    return owner?.data()?.uid === uid;
};

const NEARBY_PAGE = 300;
const NEARBY_MAX_PAGES = 5;

/** Every şadırvan in a geohash range, page by page: cut at one page, a crowded corner would hide the rest */
const fetchRange = async (start: string, end: string) => {
    const found: { id: string; data: any }[] = [];
    let from = startAt(start);
    for (let page = 0; page < NEARBY_MAX_PAGES; page++) {
        const { docs } = await getDocs(query(collection(db, COLLECTION), orderBy('geohash'), from, endAt(end), limit(NEARBY_PAGE)));
        found.push(...docs.map(item => ({ id: item.id, data: item.data() })));
        if (docs.length < NEARBY_PAGE) break;
        from = startAfter(docs[docs.length - 1]);
    }
    return found;
};

/** Every şadırvan, however far. Past the page limit the ones around the point are added, so those are never missing. */
export const fetchAllSadirvans = async (here: { lat: number; lng: number } | null): Promise<(Sadirvan & { distanceM: number | null })[]> => {
    const all = (await fetchRange('0', '~')).map(({ id, data }) => {
        const sadirvan = toSadirvan(id, data);
        return { ...sadirvan, distanceM: here && distanceM(here, sadirvan) };
    });
    if (!here || all.length < NEARBY_PAGE * NEARBY_MAX_PAGES) return all;
    const known = new Set(all.map(item => item.id));
    return [...all, ...(await fetchNearby(here)).filter(item => !known.has(item.id))];
};

/** Şadırvans within radiusM of the point, nearest first */
export const fetchNearby = async (center: { lat: number; lng: number }, radiusM = NEARBY_RADIUS_M): Promise<(Sadirvan & { distanceM: number })[]> => {
    const bounds = geohashQueryBounds([center.lat, center.lng], radiusM);
    const ranges = await Promise.all(bounds.map(([start, end]) => fetchRange(start, end)));
    const seen = new Set<string>();
    const found: (Sadirvan & { distanceM: number })[] = [];
    for (const range of ranges) {
        for (const item of range) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            const sadirvan = toSadirvan(item.id, item.data);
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
        towel: data.towel ?? null, womenCleanliness: data.womenCleanliness ?? null, womenComfort: data.womenComfort ?? null,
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

    const { sadirvan: authorKey } = await ensureAuthorKeys(uid);
    const ref = doc(collection(db, COLLECTION));
    const batch = writeBatch(db);
    batch.set(quotaRef, inWindow
        ? { windowStart, adds: (quota.data()!.adds as number) + 1, lastAt: serverTimestamp(), lastId: ref.id }
        : { windowStart: serverTimestamp(), adds: 1, lastAt: serverTimestamp(), lastId: ref.id });
    batch.set(ref, {
        name: storedName(name),
        lat: point.lat,
        lng: point.lng,
        geohash: geohashForLocation([point.lat, point.lng]),
        mosque,
        authorKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        stats: initialStats(),
    });
    batch.set(ownerRef(ref.id), { uid });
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
    updateDoc(doc(db, COLLECTION, id), { name: storedName(name), updatedAt: serverTimestamp() });

/** Deletes a şadırvan (its creator or an admin). Only the owner may see its ratings, so only then are they deleted too. */
export const deleteSadirvan = async (id: string) => {
    const removal = writeBatch(db).delete(ownerRef(id)).delete(doc(db, COLLECTION, id));
    if (!isOwnerUid(auth.currentUser?.uid)) {
        await removal.commit();
        return;
    }
    const ratings = await getDocs(collection(db, COLLECTION, id, 'ratings'));
    // A batch holds at most 500 writes: delete the ratings in chunks, the şadırvan last
    for (let i = 0; i < ratings.docs.length; i += 400) {
        const chunk = writeBatch(db);
        ratings.docs.slice(i, i + 400).forEach(item => chunk.delete(item.ref));
        await chunk.commit();
    }
    await removal.commit();
};

/**
 * Takes the user out of every şadırvan (account deletion): their ratings leave the sums, and the ones they added stay
 * for everyone but no longer say who added them. Ratings carry no list of who rated where, so every şadırvan is asked.
 */
export const leaveSadirvans = async (uid: string) => {
    const sadirvans = await getDocs(collection(db, COLLECTION));
    await inChunks(sadirvans.docs, async ({ ref }) => {
        const ratingRef = doc(db, COLLECTION, ref.id, 'ratings', uid);
        if (!(await getDoc(ratingRef)).exists()) return;
        await runTransaction(db, async transaction => {
            const [sadirvan, own] = await Promise.all([transaction.get(ref), transaction.get(ratingRef)]);
            if (!own.exists()) return;
            transaction.delete(ratingRef);
            if (sadirvan.exists()) transaction.update(ref, { stats: nextStats(sadirvan.data().stats, own.data(), null), updatedAt: serverTimestamp() });
        }).catch(error => console.error('Error taking back a şadırvan rating:', error));
    });
    const keys = await fetchAuthorKeys(uid);
    if (!keys) return;
    const added = await getDocs(query(collection(db, COLLECTION), where('authorKey', '==', keys.sadirvan)));
    await inChunks(added.docs, ({ ref }) =>
        writeBatch(db).update(ref, { authorKey: '', updatedAt: serverTimestamp() }).delete(ownerRef(ref.id)).commit());
};
