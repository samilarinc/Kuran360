import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Catalog of speech models the verse finder can use, and management of their files.
 * On the web, files are stored in the browser's Cache Storage under their Hugging Face URLs in
 * the 'transformers-cache' cache, which is where Transformers.js looks for them, so the Whisper
 * worker finds a model downloaded here without fetching it again. On Android they are saved in
 * the app's documents folder (see getLocalPath), where the native module loads them from.
 */

export type VerseModelId = 'fastconformer' | 'whisper-webgpu' | 'whisper-webgpu-fp16' | 'whisper-cpu';
export type WorkerKind = 'whisper' | 'fastconformer';
export type Engine = 'webgpu-fp32' | 'webgpu-fp16' | 'wasm';

export interface VerseModel {
    id: VerseModelId;
    worker: WorkerKind;
    engine: Engine;
    /** Device feature the model needs beyond WebAssembly. */
    requires?: 'webgpu' | 'shader-f16';
    files: string[];
    sizeMb: number;
}

const CACHE_NAME = 'transformers-cache';
const SELECTED_KEY = 'verseFinder.selectedModel';

const WHISPER = 'https://huggingface.co/YunusZJ/whisper-base-ar-quran-ONNX/resolve/main/';
const FASTCONFORMER = 'https://huggingface.co/voidwaveDev/fastconformer-quran/resolve/main/';
const WHISPER_CONFIG = [
    'config.json',
    'generation_config.json',
    'preprocessor_config.json',
    'tokenizer.json',
    'tokenizer_config.json',
].map(file => WHISPER + file);

const ALL_MODELS: VerseModel[] = [
    {
        id: 'fastconformer',
        worker: 'fastconformer',
        engine: 'wasm',
        files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'tokens.txt'].map(file => FASTCONFORMER + file),
        sizeMb: 137,
    },
    {
        id: 'whisper-webgpu',
        worker: 'whisper',
        engine: 'webgpu-fp32',
        requires: 'webgpu',
        files: [...WHISPER_CONFIG, WHISPER + 'onnx/encoder_model.onnx', WHISPER + 'onnx/decoder_model_merged_q4.onnx'],
        sizeMb: 226,
    },
    {
        id: 'whisper-webgpu-fp16',
        worker: 'whisper',
        engine: 'webgpu-fp16',
        requires: 'shader-f16',
        files: [...WHISPER_CONFIG, WHISPER + 'onnx/encoder_model_fp16.onnx', WHISPER + 'onnx/decoder_model_merged_q4.onnx'],
        sizeMb: 185,
    },
    {
        id: 'whisper-cpu',
        worker: 'whisper',
        engine: 'wasm',
        files: [...WHISPER_CONFIG, WHISPER + 'onnx/encoder_model_quantized.onnx', WHISPER + 'onnx/decoder_model_merged_quantized.onnx'],
        sizeMb: 342,
    },
];

const isWeb = Platform.OS === 'web';

/**
 * The models offered: FastConformer only, on every platform. The Whisper models (browser only, through
 * Transformers.js) are no longer offered since FastConformer is as accurate and much faster, but their worker
 * and definitions stay so they can come back by listing them here again.
 */
export const VERSE_MODELS: VerseModel[] = ALL_MODELS.filter(model => model.worker === 'fastconformer');

/** Models no longer offered that may still be downloaded from before: listed in data management only to delete them */
export const RETIRED_MODELS: VerseModel[] = isWeb ? ALL_MODELS.filter(model => !VERSE_MODELS.includes(model)) : [];

/** The model the verse finder uses unless another one is picked under its technical details */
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
    for (const model of [...VERSE_MODELS, ...RETIRED_MODELS]) {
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

/** Removes a model's files, keeping any that another downloaded model still uses. */
export const deleteModel = async (model: VerseModel): Promise<void> => {
    const downloaded = await getDownloadedModels();
    const stillUsed = new Set(
        [...VERSE_MODELS, ...RETIRED_MODELS].filter(other => other.id !== model.id && downloaded.has(other.id)).flatMap(other => other.files),
    );
    await deleteFiles(model.files.filter(url => !stillUsed.has(url)));
};

/** Removes files from the model cache (the documents folder on Android). */
export const deleteFiles = async (files: string[]): Promise<void> => {
    if (!isWeb) {
        await Promise.all(files.map(url => FileSystem.deleteAsync(getLocalPath(url), { idempotent: true })));
        return;
    }
    const cache = await openCache();
    await Promise.all(files.map(url => cache.delete(url)));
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
