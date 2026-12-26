type Params = (string | number)[];
type Row = Record<string, unknown>;

export { };

const mockVerses = new Map<string, Row>();
const mockMeta = new Map<string, string>();
let mockOpenError: Error | null = null;
/** Verse inserts that still succeed before the disk is "full" */
let mockWritesLeft = Infinity;
const mockClose = jest.fn(async () => { });

/** An in-memory stand-in for the few statements the service runs; transactions roll back like SQLite's */
const mockDb = {
    execAsync: async (sql: string) => {
        if (sql === 'DELETE FROM verses') mockVerses.clear();
        if (sql === 'DELETE FROM metadata') mockMeta.clear();
    },
    runAsync: async (sql: string, params: Params) => {
        if (sql.includes('INTO metadata')) {
            mockMeta.set(String(params[0]), String(params[1]));
            return;
        }
        if (mockWritesLeft-- <= 0) throw new Error('disk full');
        const columns = ['surah_number', 'verse_number', 'url', 'arabic_text', 'transliteration', 'word_translations', 'translations'];
        mockVerses.set(`${params[0]}:${params[1]}`, Object.fromEntries(columns.map((column, i) => [column, params[i]])));
    },
    getFirstAsync: async (sql: string, params: Params = []) => {
        if (sql.includes('COUNT(*)')) return { count: mockVerses.size };
        if (sql.includes('FROM metadata')) {
            const value = mockMeta.get(String(params[0]));
            return value === undefined ? null : { value };
        }
        return mockVerses.get(`${params[0]}:${params[1]}`) ?? null;
    },
    getAllAsync: async (_sql: string, params: Params) => [...mockVerses.values()]
        .filter(row => row.surah_number === params[0])
        .sort((a, b) => (a.verse_number as number) - (b.verse_number as number)),
    withTransactionAsync: async (task: () => Promise<void>) => {
        const before = new Map(mockVerses);
        try {
            await task();
        } catch (error) {
            mockVerses.clear();
            before.forEach((row, key) => mockVerses.set(key, row));
            throw error;
        }
    },
    closeAsync: () => mockClose(),
};
const mockOpen = jest.fn(async (_name: string) => {
    if (mockOpenError) throw mockOpenError;
    return mockDb;
});

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: (name: string) => mockOpen(name) }));
jest.mock('@/utils/logger', () => ({ __esModule: true, default: { debug: () => { }, warn: () => { }, error: () => { } } }));

const load = () => (require('@/services/sqliteService') as typeof import('@/services/sqliteService')).sqliteHelper;
const verse = (surah: number, number: number, text = 'metin') => ({
    surah_number: surah, verse_number: number, url: 'u', arabic_text: text, transliteration: 't',
    word_translations: [{ arabic: 'kelime', turkish: 'anlam' }], translations: { meal: `${surah}:${number}` },
});
const many = (count: number) => Array.from({ length: count }, (_, i) => verse(2, i + 1));

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockVerses.clear();
    mockMeta.clear();
    mockOpenError = null;
    mockWritesLeft = Infinity;
});

it('opens the database once, however many ask at the same time', async () => {
    const db = load();
    await Promise.all([db.getVerseCount(), db.getMeta('a'), db.initDB()]);
    expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('gives a stored verse back with its words and translations', async () => {
    const db = load();
    await db.setVerse(verse(1, 1));
    expect(await db.getVerse(1, 1)).toEqual(verse(1, 1));
    expect(await db.getVerse(1, 2)).toBeNull();
});

it('a verse saved without words or translations reads back empty', async () => {
    const db = load();
    await db.setVerse({ ...verse(1, 1), word_translations: undefined as any, translations: undefined as any });
    expect(await db.getVerse(1, 1)).toMatchObject({ word_translations: [], translations: {} });
});

it('lists only the asked surah, in verse order', async () => {
    const db = load();
    for (const [surah, number] of [[2, 2], [3, 1], [2, 1]]) await db.setVerse(verse(surah, number));
    expect(await db.getSurahVerses(2)).toEqual([verse(2, 1), verse(2, 2)]);
});

it('saving a verse again replaces it', async () => {
    const db = load();
    await db.setVerse(verse(1, 1, 'eski'));
    await db.setVerse(verse(1, 1, 'yeni'));
    expect(await db.getVerseCount()).toBe(1);
    expect((await db.getVerse(1, 1))?.arabic_text).toBe('yeni');
});

it('saves a long list in steps and reports how far it is', async () => {
    const db = load();
    const progress = jest.fn();
    await db.setVersesBatch(many(250), progress);
    expect(progress.mock.calls.map(([value]) => value)).toEqual([40, 80, 100]);
    expect(await db.getVerseCount()).toBe(250);
});

it('a failed save is an error and keeps only the finished steps', async () => {
    mockWritesLeft = 150;
    const db = load();
    await expect(db.setVersesBatch(many(250))).rejects.toThrow('disk full');
    expect(await db.getVerseCount()).toBe(100);
    await expect(db.setVerse(verse(1, 1))).rejects.toThrow('disk full');
});

it.each([[6235, false], [6236, true]])('with %i verses the data counts as complete: %s', async (count, complete) => {
    const db = load();
    await db.setVersesBatch(many(count));
    expect(await db.hasData()).toBe(complete);
});

it('keeps metadata values', async () => {
    const db = load();
    expect(await db.getMeta('data_version')).toBeNull();
    await db.setMeta('data_version', '2.0');
    expect(await db.getMeta('data_version')).toBe('2.0');
});

it('clearing removes verses and metadata', async () => {
    const db = load();
    await db.setVerse(verse(1, 1));
    await db.setMeta('data_version', '2.0');
    await db.clearAll();
    expect(await db.getVerseCount()).toBe(0);
    expect(await db.getMeta('data_version')).toBeNull();
});

it('a database that will not open reads as empty, fails writes and is tried again', async () => {
    mockOpenError = new Error('locked');
    const db = load();
    expect(await db.getVerse(1, 1)).toBeNull();
    expect(await db.getSurahVerses(1)).toEqual([]);
    expect(await db.getMeta('a')).toBeNull();
    expect(await db.getVerseCount()).toBe(0);
    expect(await db.hasData()).toBe(false);
    await expect(db.setVerse(verse(1, 1))).rejects.toThrow('locked');
    await expect(db.setVersesBatch([verse(1, 1)])).rejects.toThrow('locked');
    await expect(db.setMeta('a', 'b')).rejects.toThrow('locked');
    await expect(db.clearAll()).rejects.toThrow('locked');

    mockOpenError = null;
    await db.setVerse(verse(1, 1));
    expect(await db.getVerseCount()).toBe(1);
});

it('opens again after being closed', async () => {
    const db = load();
    await db.close();
    expect(mockClose).not.toHaveBeenCalled();
    await db.initDB();
    await db.close();
    expect(mockClose).toHaveBeenCalledTimes(1);
    await db.getVerseCount();
    expect(mockOpen).toHaveBeenCalledTimes(2);
});
