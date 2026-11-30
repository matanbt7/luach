import {HDate, months} from '@hebcal/core';

/**
 * Day of Chanukah (1-8) for a Hebrew date, or null. 25 Kislev .. 2 or 3 Tevet.
 * Kislev and Tevet are in the same Hebrew year (the year starts in Tishrei), so 25 Kislev
 * of hd's own year is always the start (the lab had a dead ternary here; removed).
 */
export function chanukahDay(hd: HDate): number | null {
  const start = new HDate(25, months.KISLEV, hd.getFullYear());
  const n = hd.deltaDays(start) + 1;
  return n >= 1 && n <= 8 ? n : null;
}

/** Candles to light on the evening of this CIVIL day (1-8), or null. Evening of 24 Kislev = 1. */
export function chanukahCandlesTonight(civilHd: HDate): number | null {
  return chanukahDay(civilHd.next());
}
