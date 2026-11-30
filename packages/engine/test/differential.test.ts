// Differential test: the TypeScript port must produce exactly what the verified lab engine
// (lab/shul-engine.mjs) produces. Every 3rd day of Hebrew years 5784-5790, at local 12:00,
// sunset + 5 min and 23:00, for six shul configurations. Zero diffs allowed.
// Dates compare as ISO strings (JSON), HDate objects as Y-M-D (their lazily cached `rd`
// field is an implementation detail of @hebcal/hdate, not data).
// Slow (~1 min). Skip with LUACH_SKIP_DIFFERENTIAL=1.
import {describe, expect, test} from 'vitest';
import {HDate, months} from '@hebcal/core';
import * as LAB from '../../../lab/shul-engine.mjs';
import * as PORT from '../src/index.ts';
import type {BoardConfig} from '../src/index.ts';

const SKIP = !!process.env.LUACH_SKIP_DIFFERENTIAL;

const CONFIGS: Record<string, BoardConfig> = {
  JLM: {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, candleLightingMins: 40, walledCity: true, nusach: 'ashkenaz'},
  TLV: {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard'},
  KFS: {latitude: 32.175, longitude: 34.90694, elevation: 57, useElevation: true, candleLightingMins: 18, tzid: 'Asia/Jerusalem', il: true, cityName: 'Kfar Saba'},
  BSH: {latitude: 32.49658, longitude: 35.4965, elevation: -120, useElevation: true, zmanimProfile: 'orHachaim', tzid: 'Asia/Jerusalem', il: true, cityName: 'Beit Shean', nusach: 'edot'},
  NYC: {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'},
  LON: {latitude: 51.5074, longitude: -0.1278, tzid: 'Europe/London', il: false},
};

// Fields the port adds on purpose (not in the lab reference):
// shabbat.havdalahExact: exact end of Shabbat (hebcal's havdalah is rounded to the NEAREST minute).
const PORT_ONLY = new Set(['havdalahExact']);
function normalize(k: string, v: unknown): unknown {
  if (PORT_ONLY.has(k)) return undefined;
  if (v && typeof v === 'object' && 'yy' in v && 'mm' in v && 'dd' in v) {
    const h = v as {yy: number; mm: number; dd: number};
    return `HDate(${h.yy}-${h.mm}-${h.dd})`;
  }
  return v;
}
const ser = (x: unknown): string => JSON.stringify(x, normalize);

function firstDiff(a: unknown, b: unknown, path = ''): string | null {
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return `${path}: lab=${JSON.stringify(a)} port=${JSON.stringify(b)}`;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
    if (d) return d;
  }
  return null;
}

describe.skipIf(SKIP)('differential: lab engine vs TypeScript port', () => {
  for (const [name, cfg] of Object.entries(CONFIGS)) {
    test(`${name}: boardData identical, every 3rd day of 5784-5790 x 3 instants`, () => {
      const start = new HDate(1, months.TISHREI, 5784);
      const end = new HDate(1, months.TISHREI, 5791);
      const diffs: string[] = [];
      let compared = 0;
      for (let hd = start; hd.deltaDays(end) < 0; hd = hd.add(3)) {
        const civil = PORT.civilOfHd(hd);
        const sunset = PORT.zmanOn(civil, cfg, 'sunset')!;
        const instants = [
          PORT.zonedTime(civil, 12, 0, cfg.tzid),
          new Date(sunset.getTime() + 5 * 60000),
          PORT.zonedTime(civil, 23, 0, cfg.tzid),
        ];
        for (const now of instants) {
          const a = ser(LAB.boardData(now, cfg));
          const b = ser(PORT.boardData(now, cfg));
          compared++;
          if (a !== b && diffs.length < 10) diffs.push(`${now.toISOString()} ${firstDiff(JSON.parse(a), JSON.parse(b))}`);
        }
      }
      expect(compared).toBeGreaterThan(2500);
      expect(diffs).toEqual([]);
    });
  }
});

// Sanity: the comparison can fail (serialisation is not trivially equal).
test('differential comparison detects a real difference', () => {
  const now = PORT.zonedTime({y: 2026, m: 12, d: 4}, 12, 0, 'Asia/Jerusalem');
  const a = ser(LAB.boardData(now, CONFIGS.JLM!));
  expect(a.length).toBeGreaterThan(2000);
  expect(a).toBe(ser(PORT.boardData(now, CONFIGS.JLM!)));
  expect(a).not.toBe(ser(PORT.boardData(now, {...CONFIGS.JLM!, candleLightingMins: 30})));
  expect(a).not.toBe(ser(PORT.boardData(new Date(now.getTime() + 86400000), CONFIGS.JLM!)));
});

// Sanity: the instants above really are local noon / 23:00 in the shul's zone.
test('zonedTime gives the requested wall-clock time', () => {
  for (const cfg of Object.values(CONFIGS)) {
    const t = PORT.zonedTime({y: 2027, m: 3, d: 26}, 23, 0, cfg.tzid);
    const hm = new Intl.DateTimeFormat('en-GB', {timeZone: cfg.tzid, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(t);
    expect(hm).toBe('23:00');
  }
});
