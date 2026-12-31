const SAMPLE_RATE = 16000;

/** Brings the microphone's rate down to the model's: a windowed sinc, one filter per phase between the two rates. */
export class Resampler {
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
