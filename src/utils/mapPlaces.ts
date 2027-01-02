import type { MapPoint } from '@/components/LeafletMap/types';
import { foldForSearch } from '@/utils/searchFold';

/** Places of a downloaded map (scripts/build_map_pack.py, write_places) and the search over them */

export type PlaceKind =
    | 'airport' | 'area' | 'atm' | 'bank' | 'bus' | 'cafe' | 'camp' | 'car_rental' | 'clinic' | 'elevator' | 'exchange' | 'food' | 'fuel' | 'gate'
    | 'hospital' | 'hotel' | 'info' | 'library' | 'market' | 'mosque' | 'parking' | 'peak' | 'pharmacy' | 'police' | 'post' | 'shop' | 'sight'
    | 'station' | 'taxi' | 'toilets' | 'water' | 'wudu';

export interface MapPlace extends MapPoint {
    /** Position in the file, which the drawing's places carry too */
    id: number;
    kind: PlaceKind;
    ar: string;
    en: string;
    tr: string;
    /** A gate's number */
    ref?: string;
    sex?: 'f' | 'm';
    street?: string;
    phone?: string;
}

interface PlacesFile {
    kinds: PlaceKind[];
    places: [number, number, number, string?, string?, string?, Partial<Pick<MapPlace, 'ref' | 'sex' | 'street' | 'phone'>>?][];
}

export const parsePlaces = ({ kinds, places }: PlacesFile): MapPlace[] =>
    places.map(([kind, lat, lng, ar = '', en = '', tr = '', extra], id) => ({
        id, kind: kinds[kind], lat: lat / 1e5, lng: lng / 1e5, ar, en, tr, ref: extra?.ref, sex: extra?.sex, street: extra?.street, phone: extra?.phone,
    }));

/** The name in the app's language, as far as the place has one */
export const nameIn = ({ tr, en, ar }: { tr: string; en: string; ar: string }, language: string): string =>
    (language === 'tr' && tr) || en || ar;

const ARABIC = /[\u0600-\u06FF]/;

/** Words to compare: folded, and in Arabic without the article and with ha for ta marbuta, as either is typed */
const wordsOf = (text: string): string[] =>
    foldForSearch(text.replace(/[-–/,.()&|]/g, ' ')).split(' ').filter(Boolean)
        .map(word => (ARABIC.test(word) ? word.replace(/ة/g, 'ه').replace(/^ال(?=..)/, '') : word));

/** What Turkish speakers type for words the signs have in English or Arabic */
const OTHER_WORDS: Record<string, string[]> = {
    mescid: ['masjid', 'mosque'], mescidi: ['masjid', 'mosque'], cami: ['masjid', 'mosque'], camii: ['masjid', 'mosque'],
    kral: ['king'], melik: ['king'], emir: ['prince'], cebel: ['jabal'], cebeli: ['jabal'], dag: ['jabal'], dagi: ['jabal'], tepesi: ['jabal'],
    kabe: ['kaaba'], mekke: ['makkah', 'mecca'], medine: ['madinah', 'medina'], cidde: ['jeddah'], sevr: ['thawr'], hira: ['hira', 'noor'],
    muzdelife: ['muzdalifah'], cemerat: ['jamarat'], saat: ['clock'], kule: ['tower'], kulesi: ['tower'], omer: ['omar', 'umar'],
    osman: ['othman', 'uthman'], ebubekir: ['bakr'], ibrahim: ['ibrahim', 'ibraheem'], aziziye: ['aziziyah'], kuba: ['quba'],
};

interface Entry {
    place: MapPlace;
    words: string[];
    kindWords: string[];
    /** The names run together, for "doubletree" against "Double Tree" */
    joined: string;
}

export type PlaceIndex = Entry[];

/** `kindLabels` gives a kind's names, in every language one may search in */
export const indexPlaces = (places: MapPlace[], kindLabels: (kind: PlaceKind) => string[]): PlaceIndex => {
    const labels = new Map<PlaceKind, string[]>();
    return places.map(place => {
        if (!labels.has(place.kind)) labels.set(place.kind, [...new Set(kindLabels(place.kind).flatMap(wordsOf))]);
        const words = [...new Set([place.tr, place.en, place.ar, place.ref ?? ''].flatMap(wordsOf))];
        return { place, words, kindWords: labels.get(place.kind)!, joined: [place.tr, place.en, place.ar].map(name => wordsOf(name).join('')).join(' ') };
    });
};

/** Typing mistakes between two words, a swap of neighbours counting once; `limit` + 1 when there are more than `limit` */
export const mistakes = (a: string, b: string, limit: number): number => {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let older: number[] = [], previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) {
            const same = a[i - 1] === b[j - 1];
            row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
        }
        if (Math.min(...row) > limit) return limit + 1;
        older = previous;
        previous = row;
    }
    return previous[b.length];
};

const wordScore = (query: string, word: string): number => {
    if (query === word) return 4;
    // A number is another gate as soon as one digit differs
    if (/^\d+$/.test(query)) return 0;
    if (word.startsWith(query)) return 3;
    // Turkish endings: oteli, kapısı
    if (word.length >= 4 && query.startsWith(word) && query.length - word.length <= 3) return 2.5;
    if (query.length >= 3 && word.includes(query)) return 2;
    const limit = query.length < 4 ? 0 : query.length < 7 ? 1 : 2;
    const wrong = limit && word.length >= 3 ? mistakes(query, word, limit) : limit + 1;
    return wrong <= limit ? 1.6 - wrong * 0.4 : 0;
};

const best = (query: string, words: string[]) => words.reduce((top, word) => Math.max(top, wordScore(query, word)), 0);

/** Places that fit every word, the best fitting first and among equals the nearest one */
export const searchPlaces = (index: PlaceIndex, query: string, near: MapPoint, limit = 40): MapPlace[] => {
    const words = wordsOf(query);
    if (words.length === 0) return [];
    const joined = words.join('');
    const flat = Math.cos(near.lat * Math.PI / 180);
    const found: { place: MapPlace; score: number }[] = [];
    for (const { place, words: names, kindWords, joined: run } of index) {
        let score = 0;
        for (const word of words) {
            // The kind counts less than the name, but still finds "otel" and "tuvalet"
            const fit = Math.max(
                best(word, names),
                ...(OTHER_WORDS[word] ?? []).map(other => best(other, names) - 0.2),
                best(word, kindWords) * 0.75,
            );
            if (fit <= 0) {
                score = 0;
                break;
            }
            score += fit;
        }
        if (!score && joined.length >= 5 && run.includes(joined)) score = 2 * words.length;
        if (!score) continue;
        const km = Math.hypot(place.lat - near.lat, (place.lng - near.lng) * flat) * 111.2;
        found.push({ place, score: score / words.length - Math.log10(1 + km) });
    }
    return found.sort((a, b) => b.score - a.score).slice(0, limit).map(({ place }) => place);
};
