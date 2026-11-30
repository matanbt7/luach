import {describe, expect, it} from 'vitest';
import {HDate} from '@hebcal/core';
import {ZMAN_KEYS, ZMAN_ROUNDING, fmtTimeRounded, shabbatTimes, zmanText, zmanimFor, type BoardConfig} from '../src/index';

const TZ = 'Asia/Jerusalem';
const KFS: BoardConfig = {latitude: 32.175, longitude: 34.90694, elevation: 57, useElevation: true, tzid: TZ, il: true, nusach: 'ashkenaz', candleLightingMins: 18};
const toMin = (s: string): number => { const [h, m] = s.split(':').map(Number); return h! * 60 + m!; };
const wallMin = (d: Date): number => {
  const p = new Intl.DateTimeFormat('en-GB', {timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(d);
  const g = (t: string): number => +(p.find(x => x.type === t)?.value ?? 0);
  return g('hour') * 60 + g('minute') + g('second') / 60 + (d.getUTCMilliseconds() / 60000);
};

describe('display rounding (l\'chumra)', () => {
  it('fmtTimeRounded: up adds a minute only when there are seconds', () => {
    const exact = new Date(Date.UTC(2026, 10, 30, 15, 14, 0));
    const secs = new Date(Date.UTC(2026, 10, 30, 15, 14, 30));
    expect(fmtTimeRounded(exact, TZ, 'up')).toBe('17:14');
    expect(fmtTimeRounded(secs, TZ, 'up')).toBe('17:15');
    expect(fmtTimeRounded(secs, TZ, 'down')).toBe('17:14');
  });

  it('every zman key has a rounding direction', () => {
    for (const k of ZMAN_KEYS) expect(ZMAN_ROUNDING[k]).toMatch(/^(up|down)$/);
  });

  it('a whole year: start times never shown early, deadlines never shown late', () => {
    let d = new HDate(1, 'Tishrei', 5787);
    for (let i = 0; i < 385; i++, d = d.next()) {
      const g = d.greg();
      const civil = {y: g.getFullYear(), m: g.getMonth() + 1, d: g.getDate()};
      for (const z of zmanimFor(civil, KFS)) {
        const shown = toMin(zmanText(z.key, z.time, TZ));
        const real = wallMin(z.time);
        if (ZMAN_ROUNDING[z.key] === 'up') expect(shown).toBeGreaterThanOrEqual(real - 1e-9);
        else expect(shown).toBeLessThanOrEqual(real + 1e-9);
        expect(Math.abs(shown - real)).toBeLessThan(1);
      }
    }
  });

  it('end of Shabbat rounded up agrees with hebcal\'s havdalah minute', () => {
    let sat = new HDate(5, 'Tishrei', 5787);
    while (sat.getDay() !== 6) sat = sat.next();
    for (let i = 0; i < 52; i++, sat = sat.add(7)) {
      const t = shabbatTimes(sat, KFS);
      const tz = zmanimFor({y: sat.greg().getFullYear(), m: sat.greg().getMonth() + 1, d: sat.greg().getDate()}, KFS, {keys: ['tzeit']})[0]!;
      const shown = fmtTimeRounded(t.havdalahExact, TZ, 'up');
      expect(shown).toBe(zmanText('tzeit', tz.time, TZ));
      expect(toMin(shown)).toBeGreaterThanOrEqual(wallMin(t.havdalahExact) - 1e-9);
      expect(toMin(shown)).toBeGreaterThanOrEqual(toMin(fmtTimeRounded(t.havdalah, TZ, 'down')));
    }
  });
});
