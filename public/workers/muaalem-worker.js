// Writes down the sounds of a recitation as they are heard, with Quran Muaalem (obadx, QML 1.0) on LiteRT (Apache-2.0).
// Laying them over the verses is the app's job (src/utils/phonemeAligner.ts). A classic worker: LiteRT loads its runtime
// with importScripts. The model is downloaded on first use and kept in the 'muaalem-v1' browser cache.
const LITERT = 'https://cdn.jsdelivr.net/npm/@litertjs/core@2.6.0/';
const MODEL = 'https://huggingface.co/obadx/muaalem-fastconformer-base-v1/resolve/72a26d0765c70f8359b83972d034fbd11022acc8/';
const PROCESSOR_FILE = 'fastconformer_streaming_processor_f32.tflite';
const MODEL_FILE = 'fastconformer_streaming_int8.tflite';
const CACHE = 'muaalem-v1';
const MODEL_BYTES = 120192384;

// The model's fixed windows, see LITERT_STREAMING.md in its repository
const SAMPLE_RATE = 16000;
const AUDIO_WINDOW = 8680;
const AUDIO_STEP = 8320;
const FRONT_PAD = 120;
const MELS = 80;
const MEL_WINDOW = 57;
const MEL_STEP = 52;
/** Silence before the first window's 49 frames. */
const WARMUP_FRAMES = 8;
const SOUND_COUNT = 44;
/** 0 is the blank, 1 the end sign. */
const FIRST_SOUND = 2;
const CACHE_SHAPES = [[17, 1, 78, 512], [17, 1, 512, 8]];

const isShape = (tensor, shape) => shape.length === tensor.length && shape.every((size, i) => size === tensor[i]);

const download = async (file, onProgress) => {
  const url = MODEL + file;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url);
  if (cached) return new Uint8Array(await cached.arrayBuffer());
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const parts = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    onProgress?.(size);
  }
  const blob = new Blob(parts);
  await cache.put(url, new Response(blob, { headers: { 'content-length': String(size) } }));
  return new Uint8Array(await blob.arrayBuffer());
};

let enginePromise = null;

const load = () => {
  // The models of the first trials
  ['tilawa-models-v6', 'tilawa-models-v3'].forEach(name => caches.delete(name).catch(() => {}));
  enginePromise ??= (async () => {
    const litert = await import(`${LITERT}+esm`);
    // In a worker the runtime looks for its wasm file next to the worker's own script
    self.Module = { locateFile: file => `${LITERT}wasm/${file}` };
    const [, processorBytes, modelBytes] = await Promise.all([
      litert.loadLiteRt(`${LITERT}wasm/`),
      download(PROCESSOR_FILE),
      download(MODEL_FILE, size => self.postMessage({ type: 'progress', fraction: Math.min(1, size / MODEL_BYTES) })),
    ]);
    const options = { accelerator: 'wasm', cpuOptions: { numThreads: 1 } };
    const processor = await litert.loadAndCompile(processorBytes, options);
    const model = await litert.loadAndCompile(modelBytes, options);
    return { litert, processor, model };
  })().catch(error => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
};

/** Brings the microphone's rate down to the model's: a windowed sinc, one filter per phase between the two rates. */
class Resampler {
  constructor(rate) {
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const divisor = gcd(rate, SAMPLE_RATE);
    this.up = SAMPLE_RATE / divisor;
    this.down = rate / divisor;
    const cutoff = Math.min(1, SAMPLE_RATE / rate) * 0.95;
    this.half = Math.ceil(16 / cutoff);
    this.filters = Array.from({ length: this.up }, (_, phase) => {
      const filter = new Float32Array(this.half * 2);
      let sum = 0;
      for (let i = 0; i < filter.length; i++) {
        const x = i - this.half + 1 - phase / this.up;
        const sinc = x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x);
        filter[i] = sinc * (0.5 + 0.5 * Math.cos(Math.PI * Math.max(-1, Math.min(1, x / this.half))));
        sum += filter[i];
      }
      return filter.map(value => value / sum);
    });
    this.input = new Float32Array(this.half);
    /** Next output sample, counted in input samples / up. */
    this.at = this.half * this.up;
  }

  push(samples) {
    if (this.up === this.down) return samples;
    const input = new Float32Array(this.input.length + samples.length);
    input.set(this.input);
    input.set(samples, this.input.length);
    const output = [];
    while (Math.floor(this.at / this.up) + this.half < input.length) {
      const center = Math.floor(this.at / this.up);
      const filter = this.filters[this.at % this.up];
      let value = 0;
      for (let i = 0; i < filter.length; i++) value += filter[i] * input[center - this.half + 1 + i];
      output.push(value);
      this.at += this.down;
    }
    const used = Math.max(0, Math.floor(this.at / this.up) - this.half);
    this.input = input.slice(used);
    this.at -= used * this.up;
    return Float32Array.from(output);
  }
}

class Session {
  constructor(engine, onSounds) {
    this.engine = engine;
    this.onSounds = onSounds;
    this.resampler = null;
    this.audio = new Float32Array(FRONT_PAD);
    this.firstWindow = true;
    this.mel = Array.from({ length: WARMUP_FRAMES }, () => new Float32Array(MELS));
    this.caches = CACHE_SHAPES.map(shape => new Float32Array(shape.reduce((a, b) => a * b, 1)));
    this.cacheLength = new Int32Array(1);
    this.open = null;
  }

  async push(samples, sampleRate) {
    this.resampler ??= new Resampler(sampleRate);
    await this.feed(this.resampler.push(samples));
  }

  async feed(samples) {
    const audio = new Float32Array(this.audio.length + samples.length);
    audio.set(this.audio);
    audio.set(samples, this.audio.length);
    let start = 0;
    for (; start + AUDIO_WINDOW <= audio.length; start += AUDIO_STEP) {
      await this.addMel(audio.slice(start, start + AUDIO_WINDOW));
      while (this.mel.length >= MEL_WINDOW) {
        await this.listen();
        this.mel.splice(0, MEL_STEP);
      }
    }
    this.audio = audio.slice(start);
  }

  async run(model, inputs) {
    const { Tensor } = this.engine.litert;
    const tensors = inputs.map(([data, shape]) => new Tensor(data, shape));
    let outputs = [];
    try {
      outputs = await model.run(tensors);
      const results = [];
      for (const output of outputs) results.push({ shape: Array.from(output.type.layout.dimensions), data: (await output.data()).slice() });
      return results;
    } finally {
      [...tensors, ...outputs].forEach(tensor => tensor.delete());
    }
  }

  async addMel(samples) {
    const outputs = await this.run(this.engine.processor, [[samples, [1, AUDIO_WINDOW]], [Int32Array.of(AUDIO_WINDOW), [1]]]);
    const { shape, data } = outputs.find(output => output.shape.length === 3);
    const frames = shape[2];
    // The window's edge frames are cut short; its neighbours have them whole
    for (let frame = this.firstWindow ? 0 : 2; frame < frames - 1; frame++) {
      this.mel.push(Float32Array.from({ length: MELS }, (_, band) => data[band * frames + frame]));
    }
    this.firstWindow = false;
  }

  async listen() {
    const mel = new Float32Array(MELS * MEL_WINDOW);
    for (let frame = 0; frame < MEL_WINDOW; frame++) {
      for (let band = 0; band < MELS; band++) mel[band * MEL_WINDOW + frame] = this.mel[frame][band];
    }
    const outputs = await this.run(this.engine.model, [
      [mel, [1, MELS, MEL_WINDOW]],
      ...this.caches.map((data, i) => [data, CACHE_SHAPES[i]]),
      [this.cacheLength, [1]],
    ]);
    this.caches = CACHE_SHAPES.map(wanted => outputs.find(({ shape }) => isShape(shape, wanted)).data);
    // Two single numbers come out: the frames of this step and the filled part of the cache, which is never the smaller
    const numbers = outputs.filter(({ shape }) => shape.length === 1);
    this.cacheLength = numbers.reduce((a, b) => (Number(b.data[0]) > Number(a.data[0]) ? b : a), numbers[0]).data;
    this.read(outputs.find(({ shape }) => shape[shape.length - 1] === SOUND_COUNT).data);
  }

  /** Greedy CTC: a sound lasts until another one or a blank. */
  read(logits) {
    const sounds = [];
    for (let offset = 0; offset < logits.length; offset += SOUND_COUNT) {
      const row = logits.subarray(offset, offset + SOUND_COUNT);
      const max = Math.max(...row);
      const id = row.indexOf(max);
      const total = max + Math.log(row.reduce((sum, value) => sum + Math.exp(value - max), 0));
      if (this.open && this.open.id !== id) {
        sounds.push(this.open);
        this.open = null;
      }
      if (id < FIRST_SOUND) continue;
      this.open ??= { id, scores: new Float32Array(SOUND_COUNT).fill(-Infinity) };
      const { scores } = this.open;
      for (let i = 0; i < SOUND_COUNT; i++) scores[i] = Math.max(scores[i], row[i] - total);
    }
    if (sounds.length > 0) this.onSounds(sounds);
  }

  async end() {
    // Silence pushes what was said last through the model's look-ahead
    await this.feed(new Float32Array(SAMPLE_RATE * 1.2));
    if (this.open) this.onSounds([this.open]);
  }
}

let session = null;

const handlers = {
  load: async () => {
    await load();
    self.postMessage({ type: 'ready' });
  },
  start: async ({ id }) => {
    session = null;
    session = new Session(await load(), sounds => self.postMessage({ type: 'sounds', id, sounds }));
  },
  audio: async ({ samples, sampleRate }) => {
    await session?.push(samples, sampleRate);
  },
  end: async ({ id }) => {
    await session?.end();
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
