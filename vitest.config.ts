import {defineConfig} from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/web/test/**/*.test.ts'],
    exclude: ['**/node_modules/**', 'lab/**', 'apps/android-spike/**'],
    testTimeout: 120_000,
  },
});
