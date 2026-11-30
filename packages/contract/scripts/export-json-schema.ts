// Writes JSON Schema (draft 2020-12) copies of the contract to packages/contract/schema/*.json,
// for servers that cannot run zod (the Kotlin server's tests).
//   npx tsx packages/contract/scripts/export-json-schema.ts
// Cross-field rules written as zod refinements (e.g. "rotate needs approvedBy", unique ids,
// motzash value ranges) are NOT expressible here; they are listed in each file's "x-luach-rules".
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {
  BatchRequestSchema, ContentV1Schema, DocPutRequestSchema, HolySchedulePostSchema, HolyWindowSchema, PairRequestSchema,
  SettingsV1Schema, TimeRequestSchema, WizardDocSchema,
} from '../src/index.ts';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema');

const targets: Array<[string, z.ZodType, string[]]> = [
  ['settings.v1', SettingsV1Schema, [
    'location.tzid must be a known IANA zone',
    'location.cityId required when location.source = "city"',
    'shabbat.motzash.value: deg 3-20 (required), mins 10-120 (required), rt 50-120 (optional)',
    'shabbat.mode.approvedBy required when policy = "rotate" or showClock = true',
    'earlyShabbat.fromMonthDay/toMonthDay and display.dimFrom/dimTo: both or neither',
    'zmanim.offsets: at most 40 keys',
    'prayers[].id and screens[].id unique',
  ]],
  ['content.v1', ContentV1Schema, ['ids unique within each list', 'messages[].until after messages[].from']],
  ['wizard.v1', WizardDocSchema, []],
  ['holy-window', HolyWindowSchema, []],
  ['holy-schedule-post', HolySchedulePostSchema, [
    'validTo after validFrom, span at most 400 days',
    'windows sorted, non-overlapping, exit after enter, each at most 4 days',
  ]],
  ['pair-request', PairRequestSchema, ['exactly one of code / nonce']],
  ['doc-put-request', DocPutRequestSchema, []],
  ['batch-request', BatchRequestSchema, ['each document name at most once']],
  ['time-request', TimeRequestSchema, []],
];

mkdirSync(outDir, {recursive: true});
for (const [name, schema, rules] of targets) {
  const json = {...z.toJSONSchema(schema, {unrepresentable: 'any'}), title: name, 'x-luach-rules': rules};
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`wrote schema/${name}.json`);
}
