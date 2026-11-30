// Bundles the engine self-test for old WebViews (target Chromium 90) into one file.
// Usage: node lab/selftest/build-selftest.mjs   → lab/selftest/dist/selftest-bundle.js
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [path.join(here, 'selftest-entry.mjs')],
  bundle: true,
  format: 'iife',
  target: ['chrome90'],
  outfile: path.join(here, 'dist', 'selftest-bundle.js'),
  legalComments: 'eof',   // keep GPL/LGPL/BSD notices of hebcal in the bundle
  minify: true,
  logLevel: 'info',
});
