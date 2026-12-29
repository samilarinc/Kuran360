import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readStored } from '@/utils/readStored';

/**
 * Friday sermons, read by scripts/hutbe/fetch_sermons.py from the files the Diyanet publishes and served from
 * kuran360.com/hutbe/. The newest index and the sermons read last are kept on the device for reading offline.
 */

export interface SermonEntry {
    /** Its address in the app: the date, with a number after it when two sermons share a day */
    id: string;
    /** yyyy-mm-dd */
    date: string;
    title: string;
    pdf: string;
    /** Empty when there is no recording */
    audio: string;
    /** False when its text could not be read well enough to show: only the PDF is offered */
    text: boolean;
}

/** A piece of a paragraph: text, or the mark of footnote `n` (from 1) */
export type SermonRun = { t: string; b?: boolean } | { n: number };

export interface SermonVerses {
    surah: number;
    from: number;
    to: number;
}

export interface SermonNote {
    text: string;
    /** The verses the footnote refers to, when it is a Quran reference */
    verses?: SermonVerses[];
}

export interface Sermon extends Omit<SermonEntry, 'text'> {
    sections: { heading: string; paragraphs: SermonRun[][] }[];
    notes: SermonNote[];
}

export const SERMON_SOURCE_NAME = 'Din Hizmetleri Genel Müdürlüğü';

const BASE_URL = `${Platform.OS === 'web' ? '' : 'https://kuran360.com'}/hutbe`;
const INDEX_KEY = 'hutbe.index.v1';
const SERMONS_KEY = 'hutbe.sermons.v1';
const KEPT_SERMONS = 5;
const TIMEOUT_MS = 10_000;
// A new sermon comes once a week, but the app may stay open for days
const INDEX_FRESH_MS = 10 * 60_000;

const fetchJson = async (path: string): Promise<any> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(`${BASE_URL}/${path}`, { cache: 'no-cache', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** The sermons of an index file, newest first; throws when it is something else */
export const parseSermonIndex = (raw: unknown): SermonEntry[] => {
    if (!isRecord(raw) || !Array.isArray(raw.sermons)) throw new Error('Not a sermon index');
    return raw.sermons.filter(entry => isRecord(entry) && typeof entry.id === 'string' && typeof entry.date === 'string');
};

const isSermon = (value: unknown): value is Sermon =>
    isRecord(value) && typeof value.id === 'string' && Array.isArray(value.sections) && Array.isArray(value.notes);

let index: { entries: SermonEntry[]; at: number } | null = null;
const sermons = new Map<string, Sermon>();

const readSaved = (key: string) => readStored(key).catch(() => null);
const save = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => { });

const isFresh = () => !!index && Date.now() - index.at < INDEX_FRESH_MS;

/** Every sermon, newest first: from the site, or as last seen when it can't be reached */
export const getSermonIndex = async (): Promise<SermonEntry[]> => {
    if (index && isFresh()) return index.entries;
    try {
        const raw = await fetchJson('index.json');
        const entries = parseSermonIndex(raw);
        index = { entries, at: Date.now() };
        void save(INDEX_KEY, raw);
        return entries;
    } catch (error) {
        const entries = index?.entries ?? parseSermonIndex(await readSaved(INDEX_KEY));
        if (entries.length === 0) throw error;
        return entries;
    }
};

const readSermons = async (): Promise<Sermon[]> => {
    const stored = await readSaved(SERMONS_KEY);
    return Array.isArray(stored) ? stored.filter(isSermon) : [];
};

const getSermon = async (id: string): Promise<Sermon> => {
    const known = sermons.get(id);
    if (known) return known;
    const stored = await readSermons();
    let sermon: Sermon;
    try {
        const raw = await fetchJson(`${id}.json`);
        if (!isSermon(raw)) throw new Error('Not a sermon');
        sermon = raw;
        sermons.set(id, sermon);
    } catch (error) {
        const kept = stored.find(item => item.id === id);
        if (!kept) throw error;
        sermon = kept;
    }
    await save(SERMONS_KEY, [sermon, ...stored.filter(item => item.id !== id)].slice(0, KEPT_SERMONS));
    return sermon;
};

export interface OpenedSermon {
    entry: Omit<SermonEntry, 'text'>;
    /** Null when only its PDF can be read */
    sermon: Sermon | null;
}

/**
 * One sermon, or the newest without an id. Offline, the newest one falls back to the newest on the device.
 * Null when there is no such sermon; rejects when it can't be reached.
 */
export const openSermon = async (id?: string): Promise<OpenedSermon | null> => {
    try {
        const entries = await getSermonIndex();
        const entry = id ? entries.find(item => item.id === id) : entries[0];
        if (!entry) {
            // The list last seen may be older than the sermon asked for
            if (!isFresh()) throw new Error('The sermon list could not be reached');
            return null;
        }
        const sermon = entry.text ? await getSermon(entry.id) : null;
        return { entry, sermon };
    } catch (error) {
        const stored = await readSermons();
        const kept = id
            ? stored.find(item => item.id === id)
            : stored.sort((a, b) => b.id.localeCompare(a.id))[0];
        if (!kept) throw error;
        return { entry: kept, sermon: kept };
    }
};

/** The verses a paragraph's footnotes refer to, in its order, each once */
export const paragraphVerses = (paragraph: SermonRun[], notes: SermonNote[]): SermonVerses[] => {
    const seen = new Set<string>();
    return paragraph
        .flatMap(run => ('n' in run ? notes[run.n - 1]?.verses ?? [] : []))
        .filter(({ surah, from, to }) => {
            const key = `${surah}:${from}-${to}`;
            return !seen.has(key) && !!seen.add(key);
        });
};

/** A footnote's number as it stands in the text: ¹² */
export const noteMark = (number: number): string => String(number).replace(/\d/g, digit => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)]);

/** The whole sermon as a message, with its footnotes, source and address */
export const buildSermonText = (sermon: Sermon, date: string): string => [
    `${sermon.title}\n${date}`,
    ...sermon.sections.flatMap(({ heading, paragraphs }) => [
        heading,
        ...paragraphs.map(paragraph => paragraph.map(run => ('n' in run ? `[${run.n}]` : run.t)).join('')),
    ]),
    sermon.notes.map((note, i) => `[${i + 1}] ${note.text}`).join('\n'),
    `${SERMON_SOURCE_NAME}\nhttps://kuran360.com/cuma-hutbesi/${sermon.id}`,
].filter(Boolean).join('\n\n');

/** Sermons by month ("2026-12"), in the order given */
export const groupByMonth = (entries: SermonEntry[]): { month: string; entries: SermonEntry[] }[] => {
    const months: { month: string; entries: SermonEntry[] }[] = [];
    for (const entry of entries) {
        const month = entry.date.slice(0, 7);
        const last = months[months.length - 1];
        if (last?.month === month) last.entries.push(entry);
        else months.push({ month, entries: [entry] });
    }
    return months;
};
