import { MemoryIndexedDb } from './stubs/indexedDb';

interface Row {
    surah_number: number;
    verse_number: number;
    arabic_text: string;
    transliteration?: string;
    translations?: Record<string, string>;
    word_translations?: { arabic: string; turkish: string; root?: string }[];
}

const DIYANET = 'Diyanet İşleri Meali (Yeni)';
const ELMALILI = 'Elmalılı Hamdi Yazır Meali';
const TOTAL = 6236;

let mockOS = 'web';
let mockPacksListener: () => void = () => { };
/** The phone's database */
const mockRows = new Map<string, Row>();
const mockMeta = new Map<string, string>();
let mockSaveError: Error | null = null;
const mockGetSurahVerses = jest.fn(async (surah: number) =>
    [...mockRows.values()].filter(row => row.surah_number === surah).sort((a, b) => a.verse_number - b.verse_number));
const mockRemoveItem = jest.fn(async (_key: string) => { });

jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/utils/logger', () => ({ __esModule: true, default: { debug: () => { }, warn: () => { }, error: () => { } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ removeItem: (key: string) => mockRemoveItem(key) }));
jest.mock('@/services/translationPacks', () => ({
    loadInstalledPacks: async () => { },
    onPacksChanged: (listener: () => void) => { mockPacksListener = listener; },
    withPackTranslations: (_surah: number, _verse: number, translations?: Record<string, string>) => ({ ...translations, Pack: 'paket' }),
}));
jest.mock('@/services/sqliteService', () => ({
    sqliteHelper: {
        getMeta: async (key: string) => mockMeta.get(key) || null,
        setMeta: async (key: string, value: string) => { mockMeta.set(key, value); },
        hasData: async () => mockRows.size >= 6236,
        getVerse: async (surah: number, verse: number) => mockRows.get(`${surah}_${verse}`) ?? null,
        getSurahVerses: (surah: number) => mockGetSurahVerses(surah),
        setVersesBatch: async (rows: Row[]) => {
            if (mockSaveError) throw mockSaveError;
            rows.forEach(row => mockRows.set(`${row.surah_number}_${row.verse_number}`, row));
        },
    },
}));

const g = globalThis as any;
let idb: MemoryIndexedDb;
let fetchMock: jest.SpyInstance;

const load = () => require('@/data/quranData') as typeof import('@/data/quranData');
/** Every verse of the Quran, with the given text */
const allRows = (text = 'metin'): Row[] => load().getSurahsList().flatMap(surah =>
    Array.from({ length: surah.verseCount }, (_, i) => ({
        surah_number: surah.number, verse_number: i + 1, arabic_text: text, transliteration: '', translations: { [DIYANET]: `${surah.number}:${i + 1}` }, word_translations: [],
    })));
const serve = (rows: Row[], init?: ResponseInit) => fetchMock.mockImplementation(async () => new Response(JSON.stringify(rows), init));
/** The small files phones download */
const serveParts = (rows: Row[]) => fetchMock.mockImplementation(async (url: string) => {
    const size = Math.ceil(rows.length / load().VERSE_PARTS);
    const part = Number(/verses\/[\d.]+\/(\d+)\.json$/.exec(url)?.[1]);
    return new Response(JSON.stringify(rows.slice(part * size, (part + 1) * size)));
});
const phoneRow = (row: Row) => mockRows.set(`${row.surah_number}_${row.verse_number}`, row);

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'web';
    mockRows.clear();
    mockMeta.clear();
    mockSaveError = null;
    idb = new MemoryIndexedDb();
    g.indexedDB = idb;
    g.IDBKeyRange = idb.keyRange;
    fetchMock = jest.spyOn(globalThis, 'fetch');
    // Failures are logged on purpose
    jest.spyOn(console, 'error').mockImplementation(() => { });
});
afterEach(() => {
    jest.restoreAllMocks();
    delete g.indexedDB;
    delete g.IDBKeyRange;
});

it('the surah list holds 114 surahs and 6236 verses in order', () => {
    const surahs = load().getSurahsList();
    expect(surahs.map(surah => surah.number)).toEqual(Array.from({ length: 114 }, (_, i) => i + 1));
    expect(surahs.reduce((sum, surah) => sum + surah.verseCount, 0)).toBe(TOTAL);
});

describe('downloading in the browser', () => {
    it('saves every verse, tells the listeners and does not download again', async () => {
        const data = load();
        const changed = jest.fn();
        data.onQuranDataChanged(changed);
        expect(await data.hasAnyData()).toBe(false);
        expect(await data.isDataUpdateAvailable()).toBe(false);
        serve(allRows());
        const progress = jest.fn();
        await data.loadAllVerses(progress);
        expect(progress).toHaveBeenLastCalledWith(100, 'download.success');
        expect(changed).toHaveBeenCalledTimes(1);
        expect(await data.isDataCached()).toBe(true);
        expect(await data.hasAnyData()).toBe(true);
        expect(await data.isDataUpdateAvailable()).toBe(false);
        expect(idb.deleted).toEqual(['QuranAppDB', 'QuranApp']);

        await data.loadAllVerses(progress);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(progress).toHaveBeenLastCalledWith(100, 'download.alreadyLoaded');
    });

    it.each([
        ['a known size counts up to 80 percent', {}, true],
        ['the size of a compressed answer is not trusted', { 'content-encoding': 'gzip' }, false],
    ])('%s', async (_name, headers, known) => {
        const rows = [{ surah_number: 1, verse_number: 1, arabic_text: 'metin' }];
        const size = JSON.stringify(rows).length;
        serve(rows, { headers: { 'content-length': String(size), ...headers } });
        const progress = jest.fn();
        await load().loadAllVerses(progress);
        const downloading = progress.mock.calls.filter(([, status]) => status === 'download.downloading');
        expect(downloading).toEqual([known ? [80, 'download.downloading', size, size] : [40, 'download.downloading', size]]);
    });

    it('an answer with an error keeps the old data, which goes on working', async () => {
        serve(allRows('eski'));
        await load().loadAllVerses();
        await load().clearCachedData();
        jest.resetModules();

        const data = load();
        fetchMock.mockImplementation(async () => new Response('', { status: 503 }));
        const progress = jest.fn();
        await expect(data.loadAllVerses(progress)).rejects.toThrow('503');
        expect(progress).toHaveBeenLastCalledWith(0, 'download.error');
        expect((await data.loadVerse(1, 1))?.arabicText).toBe('eski');
        expect(await data.isDataUpdateAvailable()).toBe(true);
    });

    it('a full disk is an error, and the half saved data does not count as downloaded', async () => {
        idb.writesLeft = 250;
        serve(allRows());
        const data = load();
        await expect(data.loadAllVerses()).rejects.toThrow('QuotaExceededError');
        expect(await data.hasAnyData()).toBe(false);
        expect(await data.isDataCached()).toBe(false);
    });

    it('moves the data of an old version over without a download', async () => {
        const data = load();
        await data.getStoredDataVersion();
        const legacy = idb.databases.get('Kuran360DB')!.get('cache')!;
        legacy.set('quran_verses_data', { key: 'quran_verses_data', value: JSON.stringify(allRows('eski')) });
        await data.loadAllVerses();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(await data.isDataCached()).toBe(true);
        expect(legacy.size).toBe(0);
        expect((await data.loadVerse(114, 6))?.arabicText).toBe('eski');
    });

    it('a browser without a database reads as not downloaded', async () => {
        delete g.indexedDB;
        const data = load();
        expect(await data.hasAnyData()).toBe(false);
        expect(await data.isDataCached()).toBe(false);
        expect(await data.loadVerse(1, 1)).toBeNull();
        expect((await data.loadSurah(1))?.verses).toEqual([]);
    });
});

describe('downloading on the phone', () => {
    beforeEach(() => { mockOS = 'android'; });

    it('saves once, clearing what old versions kept', async () => {
        const data = load();
        serveParts(allRows());
        await data.loadAllVerses();
        expect(await data.isDataCached()).toBe(true);
        expect(await data.getStoredDataVersion()).toBe(data.CURRENT_VERSION);
        expect(mockRemoveItem).toHaveBeenCalledWith('quran_verses_data');
        await data.loadAllVerses();
        expect(fetchMock).toHaveBeenCalledTimes(data.VERSE_PARTS);
    });

    it('offers an update for data of an older version', async () => {
        const data = load();
        serveParts(allRows());
        await data.loadAllVerses();
        mockMeta.set('data_version', '1.0');
        expect(await data.isDataCached()).toBe(false);
        expect(await data.isDataUpdateAvailable()).toBe(true);
        await data.loadAllVerses();
        expect(await data.isDataUpdateAvailable()).toBe(false);
    });

    it('is not marked as downloaded when saving or the server fails', async () => {
        const data = load();
        serveParts(allRows());
        mockSaveError = new Error('disk full');
        await expect(data.loadAllVerses()).rejects.toThrow('disk full');
        expect(await data.getStoredDataVersion()).toBeNull();
        fetchMock.mockImplementation(async () => new Response('', { status: 404 }));
        await expect(data.loadAllVerses()).rejects.toThrow('404');
        mockSaveError = null;
        serveParts(allRows().slice(0, 6000));
        await expect(data.loadAllVerses()).rejects.toThrow('missing');
        expect(await data.getStoredDataVersion()).toBeNull();
    });
});

describe('reading surahs and verses', () => {
    const kevser = (verse: number, text = `ayet ${verse}`): Row => ({ surah_number: 108, verse_number: verse, arabic_text: text, translations: {} });

    it('reads a surah from the browser in verse order', async () => {
        serve([kevser(3), kevser(1), kevser(2)]);
        const data = load();
        await data.loadAllVerses();
        const surah = await data.loadSurah(108);
        expect(surah).toMatchObject({ name: 'Kevser', verseCount: 3 });
        expect(surah!.verses.map(verse => verse.id)).toEqual(['108001', '108002', '108003']);
    });

    it('keeps a whole surah in memory until the data or the packs change', async () => {
        mockOS = 'android';
        [1, 2, 3].forEach(verse => phoneRow(kevser(verse)));
        const data = load();
        await data.loadSurah(108);
        await data.loadSurah(108);
        expect(mockGetSurahVerses).toHaveBeenCalledTimes(1);
        mockPacksListener();
        await data.loadSurah(108);
        expect(mockGetSurahVerses).toHaveBeenCalledTimes(2);
        serveParts(allRows('yeni'));
        await data.loadAllVerses();
        expect((await data.loadSurah(108))!.verses[0].arabicText).toBe('yeni');
    });

    it('does not keep a surah that is not downloaded yet', async () => {
        mockOS = 'android';
        phoneRow(kevser(1));
        const data = load();
        expect((await data.loadSurah(108))!.verses).toHaveLength(1);
        phoneRow(kevser(2));
        phoneRow(kevser(3));
        expect((await data.loadSurah(108))!.verses).toHaveLength(3);
        expect(await data.loadSurah(115)).toBeNull();
    });

    it.each([
        ['Diyanet first', { Other: 'c', [ELMALILI]: 'b', [DIYANET]: 'a' }, 'a'],
        ['then Elmalılı', { Other: 'c', [ELMALILI]: 'b' }, 'b'],
        ['then whichever there is', { Other: 'c' }, 'c'],
        ['none', undefined, 'Translation not available'],
    ])('the translation shown: %s', async (_name, translations, shown) => {
        mockOS = 'android';
        phoneRow({ ...kevser(1), translations: translations as Record<string, string> | undefined });
        expect((await load().loadVerse(108, 1))!.translation).toBe(shown);
    });

    it('gives a verse its words, roots and pack translations', async () => {
        mockOS = 'android';
        phoneRow({ ...kevser(1), word_translations: [{ arabic: 'kelime', turkish: 'anlam', root: 'kök' }] });
        const data = load();
        expect(await data.loadVerse(108, 1)).toMatchObject({
            id: '108001', number: 1, surahNumber: 108, transliteration: '',
            wordTranslations: [{ arabic: 'kelime', translation: 'anlam', root: 'kök' }],
            allTranslations: { Pack: 'paket' },
        });
        expect(await data.loadVerse(108, 2)).toBeNull();
    });

    it('a random verse comes from the picked surah, or null without data', async () => {
        mockOS = 'android';
        const data = load();
        const random = jest.spyOn(Math, 'random').mockReturnValue(107.5 / 114);
        expect(await data.getRandomVerse()).toBeNull();
        [1, 2, 3].forEach(verse => phoneRow(kevser(verse)));
        random.mockReturnValueOnce(107.5 / 114).mockReturnValueOnce(0.99);
        expect(await data.getRandomVerse()).toMatchObject({ surah: { number: 108 }, verse: { number: 3 }, verseIndex: 2 });
    });
});
