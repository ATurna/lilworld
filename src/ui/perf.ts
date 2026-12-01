/**
 * Debug readout: frames per second, sim days per second and average milliseconds per tick.
 * Hidden by default; the backquote key toggles it, `?debug` in the URL opens it on load.
 * The meter is pure (testable without a browser); the readout changes the DOM once per window.
 */

/** Length of one measuring window. */
export const PERF_WINDOW_MS = 1000;
export const PERF_KEY_CODE = 'Backquote';
export const PERF_KEY_LABEL = '`';

export interface PerfStats {
  fps: number;
  ticksPerSecond: number;
  /** Average sim time per tick; 0 when no tick ran. */
  msPerTick: number;
}

export interface PerfMeter {
  elapsedMs: number;
  frames: number;
  ticks: number;
  tickMs: number;
}

export function createPerfMeter(): PerfMeter {
  return { elapsedMs: 0, frames: 0, ticks: 0, tickMs: 0 };
}

/**
 * Records one frame that took `dtMs` and ran `ticks` ticks costing `tickMs` in total. Returns the
 * window's stats when it closes (then starts a new window), otherwise undefined.
 */
export function recordFrame(
  meter: PerfMeter,
  dtMs: number,
  ticks: number,
  tickMs: number,
): PerfStats | undefined {
  meter.elapsedMs += Math.max(0, dtMs);
  meter.frames++;
  meter.ticks += ticks;
  meter.tickMs += tickMs;
  if (meter.elapsedMs < PERF_WINDOW_MS) return undefined;
  const seconds = meter.elapsedMs / 1000;
  const stats: PerfStats = {
    fps: meter.frames / seconds,
    ticksPerSecond: meter.ticks / seconds,
    msPerTick: meter.ticks > 0 ? meter.tickMs / meter.ticks : 0,
  };
  meter.elapsedMs = 0;
  meter.frames = 0;
  meter.ticks = 0;
  meter.tickMs = 0;
  return stats;
}

export function formatPerf(s: PerfStats): string {
  return `${s.fps.toFixed(0)} fps · ${s.ticksPerSecond.toFixed(0)} days/s · ${s.msPerTick.toFixed(2)} ms/tick`;
}

export interface PerfReadout {
  /** Call every frame; updates the text when a window closes and the readout is shown. */
  frame(dtMs: number, ticks: number, tickMs: number): void;
}

export function createPerfReadout(root: HTMLElement, startOpen: boolean): PerfReadout {
  const el = document.createElement('div');
  el.className = 'perf';
  el.setAttribute('aria-live', 'off');
  el.hidden = !startOpen;
  el.textContent = '…';
  root.appendChild(el);
  const meter = createPerfMeter();
  window.addEventListener('keydown', (e) => {
    if (e.code !== PERF_KEY_CODE || e.ctrlKey || e.metaKey || e.altKey) return;
    el.hidden = !el.hidden;
  });
  return {
    frame(dtMs, ticks, tickMs) {
      const stats = recordFrame(meter, dtMs, ticks, tickMs);
      if (stats !== undefined && !el.hidden) el.textContent = formatPerf(stats);
    },
  };
}
