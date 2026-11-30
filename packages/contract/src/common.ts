// Shared primitives. Every string and array has an upper bound: the device server validates
// untrusted input from the LAN with these schemas, so nothing may be unbounded.
import {z} from 'zod';

/** Client-generated id for list items (messages, prayers, screens...). */
export const IdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'id: 1-40 chars of A-Z a-z 0-9 _ -');

/** Wall-clock time of day, 24h: "07:05", "23:59". */
export const HhMmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM (00:00-23:59)');

/** Civil date "2026-12-04". */
export const DateSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'date must be YYYY-MM-DD');

/** An instant with an explicit offset or Z: "2026-12-04T15:52:00+02:00". */
export const InstantSchema = z.iso.datetime({offset: true});

/** Lower-case hex SHA-256: the id of an uploaded asset (image). */
export const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'sha256 must be 64 lower-case hex chars');

/** Free text shown on the board. Control characters are rejected (they break layout and logs). */
export const text = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/, 'control characters are not allowed');

/** IANA time zone id, e.g. "Asia/Jerusalem". The server additionally checks it with Intl. */
export const TzidSchema = z.string().regex(/^[A-Za-z]+(?:[/_+-][A-Za-z0-9]+)*$/, 'tzid must be an IANA zone').max(64);

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: tz});
    return true;
  } catch {
    return false;
  }
}

/** Adds an issue for every duplicated `id` in a list. */
export function checkUniqueIds(list: ReadonlyArray<{id: string}>, path: (string | number)[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  list.forEach((item, i) => {
    if (seen.has(item.id)) ctx.addIssue({code: 'custom', path: [...path, i, 'id'], message: `duplicate id "${item.id}"`});
    seen.add(item.id);
  });
}
