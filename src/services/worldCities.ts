import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { getDistanceKm } from '@/utils/qibla';
import { foldForSearch } from '@/utils/searchFold';

/**
 * Cities outside Türkiye (public/cities/<version>.json, built by scripts/build_world_cities.py from GeoNames, which the
 * app has to name). The apps download the list when somebody first searches abroad and keep it in the documents folder.
 */

export const CITY_SOURCE = { name: 'GeoNames', url: 'https://www.geonames.org' };

/** A changed list gets a new number and a new file; the old one stays on the site for older apps */
const CITIES_VERSION = 1;
const isWeb = Platform.OS === 'web';
const DATA_URL = `${isWeb ? '' : 'https://kuran360.com'}/cities/${CITIES_VERSION}.json`;
const LOCAL_PATH = `${FileSystem.documentDirectory}cities-v${CITIES_VERSION}.json`;

type CityRow = [
    name: string, turkishName: string, country: number, lat: number, lng: number, height: number, zone: number, region: number,
    /** What its own country calls it ("München"), when that is neither of the two */
    localName?: string,
];

export interface RawCities {
    countries: [code: string, en: string, tr: string][];
    zones: string[];
    regions: string[];
    /** Largest first */
    cities: CityRow[];
}

/** A place outside Türkiye, in the words of the language it was asked in */
export interface City {
    name: string;
    /** Only when the country has another city of the name */
    region: string | null;
    /** ISO 3166 code of two letters */
    country: string;
    countryName: string;
    lat: number;
    lng: number;
    height: number;
    zone: string;
}

export interface CityList {
    raw: RawCities;
    /** Every city's folded names in one text, "#munich|munih|munchen#…": searching it is one native call, folding 63,000 names a letter at a time is not */
    text: string;
    /** Where each city starts in `text` */
    starts: Int32Array;
    countries: string[][];
}

const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ħ: 'h', ə: 'e', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' };

/** foldForSearch with hyphens as spaces and the letters that are not a letter with an accent */
export const foldPlace = (text: string) =>
    foldForSearch(text.replace(/-/g, ' ')).replace(/[øłđðħəßæœþ]/g, letter => LETTERS[letter]).replace(/[.,]/g, '');

export const indexCities = (raw: RawCities): CityList => {
    const text = foldPlace(raw.cities.map(city => `#${[city[0], city[1], city[8]].filter(Boolean).join('|')}`).join(''));
    const starts = new Int32Array(raw.cities.length);
    for (let i = 0, at = text.indexOf('#'); at >= 0; at = text.indexOf('#', at + 1)) starts[i++] = at;
    return { raw, text, starts, countries: raw.countries.map(([, en, tr]) => [foldPlace(en), foldPlace(tr)]) };
};

const cityAt = ({ raw }: CityList, index: number, language: string): City => {
    const [name, turkish, country, lat, lng, height, zone, region] = raw.cities[index];
    const [code, en, tr] = raw.countries[country];
    const inTurkish = language === 'tr';
    return {
        name: (inTurkish && turkish) || name,
        region: region < 0 ? null : raw.regions[region],
        country: code,
        countryName: (inTurkish && tr) || en,
        lat, lng, height, zone: raw.zones[zone],
    };
};

const isStored = async () => !isWeb && (await FileSystem.getInfoAsync(LOCAL_PATH)).exists;

const readList = async (): Promise<RawCities> => {
    if (isWeb) {
        const response = await fetch(DATA_URL);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }
    if (!(await isStored())) {
        const partial = `${LOCAL_PATH}.part`;
        const { status } = await FileSystem.downloadAsync(DATA_URL, partial);
        if (status !== 200) {
            await FileSystem.deleteAsync(partial, { idempotent: true });
            throw new Error(`HTTP ${status}`);
        }
        await FileSystem.moveAsync({ from: partial, to: LOCAL_PATH });
    }
    try {
        return JSON.parse(await FileSystem.readAsStringAsync(LOCAL_PATH));
    } catch (error) {
        // A broken file would fail forever; without it the next try downloads it again
        await FileSystem.deleteAsync(LOCAL_PATH, { idempotent: true });
        throw error;
    }
};

let list: Promise<CityList> | undefined;

/** The city list, downloaded the first time; rejects without a connection then, and the next call tries again */
export const loadCities = (): Promise<CityList> => {
    if (!list) {
        list = readList().then(indexCities);
        list.catch(() => { list = undefined; });
    }
    return list;
};

/** Up to `limit` cities in which a name (`inWords`: a later word of it) begins with `term`, largest first */
const namesWith = (cities: CityList, term: string, inWords: boolean, limit: number, countries?: Set<number>) => {
    const { text, starts, raw } = cities;
    const found = new Set<number>();
    for (const mark of inWords ? [' '] : ['#', '|']) {
        let count = 0;
        let index = 0;
        for (let at = text.indexOf(mark + term); at >= 0 && count < limit; at = text.indexOf(mark + term, at + 1)) {
            // Both go forward, in steps that halve: the matches can be thousands of cities apart
            let high = starts.length;
            while (high - index > 1) {
                const middle = (index + high) >> 1;
                if (starts[middle] <= at) index = middle;
                else high = middle;
            }
            if (countries && !countries.has(raw.cities[index][2])) continue;
            found.add(index);
            count++;
        }
    }
    return [...found].sort((a, b) => a - b);
};

/**
 * Cities for what was typed, in either language: those whose name begins with it, then those with a later word that
 * does, then a name followed by a country ("berlin almanya"), then a country's own cities. Each largest first.
 */
export const searchCities = (cities: CityList, query: string, language: string, limit = 50): City[] => {
    const words = foldPlace(query).replace(/[#|]/g, '').split(' ').filter(Boolean);
    if (words.length === 0) return [];
    const found = new Set<number>();
    const add = (indexes: number[]) => indexes.forEach(index => found.add(index));
    for (let split = words.length; split > 0 && found.size < limit; split--) {
        const country = words.slice(split).join(' ');
        const countries = country ? new Set(cities.countries.flatMap((names, i) => (names.some(name => name.startsWith(country)) ? [i] : []))) : undefined;
        if (countries?.size === 0) continue;
        const name = words.slice(0, split).join(' ');
        add(namesWith(cities, name, false, limit, countries));
        if (found.size < limit) add(namesWith(cities, name, true, limit, countries));
    }
    if (found.size < limit) {
        const term = words.join(' ');
        const wanted = new Set(cities.countries.flatMap((names, i) => (names.some(name => name.startsWith(term)) ? [i] : [])));
        const rows = cities.raw.cities;
        for (let i = 0; wanted.size > 0 && i < rows.length && found.size < limit; i++) if (wanted.has(rows[i][2])) found.add(i);
    }
    return [...found].slice(0, limit).map(index => cityAt(cities, index, language));
};

/** The city of the country nearest to a point, with the distance; null when the list has none of the country */
export const nearestCity = (cities: CityList, point: { latitude: number; longitude: number }, country: string, language: string) => {
    const index = cities.raw.countries.findIndex(([code]) => code === country);
    let nearest = -1;
    let distance = Infinity;
    cities.raw.cities.forEach(([, , own, lat, lng], i) => {
        // A degree of latitude is 111 km: most of a large country needs no trigonometry
        if (own !== index || Math.abs(lat - point.latitude) * 111 > distance) return;
        const km = getDistanceKm(point, { latitude: lat, longitude: lng });
        if (km < distance) [nearest, distance] = [i, km];
    });
    return nearest < 0 ? null : { city: cityAt(cities, nearest, language), distance };
};
