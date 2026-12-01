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
  ownerLabel,
  PLAGUE_COLORS,
  plagueColor,
  polityColor,
  PLAIN_LAND,
  provinceStats,
  provinceUnrest,
  UNREST_BINS,
  UNREST_COLORS,
  unrestColor,
} from '../../src/render/modes';
import { addPolity, createState, PolityKind } from '../../src/sim/state';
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
    expect(modeLegend('culture', realContent)).toHaveLength(
      realContent.cultureGroups.length + realContent.cultures.length,
    );
    expect(modeLegend('religion', realContent)).toHaveLength(realContent.religions.length);
    expect(modeLegend('plain', realContent)).toEqual([]);
  });

  test('culture legend lists every culture under its own group', () => {
    let group = '';
    const seen = new Set<string>();
    for (const item of modeLegend('culture', realContent)) {
      if (!item.sub) {
        group = item.label;
        continue;
      }
      const culture = realContent.cultures.find((c) => c.name === item.label);
      expect(realContent.cultureGroups[culture?.group ?? -1]?.name).toBe(group);
      seen.add(item.label);
    }
    expect(seen.size).toBe(realContent.cultures.length);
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

  test('unrest mode: people-weighted average, unowned land plain, empty grey', () => {
    const s = world();
    const id = addPolity(s.polities, {
      name: 'Uruk',
      kind: PolityKind.CityState,
      culture: 2,
      religion: 1,
      capital: 0,
    });
    s.provinces.ownerId[0] = id;
    s.pops.unrest[0] = 0.3;
    s.pops.unrest[1] = 0.1;
    expect(provinceUnrest(s, 0)).toBeCloseTo(0.7 * 0.3 + 0.3 * 0.1);
    const out = new Uint32Array(3);
    modeColors('unrest', s, map, realContent, out);
    expect([...out]).toEqual([unrestColor(0.24), PLAIN_LAND, EMPTY]);
    expect(unrestColor(0)).toBe(UNREST_COLORS[0]);
    expect(unrestColor(1)).toBe(UNREST_COLORS[UNREST_BINS.length]);
    expect(modeLegend('unrest', realContent)).toHaveLength(UNREST_COLORS.length + 1);
    expect(modeReadout('unrest', s, map, realContent, 0)).toBe('P0: unrest 24%');
    expect(modeReadout('unrest', s, map, realContent, 1)).toBe('P1: unowned');
  });

  test('lighten mixes toward white', () => {
    expect(lighten(0x000000, 0.5)).toBe(0x808080);
    expect(lighten(0x204060, 0)).toBe(0x204060);
    expect(lighten(0x204060, 1)).toBe(0xffffff);
  });
});

describe('political mode', () => {
  test('owned provinces take their polity colour; unowned land stays plain', () => {
    const s = createState(map, 1);
    add(s, { province: 0, culture: 2, size: 100 });
    add(s, { province: 1, culture: 2, size: 100 });
    const a = addPolity(s.polities, {
      name: 'Uruk',
      kind: PolityKind.CityState,
      culture: 2,
      religion: 0,
      capital: 0,
    });
    s.provinces.ownerId[0] = a;
    const out = new Uint32Array(3);
    modeColors('political', s, map, realContent, out);
    expect(out[0]).toBe(polityColor(s, realContent, a));
    expect(out[0]).toBe(hex(realContent.cultures[2]?.color));
    expect(out[1]).toBe(PLAIN_LAND);
    expect(ownerLabel(s, realContent, 0)).toBe(
      `Uruk (city-state, ${realContent.cultures[2]?.name ?? ''})`,
    );
    expect(ownerLabel(s, realContent, 1)).toBe('unowned');
    expect(modeReadout('political', s, map, realContent, 1)).toBe('P1: unowned');
    const b = addPolity(s.polities, {
      name: 'Kish',
      kind: PolityKind.Chiefdom,
      culture: 2,
      religion: 0,
      capital: 1,
    });
    s.wars.push({
      attacker: b,
      defender: a,
      startDay: 0,
      captures: 0,
      attackerWarriors: 1,
      defenderWarriors: 1,
    });
    expect(ownerLabel(s, realContent, 0)).toMatch(/, at war with Kish$/);
  });

  test('polities of one culture get different shades', () => {
    const s = createState(map, 1);
    const ids = [0, 1, 2].map((i) =>
      addPolity(s.polities, {
        name: `P${String(i)}`,
        kind: PolityKind.Tribe,
        culture: 4,
        religion: 0,
        capital: i,
      }),
    );
    expect(new Set(ids.map((id) => polityColor(s, realContent, id))).size).toBe(3);
  });
});

describe('plague mode (D39)', () => {
  test('raging, then immune, then untouched; legend and readout', () => {
    const s = world();
    s.day = 100;
    s.provinces.plagueUntil[0] = 280;
    s.provinces.immuneUntil[0] = 3930;
    s.provinces.immuneUntil[1] = 200;
    const out = new Uint32Array(3);
    modeColors('plague', s, map, realContent, out);
    expect([...out]).toEqual([PLAGUE_COLORS.raging, PLAGUE_COLORS.immune, PLAIN_LAND]);
    expect(plagueColor(s, 2)).toBe(PLAIN_LAND);
    expect(modeLegend('plague', realContent)).toHaveLength(3);
    expect(modeReadout('plague', s, map, realContent, 0)).toMatch(/: plague until /);
    expect(modeReadout('plague', s, map, realContent, 1)).toMatch(/: immune until /);
    expect(modeReadout('plague', s, map, realContent, 2)).toMatch(/: no plague$/);
  });
});
