import { describe, expect, test } from 'vitest';
import { addPolity, createState, NO_OWNER, PolityKind, type SimEvent } from '../../src/sim/state';
import {
  CHRONICLE_TYPES,
  chronicleEntries,
  formatDuration,
  lineText,
  type ChronicleType,
} from '../../src/ui/chronicle';
import { rowMap } from '../sim/helpers';

const map = rowMap(4, []);

function world(events: SimEvent[]) {
  const s = createState(map, 1);
  for (const name of ['Uruk', 'Kish', 'Ur']) {
    addPolity(s.polities, {
      name,
      kind: PolityKind.CityState,
      culture: 0,
      religion: 0,
      capital: 0,
    });
  }
  s.events = events;
  return s;
}
const all = (types: readonly ChronicleType[] = CHRONICLE_TYPES, polity = NO_OWNER) => ({
  types: new Set(types),
  polity,
});
const ev = (
  day: number,
  type: SimEvent['type'],
  province: number,
  polity: number,
  other: number,
): SimEvent => ({ day, type, province, polity, other });

describe('chronicle entries (D33)', () => {
  const s = world([
    ev(0, 'war', -1, 0, 1),
    ev(40, 'capture', 1, 0, 1),
    ev(100, 'famine', 3, NO_OWNER, NO_OWNER),
    ev(400, 'capture', 2, 0, 1),
    ev(400, 'destroyed', 2, 1, 0),
    ev(500, 'revolt', 1, 0, 2),
    ev(600, 'war', -1, 2, 0),
    ev(700, 'revolt', 2, 0, NO_OWNER),
    ev(730, 'migration', 3, 2, NO_OWNER),
  ]);

  test('one entry per war with its captures and end; newest first', () => {
    const entries = chronicleEntries(s, map, all());
    expect(entries.map(lineText)).toEqual([
      '1 Jan 3498 BCE: Mass emigration from P3 (Ur)',
      '2 Dec 3499 BCE: Uruk crushed a revolt in P2',
      '24 Aug 3499 BCE: Ur is at war with Uruk (0 provinces taken so far)',
      '16 May 3499 BCE: P1 rose against Uruk and became Ur',
      '11 Apr 3500 BCE: Famine in P3',
      '1 Jan 3500 BCE: Uruk destroyed Kish: 2 provinces taken in 1 yr 1 mo',
    ]);
    expect(entries.at(-1)?.details.map(lineText)).toEqual([
      '10 Feb 3500 BCE: Uruk took P1 from Kish',
      '5 Feb 3499 BCE: Uruk took P2 from Kish',
      '5 Feb 3499 BCE: Kish was destroyed',
    ]);
  });

  test('a war ended by peace', () => {
    const t = world([ev(0, 'war', -1, 0, 1), ev(70, 'peace', -1, 0, 1)]);
    expect(chronicleEntries(t, map, all()).map(lineText)).toEqual([
      '1 Jan 3500 BCE: Uruk fought Kish: 0 provinces taken in 2 mo',
    ]);
  });

  test('filters by type and nation (either side)', () => {
    expect(chronicleEntries(s, map, all(['famine', 'migration'])).map((e) => e.type)).toEqual([
      'migration',
      'famine',
    ]);
    expect(chronicleEntries(s, map, all(CHRONICLE_TYPES, 1)).map((e) => e.type)).toEqual(['war']);
    expect(chronicleEntries(s, map, all(CHRONICLE_TYPES, 2))).toHaveLength(3);
  });

  test('names link to provinces and polities', () => {
    const [entry] = chronicleEntries(s, map, all(['revolt'], 2));
    expect(entry?.parts).toEqual([
      { text: 'P1', province: 1 },
      ' rose against ',
      { text: 'Uruk', polity: 0 },
      ' and became ',
      { text: 'Ur', polity: 2 },
    ]);
  });

  test('inventions name the tech and the inventor (D34)', () => {
    const t = world([ev(31, 'invention', 0, 2, 1)]);
    const [entry] = chronicleEntries(t, map, all(['invention']), ['Farming', 'Irrigation']);
    expect(entry && lineText(entry)).toBe('1 Feb 3500 BCE: Ur invented Irrigation');
    expect(entry?.polities).toEqual([2]);
    expect(chronicleEntries(t, map, all(['war']), ['Farming', 'Irrigation'])).toEqual([]);
  });

  test('monuments: raised, then enlarged (D30)', () => {
    const t = world([ev(31, 'monument', 1, 0, 1), ev(62, 'monument', 1, 0, 2)]);
    const entries = chronicleEntries(t, map, all(['monument']));
    expect(entries.map(lineText)).toEqual([
      '4 Mar 3500 BCE: Uruk enlarged the monuments of P1',
      '1 Feb 3500 BCE: Uruk raised a monument at P1',
    ]);
    expect(chronicleEntries(t, map, all(['war']))).toEqual([]);
  });

  test('raids and slave markets (D35)', () => {
    const t = world([
      ev(31, 'raid', 1, 0, NO_OWNER),
      ev(62, 'raid', 1, 0, 2),
      ev(365, 'slave-trade', 1, 2, NO_OWNER),
    ]);
    const entries = chronicleEntries(t, map, all(['raid', 'slave-trade']));
    expect(entries.map(lineText)).toEqual([
      '1 Jan 3499 BCE: Slave market in P1 (Ur)',
      '4 Mar 3500 BCE: Uruk raided P1 (Ur) for slaves',
      '1 Feb 3500 BCE: Uruk raided P1 for slaves',
    ]);
    expect(entries.map((e) => e.polities)).toEqual([[2], [0, 2], [0]]);
  });

  test('formatDuration', () => {
    expect(formatDuration(0)).toBe('under a month');
    expect(formatDuration(31)).toBe('1 mo');
    expect(formatDuration(365 * 2 + 70)).toBe('2 yr 2 mo');
  });
});

describe('god acts in the chronicle (D39)', () => {
  test('each logged command is one line, newest first, under its own type', () => {
    const s = world([ev(5, 'famine', 2, NO_OWNER, NO_OWNER)]);
    s.commandLog = [
      { day: 3, command: { type: 'famine', province: 1 } },
      { day: 7, command: { type: 'plague', province: 2 } },
    ];
    const lines = chronicleEntries(s, map, all()).map(lineText);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/Plague sent upon /);
    expect(lines[2]).toMatch(/Famine sent upon /);
    const god = chronicleEntries(s, map, all(['god']));
    expect(god.map((e) => e.type)).toEqual(['god', 'god']);
    expect(god[0]?.parts[1]).toEqual({ text: map.provinces[2]?.name, province: 2 });
  });

  test('a nation filter hides god acts', () => {
    const s = world([]);
    s.commandLog = [{ day: 3, command: { type: 'inciteRevolt', province: 0 } }];
    expect(chronicleEntries(s, map, all(CHRONICLE_TYPES, 0))).toEqual([]);
  });
});
