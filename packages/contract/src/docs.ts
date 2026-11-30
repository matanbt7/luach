// Stored documents: envelope, per-document schema, and schema migrations.
//
// Every document on the device is stored as {rev, schemaVersion, data}.
//  - rev: increments by 1 on every successful write (0 = the document does not exist yet).
//  - schemaVersion: the shape of `data`. Older versions are migrated by pure functions
//    (migrations[i] turns version first+i into first+i+1). Newer versions than this build
//    supports are rejected: an old device must never half-understand a newer phone's data.
import {z} from 'zod';
import {CONTENT_SCHEMA_VERSION, ContentV1Schema, defaultContent} from './content.ts';
import {SETTINGS_SCHEMA_VERSION, SettingsV1Schema, defaultSettings, type SettingsV1} from './settings.ts';
import {WIZARD_SCHEMA_VERSION, WizardDocSchema, defaultWizard} from './wizard.ts';

export const DOC_NAMES = ['settings', 'content', 'wizard'] as const;
export type DocName = (typeof DOC_NAMES)[number];
export function isDocName(s: string): s is DocName {
  return (DOC_NAMES as readonly string[]).includes(s);
}

export interface DocEnvelope<T = unknown> {
  rev: number;
  schemaVersion: number;
  data: T;
}

export const DocEnvelopeSchema = z.strictObject({
  rev: z.number().int().min(0),
  schemaVersion: z.number().int().min(0).max(10_000),
  data: z.unknown(),
});

/** A pure function from version N data to version N+1 data. Must not mutate its input. */
export type Migration = (data: unknown) => unknown;

export interface DocSpec {
  /** Oldest schemaVersion that can still be migrated. */
  first: number;
  /** migrations[i]: version first+i -> first+i+1. */
  migrations: Migration[];
  /** Validates data at the current version. */
  schema: z.ZodType;
  /** Max serialized size of the PUT body for this document, in bytes (else 413). */
  maxBytes: number;
  empty: () => unknown;
}

// ---------------------------------------------------------------- settings v0 -> v1
/**
 * Settings v0 = the BoardConfig of the reference engine (lab/shul-engine.mjs), the format the
 * spike and the first installs used, plus an optional shulName.
 */
export interface SettingsV0 {
  latitude: number;
  longitude: number;
  elevation?: number;
  useElevation?: boolean;
  tzid: string;
  il: boolean;
  cityName?: string;
  shulName?: string;
  nusach?: 'ashkenaz' | 'sefard' | 'edot' | 'chabad' | 'teiman';
  candleLightingMins?: number;
  havdalahMins?: number;
  havdalahDeg?: number;
  walledCity?: boolean;
}

export const settingsV0toV1: Migration = (raw) => {
  const v0 = raw as SettingsV0;
  const base = defaultSettings();
  const il = Boolean(v0.il);
  const walledCity = Boolean(v0.walledCity);
  const nusach = v0.nusach ?? 'ashkenaz';
  const out: SettingsV1 = {
    ...base,
    shul: {name: v0.shulName || base.shul.name},
    location: {
      source: 'manual',
      lat: v0.latitude,
      lon: v0.longitude,
      elevation: v0.elevation ?? 0,
      useElevation: Boolean(v0.useElevation),
      tzid: v0.tzid,
      il,
      walledCity,
    },
    community: {...base.community, profile: nusach, zmanimProfile: nusach === 'chabad' ? 'baalHatanya' : 'gra'},
    shabbat: {
      ...base.shabbat,
      candleMins: v0.candleLightingMins ?? (il ? (walledCity ? 40 : 20) : 18),
      motzash: v0.havdalahMins !== undefined
        ? {method: 'mins', value: v0.havdalahMins}
        : {method: 'deg', value: v0.havdalahDeg ?? 8.5},
    },
  };
  return out;
};

export const DOC_SPECS: Record<DocName, DocSpec> = {
  settings: {first: 0, migrations: [settingsV0toV1], schema: SettingsV1Schema, maxBytes: 64 * 1024, empty: defaultSettings},
  content: {first: 1, migrations: [], schema: ContentV1Schema, maxBytes: 512 * 1024, empty: defaultContent},
  wizard: {first: 1, migrations: [], schema: WizardDocSchema, maxBytes: 64 * 1024, empty: defaultWizard},
};

/** Per-document migration chains (vN -> vN+1), starting at DOC_SPECS[name].first. */
export const migrations: Record<DocName, Migration[]> = {
  settings: DOC_SPECS.settings.migrations,
  content: DOC_SPECS.content.migrations,
  wizard: DOC_SPECS.wizard.migrations,
};

export function currentSchemaVersion(name: DocName): number {
  const s = DOC_SPECS[name];
  return s.first + s.migrations.length;
}

// Keep the exported constants honest.
if (currentSchemaVersion('settings') !== SETTINGS_SCHEMA_VERSION
  || currentSchemaVersion('content') !== CONTENT_SCHEMA_VERSION
  || currentSchemaVersion('wizard') !== WIZARD_SCHEMA_VERSION) {
  throw new Error('contract: schema version constants out of sync with migrations');
}

export class SchemaVersionError extends Error {
  constructor(
    readonly code: 'SCHEMA_TOO_NEW' | 'SCHEMA_TOO_OLD',
    readonly found: number,
    readonly supported: number,
  ) {
    super(code === 'SCHEMA_TOO_NEW'
      ? `schemaVersion ${found} is newer than this device supports (${supported}); update the app`
      : `schemaVersion ${found} is too old to migrate (oldest supported: ${supported})`);
    this.name = 'SchemaVersionError';
  }
}

/**
 * Brings a document up to the current schemaVersion. Does not validate the result (callers
 * validate with DOC_SPECS[name].schema) and never mutates its input.
 * @throws SchemaVersionError when the version is newer than supported or older than `first`.
 */
export function migrate<T = unknown>(name: DocName, doc: DocEnvelope): DocEnvelope<T> {
  const spec = DOC_SPECS[name];
  const current = currentSchemaVersion(name);
  if (doc.schemaVersion > current) throw new SchemaVersionError('SCHEMA_TOO_NEW', doc.schemaVersion, current);
  if (doc.schemaVersion < spec.first) throw new SchemaVersionError('SCHEMA_TOO_OLD', doc.schemaVersion, spec.first);
  let data: unknown = structuredClone(doc.data);
  for (let v = doc.schemaVersion; v < current; v++) {
    data = spec.migrations[v - spec.first]!(data);
  }
  return {rev: doc.rev, schemaVersion: current, data: data as T};
}
