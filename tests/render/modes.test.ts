import { describe, expect, test } from 'vitest';
import {
  DENSITY_BINS,
  DENSITY_COLORS,
  densityColor,
  EMPTY,
  lighten,
  modeColors,
  modeLegend,
  modeReadout,
  PLAIN_LAND,
  provinceStats,
} from '../../src/render/modes';
import { createState } from '../../src/sim/state';
import { add, realContent, rowMap } from '../sim/helpers';

const map = rowMap(3, []);
const hex = (s: string | undefined) => parseInt((s ?? '#000000').slice(1), 16);

function world() {
  const s = createState(map, 1);
  add(s, { province: 0, culture: 2, religion: 1, size: 7000 });
  add(s, { province: 0, culture: 5, religion: 1, size: 3000 });
  add(s, { province: 1, culture: 5, religion: 4, size: 10 });
  return s;
}

describe('map modes', () => {
  test('provinceStats finds the largest culture and religion with shares', () => {
    const st = provinceStats(world(), 0, new Float64Array(100));
    expect(st).toEqual({
      people: 10_000,
      culture: 2,
      cultureShare: 0.7,
      religion: 1,
      religionShare: 1,
    });
  });

  test('density classes are monotone and cover the range', () => {
    expect(densityColor(0)).toBe(DENSITY_COLORS[0]);
    expect(densityColor(DENSITY_BINS[0])).toBe(DENSITY_COLORS[1]);
    expect(densityColor(1000)).toBe(DENSITY_COLORS[DENSITY_COLORS.length - 1]);
    expect(DENSITY_COLORS.length).toBe(DENSITY_BINS.length + 1);
  });

  test('colours per mode; empty provinces are grey', () => {
    const s = world();
    const out = new Uint32Array(3);
    modeColors('plain', s, map, realContent, out);
    expect([...out]).toEqual([PLAIN_LAND, PLAIN_LAND, PLAIN_LAND]);
    modeColors('culture', s, map, realContent, out);
    expect([...out]).toEqual([
      hex(realContent.cultures[2]?.color),
      hex(realContent.cultures[5]?.color),
      EMPTY,
    ]);
    modeColors('religion', s, map, realContent, out);
    expect(out[1]).toBe(hex(realContent.religions[4]?.color));
    modeColors('population', s, map, realContent, out);
    expect(out[0]).toBe(densityColor(1)); // 10,000 people on 10,000 km²
    expect(out[2]).toBe(EMPTY);
  });

  test('legends: density classes, culture groups, religions; none for plain', () => {
    expect(modeLegend('population', realContent)).toHaveLength(DENSITY_COLORS.length);
    expect(modeLegend('population', realContent)[0]?.label).toBe('< 0.05 /km²');
    expect(modeLegend('culture', realContent)).toHaveLength(realContent.cultureGroups.length);
    expect(modeLegend('religion', realContent)).toHaveLength(realContent.religions.length);
    expect(modeLegend('plain', realContent)).toEqual([]);
  });

  test('hover readout names the value behind the colour', () => {
    const s = world();
    expect(modeReadout('culture', s, map, realContent, 0)).toBe(
      `P0: ${realContent.cultures[2]?.name ?? ''} 70%`,
    );
    expect(modeReadout('population', s, map, realContent, 0)).toBe('P0: 10,000 people, 1.0/km²');
    expect(modeReadout('religion', s, map, realContent, 2)).toBe('P2: uninhabited');
    expect(modeReadout('plain', s, map, realContent, 0)).toBe('');
  });

  test('lighten mixes toward white', () => {
    expect(lighten(0x000000, 0.5)).toBe(0x808080);
    expect(lighten(0x204060, 0)).toBe(0x204060);
    expect(lighten(0x204060, 1)).toBe(0xffffff);
  });
});
