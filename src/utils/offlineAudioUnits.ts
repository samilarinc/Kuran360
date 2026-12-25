import { AVAILABLE_RECITERS, Reciter } from '@/constants/reciters';
import { getVerseRangesForPage, JUZ_START_VERSES, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import audioSizes from '@/data/audioSizes.json';

/**
 * Pure logic of the offline reciter downloads (services/offlineAudio.ts): which verses a download unit holds, how
 * big it is and where its files go. Every unit is made of the same per-verse files, so a juz download also completes
 * the surahs inside it and a verse is never downloaded twice.
 */

export type AudioUnit = { kind: 'surah'; number: number } | { kind: 'juz'; number: number } | { kind: 'all' };

/** [surah, verse] */
export type VerseRef = [number, number];

export const TOTAL_SURAHS = 114;

/** 'surah:2', 'juz:30', 'all': the unit part of a download key */
export const unitKey = (unit: AudioUnit): string => (unit.kind === 'all' ? 'all' : `${unit.kind}:${unit.number}`);

export const parseUnitKey = (key: string): AudioUnit | null => {
    if (key === 'all') return { kind: 'all' };
    const match = key.match(/^(surah|juz):(\d+)$/);
    if (!match) return null;
    const number = Number(match[2]);
    const max = match[1] === 'surah' ? TOTAL_SURAHS : TOTAL_JUZ;
    if (number < 1 || number > max) return null;
    return { kind: match[1] as 'surah' | 'juz', number };
};

/** e.g. 002255: the name of a verse's file without '.mp3' */
export const verseFileId = (surah: number, verse: number): string =>
    `${String(surah).padStart(3, '0')}${String(verse).padStart(3, '0')}`;

export const parseVerseFileId = (id: string): VerseRef | null => {
    const match = id.match(/^(\d{3})(\d{3})$/);
    return match ? [Number(match[1]), Number(match[2])] : null;
};

/** Juz of a verse (1-based) */
export const juzOfVerse = (surah: number, verse: number): number => {
    let juz = 1;
    JUZ_START_VERSES.forEach(([s, v], index) => {
        if (surah > s || (surah === s && verse >= v)) juz = index + 1;
    });
    return juz;
};

interface VerseEntry {
    surah: number;
    verse: number;
    juz: number;
    /** The verse's share of its mushaf page: 1 / verses on the page */
    pageShare: number;
}

let verseTable: VerseEntry[] | null = null;

/** Every verse in mushaf order, with its juz and page share; built once from the page mapping */
const getVerseTable = (): VerseEntry[] => {
    if (!verseTable) {
        const table: VerseEntry[] = [];
        let juz = 1;
        for (let page = 1; page <= TOTAL_MUSHAF_PAGES; page++) {
            const ranges = getVerseRangesForPage(page);
            const count = ranges.reduce((sum, [, from, to]) => sum + to - from + 1, 0);
            for (const [surah, from, to] of ranges) {
                for (let verse = from; verse <= to; verse++) {
                    const next = JUZ_START_VERSES[juz];
                    if (next && surah === next[0] && verse === next[1]) juz++;
                    table.push({ surah, verse, juz, pageShare: 1 / count });
                }
            }
        }
        verseTable = table;
    }
    return verseTable;
};

const inUnit = (entry: VerseEntry, unit: AudioUnit) =>
    unit.kind === 'all' || (unit.kind === 'surah' ? entry.surah === unit.number : entry.juz === unit.number);

/** The verses of a unit, in mushaf order */
export const unitVerses = (unit: AudioUnit): VerseRef[] =>
    getVerseTable().filter(entry => inUnit(entry, unit)).map(entry => [entry.surah, entry.verse]);

const fileIdCache = new Map<string, string[]>();

/** File ids of a unit's verses (cached: don't change the returned array) */
export const unitFileIds = (unit: AudioUnit): string[] => {
    const key = unitKey(unit);
    let ids = fileIdCache.get(key);
    if (!ids) {
        ids = unitVerses(unit).map(([s, v]) => verseFileId(s, v));
        fileIdCache.set(key, ids);
    }
    return ids;
};

/** The unit's share of the mushaf's pages (whole mushaf = 1) */
export const unitPageShare = (unit: AudioUnit): number =>
    getVerseTable().reduce((sum, entry) => sum + (inUnit(entry, unit) ? entry.pageShare : 0), 0) / TOTAL_MUSHAF_PAGES;

/**
 * Whole-reciter sizes (bytes) for estimates when no exact sizes are built (src/data/audioSizes.json,
 * scripts/build_audio_sizes.py has every EveryAyah reciter today).
 */
export const APPROX_RECITER_BYTES: Record<string, number> = {
    ea_ghamdi: 0.45e9,
    ea_shuraim: 1.06e9,
    ea_maher: 1.21e9,
    ea_yasser: 1.5e9,
    ea_minshawi: 1.67e9,
    ea_alafasy: 1.71e9,
    ea_sudais: 1.83e9,
    ea_ayyub: 1.86e9,
    ea_husary: 2.47e9,
    ea_abdulbasit: 2.7e9,
};

interface ExactSizes {
    surahs: number[];
    juz: number[];
}

const exactSizes = audioSizes as unknown as Record<string, ExactSizes | undefined>;

export interface UnitSize {
    bytes: number;
    /** False for an estimate from the page share, shown with '~' */
    exact: boolean;
}

/** Download size of a unit for a reciter: exact from audioSizes.json, else estimated from its page share */
export const unitSize = (reciterId: string, unit: AudioUnit, sizes: Record<string, ExactSizes | undefined> = exactSizes): UnitSize => {
    const exact = sizes[reciterId];
    if (exact && exact.surahs.length === TOTAL_SURAHS && exact.juz.length === TOTAL_JUZ) {
        const bytes = unit.kind === 'all'
            ? exact.surahs.reduce((sum, size) => sum + size, 0)
            : unit.kind === 'surah' ? exact.surahs[unit.number - 1] : exact.juz[unit.number - 1];
        return { bytes, exact: true };
    }
    const whole = APPROX_RECITER_BYTES[reciterId] ?? 0;
    return { bytes: Math.round(whole * unitPageShare(unit)), exact: false };
};

/** Bytes of the given downloaded files: whole surahs at their size, a partly downloaded surah by its share of verses */
export const downloadedBytes = (reciterId: string, fileIds: ReadonlySet<string>): number => {
    if (fileIds.size === 0) return 0;
    const counts = new Map<number, { have: number; all: number }>();
    for (const entry of getVerseTable()) {
        const count = counts.get(entry.surah) ?? { have: 0, all: 0 };
        count.all++;
        if (fileIds.has(verseFileId(entry.surah, entry.verse))) count.have++;
        counts.set(entry.surah, count);
    }
    let bytes = 0;
    counts.forEach(({ have, all }, surah) => {
        if (have > 0) bytes += unitSize(reciterId, { kind: 'surah', number: surah }).bytes * (have / all);
    });
    return Math.round(bytes);
};

/** Share of a unit's files that are downloaded, 0–1 */
export const unitFraction = (unit: AudioUnit, fileIds: ReadonlySet<string>): number => {
    if (fileIds.size === 0) return 0;
    const ids = unitFileIds(unit);
    return ids.filter(id => fileIds.has(id)).length / ids.length;
};

/** Reciters whose files can be downloaded: the EveryAyah ones */
export const isDownloadableReciter = (reciter: Pick<Reciter, 'id' | 'source'> | undefined): boolean =>
    !!reciter && reciter.source === 'everyayah' && reciter.id.startsWith('ea_');

export const DOWNLOADABLE_RECITERS = AVAILABLE_RECITERS.filter(isDownloadableReciter);

/** The downloadable reciter whose verse folder an audio URL points into, with the verse's file id */
export const parseVerseAudioUrl = (url: string): { reciterId: string; fileId: string } | null => {
    const match = url.match(/^(.*)\/(\d{6})\.mp3$/);
    if (!match) return null;
    const reciter = DOWNLOADABLE_RECITERS.find(r => r.folder === match[1]);
    return reciter ? { reciterId: reciter.id, fileId: match[2] } : null;
};

/** Where a downloaded verse file lives on the device: <audio dir>/<reciter id>/<SSSAAA>.mp3 */
export const localVersePath = (audioDir: string, reciterId: string, fileId: string): string =>
    `${audioDir}${audioDir.endsWith('/') ? '' : '/'}${reciterId}/${fileId}.mp3`;

/** A size for the UI: GB with one decimal from 1 GB, whole MB below (one decimal under 10 MB) */
export const formatAudioSize = (bytes: number, locale: string): { unit: 'mb' | 'gb'; size: string } => {
    const format = (value: number) => {
        try {
            return value.toLocaleString(locale, { maximumFractionDigits: 1 });
        } catch {
            return String(value);
        }
    };
    if (bytes >= 1e9) return { unit: 'gb', size: format(Math.round(bytes / 1e8) / 10) };
    return { unit: 'mb', size: format(toMb(bytes)) };
};

/** A size in MB for the UI (one decimal under 10 MB) */
export const toMb = (bytes: number): number => {
    const mb = bytes / 1e6;
    return mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb);
};

/** Juz numbers 1–30 and surah numbers 1–114, for the grids */
export const JUZ_NUMBERS = Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1);
export const SURAH_NUMBERS = Array.from({ length: TOTAL_SURAHS }, (_, i) => i + 1);

/** The files of the surah's verses on a mushaf page, from `fromVerse` on */
export const pageSurahFileIds = (pageNumber: number, surah: number, fromVerse: number): string[] => {
    const ids: string[] = [];
    for (const [rangeSurah, from, to] of getVerseRangesForPage(pageNumber)) {
        if (rangeSurah !== surah) continue;
        for (let verse = Math.max(from, fromVerse); verse <= to; verse++) ids.push(verseFileId(surah, verse));
    }
    return ids;
};
