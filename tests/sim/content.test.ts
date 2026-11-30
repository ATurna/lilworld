import { describe, expect, test } from 'vitest';
import culturesJson from '../../src/data/cultures.json';
import jobsJson from '../../src/data/jobs.json';
import religionsJson from '../../src/data/religions.json';
import { loadContent, parseContent, type RawContent } from '../../src/sim/content';
import { Job } from '../../src/sim/state';

const raw = (): RawContent =>
  structuredClone({ cultures: culturesJson, religions: religionsJson, jobs: jobsJson });

describe('shipped content (D19)', () => {
  const content = loadContent();

  test('has the agreed shape', () => {
    expect(content.cultureGroups.length).toBeGreaterThanOrEqual(10);
    expect(content.cultureGroups.length).toBeLessThanOrEqual(15);
    expect(content.cultures.length).toBeGreaterThanOrEqual(40);
    expect(content.cultures.length).toBeLessThanOrEqual(80);
    expect(content.religions.length).toBeGreaterThanOrEqual(10);
    expect(content.religions.length).toBeLessThanOrEqual(15);
  });

  test('jobs line up with Job codes', () => {
    expect(content.jobs[Job.Farmer]?.key).toBe('farmer');
    expect(content.jobs[Job.HunterGatherer]?.key).toBe('hunter_gatherer');
    expect(content.jobs[Job.Slave]?.key).toBe('slave');
  });

  test('culture groups resolve to ids', () => {
    const sumerian = content.cultures.find((c) => c.key === 'sumerian');
    expect(content.cultureGroups[sumerian?.group ?? -1]?.key).toBe('two_rivers');
  });

  test('colours are distinct within each kind', () => {
    for (const records of [
      content.cultureGroups,
      content.cultures,
      content.religions,
      content.jobs,
    ]) {
      expect(new Set(records.map((r) => r.color)).size).toBe(records.length);
    }
  });
});

describe('parseContent rejects bad data', () => {
  type Raw = {
    cultures: { groups: Record<string, unknown>[]; cultures: Record<string, unknown>[] };
    religions: { religions: Record<string, unknown>[] };
    jobs: { jobs: Record<string, unknown>[] };
  };
  type Rec = Record<string, unknown>;
  const at = (records: Rec[], i: number): Rec => {
    const r = records[i];
    if (!r) throw new Error(`no record ${String(i)}`);
    return r;
  };
  const cases: [string, (d: Raw) => void, RegExp][] = [
    [
      'unknown group',
      (d) => {
        at(d.cultures.cultures, 0).group = 'nowhere';
      },
      /unknown group/,
    ],
    [
      'duplicate key',
      (d) => {
        at(d.cultures.cultures, 1).key = at(d.cultures.cultures, 0).key;
      },
      /duplicate key/,
    ],
    [
      'bad key',
      (d) => {
        at(d.religions.religions, 0).key = 'Sky Father';
      },
      /snake_case/,
    ],
    [
      'bad colour',
      (d) => {
        at(d.religions.religions, 0).color = 'red';
      },
      /#rrggbb/,
    ],
    [
      'empty name',
      (d) => {
        at(d.cultures.groups, 0).name = ' ';
      },
      /name/,
    ],
    [
      'missing note',
      (d) => {
        at(d.cultures.cultures, 0).note = undefined;
      },
      /note/,
    ],
    [
      'historical not boolean',
      (d) => {
        at(d.cultures.cultures, 0).historical = 'yes';
      },
      /historical/,
    ],
    [
      'empty group',
      (d) => {
        d.cultures.groups.push({ key: 'empty', name: 'Empty', color: '#000000' });
      },
      /no cultures/,
    ],
    [
      'no religions',
      (d) => {
        d.religions.religions = [];
      },
      /non-empty/,
    ],
    [
      'jobs out of order',
      (d) => {
        d.jobs.jobs.reverse();
      },
      /jobs must be exactly/,
    ],
    [
      'missing job',
      (d) => {
        d.jobs.jobs.pop();
      },
      /jobs must be exactly/,
    ],
  ];
  test.each(cases)('%s', (_, mutate, error) => {
    const d = raw() as unknown as Raw;
    mutate(d);
    expect(() => parseContent(d as unknown as RawContent)).toThrow(error);
  });
});
