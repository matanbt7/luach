import {describe, expect, it} from 'vitest';
import {computeLock, keepActiveWindow, mergedSpans, mutationGate, timeGate, type Schedule} from '../src/lock.ts';

const H = 3600_000;
const D = 24 * H;
const T = Date.UTC(2026, 11, 4, 12, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const win = (enter: number, exit: number, kind: 'shabbat' | 'yomtov' | 'mixed' = 'shabbat', label = '') => ({enter: iso(enter), exit: iso(exit), kind, label});
const sched = (windows: Schedule['windows'], from = T - D, to = T + 120 * D): Schedule => ({validFrom: iso(from), validTo: iso(to), windows});

describe('computeLock', () => {
  const s = sched([win(T, T + 26 * H)]);

  it('enter is inclusive, exit exclusive', () => {
    expect(computeLock(s, T - 1).locked).toBe(false);
    expect(computeLock(s, T)).toMatchObject({locked: true, until: iso(T + 26 * H), kind: 'shabbat', stale: false});
    expect(computeLock(s, T + 26 * H - 1).locked).toBe(true);
    expect(computeLock(s, T + 26 * H).locked).toBe(false);
  });

  it('is stale without a schedule, before validFrom, or within 24h of validTo', () => {
    expect(computeLock(null, T)).toMatchObject({locked: false, stale: true, validTo: null});
    expect(computeLock(s, T - 2 * D).stale).toBe(true);
    expect(computeLock(s, T + 119 * D - 1).stale).toBe(false);
    expect(computeLock(s, T + 119 * D + 1).stale).toBe(true);
  });

  it('touching windows merge into one lock (Shabbat followed by Yom Tov)', () => {
    const chain = sched([win(T, T + 26 * H, 'shabbat', 'שבת'), win(T + 26 * H, T + 50 * H, 'yomtov', 'שבועות')]);
    expect(computeLock(chain, T + H)).toMatchObject({until: iso(T + 50 * H), kind: 'mixed', label: 'שבת · שבועות'});
    expect(mergedSpans(chain.windows)).toHaveLength(1);
  });
});

describe('gates', () => {
  const s = sched([win(T, T + 26 * H)]);

  it('mutationGate: locked beats unknown', () => {
    expect(mutationGate(s, T + H)).toEqual({ok: false, code: 'HOLY_LOCKED', until: iso(T + 26 * H)});
    expect(mutationGate(s, T - H)).toEqual({ok: true});
    expect(mutationGate(null, T)).toEqual({ok: false, code: 'LOCK_UNKNOWN'});
    expect(mutationGate(sched([win(T, T + H)], T - D, T + 2 * H), T + H / 2).ok).toBe(false);
  });

  it('timeGate checks the current and the proposed time', () => {
    expect(timeGate(s, T + H, T - H)).toMatchObject({code: 'HOLY_LOCKED'}); // now is holy
    expect(timeGate(s, T - H, T + H)).toMatchObject({code: 'HOLY_LOCKED'}); // target is holy
    expect(timeGate(s, T - 400 * D, T - H)).toEqual({ok: true}); // lost clock, fixable
    expect(timeGate(s, T - H, T + 300 * D)).toEqual({ok: false, code: 'LOCK_UNKNOWN'});
  });
});

describe('keepActiveWindow', () => {
  it('a repost cannot remove or shorten the window in force', () => {
    const old = sched([win(T, T + 26 * H, 'shabbat', 'שבת')]);
    const kept = keepActiveWindow(old, sched([]), T + H);
    expect(computeLock(kept, T + H)).toMatchObject({locked: true, until: iso(T + 26 * H)});
    const shorter = keepActiveWindow(old, sched([win(T, T + 2 * H)]), T + H);
    expect(computeLock(shorter, T + H).until).toBe(iso(T + 26 * H));
  });

  it('may extend it, and does nothing outside a window', () => {
    const old = sched([win(T, T + 26 * H)]);
    const longer = sched([win(T, T + 50 * H, 'mixed')]);
    expect(keepActiveWindow(old, longer, T + H)).toBe(longer);
    const next = sched([]);
    expect(keepActiveWindow(old, next, T - H)).toBe(next);
    expect(keepActiveWindow(null, next, T + H)).toBe(next);
  });
});
