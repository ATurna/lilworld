/** FNV-1a (32-bit) over uint32 words and float64 bit patterns. For determinism checks and saves. */

const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);

export interface Hasher {
  h: number;
}

export function createHasher(): Hasher {
  return { h: 0x811c9dc5 };
}

/** Mixes one 32-bit word, byte by byte. */
export function hashU32(hs: Hasher, word: number): void {
  let h = hs.h;
  for (let s = 0; s < 32; s += 8) {
    h ^= (word >>> s) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  hs.h = h >>> 0;
}

/** Mixes a float64 by its exact bit pattern. */
export function hashF64(hs: Hasher, value: number): void {
  F64[0] = value;
  hashU32(hs, U32[0] ?? 0);
  hashU32(hs, U32[1] ?? 0);
}

export function hashString(hs: Hasher, text: string): void {
  hashU32(hs, text.length);
  for (let i = 0; i < text.length; i++) hashU32(hs, text.charCodeAt(i));
}
