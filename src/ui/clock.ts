/**
 * Sim clock (DESIGN §2, D17): turns frame time into ticks, independent of frame rate.
 * Pure: the caller supplies elapsed time and a time source, so it is testable without a browser.
 */

/** Days per second for speeds 1–4; speed 5 runs as fast as the frame budget allows. */
export const SPEED_DAYS_PER_SECOND = [1, 3, 10, 30] as const;
export const MAX_SPEED = 5;
/** Milliseconds of each frame the sim may use at max speed. */
export const MAX_SPEED_BUDGET_MS = 8;
/** A stalled tab (or a slow frame) catches up at most this many ticks at once. */
export const MAX_BACKLOG_TICKS = 4;

export interface Clock {
  paused: boolean;
  /** 1–5. */
  speed: number;
  /** Fractional ticks carried to the next frame. */
  carry: number;
}

export function createClock(): Clock {
  return { paused: true, speed: 1, carry: 0 };
}

/**
 * Runs the ticks due for a frame that took `dtMs`, by calling `step` (one sim tick). `now` is a
 * millisecond time source used only for the max-speed budget. Returns the number of ticks run.
 */
export function runFrame(clock: Clock, dtMs: number, step: () => void, now: () => number): number {
  if (clock.paused) return 0;
  if (clock.speed >= MAX_SPEED) {
    const end = now() + MAX_SPEED_BUDGET_MS;
    let n = 0;
    do {
      step();
      n++;
    } while (now() < end);
    return n;
  }
  const rate = SPEED_DAYS_PER_SECOND[clock.speed - 1] ?? 1;
  const due = Math.min(clock.carry + (rate * Math.max(0, dtMs)) / 1000, MAX_BACKLOG_TICKS);
  const n = Math.floor(due);
  clock.carry = due - n;
  for (let i = 0; i < n; i++) step();
  return n;
}

export function setSpeed(clock: Clock, speed: number): void {
  clock.speed = Math.min(MAX_SPEED, Math.max(1, Math.round(speed)));
}
