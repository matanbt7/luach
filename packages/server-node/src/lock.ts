// Holy lock: pure interval logic over absolute instants (HALACHA.md section 3).
//   locked  = now in [enter, exit) of some persisted window
//   stale   = no persisted schedule, or it does not cover [now, now + 24h]  -> fail closed
// The Kotlin server ports these few functions 1:1.
import {SCHEDULE_HORIZON_MS, type HolySchedulePost, type HolyWindow, type LockState} from '@luach/contract';

export type Schedule = Pick<HolySchedulePost, 'validFrom' | 'validTo' | 'windows'>;

interface Span {
  enter: number;
  exit: number;
  kind: HolyWindow['kind'];
  label: string;
}

/** Windows as sorted spans, with touching or overlapping windows merged into one ("mixed" if kinds differ). */
export function mergedSpans(windows: readonly HolyWindow[]): Span[] {
  const spans = windows
    .map((w) => ({enter: Date.parse(w.enter), exit: Date.parse(w.exit), kind: w.kind, label: w.label}))
    .filter((s) => Number.isFinite(s.enter) && Number.isFinite(s.exit) && s.exit > s.enter)
    .sort((a, b) => a.enter - b.enter);
  const out: Span[] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s.enter <= last.exit) {
      last.exit = Math.max(last.exit, s.exit);
      if (last.kind !== s.kind) last.kind = 'mixed';
      if (s.label && !last.label.includes(s.label)) last.label = last.label ? `${last.label} · ${s.label}` : s.label;
    } else {
      out.push({...s});
    }
  }
  return out;
}

export function activeSpan(schedule: Schedule | null, now: number): Span | null {
  if (!schedule) return null;
  return mergedSpans(schedule.windows).find((s) => s.enter <= now && now < s.exit) ?? null;
}

export function isCovered(schedule: Schedule | null, at: number): boolean {
  if (!schedule) return false;
  return Date.parse(schedule.validFrom) <= at && at + SCHEDULE_HORIZON_MS <= Date.parse(schedule.validTo);
}

export function computeLock(schedule: Schedule | null, now: number): LockState {
  const span = activeSpan(schedule, now);
  return {
    locked: span !== null,
    until: span ? new Date(span.exit).toISOString() : null,
    kind: span?.kind ?? null,
    label: span?.label ?? null,
    stale: !isCovered(schedule, now),
    validTo: schedule ? new Date(Date.parse(schedule.validTo)).toISOString() : null,
  };
}

export type Gate = {ok: true} | {ok: false; code: 'HOLY_LOCKED'; until: string} | {ok: false; code: 'LOCK_UNKNOWN'};

/** May a mutation happen at `now`? Locked wins over unknown. */
export function mutationGate(schedule: Schedule | null, now: number): Gate {
  const span = activeSpan(schedule, now);
  if (span) return {ok: false, code: 'HOLY_LOCKED', until: new Date(span.exit).toISOString()};
  if (!isCovered(schedule, now)) return {ok: false, code: 'LOCK_UNKNOWN'};
  return {ok: true};
}

/**
 * Setting the clock. Refused if either the current or the proposed time is inside a window.
 * The proposed time (not the current one) must be covered: a device whose clock was lost in a
 * power cut is "stale" by its own clock, and this is exactly how it gets fixed. If the proposed
 * time is outside the schedule too, the device does not know, and refuses (fail closed).
 */
export function timeGate(schedule: Schedule | null, currentNow: number, proposedNow: number): Gate {
  for (const t of [currentNow, proposedNow]) {
    const span = activeSpan(schedule, t);
    if (span) return {ok: false, code: 'HOLY_LOCKED', until: new Date(span.exit).toISOString()};
  }
  if (!isCovered(schedule, proposedNow)) return {ok: false, code: 'LOCK_UNKNOWN'};
  return {ok: true};
}

/**
 * A new schedule may extend, but never cut short, a window that is in force right now. If the
 * board restarts mid-Shabbat with a bug (or a wrong location) and reposts without the current
 * window, the lock still holds until the old exit.
 */
export function keepActiveWindow(oldSchedule: Schedule | null, next: Schedule, now: number): Schedule {
  const active = activeSpan(oldSchedule, now);
  if (!active) return next;
  const nextActive = activeSpan(next, now);
  if (nextActive && nextActive.exit >= active.exit) return next;
  const kept: HolyWindow = {
    enter: new Date(active.enter).toISOString(),
    exit: new Date(active.exit).toISOString(),
    kind: active.kind,
    label: active.label,
  };
  const windows = mergedSpans([...next.windows, kept]).map((s) => ({
    enter: new Date(s.enter).toISOString(),
    exit: new Date(s.exit).toISOString(),
    kind: s.kind,
    label: s.label.slice(0, 80),
  }));
  return {...next, windows};
}
