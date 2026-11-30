// Dev / Windows entry:  npx tsx packages/server-node/src/main.ts
// Listens on 0.0.0.0:8770 (LUACH_PORT to change), data in ./.luach-data (LUACH_DATA_DIR),
// static files from LUACH_STATIC_DIR (e.g. apps/web/dist) if set.
import {resolve} from 'node:path';
import {createServer} from './app.ts';

const port = Number(process.env.LUACH_PORT ?? 8770);
const dataDir = resolve(process.env.LUACH_DATA_DIR ?? './.luach-data');
const staticDir = process.env.LUACH_STATIC_DIR ? resolve(process.env.LUACH_STATIC_DIR) : undefined;

const server = createServer({dataDir, staticDir, log: (m) => console.log(m)});
const {port: actual} = await server.listen(port, '0.0.0.0');
console.log(`data: ${dataDir}`);
console.log(`board: http://127.0.0.1:${actual}/board.html`);
if (process.env.LUACH_TEST === '1') console.log('TEST MODE: /__test/clock is enabled');

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    void server.close().then(() => process.exit(0));
  });
}
