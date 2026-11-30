import { describe, expect, test } from 'vitest';
import type { ProvinceAsset } from '../../src/render/map';
import { provinceSummary } from '../../src/ui/panel';

const base: ProvinceAsset = {
  id: 0,
  name: 'Lazio',
  country: 'Italy',
  areaKm2: 30_000,
  polygons: [],
};

describe('provinceSummary', () => {
  test('shows the modern name and country', () => {
    expect(provinceSummary(base)).toEqual({ title: 'Lazio', subtitle: 'Italy (modern)' });
  });

  test('lists merged microstates', () => {
    const p = { ...base, name: 'Perugia', otherCountries: ['San Marino', 'Vatican'] };
    expect(provinceSummary(p).subtitle).toBe('Italy (modern, incl. San Marino, Vatican)');
  });
});
