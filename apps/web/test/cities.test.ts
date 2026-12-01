// The city list drives every zman: an entry with another city's coordinates is silent and dangerous
// (found 1.12.2026: "אריאל" carried Jerusalem's data and English name).
import {describe, expect, it} from 'vitest';
import {CITIES, cityId} from '../src/config';

describe('city list', () => {
  it('ids, GeoNames ids and Hebrew names are unique', () => {
    const dup = (xs: unknown[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
    expect(dup(CITIES.map(cityId))).toEqual([]);
    expect(dup(CITIES.map(c => (c as {geonameid?: number}).geonameid).filter(Boolean))).toEqual([]);
    expect(dup(CITIES.map(c => c.he))).toEqual([]);
  });
  it('no two cities share coordinates', () => {
    const keys = CITIES.map(c => `${c.latitude.toFixed(3)},${c.longitude.toFixed(3)}`);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });
});
