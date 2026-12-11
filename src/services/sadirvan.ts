import {
    collection, deleteDoc, doc, endAt, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAt, Timestamp,
    writeBatch,
} from 'firebase/firestore';
import * as Location from 'expo-location';
import { distanceBetween, geohashForLocation, geohashQueryBounds } from 'geofire-common';
import { db } from '@/services/firebase';

/**
 * Şadırvans (ablution fountains) added and rated by users. A rating is one document per user under the şadırvan,
 * and the şadırvan carries running sums of them so lists can show averages without reading every rating.
 * There are no Cloud Functions: the client updates the sums in the same write, and firestore.rules checks the change
 * matches the rating. Adding is rate limited through sadirvanQuota/{uid}, also enforced by the rules.
 */

const COLLECTION = 'sadirvans';
const QUOTA_COLLECTION = 'sadirvanQuota';

export const STAR_CRITERIA = ['cleanliness', 'comfort'] as const;
export const FEATURES = ['hotWater', 'women', 'indoor'] as const;
export type StarCriterion = typeof STAR_CRITERIA[number];
export type Feature = typeof FEATURES[number];

export const MAX_NAME_LENGTH = 80;
/** Nearby şadırvans are listed within this radius */
export const NEARBY_RADIUS_M = 10_000;
/** Closer than this to an existing one, a new şadırvan is probably the same */
export const DUPLICATE_RADIUS_M = 40;
/** Mosques this close to the pin are offered to link */
const MOSQUE_RADIUS_M = 300;
/** Matches sadirvanQuota in firestore.rules: additions per rolling day, at least a minute apart */
const MAX_ADDS_PER_DAY = 10;

export interface SadirvanStats {
    count: number;
    cleanlinessSum: number;
    comfortSum: number;
    hotWaterYes: number;
    hotWaterNo: number;
    womenYes: number;
    womenNo: number;
    indoorYes: number;
    indoorNo: number;
}

export interface LinkedMosque {
    name: string;
    osmId: string;
}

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

export interface SadirvanRating {
    cleanliness: number;
    comfort: number;
    hotWater: boolean | null;
    women: boolean | null;
    indoor: boolean | null;
}

export interface NearbyMosque extends LinkedMosque {
    lat: number;
    lng: number;
    distanceM: number;
}

export const EMPTY_STATS: SadirvanStats = {
    count: 0, cleanlinessSum: 0, comfortSum: 0, hotWaterYes: 0, hotWaterNo: 0, womenYes: 0, womenNo: 0, indoorYes: 0, indoorNo: 0,
};

const toSadirvan = (id: string, data: any): Sadirvan => ({
    id,
    name: data.name,
    lat: data.lat,
    lng: data.lng,
    mosque: data.mosque ?? null,
    creatorId: data.creatorId,
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0,
    stats: { ...EMPTY_STATS, ...data.stats },
});

/**
 * The device's position, asking for permission when needed; null when it is refused.
 * Precise is for pinning a new şadırvan; otherwise a recent known position will do.
 */
export const getCurrentPoint = async (precise = false): Promise<{ lat: number; lng: number } | null> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const known = precise ? null : await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000 }).catch(() => null);
    const position = known ?? await Location.getCurrentPositionAsync({ accuracy: precise ? Location.Accuracy.High : Location.Accuracy.Balanced });
    return { lat: position.coords.latitude, lng: position.coords.longitude };
};

/** Distance in meters */
export const distanceM = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
    distanceBetween([a.lat, a.lng], [b.lat, b.lng]) * 1000;

/** Average of a star criterion, 0 when nobody rated */
export const average = (stats: SadirvanStats, criterion: StarCriterion) =>
    stats.count ? stats[`${criterion}Sum`] / stats.count : 0;

export const overallAverage = (stats: SadirvanStats) =>
    STAR_CRITERIA.reduce((sum, c) => sum + average(stats, c), 0) / STAR_CRITERIA.length;

/** What most raters said about a feature; null while nobody answered or the answers tie */
export const featureVerdict = (stats: SadirvanStats, feature: Feature): boolean | null => {
    const yes = stats[`${feature}Yes`];
    const no = stats[`${feature}No`];
    return yes === no ? null : yes > no;
};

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
    return { cleanliness: data.cleanliness, comfort: data.comfort, hotWater: data.hotWater ?? null, women: data.women ?? null, indoor: data.indoor ?? null };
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
        stats: EMPTY_STATS,
    });
    await batch.commit();
    return ref.id;
};

const yes = (value: boolean | null | undefined) => (value === true ? 1 : 0);
const no = (value: boolean | null | undefined) => (value === false ? 1 : 0);

/** Saves the user's rating and moves the şadırvan's sums by the difference from their previous one */
export const rateSadirvan = (id: string, uid: string, rating: SadirvanRating) =>
    runTransaction(db, async transaction => {
        const ref = doc(db, COLLECTION, id);
        const ratingRef = doc(db, COLLECTION, id, 'ratings', uid);
        const [sadirvan, previous] = await Promise.all([transaction.get(ref), transaction.get(ratingRef)]);
        if (!sadirvan.exists()) throw new Error('not-found');
        const stats: SadirvanStats = { ...EMPTY_STATS, ...sadirvan.data().stats };
        const old = previous.exists() ? previous.data() : null;

        const next: SadirvanStats = {
            ...stats,
            count: stats.count + (old ? 0 : 1),
            cleanlinessSum: stats.cleanlinessSum + rating.cleanliness - (old?.cleanliness ?? 0),
            comfortSum: stats.comfortSum + rating.comfort - (old?.comfort ?? 0),
        };
        for (const feature of FEATURES) {
            next[`${feature}Yes`] = stats[`${feature}Yes`] + yes(rating[feature]) - yes(old?.[feature]);
            next[`${feature}No`] = stats[`${feature}No`] + no(rating[feature]) - no(old?.[feature]);
        }

        transaction.set(ratingRef, { ...rating, updatedAt: serverTimestamp() });
        transaction.update(ref, { stats: next, updatedAt: serverTimestamp() });
    });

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

/** Named mosques near the point from OpenStreetMap, nearest first */
export const fetchNearbyMosques = async (point: { lat: number; lng: number }): Promise<NearbyMosque[]> => {
    const overpass = `[out:json][timeout:10];nwr(around:${MOSQUE_RADIUS_M},${point.lat},${point.lng})["amenity"="place_of_worship"]["religion"="muslim"];out center 30;`;
    const response = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(overpass)}`,
    });
    if (!response.ok) throw new Error(`overpass ${response.status}`);
    const json = await response.json();
    const mosques: NearbyMosque[] = [];
    for (const element of json.elements ?? []) {
        const name: string | undefined = element.tags?.name ?? element.tags?.['name:tr'];
        const lat = element.lat ?? element.center?.lat;
        const lng = element.lon ?? element.center?.lon;
        if (!name || typeof lat !== 'number' || typeof lng !== 'number') continue;
        mosques.push({ name: name.slice(0, 120), osmId: `${element.type}/${element.id}`, lat, lng, distanceM: distanceM(point, { lat, lng }) });
    }
    return mosques.sort((a, b) => a.distanceM - b.distanceM);
};

/** A link that opens directions to the point in the device's maps */
export const directionsUrl = (point: { lat: number; lng: number }) =>
    `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`;

/** "350 m" or "2,4 km" */
export const formatDistance = (meters: number, locale: string) =>
    meters < 1000
        ? `${Math.round(meters / 10) * 10} m`
        : `${(meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
