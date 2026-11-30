import { describe, expect, test } from 'vitest';
import { chance, createRng, getRngState, int, next, nextU32, setRngState } from '../../src/sim/rng';

const draw = (seed: number, n: number): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => nextU32(rng));
};

describe('rng (D3)', () => {
  test('same seed → same sequence', () => {
    expect(draw(42, 100)).toEqual(draw(42, 100));
  });

  test('different (even adjacent) seeds diverge', () => {
    const a = draw(1, 20);
    const b = draw(2, 20);
    expect(a.filter((x, i) => x === b[i]).length).toBe(0);
  });

  test('known sequence for seed 3500 (guards against accidental algorithm changes)', () => {
    expect(draw(3500, 3)).toMatchSnapshot();
  });

  test('saved state resumes exactly', () => {
    const rng = createRng(7);
    for (let i = 0; i < 50; i++) next(rng);
    const saved = getRngState(rng);
    const expected = Array.from({ length: 20 }, () => nextU32(rng));
    const restored = createRng(0);
    setRngState(restored, saved);
    expect(Array.from({ length: 20 }, () => nextU32(restored))).toEqual(expected);
  });

  test('rejects a malformed state', () => {
    expect(() => {
      setRngState(createRng(1), [1, 2, 3]);
    }).toThrow();
  });

  test('next is in [0, 1); int is in range and roughly uniform', () => {
    const rng = createRng(123);
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < 100_000; i++) {
      const x = next(rng);
      expect(x >= 0 && x < 1).toBe(true);
      const k = int(rng, 10);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500);
  });

  test('chance matches its probability', () => {
    const rng = createRng(9);
    let hits = 0;
    for (let i = 0; i < 100_000; i++) if (chance(rng, 0.3)) hits++;
    expect(Math.abs(hits / 100_000 - 0.3)).toBeLessThan(0.01);
  });
});
