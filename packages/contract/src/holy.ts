// Holy windows: the instants between which the device refuses every change (HALACHA.md section 3).
// The board computes them with @luach/engine and posts ~120 days of them to /internal/holy-windows.
// The server only does interval arithmetic on absolute instants, so it needs no calendar code
// (and the Kotlin server stays tiny).
import {z} from 'zod';
import {InstantSchema, text} from './common.ts';

export const HOLY_KINDS = ['shabbat', 'yomtov', 'mixed'] as const;

export const HolyWindowSchema = z.strictObject({
  /** Lock starts (enterLeadMin before candle lighting). Inclusive. */
  enter: InstantSchema,
  /** Lock ends (motzash + exitLagMin). Exclusive. */
  exit: InstantSchema,
  kind: z.enum(HOLY_KINDS),
  /** "שבת פרשת וישב", "ראש השנה ושבת". */
  label: text(0, 80),
});
export type HolyWindow = z.infer<typeof HolyWindowSchema>;

/** A single window may span at most this long (3-day Yom Tov abroad + lead/lag fits easily). */
export const MAX_WINDOW_MS = 4 * 24 * 3600_000;
/** The schedule must reach at least this far past "now", or the lock state is unknown (fail closed). */
export const SCHEDULE_HORIZON_MS = 24 * 3600_000;
/** Upper bound on the schedule's span (the board posts ~120 days). */
export const MAX_SCHEDULE_SPAN_MS = 400 * 24 * 3600_000;

/**
 * Body of POST /internal/holy-windows. [validFrom, validTo] is the range the board computed:
 * inside it, "no window covers now" positively means "not a holy time". Outside it the device
 * does not know, and refuses changes (503 LOCK_UNKNOWN).
 */
export const HolySchedulePostSchema = z
  .strictObject({
    validFrom: InstantSchema,
    validTo: InstantSchema,
    windows: z.array(HolyWindowSchema).max(200),
  })
  .superRefine((s, ctx) => {
    const from = Date.parse(s.validFrom);
    const to = Date.parse(s.validTo);
    if (!(to > from)) ctx.addIssue({code: 'custom', path: ['validTo'], message: 'validTo must be after validFrom'});
    if (to - from > MAX_SCHEDULE_SPAN_MS) ctx.addIssue({code: 'custom', path: ['validTo'], message: 'schedule spans more than 400 days'});
    let prevExit = -Infinity;
    s.windows.forEach((w, i) => {
      const enter = Date.parse(w.enter);
      const exit = Date.parse(w.exit);
      if (!(exit > enter)) ctx.addIssue({code: 'custom', path: ['windows', i, 'exit'], message: 'exit must be after enter'});
      if (exit - enter > MAX_WINDOW_MS) ctx.addIssue({code: 'custom', path: ['windows', i], message: 'window longer than 4 days'});
      if (enter < prevExit) ctx.addIssue({code: 'custom', path: ['windows', i, 'enter'], message: 'windows must be sorted and must not overlap'});
      prevExit = Math.max(prevExit, exit);
    });
  });
export type HolySchedulePost = z.infer<typeof HolySchedulePostSchema>;
