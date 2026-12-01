import { describe, expect, test } from 'vitest';
import { createPerfMeter, formatPerf, PERF_WINDOW_MS, recordFrame } from '../../src/ui/perf';

describe('perf readout', () => {
  test('reports nothing until a window closes', () => {
    const meter = createPerfMeter();
    expect(recordFrame(meter, PERF_WINDOW_MS / 2, 3, 1)).toBeUndefined();
  });

  test('fps, days/s and ms/tick over one window, then resets', () => {
    const meter = createPerfMeter();
    let stats;
    for (let f = 0; f < 50; f++) stats = recordFrame(meter, 20, 2, 1);
    expect(stats).toEqual({ fps: 50, ticksPerSecond: 100, msPerTick: 0.5 });
    expect(meter).toEqual({ elapsedMs: 0, frames: 0, ticks: 0, tickMs: 0 });
  });

  test('paused window: no ticks gives 0 ms/tick', () => {
    const meter = createPerfMeter();
    let stats;
    for (let f = 0; f < 10; f++) stats = recordFrame(meter, 100, 0, 0);
    expect(stats).toEqual({ fps: 10, ticksPerSecond: 0, msPerTick: 0 });
  });

  test('one long frame closes the window on its own', () => {
    const meter = createPerfMeter();
    expect(recordFrame(meter, 2000, 4, 8)).toEqual({ fps: 0.5, ticksPerSecond: 2, msPerTick: 2 });
  });

  test('format', () => {
    expect(formatPerf({ fps: 59.6, ticksPerSecond: 30, msPerTick: 0.4219 })).toBe(
      '60 fps · 30 days/s · 0.42 ms/tick',
    );
  });
});
