import { loadSurah, onQuranDataChanged, quranData } from '@/data/quranData';
import { loadTopicTags } from '@/data/topicTags';
import {
    buildKeywordIndex,
    buildTagIndex,
    denseScores,
    DenseIndex,
    KEYWORD_MEALS,
    keywordScores,
    KeywordIndex,
    MatchLevel,
    rankTopics,
    TagIndex,
    tagScores,
} from '@/utils/topicSearch';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { areFilesCached, deleteFiles, downloadFiles, getLocalPath, getModelDir } from '@/services/verseModels';
import { QuranSpeech } from '../../modules/quran-speech';

/**
 * Plumbing for the topic search: the embedding model (multilingual-e5-small), which runs in a worker
 * under public/workers/ on the web and in the native speech module on Android, the precomputed verse
 * vectors in public/embeddings/, the keyword index built from the downloaded translations, and the
 * topic tags in data/topicTags.json.
 * The ranking itself is in utils/topicSearch.ts.
 */

const g = globalThis as any;
const isWeb = Platform.OS === 'web';

const MODEL = 'https://huggingface.co/Xenova/multilingual-e5-small/resolve/main/';
/** The web app serves the verse vectors itself; Android downloads them from it along with the model. */
const VECTORS = (isWeb ? '/embeddings/' : 'https://kuran360.com/embeddings/') + 'topics-e5-small';
const VECTOR_FILES = [`${VECTORS}.json`, `${VECTORS}.bin`];
export const TOPIC_MODEL_FILES = [
    ...['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'].map(file => MODEL + file),
    ...(isWeb ? [] : VECTOR_FILES),
];
export const TOPIC_MODEL_SIZE_MB = 136;
/** e5 was trained with these prefixes: queries are "query: ...", verses were embedded as "passage: ...". */
const QUERY_PREFIX = 'query: ';

export interface TopicHit {
    surahNumber: number;
    verseNumber: number;
    level: MatchLevel;
}

export const isTopicModelDownloaded = (): Promise<boolean> => areFilesCached(TOPIC_MODEL_FILES);
export const downloadTopicModel = (onProgress: (fraction: number) => void, signal?: AbortSignal) =>
    downloadFiles(TOPIC_MODEL_FILES, TOPIC_MODEL_SIZE_MB, onProgress, signal);

type Pending = { resolve: (vector: Float32Array) => void; reject: (error: Error) => void };

interface EmbeddingModel {
    ready: boolean;
    /** Frees the model, e.g. before its files are deleted. */
    unload(): void;
    /** Loads the model from the downloaded files; reuses it if already loaded. */
    load(): Promise<void>;
    embed(text: string): Promise<Float32Array>;
}

/** Keeps the embedding model loaded in its worker across screen visits. */
class WorkerEmbeddingModel implements EmbeddingModel {
    private worker: any = null;
    private loadPromise: Promise<void> | null = null;
    private pending = new Map<number, Pending>();
    private nextId = 0;
    ready = false;

    private failAll(error: Error) {
        this.pending.forEach(({ reject }) => reject(error));
        this.pending.clear();
    }

    unload() {
        this.worker?.terminate();
        this.worker = null;
        this.loadPromise = null;
        this.ready = false;
        this.failAll(new Error('Model unloaded'));
    }

    load(): Promise<void> {
        if (this.loadPromise !== null) return this.loadPromise;
        // Not under /topic-search/: a folder named like the page route makes the server answer the page URL with it
        const worker = new g.Worker('/workers/embedding-worker.js', { type: 'module' });
        this.worker = worker;
        this.loadPromise = new Promise<void>((resolve, reject) => {
            const fail = (error: Error) => {
                if (this.ready) this.failAll(error);
                else {
                    this.unload();
                    reject(error);
                }
            };
            worker.onerror = (event: any) => fail(new Error(event?.message || 'Worker error'));
            worker.onmessage = ({ data }: any) => {
                if (data.type === 'ready') {
                    this.ready = true;
                    resolve();
                } else if (data.type === 'result') {
                    this.pending.get(data.id)?.resolve(data.vector);
                    this.pending.delete(data.id);
                } else if (data.type === 'error') {
                    if (data.id === undefined) return fail(new Error(data.message));
                    this.pending.get(data.id)?.reject(new Error(data.message));
                    this.pending.delete(data.id);
                }
            };
            worker.postMessage({ type: 'load' });
        });
        return this.loadPromise;
    }

    async embed(text: string): Promise<Float32Array> {
        if (this.loadPromise === null) throw new Error('Model not loaded');
        await this.loadPromise;
        const id = this.nextId++;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.worker.postMessage({ type: 'embed', id, text });
        });
    }
}

/** Keeps the embedding model loaded in the native module (Android) across screen visits. */
class NativeEmbeddingModel implements EmbeddingModel {
    private loadPromise: Promise<void> | null = null;
    ready = false;

    unload() {
        this.loadPromise = null;
        this.ready = false;
        void QuranSpeech?.unloadEmbedder();
    }

    load(): Promise<void> {
        if (this.loadPromise !== null) return this.loadPromise;
        if (!QuranSpeech) return Promise.reject(new Error('Speech module missing'));
        this.loadPromise = QuranSpeech.loadEmbedder(getModelDir({ files: TOPIC_MODEL_FILES })).then(
            () => {
                this.ready = true;
            },
            error => {
                this.unload();
                throw error;
            },
        );
        return this.loadPromise;
    }

    async embed(text: string): Promise<Float32Array> {
        if (this.loadPromise === null || !QuranSpeech) throw new Error('Model not loaded');
        await this.loadPromise;
        return Float32Array.from(await QuranSpeech.embed(text));
    }
}

export const embeddingModel: EmbeddingModel = isWeb ? new WorkerEmbeddingModel() : new NativeEmbeddingModel();

const fetchOk = async (url: string): Promise<Response> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
};

let denseIndexPromise: Promise<DenseIndex> | null = null;

/** Loads the precomputed verse vectors once: 6236 int8 rows in Qur'an order. */
const getDenseIndex = (): Promise<DenseIndex> => {
    denseIndexPromise ??= (async () => {
        const [metaUrl, binUrl] = VECTOR_FILES;
        const [meta, bin] = isWeb
            ? await Promise.all([
                fetchOk(metaUrl).then(response => response.json()),
                fetchOk(binUrl).then(response => response.arrayBuffer()),
            ])
            : await Promise.all([
                new File(getLocalPath(metaUrl)).text().then(JSON.parse),
                new File(getLocalPath(binUrl)).bytes().then(bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
            ]);
        if (bin.byteLength !== meta.count * meta.dim) throw new Error('Topic index is incomplete');
        return { vectors: new Int8Array(bin), dim: meta.dim, count: meta.count, scale: meta.scale };
    })().catch(error => {
        denseIndexPromise = null;
        throw error;
    });
    return denseIndexPromise;
};

interface VerseTable {
    keywords: KeywordIndex;
    tags: TagIndex;
    /** Verse row (Qur'an order, as in the vectors) → surah and verse number. */
    verses: { surahNumber: number; verseNumber: number }[];
}

let tablePromise: Promise<VerseTable> | null = null;
onQuranDataChanged(() => { tablePromise = null; });

/** Builds the keyword and tag indexes over every verse once; later calls reuse it. */
const getVerseTable = (): Promise<VerseTable> => {
    tablePromise ??= (async () => {
        const topicTags = await loadTopicTags();
        const docs: string[] = [];
        const tagDocs: string[] = [];
        const verses: VerseTable['verses'] = [];
        for (const { number } of [...quranData.surahs].sort((a, b) => a.number - b.number)) {
            const surah = await loadSurah(number);
            surah?.verses.forEach(verse => {
                const texts = KEYWORD_MEALS.map(meal => verse.allTranslations?.[meal]).filter(Boolean);
                docs.push(texts.length ? texts.join(' ') : verse.translation);
                tagDocs.push(topicTags[number]?.[verse.number - 1] ?? '');
                verses.push({ surahNumber: number, verseNumber: verse.number });
            });
        }
        return { keywords: buildKeywordIndex(docs), tags: buildTagIndex(tagDocs), verses };
    })().catch(error => {
        tablePromise = null;
        throw error;
    });
    return tablePromise;
};

/** Warms up the index and verse data so the first search is quick. */
/** Frees the loaded model and removes its files (and on Android the verse vectors downloaded with it). */
export const deleteTopicModel = async (): Promise<void> => {
    embeddingModel.unload();
    await deleteFiles(TOPIC_MODEL_FILES);
};

export const prepareTopicSearch = (): Promise<void> =>
    Promise.all([getDenseIndex(), getVerseTable()]).then(() => undefined);

/** Verses about the query's topic, best first. The model must be loaded. */
export const searchTopics = async (query: string): Promise<TopicHit[]> => {
    const [index, table, vector] = await Promise.all([
        getDenseIndex(),
        getVerseTable(),
        embeddingModel.embed(QUERY_PREFIX + query),
    ]);
    if (table.verses.length !== index.count) {
        // Verses missing for now (not downloaded, or a failed read): read again on the next search
        tablePromise = null;
        throw new Error('Verse data does not match the topic index');
    }
    const ranking = rankTopics(
        denseScores(index, vector),
        keywordScores(table.keywords, query),
        tagScores(table.tags, query),
    );
    return ranking.map(({ verse, level }) => ({ ...table.verses[verse], level }));
};
