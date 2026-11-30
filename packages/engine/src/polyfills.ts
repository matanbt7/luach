// Runtime shims for old WebViews (target Chromium 90). Imported FIRST by every module that
// pulls in @hebcal/leyning or @hebcal/learning, so it is evaluated before them.
//
// structuredClone is Chrome 98+. @hebcal/learning calls it at MODULE LOAD (rambam3Base.js) and
// @hebcal/leyning calls it when building holiday / special-Shabbat readings. Without this shim
// the whole engine fails to load on Chromium < 98. hebcal only clones plain data (aliyot,
// arrays of strings/numbers), so a plain deep clone is an exact substitute there.

/** Deep clone of plain data: primitives, arrays, plain objects, Date, Map, Set. */
export function clonePlain<T>(value: T): T {
  const seen = new Map<unknown, unknown>();
  const walk = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return seen.get(v);
    if (v instanceof Date) return new Date(v.getTime());
    if (Array.isArray(v)) {
      const out: unknown[] = [];
      seen.set(v, out);
      for (let i = 0; i < v.length; i++) out[i] = walk(v[i]);
      return out;
    }
    if (v instanceof Map) {
      const out = new Map();
      seen.set(v, out);
      v.forEach((val, key) => out.set(walk(key), walk(val)));
      return out;
    }
    if (v instanceof Set) {
      const out = new Set();
      seen.set(v, out);
      v.forEach(val => out.add(walk(val)));
      return out;
    }
    const out: Record<string, unknown> = {};
    seen.set(v, out);
    for (const k of Object.keys(v)) out[k] = walk((v as Record<string, unknown>)[k]);
    return out;
  };
  return walk(value) as T;
}

const g = globalThis as {structuredClone?: unknown};
if (typeof g.structuredClone !== 'function') g.structuredClone = clonePlain;
