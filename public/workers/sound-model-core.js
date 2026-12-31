// Streaming speech model that writes down sounds: Quran-Lab zipformer_p v3.1 (NPL-1.2: free and without ads only).
// Plain JS shared by the worker and offline checks; the ONNX runtime is passed in.
//
// The model takes 61 frames of Kaldi filterbanks at a time and moves on by 48, handing its states to the next step.
// Its tokens hold one to three sounds in the alphabet of the live recitation model (src/utils/phonemeAligner.ts).
// Android runs SoundModel.kt (modules/quran-speech) and src/utils/soundDecoder.ts instead: keep them in step.
import { fft } from './fastconformer-core.js?v=2';

const SAMPLE_RATE = 16000;
const FRAME = 400;
const SHIFT = 160;
const N_FFT = 512;
const MELS = 80;
const LOW_HZ = 20;
const HIGH_HZ = 7600;
const ENERGY_FLOOR = 1.1920928955078125e-7;
const WINDOW_FRAMES = 61;
const STEP_FRAMES = 48;
/** Silence before the speech, and after it to push the last sounds through the look-ahead. */
const LEAD = SAMPLE_RATE * 0.3;
const TAIL = SAMPLE_RATE;

/** The live recitation model's sounds in the order of their ids, from 2. */
const SOUNDS = Array.from('ءبتثجحخدذرزسشصضطظعغفقكلمنهوياۦۥَُِ۪ـٲڇں۾ؙۜ');
const FIRST_SOUND = 2;
const SOUND_COUNT = 44;

const toMel = hz => 1127 * Math.log(1 + hz / 700);

const FILTERS = (() => {
  const low = toMel(LOW_HZ);
  const width = (toMel(HIGH_HZ) - low) / (MELS + 1);
  return Array.from({ length: MELS }, (_, band) => {
    const left = low + band * width;
    const weights = [];
    let first = -1;
    for (let bin = 0; bin < N_FFT / 2; bin++) {
      const at = (toMel((bin * SAMPLE_RATE) / N_FFT) - left) / width;
      if (at <= 0 || at >= 2) continue;
      if (first < 0) first = bin;
      weights.push(at <= 1 ? at : 2 - at);
    }
    return { first, weights };
  });
})();

// Kaldi's own window
const WINDOW = Float64Array.from({ length: FRAME }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1))) ** 0.85);

/** Turns audio into filterbank frames as it comes in (kaldi-native-fbank, snip_edges off). */
class Filterbank {
  constructor() {
    this.samples = new Float32Array(0);
    /** Position of samples[0] in the whole recording. */
    this.offset = 0;
    this.next = 0;
  }

  push(samples) {
    const start = this.next * SHIFT + SHIFT / 2 - FRAME / 2;
    const drop = Math.max(0, start - this.offset);
    const rest = this.samples.subarray(drop);
    const joined = new Float32Array(rest.length + samples.length);
    joined.set(rest);
    joined.set(samples, rest.length);
    this.samples = joined;
    this.offset += drop;
    const frames = [];
    for (;; this.next++) {
      const from = this.next * SHIFT + SHIFT / 2 - FRAME / 2 - this.offset;
      if (from + FRAME > this.samples.length) return frames;
      frames.push(this.compute(from));
    }
  }

  compute(from) {
    const re = new Float64Array(N_FFT);
    const im = new Float64Array(N_FFT);
    let mean = 0;
    for (let i = 0; i < FRAME; i++) {
      // The first frames reach before the start, where the audio is mirrored
      const at = from + i;
      re[i] = this.samples[at < 0 ? -at - 1 : at];
      mean += re[i] / FRAME;
    }
    for (let i = 0; i < FRAME; i++) re[i] -= mean;
    for (let i = FRAME - 1; i >= 0; i--) re[i] = (re[i] - 0.97 * re[Math.max(0, i - 1)]) * WINDOW[i];
    fft(re, im);
    return Float32Array.from(FILTERS, ({ first, weights }) => {
      let energy = 0;
      weights.forEach((weight, i) => { energy += weight * (re[first + i] ** 2 + im[first + i] ** 2); });
      return Math.log(Math.max(ENERGY_FLOOR, energy));
    });
  }
}

/** Every token's sounds as ids of the live recitation model; empty for the blank. */
export const parseSoundTokens = text => {
  const tokens = [];
  for (const line of text.split('\n')) {
    const at = line.lastIndexOf(' ');
    if (at <= 0) continue;
    const token = line.slice(0, at);
    const ids = token.startsWith('<') ? [] : Array.from(token, sound => SOUNDS.indexOf(sound) + FIRST_SOUND);
    // A sound written twice is a long one; lengths aren't judged
    tokens[Number(line.slice(at + 1))] = ids.filter((id, i) => id >= FIRST_SOUND && id !== ids[i - 1]);
  }
  return tokens;
};

export const soundsToText = sounds => sounds.map(({ id }) => SOUNDS[id - FIRST_SOUND]).join('');

export class SoundStream {
  constructor(ort, model, tokens, onSounds) {
    this.ort = ort;
    this.model = model;
    this.tokens = tokens;
    this.onSounds = onSounds;
    this.filterbank = new Filterbank();
    this.frames = [];
    this.states = {};
    for (const { name, type, shape } of model.inputMetadata) {
      if (name === 'x') continue;
      const dims = shape.map(size => (typeof size === 'number' ? size : 1));
      const size = dims.reduce((a, b) => a * b, 1);
      this.states[name] = new ort.Tensor(type, type === 'int64' ? new BigInt64Array(size) : new Float32Array(size), dims);
    }
    /** The token being heard, with the best score every token reached meanwhile. */
    this.open = null;
    this.lastSound = 0;
    this.started = false;
  }

  async push(samples) {
    if (!this.started) {
      this.started = true;
      await this.push(new Float32Array(LEAD));
    }
    this.frames.push(...this.filterbank.push(samples));
    while (this.frames.length >= WINDOW_FRAMES) {
      await this.step();
      this.frames.splice(0, STEP_FRAMES);
    }
  }

  async end() {
    await this.push(new Float32Array(TAIL));
    this.close();
  }

  async step() {
    const x = new Float32Array(WINDOW_FRAMES * MELS);
    for (let i = 0; i < WINDOW_FRAMES; i++) x.set(this.frames[i], i * MELS);
    const output = await this.model.run({ x: new this.ort.Tensor('float32', x, [1, WINDOW_FRAMES, MELS]), ...this.states });
    for (const name of Object.keys(this.states)) this.states[name] = output[`new_${name}`];
    const { data, dims } = output.log_probs;
    const size = dims[2];
    // Greedy CTC: a token lasts until another one or a blank
    for (let offset = 0; offset < data.length; offset += size) {
      const row = data.subarray(offset, offset + size);
      let best = 0;
      for (let i = 1; i < size; i++) if (row[i] > row[best]) best = i;
      if (this.open && this.open.token !== best) this.close();
      if (this.tokens[best].length === 0) continue;
      this.open ??= { token: best, scores: new Float32Array(size).fill(-Infinity) };
      const { scores } = this.open;
      for (let i = 0; i < size; i++) scores[i] = Math.max(scores[i], row[i]);
    }
  }

  close() {
    if (!this.open) return;
    const { token, scores } = this.open;
    this.open = null;
    const sounds = [];
    this.tokens[token].forEach((id, place) => {
      if (id === this.lastSound) return;
      this.lastSound = id;
      // How likely every other sound was here: the best token that has it at this place
      const alternatives = new Float32Array(SOUND_COUNT).fill(-Infinity);
      this.tokens.forEach((ids, other) => {
        const sound = ids[Math.min(place, ids.length - 1)];
        if (sound) alternatives[sound] = Math.max(alternatives[sound], scores[other]);
      });
      sounds.push({ id, scores: alternatives });
    });
    if (sounds.length > 0) this.onSounds(sounds);
  }
}
