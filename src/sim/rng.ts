/**
 * Seeded RNG (D3): sfc32, seeded through splitmix32. The only source of randomness in the sim.
 * State is four uint32 words, so it saves and restores exactly.
 */

export interface Rng {
  /** Generator state (sfc32 a, b, c, counter). Mutated by every draw. */
  readonly state: Uint32Array;
}

/** splitmix32 step: spreads a 32-bit seed over the four state words. */
function splitmix32(x: number): number {
  x = (x + 0x9e3779b9) | 0;
  let z = x;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return (z ^ (z >>> 16)) >>> 0;
}

export function createRng(seed: number): Rng {
  const state = new Uint32Array(4);
  let x = seed >>> 0;
  for (let i = 0; i < 4; i++) {
    x = (x + 0x9e3779b9) >>> 0;
    state[i] = splitmix32(x);
  }
  const rng = { state };
  // Discard the first outputs so similar seeds diverge.
  for (let i = 0; i < 12; i++) nextU32(rng);
  return rng;
}

/** Next uint32 (sfc32). */
export function nextU32(rng: Rng): number {
  const s = rng.state;
  const a = s[0] ?? 0;
  const b = s[1] ?? 0;
  const c = s[2] ?? 0;
  const d = s[3] ?? 0;
  const t = (((a + b) | 0) + d) | 0;
  s[3] = d + 1;
  s[0] = b ^ (b >>> 9);
  s[1] = (c + (c << 3)) | 0;
  s[2] = ((c << 21) | (c >>> 11)) + t;
  return t >>> 0;
}

/** Uniform float in [0, 1). */
export function next(rng: Rng): number {
  return nextU32(rng) / 4294967296;
}

/** Uniform integer in [0, n). `n` must be a positive integer ≤ 2^32. */
export function int(rng: Rng, n: number): number {
  return Math.floor(next(rng) * n);
}

/** True with probability `p`. */
export function chance(rng: Rng, p: number): boolean {
  return next(rng) < p;
}

/** Copy of the state, for saves. */
export function getRngState(rng: Rng): number[] {
  return Array.from(rng.state);
}

/** Restores a saved state; the next draws continue exactly where the saved generator stopped. */
export function setRngState(rng: Rng, words: readonly number[]): void {
  if (words.length !== 4) throw new Error(`RNG state needs 4 words, got ${String(words.length)}`);
  for (let i = 0; i < 4; i++) rng.state[i] = (words[i] ?? 0) >>> 0;
}
