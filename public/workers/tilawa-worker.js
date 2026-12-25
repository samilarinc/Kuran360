// Follows a recitation word by word with Tilawa (@tilawa/core, MIT) on the CPU. The model files are downloaded from
// tilawa.dev on first use and kept in the 'tilawa-models-v3' browser cache.
import { cacheStorage, createTilawa } from './tilawa-engine.js?v=2.5.1-2';

const ORT_WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';
const CACHE = 'tilawa-models-v3';
/** The key the library keeps the reference under. */
const REFERENCE_URL = 'https://tilawa.models/reference/ref-v3.json';

/** Single wrong vowels and letters too; tajweed and shadda aren't judged, as good reciters get warnings there. */
const POLICY = { pronunciation: { classes: ['short_vowel', 'wrong_word'] } };

let tilawaPromise = null;
let session = null;
let wordsPromise = null;

const load = () => {
  // The models of the first trial
  caches.delete('tilawa-models-v6').catch(() => {});
  tilawaPromise ??= createTilawa({
    tier: 'full',
    storage: cacheStorage(CACHE),
    // The library reports usage to its authors unless told not to
    telemetry: false,
    wasmPaths: ORT_WASM,
    onProgress: ({ stage, fraction }) => {
      if (stage === 'model') self.postMessage({ type: 'progress', fraction });
    },
  }).catch(error => {
    tilawaPromise = null;
    throw error;
  });
  return tilawaPromise;
};

/** The reference's own words of every verse: the engine's word numbers count these, not the app's words. */
const loadWords = () => {
  wordsPromise ??= (async () => {
    const response = await caches.match(REFERENCE_URL, { cacheName: CACHE })
      ?? await fetch('https://tilawa.dev/v3/reference/ref-v3.json');
    const { ayahs } = await response.json();
    return new Map(ayahs.map(({ s, a, w }) => [`${s}:${a}`, w]));
  })().catch(error => {
    wordsPromise = null;
    throw error;
  });
  return wordsPromise;
};

const handlers = {
  load: async () => {
    await load();
    self.postMessage({ type: 'ready' });
  },
  start: async ({ id, surah, fromVerse, toVerse }) => {
    session?.dispose();
    session = null;
    const [tilawa, words] = [await load(), await loadWords()];
    const verses = {};
    for (let verse = fromVerse; verse <= toVerse; verse++) verses[verse] = words.get(`${surah}:${verse}`) ?? [];
    self.postMessage({ type: 'started', id, verses });
    session = tilawa.startMemorization({ surah, fromAyah: fromVerse, toAyah: toVerse }, POLICY);
    session.subscribe(event => {
      if (event.type !== 'capabilities') self.postMessage({ type: 'event', id, event });
    });
  },
  audio: async ({ samples, sampleRate }) => {
    await session?.pushAudio(samples, sampleRate);
  },
  end: async ({ id }) => {
    await session?.end();
    session?.dispose();
    session = null;
    self.postMessage({ type: 'ended', id });
  },
  cancel: async () => {
    session?.dispose();
    session = null;
  },
};

// One message at a time, in order: audio recorded while the model loads waits for the session
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue
    .then(() => handlers[data.type](data))
    .catch(error => self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) }));
};
