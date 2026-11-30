// WizardDoc: the setup wizard's shared state (plan C8). The TV and the phone both read and write
// it through /api/docs/wizard and follow each other through the SSE "wizard" event.
// The document revision lives in the envelope ({rev, schemaVersion, data}), not in data.
import {z} from 'zod';
import {text} from './common.ts';
import {
  AlertsSchema, CommunitySchema, DisplaySchema, LocationSchema, PinHashSchema, PrayerDefSchema, ScreenSchema,
  ShabbatSchema, ShulSchema, ZmanimSchema,
} from './settings.ts';

export const WIZARD_SCHEMA_VERSION = 1;
export const WIZARD_LAST_STEP = 8;

/** Settings being built: every section optional, and each present section may be incomplete.
 *  Cross-field rules run only when the draft is promoted to SettingsV1. */
export const SettingsDraftSchema = z.strictObject({
  shul: ShulSchema.partial().optional(),
  location: LocationSchema.partial().optional(),
  community: CommunitySchema.partial().optional(),
  shabbat: ShabbatSchema.partial().optional(),
  zmanim: ZmanimSchema.partial().optional(),
  prayers: z.array(PrayerDefSchema).max(60).optional(),
  screens: z.array(ScreenSchema).max(40).optional(),
  display: DisplaySchema.partial().optional(),
  remotePinHash: PinHashSchema.optional(),
  alerts: AlertsSchema.partial().optional(),
});
export type SettingsDraft = z.infer<typeof SettingsDraftSchema>;

export const WizardDocSchema = z.strictObject({
  /** 0 language, 1 location, 2 nusach, 3 Shabbat times, 4 Shabbat mode, 5 prayers, 6 screens, 7 device, 8 preview. */
  step: z.number().int().min(0).max(WIZARD_LAST_STEP),
  draft: SettingsDraftSchema,
  /** Who made the last change: "tv" or "phone:<token id>"; the other side shows "continuing on the phone...". */
  updatedBy: text(1, 60),
  done: z.boolean().optional(),
});
export type WizardDoc = z.infer<typeof WizardDocSchema>;

export function defaultWizard(): WizardDoc {
  return {step: 0, draft: {}, updatedBy: 'tv'};
}
