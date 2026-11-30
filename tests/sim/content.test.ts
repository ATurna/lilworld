import { describe, expect, test } from 'vitest';
import culturesJson from '../../src/data/cultures.json';
import jobsJson from '../../src/data/jobs.json';
import religionsJson from '../../src/data/religions.json';
import namesJson from '../../src/data/names.json';
import politiesJson from '../../src/data/polities.json';
import popsJson from '../../src/data/pops.json';
import startJson from '../../src/data/start.json';
import techsJson from '../../src/data/techs.json';
import { loadContent, parseContent, type RawContent } from '../../src/sim/content';
import { Job } from '../../src/sim/state';

const raw = (): RawContent =>
  structuredClone({
    cultures: culturesJson,
    religions: religionsJson,
    jobs: jobsJson,
    start: startJson,
    pops: popsJson,
    polities: politiesJson,
    names: namesJson,
    techs: techsJson,
  });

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

  test('techs: start set, prerequisites as masks, steppe-first horses (D34)', () => {
    const t = content.tech;
    const id = (k: string): number => t.techs.findIndex((x) => x.key === k);
    expect(t.techs.filter((x) => x.start).map((x) => x.key)).toEqual([
      'farming',
      'herding',
      'pottery',
      'copper_working',
      'dugout_boats',
    ]);
    expect(t.startMask).toBe(0b11111);
    expect(t.techs[id('tin_bronze')]?.requires).toBe(1 << id('arsenical_bronze'));
    expect(t.techs[id('tin_bronze')]?.needsTin).toBe(true);
    const horse = t.techs[id('horse_taming')];
    expect(horse?.inventedBy.map((g) => content.cultureGroups[g]?.key)).toEqual(['steppe']);
  });
});

describe('parseContent rejects bad data', () => {
  type Raw = {
    cultures: { groups: Record<string, unknown>[]; cultures: Record<string, unknown>[] };
    religions: { religions: Record<string, unknown>[] };
    jobs: { jobs: Record<string, unknown>[] };
    start: { lifestyles: Record<string, unknown>[]; spread: Record<string, unknown> };
    pops: { food: { jobs: Record<string, unknown> }; growth: Record<string, unknown> };
    polities: { notable: Record<string, unknown>[] };
    names: { groups: Record<string, Record<string, unknown>> };
    techs: { techs: Record<string, unknown>[]; tinSites: Record<string, unknown>[] };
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
      'unknown religion',
      (d) => {
        at(d.cultures.cultures, 0).religion = 'none';
      },
      /unknown religion/,
    ],
    [
      'unknown lifestyle',
      (d) => {
        at(d.cultures.cultures, 0).lifestyle = 'sailing';
      },
      /unknown lifestyle/,
    ],
    [
      'no anchors',
      (d) => {
        at(d.cultures.cultures, 0).anchors = [];
      },
      /anchors/,
    ],
    [
      'anchor out of range',
      (d) => {
        at(d.cultures.cultures, 0).anchors = [[200, 0]];
      },
      /anchor 0 lon/,
    ],
    [
      'job shares not summing to 1',
      (d) => {
        at(d.start.lifestyles, 0).jobs = { farmer: 0.5 };
      },
      /sum to 1/,
    ],
    [
      'unknown job in lifestyle',
      (d) => {
        at(d.start.lifestyles, 0).jobs = { fisher: 1 };
      },
      /unknown job/,
    ],
    [
      'minority share too high',
      (d) => {
        d.start.spread.maxMinorityShare = 0.9;
      },
      /maxMinorityShare/,
    ],
    [
      'unknown food job',
      (d) => {
        d.pops.food.jobs.fisher = d.pops.food.jobs.farmer;
      },
      /unknown job fisher/,
    ],
    [
      'birth rate out of range',
      (d) => {
        d.pops.growth.birthRate = 2;
      },
      /growth\.birthRate/,
    ],
    [
      'unknown polity kind',
      (d) => {
        at(d.polities.notable, 0).kind = 'empire';
      },
      /unknown kind empire/,
    ],
    [
      'duplicate polity name',
      (d) => {
        at(d.polities.notable, 1).name = at(d.polities.notable, 0).name;
      },
      /duplicate name/,
    ],
    [
      'culture group without name syllables',
      (d) => {
        delete d.names.groups.nile;
      },
      /names\.json groups\.nile/,
    ],
    [
      'empty syllable list',
      (d) => {
        const g = d.names.groups.steppe;
        if (g) g.end = [];
      },
      /groups\.steppe\.end/,
    ],
    [
      'tech requiring a later tech',
      (d) => {
        at(d.techs.techs, 5).requires = ['ard_plough'];
      },
      /requires/,
    ],
    [
      'tech with an unknown bonus',
      (d) => {
        at(d.techs.techs, 5).bonus = { magic: 0.1 };
      },
      /unknown bonus magic/,
    ],
    [
      'tech invented by an unknown group',
      (d) => {
        at(d.techs.techs, 5).inventedBy = ['nobody'];
      },
      /inventedBy/,
    ],
    [
      'start tech with a bonus',
      (d) => {
        at(d.techs.techs, 0).bonus = { food: 0.1 };
      },
      /start techs/,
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
