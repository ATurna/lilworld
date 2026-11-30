import { describe, expect, test } from 'vitest';
import {
  createClock,
  MAX_BACKLOG_TICKS,
  MAX_SPEED_BUDGET_MS,
  runFrame,
  setSpeed,
} from '../../src/ui/clock';

const FRAME = 1000 / 60;
const noop = (): void => undefined;
const fixedNow = (): number => 0;

/** Ticks run over `seconds` of 60 fps frames. */
const ticksOver = (speed: number, seconds: number): number => {
  const clock = createClock();
  clock.paused = false;
  setSpeed(clock, speed);
  let n = 0;
  for (let f = 0; f < seconds * 60; f++) n += runFrame(clock, FRAME, noop, fixedNow);
  return n;
};

describe('clock (D17)', () => {
  test('starts paused; paused runs nothing', () => {
    const clock = createClock();
    expect(clock.paused).toBe(true);
    expect(runFrame(clock, 1000, noop, fixedNow)).toBe(0);
  });

  test('speeds 1–4 run 1, 3, 10, 30 days per second, independent of frame rate', () => {
    expect(ticksOver(1, 10)).toBe(10);
    expect(ticksOver(2, 10)).toBe(30);
    expect(ticksOver(3, 10)).toBe(100);
    expect(Math.abs(ticksOver(4, 10) - 300)).toBeLessThanOrEqual(1);
    // Same rate at 20 fps.
    const clock = createClock();
    clock.paused = false;
    setSpeed(clock, 3);
    let n = 0;
    for (let f = 0; f < 200; f++) n += runFrame(clock, 50, noop, fixedNow);
    expect(n).toBe(100);
  });

  test('a long stall catches up at most MAX_BACKLOG_TICKS', () => {
    const clock = createClock();
    clock.paused = false;
    setSpeed(clock, 4);
    expect(runFrame(clock, 60_000, noop, fixedNow)).toBe(MAX_BACKLOG_TICKS);
  });

  test('max speed runs until the frame budget is spent, at least one tick', () => {
    const clock = createClock();
    clock.paused = false;
    setSpeed(clock, 5);
    let t = 0;
    const now = (): number => t;
    const step = (): void => {
      t += 1; // each tick "takes" 1 ms
    };
    expect(runFrame(clock, FRAME, step, now)).toBe(MAX_SPEED_BUDGET_MS);
    const slow = (): void => {
      t += 50;
    };
    expect(runFrame(clock, FRAME, slow, now)).toBe(1);
  });

  test('setSpeed clamps to 1–5', () => {
    const clock = createClock();
    setSpeed(clock, 0);
    expect(clock.speed).toBe(1);
    setSpeed(clock, 9);
    expect(clock.speed).toBe(5);
  });

  test('a step that pauses the clock ends the frame (era summary, D5)', () => {
    for (const speed of [4, 5]) {
      const clock = createClock();
      clock.paused = false;
      setSpeed(clock, speed);
      let n = 0;
      const step = (): void => {
        n++;
        if (n === 2) clock.paused = true;
      };
      let t = 0;
      expect(runFrame(clock, 1000, step, () => t++)).toBe(2);
      expect(n).toBe(2);
      expect(clock.carry).toBe(0);
    }
  });
});
