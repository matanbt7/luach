import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';
import {
  BatchRequestSchema, ContentV1Schema, DOC_SPECS, ERROR_CODES, ERROR_STATUS, HolySchedulePostSchema, PairRequestSchema,
  SchemaVersionError, SettingsV1Schema, TimeRequestSchema, WizardDocSchema, currentSchemaVersion, defaultContent,
  defaultSettings, defaultWizard, migrate, type DocEnvelope, type SettingsV1,
} from '../src/index.ts';

const here = dirname(fileURLToPath(import.meta.url));

function settingsWith(patch: (s: SettingsV1) => void): unknown {
  const s = defaultSettings();
  patch(s);
  return s;
}

describe('SettingsV1', () => {
  it('defaults are valid', () => {
    expect(SettingsV1Schema.safeParse(defaultSettings()).success).toBe(true);
  });

  it('rejects rotateSec under 60', () => {
    const r = SettingsV1Schema.safeParse(settingsWith((s) => { s.shabbat.mode.rotateSec = 10; }));
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.path).toEqual(['shabbat', 'mode', 'rotateSec']);
  });

  it('rotate mode and a running clock need a rav approval', () => {
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shabbat.mode.policy = 'rotate'; })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shabbat.mode.showClock = true; })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => {
      s.shabbat.mode.policy = 'rotate';
      s.shabbat.mode.approvedBy = 'הרב כהן';
    })).success).toBe(true);
  });

  it('rejects unknown keys, unknown time zones and bad motzash values', () => {
    expect(SettingsV1Schema.safeParse({...defaultSettings(), extra: 1}).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.location.tzid = 'Mars/Olympus'; })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shabbat.motzash = {method: 'deg'}; })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shabbat.motzash = {method: 'mins', value: 200}; })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shabbat.motzash = {method: 'orHachaim30'}; })).success).toBe(true);
  });

  it('bounds strings and arrays', () => {
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shul.name = 'א'.repeat(81); })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.shul.name = 'a\u0007b'; })).success).toBe(false);
    const prayer = {id: 'p', name: 'שחרית', dayTypes: ['weekday' as const], time: {type: 'fixed' as const, at: '06:30'}};
    expect(SettingsV1Schema.safeParse(settingsWith((s) => {
      s.prayers = Array.from({length: 61}, (_, i) => ({...prayer, id: `p${i}`}));
    })).success).toBe(false);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.prayers = [prayer, prayer]; })).success).toBe(false);
  });

  it('validates prayer times', () => {
    const rel = {type: 'relative', zman: 'sunset', offsetMin: -15, round: 5, roundDir: 'down', weekFixed: true} as const;
    expect(SettingsV1Schema.safeParse(settingsWith((s) => {
      s.prayers = [{id: 'mincha', name: 'מנחה', dayTypes: ['weekday'], time: rel}];
    })).success).toBe(true);
    expect(SettingsV1Schema.safeParse(settingsWith((s) => {
      s.prayers = [{id: 'm', name: 'מנחה', dayTypes: ['weekday'], time: {type: 'fixed', at: '25:00'}}];
    })).success).toBe(false);
  });

  it('screens: holy duration at least 60 s', () => {
    const screen = {id: 'zmanim', enabled: true, order: 1, durationSec: {weekday: 20, erev: 20, holy: 30}};
    expect(SettingsV1Schema.safeParse(settingsWith((s) => { s.screens = [screen]; })).success).toBe(false);
  });
});

describe('ContentV1', () => {
  const msg = {id: 'm1', text: 'שיעור הערב בשעה 20:00', shabbatOk: true, kind: 'shiur'};

  it('defaults are valid', () => {
    expect(ContentV1Schema.safeParse(defaultContent()).success).toBe(true);
  });

  it('accepts a normal message', () => {
    expect(ContentV1Schema.safeParse({...defaultContent(), messages: [msg]}).success).toBe(true);
  });

  it('has no ad kind (HALACHA.md section 4)', () => {
    expect(ContentV1Schema.safeParse({...defaultContent(), messages: [{...msg, kind: 'ad'}]}).success).toBe(false);
  });

  it('caps message text at 280 chars', () => {
    expect(ContentV1Schema.safeParse({...defaultContent(), messages: [{...msg, text: 'x'.repeat(281)}]}).success).toBe(false);
    expect(ContentV1Schema.safeParse({...defaultContent(), messages: [{...msg, text: 'x'.repeat(280)}]}).success).toBe(true);
  });

  it('checks from < until and unique ids', () => {
    const bad = {...msg, from: '2026-12-05T10:00:00Z', until: '2026-12-04T10:00:00Z'};
    expect(ContentV1Schema.safeParse({...defaultContent(), messages: [bad]}).success).toBe(false);
    expect(ContentV1Schema.safeParse({...defaultContent(), messages: [msg, msg]}).success).toBe(false);
  });

  it('yahrzeit dates: hebrew or civil', () => {
    const y = {id: 'y1', name: 'ר׳ משה בן יעקב', showDaysBefore: 3};
    expect(ContentV1Schema.safeParse({...defaultContent(), yahrzeits: [{...y, date: {type: 'hebrew', day: 7, month: 12}}]}).success).toBe(true);
    expect(ContentV1Schema.safeParse({...defaultContent(), yahrzeits: [{...y, date: {type: 'civil', date: '2020-03-01', afterSunset: true}}]}).success).toBe(true);
    expect(ContentV1Schema.safeParse({...defaultContent(), yahrzeits: [{...y, date: {type: 'hebrew', day: 31, month: 1}}]}).success).toBe(false);
  });

  it('donation links must be https', () => {
    expect(ContentV1Schema.safeParse({...defaultContent(), donationQr: [{id: 'd', label: 'תרומה', url: 'javascript:alert(1)'}]}).success).toBe(false);
  });
});

describe('WizardDoc', () => {
  it('accepts a partial draft', () => {
    expect(WizardDocSchema.safeParse(defaultWizard()).success).toBe(true);
    expect(WizardDocSchema.safeParse({step: 2, draft: {shul: {name: 'x'}, location: {lat: 31}}, updatedBy: 'phone:ab12'}).success).toBe(true);
    expect(WizardDocSchema.safeParse({step: 9, draft: {}, updatedBy: 'tv'}).success).toBe(false);
  });
});

describe('holy schedule', () => {
  const w = (enter: string, exit: string) => ({enter, exit, kind: 'shabbat' as const, label: 'שבת'});
  it('accepts sorted windows', () => {
    expect(HolySchedulePostSchema.safeParse({
      validFrom: '2026-12-01T00:00:00Z', validTo: '2027-04-01T00:00:00Z',
      windows: [w('2026-12-04T13:30:00Z', '2026-12-05T16:00:00Z'), w('2026-12-11T13:30:00Z', '2026-12-12T16:00:00Z')],
    }).success).toBe(true);
  });
  it('rejects overlapping, reversed, too long, or local-time windows', () => {
    const base = {validFrom: '2026-12-01T00:00:00Z', validTo: '2027-04-01T00:00:00Z'};
    expect(HolySchedulePostSchema.safeParse({...base, windows: [w('2026-12-04T13:30:00Z', '2026-12-05T16:00:00Z'), w('2026-12-05T10:00:00Z', '2026-12-05T18:00:00Z')]}).success).toBe(false);
    expect(HolySchedulePostSchema.safeParse({...base, windows: [w('2026-12-05T16:00:00Z', '2026-12-04T13:30:00Z')]}).success).toBe(false);
    expect(HolySchedulePostSchema.safeParse({...base, windows: [w('2026-12-04T13:30:00Z', '2026-12-10T16:00:00Z')]}).success).toBe(false);
    expect(HolySchedulePostSchema.safeParse({...base, windows: [w('2026-12-04T13:30:00', '2026-12-05T16:00:00')]}).success).toBe(false);
    expect(HolySchedulePostSchema.safeParse({...base, validTo: '2026-11-01T00:00:00Z', windows: []}).success).toBe(false);
  });
});

describe('migrations', () => {
  it('v0 fixture (lab BoardConfig) migrates to a valid SettingsV1', () => {
    const v0 = JSON.parse(readFileSync(join(here, 'fixtures', 'settings-v0.json'), 'utf8')) as DocEnvelope;
    const frozen = structuredClone(v0);
    const v1 = migrate<SettingsV1>('settings', v0);
    expect(v0).toEqual(frozen); // pure
    expect(v1.rev).toBe(7);
    expect(v1.schemaVersion).toBe(currentSchemaVersion('settings'));
    const parsed = SettingsV1Schema.safeParse(v1.data);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect(v1.data.shul.name).toBe('אהל משה');
    expect(v1.data.location).toMatchObject({source: 'manual', lat: 32.175, lon: 34.90694, elevation: 57, useElevation: true, il: true});
    expect(v1.data.community.profile).toBe('sefard');
    expect(v1.data.shabbat.candleMins).toBe(18);
    expect(v1.data.shabbat.motzash).toEqual({method: 'mins', value: 42});
    expect(v1.data.shabbat.mode.policy).toBe('fixed'); // the stricter default
  });

  it('current version is a no-op', () => {
    const doc = {rev: 3, schemaVersion: 1, data: defaultContent()};
    expect(migrate('content', doc)).toEqual(doc);
  });

  it('rejects a schemaVersion newer than supported', () => {
    expect(() => migrate('settings', {rev: 1, schemaVersion: 99, data: {}})).toThrow(SchemaVersionError);
    try {
      migrate('settings', {rev: 1, schemaVersion: 2, data: {}});
    } catch (e) {
      expect((e as SchemaVersionError).code).toBe('SCHEMA_TOO_NEW');
    }
    expect(() => migrate('content', {rev: 1, schemaVersion: 0, data: {}})).toThrow(/too old/);
  });

  it('every doc spec default validates', () => {
    for (const spec of Object.values(DOC_SPECS)) expect(spec.schema.safeParse(spec.empty()).success).toBe(true);
  });
});

describe('API DTOs', () => {
  it('pair request needs exactly one of code / nonce', () => {
    expect(PairRequestSchema.safeParse({code: '123456', clientName: 'phone'}).success).toBe(true);
    expect(PairRequestSchema.safeParse({nonce: 'abcdefghijklmnopqrstuv', clientName: 'phone'}).success).toBe(true);
    expect(PairRequestSchema.safeParse({code: '123456', nonce: 'abcdefghijklmnopqrstuv', clientName: 'phone'}).success).toBe(false);
    expect(PairRequestSchema.safeParse({code: '12345', clientName: 'phone'}).success).toBe(false);
  });

  it('time request', () => {
    expect(TimeRequestSchema.safeParse({clientNow: Date.UTC(2026, 11, 1), rttMs: 40}).success).toBe(true);
    expect(TimeRequestSchema.safeParse({adjustMs: 60_000}).success).toBe(true);
    expect(TimeRequestSchema.safeParse({clientNow: 5}).success).toBe(false);
  });

  it('batch: each doc once', () => {
    const d = {name: 'content', schemaVersion: 1, data: defaultContent()};
    expect(BatchRequestSchema.safeParse({docs: [d]}).success).toBe(true);
    expect(BatchRequestSchema.safeParse({docs: [d, d]}).success).toBe(false);
  });

  it('error codes cover the plan and map to HTTP statuses', () => {
    for (const code of ['PAIR_INVALID', 'PAIR_RATE_LIMIT', 'UNAUTHORIZED', 'VALIDATION', 'NOT_FOUND'] as const) {
      expect(ERROR_CODES).toContain(code);
    }
    expect(ERROR_STATUS.REV_CONFLICT).toBe(409);
    expect(ERROR_STATUS.HOLY_LOCKED).toBe(423);
    expect(ERROR_STATUS.TOO_LARGE).toBe(413);
    expect(ERROR_STATUS.LOCK_UNKNOWN).toBe(503);
  });

  it('JSON Schema export works for the stored documents', () => {
    const s = z.toJSONSchema(SettingsV1Schema, {unrepresentable: 'any'}) as {properties: Record<string, unknown>};
    expect(Object.keys(s.properties)).toEqual(expect.arrayContaining(['shul', 'location', 'shabbat', 'screens']));
    const c = JSON.stringify(z.toJSONSchema(ContentV1Schema, {unrepresentable: 'any'}));
    expect(c).toContain('"simcha"');
    expect(c).not.toContain('"ad"');
  });
});
