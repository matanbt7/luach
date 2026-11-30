// Old-WebView safety (target Chromium 90).
// structuredClone is Chrome 98+; @hebcal/learning calls it at module load and @hebcal/leyning at
// call time, so without src/polyfills.ts the engine does not even load on Chromium < 98.
import {describe, expect, test} from 'vitest';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {HDate, months} from '@hebcal/core';
import {getLeyningOnDate} from '@hebcal/leyning';
import * as E from '../src/index.ts';

describe('structuredClone shim', () => {
  test('clonePlain deep-copies plain data', () => {
    const src = {a: [1, 'x', {k: 'Exodus', b: '12:1', e: '12:20', v: 20}], d: new Date(5), m: new Map([[1, {z: 2}]]), s: new Set([1, 2]), n: null, u: undefined};
    const c = E.clonePlain(src);
    expect(c).toEqual(src);
    expect(c.a).not.toBe(src.a);
    expect(c.a[2]).not.toBe(src.a[2]);
    expect(c.d).not.toBe(src.d);
    const cyc: {self?: unknown} = {};
    cyc.self = cyc;
    const cc = E.clonePlain(cyc);
    expect(cc.self).toBe(cc);
  });

  test('leyning with the shim equals leyning with native structuredClone (every Shabbat + holiday, 5786-5788, IL+Diaspora)', () => {
    const native = globalThis.structuredClone;
    const days: HDate[] = [];
    for (let d = new HDate(1, months.TISHREI, 5786); d.getFullYear() < 5789; d = d.next()) days.push(d);
    const run = (): string => JSON.stringify(days.flatMap(d => [getLeyningOnDate(d, true, false, E.HE), getLeyningOnDate(d, false, false, E.HE)]));
    const a = run();
    try {
      (globalThis as {structuredClone: unknown}).structuredClone = E.clonePlain;
      expect(run()).toBe(a);
    } finally {
      globalThis.structuredClone = native;
    }
  });
});

// Bundle the engine for chrome90 with the lab's esbuild and load it in a fresh JS realm that has
// no structuredClone (like Chromium 90). Skipped if esbuild is not installed under lab/.
const req = createRequire(import.meta.url);
let esbuild: {buildSync: (o: object) => {outputFiles: {text: string}[]}} | null = null;
try { esbuild = req(req.resolve('esbuild', {paths: [fileURLToPath(new URL('../../../lab/', import.meta.url))]})); } catch { esbuild = null; }

test.skipIf(!esbuild)('engine bundles for chrome90 and runs in a realm without structuredClone', () => {
  const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url)).replace(/\\/g, '/');
  const r = esbuild!.buildSync({
    stdin: {contents: `import * as E from '${entry}'; globalThis.E = E;`, resolveDir: fileURLToPath(new URL('..', import.meta.url)), loader: 'ts'},
    bundle: true, format: 'iife', target: ['chrome90'], write: false, logLevel: 'silent',
    nodePaths: [fileURLToPath(new URL('../../../node_modules/', import.meta.url))],
  });
  const ctx = vm.createContext({});
  expect(vm.runInContext('typeof structuredClone', ctx)).toBe('undefined');
  vm.runInContext(r.outputFiles[0]!.text, ctx);
  const out = vm.runInContext(`
    const cfg = {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true};
    JSON.stringify(E.boardData(new Date('2027-04-23T16:30:00Z'), cfg));
  `, ctx) as string;
  const native = JSON.stringify(E.boardData(new Date('2027-04-23T16:30:00Z'), {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true}));
  expect(out).toBe(native);
});
