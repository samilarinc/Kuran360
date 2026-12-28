import * as Location from 'expo-location';
import { distanceBetween } from 'geofire-common';

/**
 * Location helpers shared by the place features (şadırvans, mosque reviews): the device's position, distances,
 * mosques from OpenStreetMap and directions links.
 */

export interface LinkedMosque {
    name: string;
    osmId: string;
}

export interface NearbyMosque extends LinkedMosque {
    lat: number;
    lng: number;
    distanceM: number;
}

/** Mosques this close to the point are listed by default (a şadırvan's pin) */
const MOSQUE_RADIUS_M = 300;
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

/** Thrown when the device is allowed to find its position but can't */
export class PositionUnavailableError extends Error { }

export const POSITION_TIMEOUT_MS = 10_000;
const PRECISE_TIMEOUT_MS = 25_000;
const OVERPASS_TIMEOUT_MS = 20_000;

/** Neither the browser's geolocation nor expo-location gives up by itself: on a computer they may never answer */
export const withTimeout = async <T>(promise: Promise<T>, ms: number): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
        ]);
    } finally {
        clearTimeout(timer);
    }
};

/**
 * The device's position, asking for permission when needed; null when it is refused.
 * Precise is for pinning a new place; otherwise a known position not older than `maxAge` will do.
 * Throws PositionUnavailableError when no position comes in time.
 */
export const getCurrentPoint = async (precise = false, maxAge = 2 * 60 * 1000): Promise<{ lat: number; lng: number } | null> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const known = precise ? null : await Location.getLastKnownPositionAsync({ maxAge }).catch(() => null);
    const position = known ?? await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: precise ? Location.Accuracy.High : Location.Accuracy.Balanced }),
        precise ? PRECISE_TIMEOUT_MS : POSITION_TIMEOUT_MS,
    ).catch(() => { throw new PositionUnavailableError(); });
    return { lat: position.coords.latitude, lng: position.coords.longitude };
};

/** Distance in meters */
export const distanceM = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
    distanceBetween([a.lat, a.lng], [b.lat, b.lng]) * 1000;

const runOverpass = async (overpass: string): Promise<any[]> => {
    const response = await withTimeout(fetch(OVERPASS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(overpass)}`,
    }), OVERPASS_TIMEOUT_MS);
    if (!response.ok) throw new Error(`overpass ${response.status}`);
    const json = await response.json();
    return json.elements ?? [];
};

/** A named mosque from an Overpass element, or null when it has no name or position */
const toMosque = (element: any): (LinkedMosque & { lat: number; lng: number }) | null => {
    const name: string | undefined = element.tags?.name ?? element.tags?.['name:tr'];
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (!name || typeof lat !== 'number' || typeof lng !== 'number') return null;
    return { name: name.slice(0, 120), osmId: `${element.type}/${element.id}`, lat, lng };
};

/**
 * Rounds the point before it goes to OpenStreetMap's server, so it isn't told exactly where the user is, and widens
 * the search by how far the rounding may move it. Three decimals are about 110 m, two about 1.1 km.
 */
export const coarseSearch = (point: { lat: number; lng: number }, radiusM: number) => {
    const wide = radiusM >= 2000;
    const round = (value: number) => Number(value.toFixed(wide ? 2 : 3));
    return { lat: round(point.lat), lng: round(point.lng), radiusM: Math.round(radiusM) + (wide ? 800 : 80) };
};

/** Named mosques near the point from OpenStreetMap, nearest first */
export const fetchNearbyMosques = async (point: { lat: number; lng: number }, radiusM = MOSQUE_RADIUS_M, max = 30): Promise<NearbyMosque[]> => {
    const search = coarseSearch(point, radiusM);
    const elements = await runOverpass(
        `[out:json][timeout:15];nwr(around:${search.radiusM},${search.lat},${search.lng})["amenity"="place_of_worship"]["religion"="muslim"];out center ${max * 2};`,
    );
    const mosques: NearbyMosque[] = [];
    for (const element of elements) {
        const mosque = toMosque(element);
        const distance = mosque ? distanceM(point, mosque) : Infinity;
        if (mosque && distance <= radiusM) mosques.push({ ...mosque, distanceM: distance });
    }
    return mosques.sort((a, b) => a.distanceM - b.distanceM).slice(0, max);
};

/** One mosque by its OpenStreetMap id ("node/123", "way/45"); null when it is gone or isn't a named mosque */
export const fetchMosqueByOsmId = async (osmId: string): Promise<(LinkedMosque & { lat: number; lng: number }) | null> => {
    const match = osmId.match(/^(node|way|relation)\/(\d+)$/);
    if (!match) return null;
    const elements = await runOverpass(`[out:json][timeout:10];${match[1]}(${match[2]});out center 1;`);
    return elements.length ? toMosque(elements[0]) : null;
};

/** A link that opens directions to the point in the device's maps */
export const directionsUrl = (point: { lat: number; lng: number }) =>
    `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`;

/** "350 m", "2,4 km" or "412 km" */
export const formatDistance = (meters: number, locale: string) =>
    meters < 1000
        ? `${Math.round(meters / 10) * 10} m`
        : `${(meters / 1000).toLocaleString(locale, { maximumFractionDigits: meters < 10_000 ? 1 : 0 })} km`;
