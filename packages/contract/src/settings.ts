// SettingsV1: how the board computes and shows things. Written by the wizard and the gabbai.
// Halachic choices (Shabbat mode, zmanim method, motzash) are the community's, see
// docs/halacha/he/HALACHA.md sections 2, 5 and 11. Defaults follow the stricter option.
import {z} from 'zod';
import {HhMmSchema, IdSchema, Sha256Schema, TzidSchema, checkUniqueIds, isValidTimeZone, text} from './common.ts';

export const SETTINGS_SCHEMA_VERSION = 1;

export const NUSACHIM = ['ashkenaz', 'sefard', 'edot', 'chassidic', 'chabad', 'teiman'] as const;
export const ZMANIM_PROFILES = ['gra', 'orHachaim', 'chazonShamayim', 'baalHatanya'] as const;
export const THEMES = [
  'heichal', 'yerushalayim', 'etz', 'shayish', 'malchut', 'techelet', 'kesef', 'zahav', 'zayit', 'moderni',
  'shamayim', 'amudim', 'etzNerot', 'damesek',
] as const;
export const LAYOUTS = ['classic', 'modern'] as const;

/**
 * Kinds of day a prayer / shiur applies to: exactly the engine's DayType (@luach/engine prayerTimes.ts,
 * dayTypesFor). The most specific type that matches wins (DAY_TYPE_PRIORITY), per prayer name.
 * Weekday names let a shul set e.g. an earlier Shacharit on Monday and Thursday.
 */
export const DAY_TYPES = [
  'weekday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
  'erevShabbat', 'shabbat', 'roshChodesh', 'cholHamoed', 'erevChag', 'chag', 'fast', 'chanukah', 'tishaBav',
] as const;
/** Zmanim the engine computes (@luach/engine ZMAN_KEYS); prayer times can be relative to any of them. */
export const ZMAN_IDS = [
  'alot', 'misheyakir', 'sunrise', 'shmaMGA', 'shmaGRA', 'tfilaMGA', 'tfilaGRA', 'chatzot', 'minchaGedola',
  'minchaKetana', 'plag', 'sunset', 'tzeit', 'tzeitRT', 'chatzotNight',
] as const;
export const DayTypeSchema = z.enum(DAY_TYPES);

/** Zman ids are the engine's keys ("sunset", "alot", "plag"...), not free text. */
export const ZmanIdSchema = z.enum(ZMAN_IDS);

// ---------------------------------------------------------------- prayer times
export const FixedTimeSchema = z.strictObject({
  type: z.literal('fixed'),
  at: HhMmSchema,
});
export const RelativeTimeSchema = z.strictObject({
  type: z.literal('relative'),
  /** e.g. "sunset": "15 minutes before sunset". */
  zman: ZmanIdSchema,
  offsetMin: z.number().int().min(-240).max(240),
  /** Round to this many minutes; 0 or 1 = no rounding. */
  round: z.union([z.literal(0), z.literal(1), z.literal(5), z.literal(10), z.literal(15)]),
  roundDir: z.enum(['down', 'up', 'nearest']),
  /** One time for the whole week (computed from the earliest day), as many shuls print. */
  weekFixed: z.boolean(),
});
export const PrayerTimeSchema = z.discriminatedUnion('type', [FixedTimeSchema, RelativeTimeSchema]);
export type PrayerTime = z.infer<typeof PrayerTimeSchema>;

export const PrayerDefSchema = z.strictObject({
  id: IdSchema,
  name: text(1, 60),
  dayTypes: z.array(DayTypeSchema).min(1).max(DAY_TYPES.length),
  time: PrayerTimeSchema,
});
export type PrayerDef = z.infer<typeof PrayerDefSchema>;

// ---------------------------------------------------------------- sections
export const ShulSchema = z.strictObject({
  name: text(1, 80),
  logoAssetId: Sha256Schema.optional(),
});

export const LocationSchema = z.strictObject({
  source: z.enum(['city', 'manual']),
  cityId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  /** Meters. Negative is valid (Dead Sea, Beit She'an); the engine clamps for hebcal. */
  elevation: z.number().min(-500).max(9000),
  useElevation: z.boolean(),
  tzid: TzidSchema,
  /** Israel schedule: one day Yom Tov, Israeli parsha. */
  il: z.boolean(),
  /** Jerusalem and other walled cities: Purim on 15 Adar. */
  walledCity: z.boolean(),
});

export const CommunitySchema = z.strictObject({
  profile: z.enum(NUSACHIM),
  zmanimProfile: z.enum(ZMANIM_PROFILES),
  omerWord: z.enum(['לעומר', 'בעומר']),
  kiddushLevanaDays: z.union([z.literal(3), z.literal(7)]),
  /** Show Israeli modern days (Yom HaAtzmaut etc.). */
  showModern: z.boolean(),
  tachanunNewDays: z.enum(['say', 'skip', 'community']),
});

export const MotzashSchema = z.strictObject({
  /** deg: sun below horizon (value = degrees, 8.5 typical); mins: fixed minutes after sunset;
   *  rt: Rabbeinu Tam (value = minutes, default 72); orHachaim30: 30 min after tzeit. */
  method: z.enum(['deg', 'mins', 'rt', 'orHachaim30']),
  value: z.number().min(0).max(180).optional(),
});

export const ShabbatModeSchema = z.strictObject({
  /** fixed: one frozen screen (default, the stricter view). rotate: slow pre-set rotation, needs a rav's approval.
   *  off: screen dark for the whole window (HALACHA.md section 7). */
  policy: z.enum(['fixed', 'rotate', 'off']),
  /** Seconds per screen in rotate mode. Never less than 60 (HALACHA.md section 2). */
  rotateSec: z.number().int().min(60).max(3600),
  /** "Approved by Rav ___": required for rotate mode and for a running clock. */
  approvedBy: text(1, 80).optional(),
  /** A running clock during Shabbat. Off by default; only if the rav allowed it explicitly. */
  showClock: z.boolean(),
  /** Enter Shabbat mode this many minutes before candle lighting, so the change happens on a weekday. */
  enterLeadMin: z.number().int().min(0).max(180),
  /** Leave Shabbat mode this many minutes after the chosen motzash time. */
  exitLagMin: z.number().int().min(0).max(180),
});

export const EarlyShabbatSchema = z.strictObject({
  enabled: z.boolean(),
  /** When the early minyan accepts Shabbat (fixed or relative, e.g. plag hamincha). */
  enterAt: PrayerTimeSchema,
  /** Only between these civil dates (MM-DD), e.g. summer. Both or neither. */
  fromMonthDay: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).optional(),
  toMonthDay: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).optional(),
});

export const ShabbatSchema = z.strictObject({
  /** Candle lighting, minutes before sunset (Jerusalem 40, Haifa 30, most 18-22). */
  candleMins: z.number().int().min(0).max(90),
  motzash: MotzashSchema,
  mode: ShabbatModeSchema,
  earlyShabbat: EarlyShabbatSchema.optional(),
});

export const ZmanimSchema = z.strictObject({
  shown: z.array(ZmanIdSchema).max(40),
  /** Per-zman correction in minutes (to match the rav's luach). */
  offsets: z.partialRecord(ZmanIdSchema, z.number().int().min(-120).max(120)),
});

export const ScreenSchema = z.strictObject({
  /** Screen kind id from the board's catalog ("zmanim", "prayers", "omer"...). */
  id: z.string().regex(/^[a-z][a-zA-Z0-9_-]{0,39}$/),
  enabled: z.boolean(),
  order: z.number().int().min(0).max(999),
  durationSec: z.strictObject({
    weekday: z.number().int().min(5).max(3600),
    erev: z.number().int().min(5).max(3600),
    /** Used only in rotate mode on holy days: at least 60 seconds per screen. */
    holy: z.number().int().min(60).max(3600),
  }),
});

export const DisplaySchema = z.strictObject({
  theme: z.enum(THEMES),
  /** Main page: 'classic' = prayers at the sides, message board, clock with zmanim, info strip. */
  layout: z.enum(LAYOUTS),
  /** Only the main page, no rotation (like a fixed printed board). */
  singlePage: z.boolean(),
  /** Seconds per screen on weekdays. */
  rotateSec: z.number().int().min(5).max(300),
  /** A fixed line on the message board, e.g. "נא לא לדבר בשעת התפילה וקריאת התורה". */
  conduct: z.string().max(80).optional(),
  /** Night dimming, pre-set by clock (never by a person or sensor). Both or neither. */
  dimFrom: HhMmSchema.optional(),
  dimTo: HhMmSchema.optional(),
});

export const AlertsSchema = z.strictObject({
  /** Home Front Command (Pikud HaOref) alerts. Shown on Shabbat too (pikuach nefesh). */
  oref: z.boolean(),
  areas: z.array(text(1, 80)).max(50),
});

/** "pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>" (or another "$"-separated scheme). Never a raw PIN. */
export const PinHashSchema = z.string().regex(/^[a-z0-9-]{1,20}\$[A-Za-z0-9+/=$._-]{8,200}$/, 'remotePinHash must be a hashed PIN');

const settingsShape = {
  shul: ShulSchema,
  location: LocationSchema,
  community: CommunitySchema,
  shabbat: ShabbatSchema,
  zmanim: ZmanimSchema,
  prayers: z.array(PrayerDefSchema).max(60),
  screens: z.array(ScreenSchema).max(40),
  display: DisplaySchema,
  remotePinHash: PinHashSchema.optional(),
  alerts: AlertsSchema,
};

/** Object without cross-field rules; used to build the wizard's partial draft. */
export const SettingsV1BaseSchema = z.strictObject(settingsShape);

/** Cross-field rules. Kept separate so partial drafts can reuse the plain sections. */
export function refineSettings(s: z.infer<typeof SettingsV1BaseSchema>, ctx: z.RefinementCtx): void {
  if (!isValidTimeZone(s.location.tzid)) {
    ctx.addIssue({code: 'custom', path: ['location', 'tzid'], message: `unknown time zone "${s.location.tzid}"`});
  }
  if (s.location.source === 'city' && !s.location.cityId) {
    ctx.addIssue({code: 'custom', path: ['location', 'cityId'], message: 'cityId is required when source is "city"'});
  }
  const m = s.shabbat.motzash;
  if (m.method === 'deg' && (m.value === undefined || m.value < 3 || m.value > 20)) {
    ctx.addIssue({code: 'custom', path: ['shabbat', 'motzash', 'value'], message: 'degrees method needs value 3-20'});
  }
  if (m.method === 'mins' && (m.value === undefined || m.value < 10 || m.value > 120)) {
    ctx.addIssue({code: 'custom', path: ['shabbat', 'motzash', 'value'], message: 'minutes method needs value 10-120'});
  }
  if (m.method === 'rt' && m.value !== undefined && (m.value < 50 || m.value > 120)) {
    ctx.addIssue({code: 'custom', path: ['shabbat', 'motzash', 'value'], message: 'Rabbeinu Tam minutes must be 50-120'});
  }
  const mode = s.shabbat.mode;
  if ((mode.policy === 'rotate' || mode.showClock) && !mode.approvedBy) {
    ctx.addIssue({
      code: 'custom', path: ['shabbat', 'mode', 'approvedBy'],
      message: 'rotate mode and a running clock on Shabbat need "approved by Rav ___" (HALACHA.md section 2)',
    });
  }
  const e = s.shabbat.earlyShabbat;
  if (e && (e.fromMonthDay === undefined) !== (e.toMonthDay === undefined)) {
    ctx.addIssue({code: 'custom', path: ['shabbat', 'earlyShabbat'], message: 'fromMonthDay and toMonthDay go together'});
  }
  if ((s.display.dimFrom === undefined) !== (s.display.dimTo === undefined)) {
    ctx.addIssue({code: 'custom', path: ['display'], message: 'dimFrom and dimTo go together'});
  }
  if (Object.keys(s.zmanim.offsets).length > 40) {
    ctx.addIssue({code: 'custom', path: ['zmanim', 'offsets'], message: 'at most 40 offsets'});
  }
  checkUniqueIds(s.prayers, ['prayers'], ctx);
  checkUniqueIds(s.screens, ['screens'], ctx);
}

export const SettingsV1Schema = SettingsV1BaseSchema.superRefine(refineSettings);
export type SettingsV1 = z.infer<typeof SettingsV1Schema>;

/** Sensible starting point (Jerusalem, Ashkenaz, fixed Shabbat screen). The wizard overwrites it. */
export function defaultSettings(): SettingsV1 {
  return {
    shul: {name: 'בית הכנסת'},
    location: {
      source: 'city', cityId: 'jerusalem', lat: 31.778, lon: 35.2354, elevation: 754, useElevation: false,
      tzid: 'Asia/Jerusalem', il: true, walledCity: true,
    },
    community: {
      profile: 'ashkenaz', zmanimProfile: 'gra', omerWord: 'בעומר', kiddushLevanaDays: 3,
      showModern: true, tachanunNewDays: 'community',
    },
    shabbat: {
      candleMins: 40,
      motzash: {method: 'deg', value: 8.5},
      mode: {policy: 'fixed', rotateSec: 90, showClock: false, enterLeadMin: 30, exitLagMin: 10},
    },
    zmanim: {
      shown: ['alot', 'misheyakir', 'sunrise', 'shmaMGA', 'shmaGRA', 'tfilaGRA', 'chatzot', 'minchaGedola', 'minchaKetana', 'plag', 'sunset', 'tzeit'],
      offsets: {},
    },
    prayers: [],
    screens: [],
    display: {theme: 'heichal', layout: 'classic', singlePage: false, rotateSec: 15, conduct: 'נא לא לדבר בשעת התפילה וקריאת התורה'},
    alerts: {oref: false, areas: []},
  };
}
