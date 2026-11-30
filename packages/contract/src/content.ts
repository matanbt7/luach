// ContentV1: what the gabbai types (messages, yahrzeits, shiurim...).
// HALACHA.md section 4: there are no ads in the product at all, so there is no 'ad' message kind.
// Donors and donation QR codes are separate lists flagged commercial: the board hides them on
// every holy day, and no setting can turn that off.
import {z} from 'zod';
import {DateSchema, IdSchema, InstantSchema, checkUniqueIds, text} from './common.ts';
import {DayTypeSchema, PrayerTimeSchema} from './settings.ts';

export const CONTENT_SCHEMA_VERSION = 1;

/** Lists the board must never show inside a holy window. Not configurable. */
export const COMMERCIAL_CONTENT_KEYS = ['donors', 'donationQr'] as const;

export const MESSAGE_KINDS = ['info', 'simcha', 'shiur'] as const;

export const MessageSchema = z.strictObject({
  id: IdSchema,
  text: text(1, 280),
  /** Shown from / until this instant (inclusive / exclusive). */
  from: InstantSchema.optional(),
  until: InstantSchema.optional(),
  /** The gabbai marked it fit for Shabbat (times, shiurim, important notices). */
  shabbatOk: z.boolean(),
  kind: z.enum(MESSAGE_KINDS),
});

/** Hebrew month numbers as in hebcal: 1 Nisan ... 12 Adar (Adar I in a leap year), 13 Adar II; 7 Tishrei. */
export const HebrewDaySchema = z.strictObject({
  day: z.number().int().min(1).max(30),
  month: z.number().int().min(1).max(13),
});

export const YahrzeitDateSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('hebrew'),
    day: z.number().int().min(1).max(30),
    month: z.number().int().min(1).max(13),
    year: z.number().int().min(3000).max(7000).optional(),
  }),
  z.strictObject({
    type: z.literal('civil'),
    date: DateSchema,
    /** Passed away after sunset: the Hebrew date is the next day. */
    afterSunset: z.boolean(),
  }),
]);

export const YahrzeitSchema = z.strictObject({
  id: IdSchema,
  name: text(1, 120),
  date: YahrzeitDateSchema,
  /** The family's custom date (e.g. Adar I vs Adar II), overriding the computed one. */
  overrideDate: HebrewDaySchema.optional(),
  showDaysBefore: z.number().int().min(0).max(30),
});

export const ShiurSchema = z.strictObject({
  id: IdSchema,
  title: text(1, 120),
  teacher: text(1, 80).optional(),
  place: text(1, 80).optional(),
  dayTypes: z.array(DayTypeSchema).min(1).max(20),
  time: PrayerTimeSchema,
  shabbatOk: z.boolean(),
});

export const RefuahSchema = z.strictObject({
  id: IdSchema,
  name: text(1, 120),
  until: DateSchema.optional(),
});

/** Commercial: hidden on Shabbat and Yom Tov. */
export const DonorSchema = z.strictObject({
  id: IdSchema,
  name: text(1, 120),
  note: text(1, 200).optional(),
  until: DateSchema.optional(),
});

/** Commercial: hidden on Shabbat and Yom Tov. */
export const DonationQrSchema = z.strictObject({
  id: IdSchema,
  label: text(1, 80),
  url: z.string().max(500).regex(/^https:\/\/[^\s]+$/, 'donation link must be https://'),
});

export const MazalTovSchema = z.strictObject({
  id: IdSchema,
  text: text(1, 200),
  until: DateSchema.optional(),
  shabbatOk: z.boolean(),
});

export const DedicationSchema = z.strictObject({
  /** "השיעור מוקדש לעילוי נשמת..." */
  text: text(1, 200),
  until: DateSchema.optional(),
  shabbatOk: z.boolean(),
});

export const ContentV1Schema = z
  .strictObject({
    messages: z.array(MessageSchema).max(100),
    yahrzeits: z.array(YahrzeitSchema).max(500),
    shiurim: z.array(ShiurSchema).max(100),
    refuah: z.array(RefuahSchema).max(200),
    donors: z.array(DonorSchema).max(200),
    donationQr: z.array(DonationQrSchema).max(10),
    mazaltov: z.array(MazalTovSchema).max(200),
    dedication: DedicationSchema.optional(),
  })
  .superRefine((c, ctx) => {
    for (const key of ['messages', 'yahrzeits', 'shiurim', 'refuah', 'donors', 'donationQr', 'mazaltov'] as const) {
      checkUniqueIds(c[key], [key], ctx);
    }
    c.messages.forEach((m, i) => {
      if (m.from && m.until && Date.parse(m.from) >= Date.parse(m.until)) {
        ctx.addIssue({code: 'custom', path: ['messages', i, 'until'], message: 'until must be after from'});
      }
    });
  });
export type ContentV1 = z.infer<typeof ContentV1Schema>;

export function defaultContent(): ContentV1 {
  return {messages: [], yahrzeits: [], shiurim: [], refuah: [], donors: [], donationQr: [], mazaltov: []};
}
