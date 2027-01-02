import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { QuranSpeech } from '../../modules/quran-speech';

/**
 * Catalog of speech models the verse finder can use, and management of their files.
 * On the web, files are stored in the browser's Cache Storage under their own URLs, where the workers read them
 * (the topic model's Transformers.js looks for them in 'transformers-cache'). On phones they are saved in the app's
 * documents folder (see getLocalPath), where the native module loads them from.
 */

export type VerseModelId = 'fastconformer' | 'quranlab';

export interface VerseModel {
    id: VerseModelId;
    files: string[];
    sizeMb: number;
    /** It writes down sounds instead of Arabic text (src/utils/phonemeAligner.ts); its worker also follows live. */
    hearsSounds?: boolean;
    /** Offered to testers only, see offeredModels; take this off to open the model to everyone. */
    inTesting?: boolean;
}

const CACHE_NAME = 'transformers-cache';
const SELECTED_KEY = 'verseFinder.selectedModel';

const FASTCONFORMER = 'https://huggingface.co/voidwaveDev/fastconformer-quran/resolve/main/';
// Quran-Lab zipformer_p v3.1 (NPL-1.2: free and without ads only); the original repository asks for a login
const QURANLAB = 'https://huggingface.co/Ahmedhodzic/zipformer_p-arabic-v3-web/resolve/main/';
const isWeb = Platform.OS === 'web';

/** How every verse, and every word of every surah, sounds (scripts/build_verse_sounds.py). */
export const VERSE_SOUNDS_PATH = '/phonemes/verses.json';
export const SURAH_SOUNDS_PATH = '/phonemes/surahs.json';
export const SITE = 'https://kuran360.com';

/** The models that can run here: FastConformer everywhere, the small one in browsers and in the Android builds that have it */
export const VERSE_MODELS: VerseModel[] = [
    {
        id: 'fastconformer',
        files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'tokens.txt'].map(file => FASTCONFORMER + file),
        sizeMb: 137,
    },
    ...(isWeb || QuranSpeech?.loadSoundModel ? [{
        id: 'quranlab' as const,
        files: [
            ...['zipformer_p_arabic_v3.1.int8.onnx', 'tokens.txt'].map(file => QURANLAB + file),
            // Phones keep these with the model, so it works offline
            ...(isWeb ? [] : [SITE + VERSE_SOUNDS_PATH, SITE + SURAH_SOUNDS_PATH]),
        ],
        sizeMb: isWeb ? 73 : 78,
        hearsSounds: true,
        inTesting: !isWeb,
    }] : []),
];

/** The models a user may pick. One already on the device stays listed, so it can be changed or deleted after the role is gone. */
export const offeredModels = (isTester: boolean, downloaded: ReadonlySet<VerseModelId>): VerseModel[] =>
    VERSE_MODELS.filter(model => !model.inTesting || isTester || downloaded.has(model.id));

/** The model used unless another one is picked in the verse finder */
export const DEFAULT_MODEL_ID: VerseModelId = 'fastconformer';

export const getVerseModel = (id: VerseModelId): VerseModel =>
    VERSE_MODELS.find(model => model.id === id) ?? VERSE_MODELS[0];

const g = globalThis as any;
const openCache = () => g.caches.open(CACHE_NAME);

const MODELS_DIR = `${FileSystem.documentDirectory}speech-models/`;

/** Where a model file is saved on Android: speech-models/<repo>/<file>, or speech-models/<host>/<path> off Hugging Face. */
export const getLocalPath = (url: string) =>
    MODELS_DIR + url.replace(/^https:\/\/(huggingface\.co\/)?/, '').replace('/resolve/main/', '/');

/** The folder holding a model's files on Android, as a plain path for the native module. */
export const getModelDir = (model: Pick<VerseModel, 'files'>): string => {
    const path = getLocalPath(model.files[0]);
    return decodeURI(path.slice(0, path.lastIndexOf('/'))).replace(/^file:\/\//, '');
};

/** Reads one of the files of how verses sound: from the site on the web, from what came with the model on phones. */
export const readSounds = async <T>(path: string): Promise<T> => {
    if (!isWeb) return JSON.parse(await FileSystem.readAsStringAsync(getLocalPath(SITE + path)));
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
};

const isFileSaved = async (url: string) => (await FileSystem.getInfoAsync(getLocalPath(url))).exists;

/** Whether every file is in the model cache. */
export const areFilesCached = async (files: string[]): Promise<boolean> => {
    if (!isWeb) return (await Promise.all(files.map(isFileSaved))).every(Boolean);
    if (!g.caches) return false;
    try {
        const cache = await openCache();
        const hits = await Promise.all(files.map(url => cache.match(url)));
        return hits.every(Boolean);
    } catch {
        // Storage refused, as in some private windows
        return false;
    }
};

/** Which models have every file in the cache. */
export const getDownloadedModels = async (): Promise<Set<VerseModelId>> => {
    const downloaded = new Set<VerseModelId>();
    for (const model of VERSE_MODELS) {
        if (await areFilesCached(model.files)) downloaded.add(model.id);
    }
    return downloaded;
};

/** Saves the files missing from the app's documents folder (Android). */
const downloadFilesToDisk = async (
    files: string[],
    expected: number,
    onProgress: (fraction: number) => void,
    signal?: AbortSignal,
): Promise<void> => {
    let received = 0;
    for (const url of files) {
        if (await isFileSaved(url)) continue;
        const target = getLocalPath(url);
        await FileSystem.makeDirectoryAsync(target.slice(0, target.lastIndexOf('/')), { intermediates: true });
        // Download next to the target and move it once complete, so a cancelled download never counts as saved
        const partial = `${target}.part`;
        let fileBytes = 0;
        const task = FileSystem.createDownloadResumable(url, partial, {}, ({ totalBytesWritten }) => {
            fileBytes = totalBytesWritten;
            onProgress(Math.min(0.99, (received + fileBytes) / expected));
        });
        const abort = () => task.cancelAsync();
        signal?.addEventListener('abort', abort);
        try {
            const result = await task.downloadAsync();
            if (signal?.aborted) throw new Error('Aborted');
            if (!result || result.status !== 200) throw new Error(`HTTP ${result?.status}`);
            await FileSystem.moveAsync({ from: partial, to: target });
        } catch (error) {
            await FileSystem.deleteAsync(partial, { idempotent: true });
            throw error;
        } finally {
            signal?.removeEventListener('abort', abort);
        }
        received += fileBytes;
    }
};

/** Downloads the files missing from the cache, reporting overall progress 0–1 against the expected size. */
export const downloadFiles = async (
    files: string[],
    sizeMb: number,
    onProgress: (fraction: number) => void,
    signal?: AbortSignal,
): Promise<void> => {
    const expected = sizeMb * 1e6;
    if (!isWeb) {
        await downloadFilesToDisk(files, expected, onProgress, signal);
        onProgress(1);
        return;
    }
    const cache = await openCache();
    const missing: string[] = [];
    for (const url of files) if (!(await cache.match(url))) missing.push(url);

    let received = 0;
    for (const url of missing) {
        const response = await fetch(url, { signal });
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            received += value.length;
            onProgress(Math.min(0.99, received / expected));
        }
        const headers = new Headers(response.headers);
        await cache.put(url, new Response(new Blob(chunks as BlobPart[]), { headers }));
    }
    onProgress(1);
};

export const downloadModel = (
    model: VerseModel,
    onProgress: (fraction: number) => void,
    signal?: AbortSignal,
): Promise<void> => downloadFiles(model.files, model.sizeMb, onProgress, signal);

/** Removes a model's files. */
export const deleteModel = (model: VerseModel): Promise<void> => deleteFiles(model.files);

/** Removes files from the model cache (the documents folder on Android). */
export const deleteFiles = async (files: string[]): Promise<void> => {
    if (!isWeb) {
        await Promise.all(files.map(url => FileSystem.deleteAsync(getLocalPath(url), { idempotent: true })));
        return;
    }
    const cache = await openCache();
    await Promise.all(files.map(url => cache.delete(url)));
};

/** Frees the space of the Whisper models (up to 340 MB) that browsers may still hold from when they were offered. */
export const deleteWhisperFiles = async (): Promise<void> => {
    if (!isWeb || !g.caches) return;
    try {
        if (!(await g.caches.has(CACHE_NAME))) return;
        const cache = await openCache();
        const old = (await cache.keys()).filter((request: Request) => request.url.includes('/whisper-base-ar-quran-ONNX/'));
        await Promise.all(old.map((request: Request) => cache.delete(request)));
    } catch {
        // Storage refused, as in some private windows
    }
};

export const getSelectedModelId = async (): Promise<VerseModelId | null> => {
    try {
        const id = await AsyncStorage.getItem(SELECTED_KEY);
        return VERSE_MODELS.some(model => model.id === id) ? (id as VerseModelId) : null;
    } catch {
        return null;
    }
};

export const setSelectedModelId = async (id: VerseModelId): Promise<void> => {
    try {
        await AsyncStorage.setItem(SELECTED_KEY, id);
    } catch {
        // selection just won't be remembered
    }
};
