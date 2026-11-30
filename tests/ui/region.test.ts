import { describe, expect, test } from 'vitest';
import {
  Cause,
  closeMonth,
  createLedger,
  Dim,
  ledgerKey,
  recordMove,
  recordPop,
} from '../../src/sim/ledger';
import { createHistory, recordYear } from '../../src/sim/history';
import { addPolity, createState, Job, PolityKind } from '../../src/sim/state';
import {
  formatChange,
  formatPeople,
  formatTechs,
  formatUnrest,
  godStatus,
  regionSummary,
} from '../../src/ui/region';
import { add, realContent, rowMap } from '../sim/helpers';

describe('region summary', () => {
  const map = rowMap(2, [[0, 1]]);
  const s = createState(map, 1);
  add(s, { culture: 2, religion: 1, job: Job.Farmer, size: 700 });
  add(s, { culture: 5, religion: 1, job: Job.Herder, size: 300 });
  const ledger = createLedger();
  recordPop(ledger, 0, 2, 1, Job.Farmer, Cause.Births, 10);
  recordPop(ledger, 0, 2, 1, Job.Farmer, Cause.Deaths, -8);
  recordMove(ledger, Cause.Assimilation, 1, 0, 5, 1, Job.Herder, 0, 2, 1, Job.Herder);
  closeMonth(ledger);
  const history = createHistory();
  recordYear(history, s, 2, realContent.cultures.length);
  recordYear(history, s, 2, realContent.cultures.length);
  const r = regionSummary(s, realContent, ledger, history, 0);

  test('rows by culture, religion and job, largest first, with data names and colours', () => {
    expect(r.total.people).toBe(1000);
    expect(r.cultures.map((c) => [c.name, c.people])).toEqual([
      [realContent.cultures[2]?.name, 700],
      [realContent.cultures[5]?.name, 300],
    ]);
    expect(r.cultures[0]?.color).toBe(realContent.cultures[2]?.color);
    expect(r.religions).toHaveLength(1);
    expect(r.jobs.map((j) => j.name)).toEqual(['Farmer', 'Herder']);
  });

  test('each row’s yearly change is the sum of its causes', () => {
    // Births 10 − deaths 8 per month → +24/yr in total; culture 2 also gains 1/month by assimilation.
    expect(r.total.yearly).toBeCloseTo(24);
    expect(r.total.causes).toEqual([
      { name: 'births', yearly: 120 },
      { name: 'deaths', yearly: -96 },
    ]);
    const main = r.cultures[0];
    expect(main?.yearly).toBeCloseTo(36);
    expect(main?.causes.find((c) => c.name === 'assimilation')?.yearly).toBeCloseTo(12);
    for (const row of [r.total, ...r.cultures, ...r.religions, ...r.jobs]) {
      expect(row.causes.reduce((a, c) => a + c.yearly, 0)).toBeCloseTo(row.yearly);
    }
    expect(ledger.provinces[0]?.has(ledgerKey(Dim.Job, Job.Farmer))).toBe(true);
  });

  test('charts: total and culture series from history', () => {
    expect(r.days).toEqual([0, 0]);
    expect(r.total.series).toEqual([1000, 1000]);
    expect(r.cultures[0]?.series).toEqual([700, 700]);
    expect(r.jobs[0]?.series).toBeUndefined();
  });

  test('empty province', () => {
    const e = regionSummary(s, realContent, ledger, history, 1);
    expect(e.total.people).toBe(0);
    expect(e.cultures).toEqual([]);
  });

  test('formatting', () => {
    expect(formatPeople(12345.6)).toBe('12,346');
    expect(formatChange(120.4)).toBe('+120/yr');
    expect(formatChange(-1234)).toBe('−1,234/yr');
    expect(formatChange(0.3)).toBe('±0/yr');
  });
});

describe('formatUnrest', () => {
  test('level, target (sum of parts) and the visible parts with signs', () => {
    expect(formatUnrest({ level: 0.12, parts: [0.08, 0, 0.001, 0.1, -0.03] })).toBe(
      'Unrest 12%, heading to 15%: hunger +8% · tax +10% · warriors −3%',
    );
    expect(formatUnrest({ level: 0, parts: [0, 0, 0, 0, 0] })).toBe('Unrest 0%, heading to 0%');
  });
});

describe('techs line (D34)', () => {
  test("the owner's learned techs and their summed bonuses", () => {
    const map = rowMap(2, []);
    const s = createState(map, 1);
    const techs = realContent.tech.techs;
    const id = (k: string): number => techs.findIndex((t) => t.key === k);
    const uruk = addPolity(s.polities, {
      name: 'Uruk',
      kind: PolityKind.CityState,
      culture: 0,
      religion: 0,
      capital: 0,
      techs: realContent.tech.startMask | (1 << id('irrigation')) | (1 << id('proto_writing')),
    });
    s.provinces.ownerId[0] = uruk;
    add(s, { size: 100 });
    const r = regionSummary(s, realContent, createLedger(), createHistory(), 0);
    expect(r.techs && formatTechs(r.techs)).toBe(
      'Uruk techs: Irrigation, Proto-writing · food +5% · tax +10% · unrest −2%',
    );
    expect(regionSummary(s, realContent, createLedger(), createHistory(), 1).techs).toBeUndefined();
    expect(formatTechs({ owner: 'Kish', learned: [], bonus: [0, 0, 0, 0, 0] })).toBe(
      'Kish techs: only the basics',
    );
  });
});

describe('works line (D30)', () => {
  test('monument and irrigation levels, only when a province has either', () => {
    const map = rowMap(2, []);
    const s = createState(map, 1);
    add(s, { size: 100 });
    add(s, { province: 1, size: 100 });
    s.provinces.monuments[0] = 2;
    const works = (p: number) =>
      regionSummary(s, realContent, createLedger(), createHistory(), p).works;
    expect(works(0)).toBe('Monuments 2 · irrigation 0');
    expect(works(1)).toBeUndefined();
  });
});

describe('god status line (D39)', () => {
  test('active harvest change, plague, then immunity; absent when none', () => {
    const map = rowMap(2, []);
    const s = createState(map, 1);
    add(s, { size: 100 });
    add(s, { province: 1, size: 100 });
    s.day = 100;
    s.provinces.godHarvest[0] = 0.3;
    s.provinces.godHarvestUntil[0] = 465;
    s.provinces.plagueUntil[0] = 280;
    s.provinces.immuneUntil[0] = 3930;
    const god = (p: number) =>
      regionSummary(s, realContent, createLedger(), createHistory(), p).god;
    expect(god(0)).toMatch(/^Famine until .* · plague until /);
    expect(god(1)).toBeUndefined();
    s.day = 500;
    expect(god(0)).toMatch(/^Immune to plague until /);
    expect(godStatus(s, 0)).toBe(god(0));
  });
});
