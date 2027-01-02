import { PRAYER_LOCATIONS, PrayerLocation, findPrayerLocation, worldLocation } from '@/services/prayerTimes';
import { City, foldPlace, loadCities, searchCities } from '@/services/worldCities';
import { PRAYER_METHODS } from '@/data/prayerMethods';
import type { AppSettings, WorldPlace } from '@/types';
import { placeNames } from '@/utils/placeNames';
import { isKnownZone } from '@/utils/timeZones';

/** The place chosen for the prayer times, in the settings and while it is being chosen */

const isUsable = (place: WorldPlace | null | undefined, id: string | undefined): place is WorldPlace =>
    // An app version from before world places changes the id next to it, and the account's merge keeps the world place
    !!place && place.instead === id && isKnownZone(place.zone);

/** Where the times are for and how they are calculated: what all that reads the times takes */
export const chosenPrayerLocation = (
    { prayerLocation, prayerMethod, asrFactor }: Pick<AppSettings, 'prayerLocation' | 'prayerMethod' | 'asrFactor'>,
): PrayerLocation => ({
    ...(isUsable(prayerLocation?.world, prayerLocation?.id) ? worldLocation(prayerLocation.world) : findPrayerLocation(prayerLocation?.id)),
    // A method a newer app version added may come from the account
    method: prayerMethod in PRAYER_METHODS ? prayerMethod : 'diyanet',
    asrFactor: asrFactor === 1 || asrFactor === 2 ? asrFactor : null,
});

/**
 * The setting for a picked place. A world place goes next to the last one in Türkiye: older app versions, which share
 * the setting through the account, only know that one.
 */
export const prayerLocationSetting = (picked: PrayerLocation, current: AppSettings['prayerLocation']): NonNullable<AppSettings['prayerLocation']> => {
    if (picked.country === 'TR') return { id: picked.id, cityName: picked.cityName, districtName: picked.districtName || null, world: null };
    const { id, cityName, districtName } = findPrayerLocation(current?.id);
    const { country, lat, lng, height, zone } = picked;
    return {
        id, cityName, districtName,
        world: { name: picked.cityName, region: picked.districtName, country, lat, lng, height, zone, instead: id },
    };
};

export interface PlaceMatch {
    location: PrayerLocation;
    /** In the app's language; null for Türkiye */
    countryName: string | null;
    /** A district Diyanet has no table for, with the place whose times are used there */
    district?: string;
}

let ownPlaces: { match: PlaceMatch; names: string }[] | undefined;

const searchable = (match: PlaceMatch) => {
    const { province, district } = placeNames(match.location);
    return { match, names: ` ${foldPlace(province)} ${foldPlace(match.district ?? district ?? '')}` };
};

/**
 * districts.json has the 141 of the 973 districts that are not in Diyanet's list, under the place whose times are theirs:
 * the province's centre, or for Kemalpaşa (Artvin) and Derecik the district they were split from.
 */
const loadOwnPlaces = () => {
    const others: Record<string, string[]> = require('@/data/districts.json');
    return [
        ...PRAYER_LOCATIONS.map(location => searchable({ location, countryName: null })),
        ...Object.entries(others).flatMap(([id, districts]) =>
            districts.map(district => searchable({ location: findPrayerLocation(id), countryName: null, district }))),
    ];
};

/** Places in Türkiye in which every typed word begins a word of the province or district; needs no download */
export const searchTurkishPlaces = (query: string, limit = 50): PlaceMatch[] => {
    ownPlaces ??= loadOwnPlaces();
    const words = foldPlace(query).split(' ').filter(Boolean);
    // "Marmara Ereğlisi" is written as one word, "Marmaraereğlisi"
    const joined = ` ${words.join('')}`;
    return ownPlaces
        .filter(({ names }) => words.every(word => names.includes(` ${word}`)) || names.includes(joined))
        .slice(0, limit)
        .map(({ match }) => match);
};

const cityMatch = ({ countryName, ...city }: City): PlaceMatch => ({ location: worldLocation(city), countryName });

/** Places in Türkiye first, then the world's. The first call downloads the city list, and rejects when it can't. */
export const searchPlaces = async (query: string, language: string, limit = 50): Promise<PlaceMatch[]> => {
    const own = searchTurkishPlaces(query, limit);
    if (!foldPlace(query) || own.length === limit) return own;
    return [...own, ...searchCities(await loadCities(), query, language, limit - own.length).map(cityMatch)];
};
