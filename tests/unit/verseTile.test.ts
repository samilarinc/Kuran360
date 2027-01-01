import { readFileSync } from 'fs';
import { join } from 'path';
import { toSkeleton } from '@/utils/verseMatcher';
import type { Verse } from '@/types';

const mockFiles = new Map<string, string>();
let mockModels = new Set<string>(['fastconformer']);
let mockSelected: string | null = null;
const mockRead = jest.fn(async (surah: number) => [
    { surahNumber: surah, number: 1, arabicText: 'قُلْ', translation: 'De\tki:\n ', allTranslations: { Meal: `Meal ${surah}` }, wordTranslations: [] },
]);

jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///data/',
    getInfoAsync: async (path: string) => ({ exists: mockFiles.has(path) }),
    readAsStringAsync: async (path: string) => mockFiles.get(path),
    writeAsStringAsync: async (path: string, content: string) => { mockFiles.set(path, content); },
    moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from); },
    makeDirectoryAsync: async () => { },
}));
jest.mock('@/data/quranData', () => ({
    getStoredDataVersion: async () => '3.3',
    hasAnyData: async () => true,
    getSurahsList: () => [1, 2].map(number => ({ number, name: `Sure ${number}`, verseCount: 1 })),
    readSurahVerses: (surah: number) => mockRead(surah),
}));
jest.mock('@/services/verseModels', () => ({
    DEFAULT_MODEL_ID: 'fastconformer',
    SITE: 'https://site',
    VERSE_SOUNDS_PATH: '/verses.json',
    getDownloadedModels: async () => mockModels,
    getSelectedModelId: async () => mockSelected,
    getVerseModel: (id: string) => ({ id, files: ['https://x/net.onnx'], hearsSounds: id === 'quranlab' }),
    getModelDir: (model: { id: string }) => `/data/${model.id}`,
    getLocalPath: (url: string) => url.replace('https://', 'file:///data/'),
}));
jest.mock('../../modules/quran-speech', () => ({ QuranSpeech: { hasVerseTile: true } }));

const { syncVerseTile, toTileLine } = require('@/services/verseTile') as typeof import('@/services/verseTile');
const t = ((key: string, options?: { count?: string; defaultValue?: string }) => options?.defaultValue ?? `${key}${options?.count ?? ''}`) as any;
const config = () => JSON.parse(mockFiles.get('file:///data/verse-tile/config.json')!);

beforeEach(() => {
    mockFiles.clear();
    mockRead.mockClear();
    mockModels = new Set(['fastconformer']);
    mockSelected = null;
});

it('leaves nothing until a model is on the device', async () => {
    mockModels = new Set();
    await syncVerseTile('Meal', t);
    expect(mockFiles.size).toBe(0);
});

it('writes one line a verse, falling back to the default translation', async () => {
    await syncVerseTile('Başka', t);
    expect(mockFiles.get('file:///data/verse-tile/verses.tsv')).toBe('1\t1\tقُلْ\tDe ki:\n2\t1\tقُلْ\tDe ki:\n');
    expect(config().surahs).toEqual(['Sure 1', 'Sure 2']);
    expect(config().texts.others).toBe('verseFinder.tile.others{{count}}');
});

it('writes the verses again only for another translation', async () => {
    await syncVerseTile('Meal', t);
    await syncVerseTile('Meal', t);
    mockModels.add('quranlab');
    mockSelected = 'quranlab';
    await syncVerseTile('Meal', t);
    expect(mockRead).toHaveBeenCalledTimes(2);
    expect(config().model).toEqual({ dir: '/data/quranlab', network: 'net.onnx', sounds: '/data/site/verses.json' });
    await syncVerseTile('Başka', t);
    expect(mockRead).toHaveBeenCalledTimes(4);
});

it('keeps every letter of every verse when its words are spaced, as the tile searches in that text', () => {
    const all: Record<string, any> = JSON.parse(readFileSync(join(__dirname, '../../public/allVerses.json'), 'utf8'));
    const changed = Object.values(all).filter(raw => {
        const verse = {
            surahNumber: raw.surah_number, number: raw.verse_number, arabicText: raw.arabic_text, translation: 'x',
            wordTranslations: raw.word_translations.map((word: any) => ({ arabic: word.arabic, translation: '' })),
        } as unknown as Verse;
        return toSkeleton(toTileLine(verse, '').split('\t')[2]) !== toSkeleton(raw.arabic_text);
    });
    expect(changed).toHaveLength(0);
});
