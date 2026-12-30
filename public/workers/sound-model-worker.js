// Runs the small speech model (sound-model-core.js) with onnxruntime-web, for whole recordings and for live following.
// Its files come from the 'transformers-cache' browser cache, which the model manager fills.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs';
import { Resampler } from './resampler.js';
import { parseSoundTokens, SoundStream, soundsToText } from './sound-model-core.js?v=1';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';
ort.env.wasm.numThreads = 1;

let loading = null;
let session = null;

const getFile = async url => {
  const cached = await (await caches.open('transformers-cache')).match(url);
  if (cached) return cached;
  throw new Error('Model not downloaded');
};

/** `files` may be left out once the model is loading. */
const load = files => {
  loading ??= (async () => {
    const [bytes, tokens] = await Promise.all([
      getFile(files[0]).then(r => r.arrayBuffer()),
      getFile(files[1]).then(r => r.text()),
    ]);
    const model = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });
    return { model, tokens: parseSoundTokens(tokens) };
  })().catch(error => {
    loading = null;
    throw error;
  });
  return loading;
};

const openStream = async (files, onSounds) => {
  const { model, tokens } = await load(files);
  return new SoundStream(ort, model, tokens, onSounds);
};

const handlers = {
  load: async ({ files }) => {
    await load(files);
    self.postMessage({ type: 'ready' });
  },
  transcribe: async ({ audio }) => {
    const started = performance.now();
    const sounds = [];
    const stream = await openStream(null, heard => sounds.push(...heard));
    await stream.push(audio);
    await stream.end();
    self.postMessage({ type: 'result', text: soundsToText(sounds), sounds, ms: Math.round(performance.now() - started) });
  },
  start: async ({ id, files }) => {
    session = { stream: await openStream(files, sounds => self.postMessage({ type: 'sounds', id, sounds })), resampler: null };
  },
  audio: async ({ samples, sampleRate }) => {
    if (!session) return;
    session.resampler ??= new Resampler(sampleRate);
    await session.stream.push(session.resampler.push(samples));
  },
  end: async ({ id }) => {
    await session?.stream.end();
    session = null;
    self.postMessage({ type: 'ended', id });
  },
  cancel: async () => {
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
