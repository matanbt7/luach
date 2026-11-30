// In-memory requests (app.request): no TCP peer, so nothing counts as loopback. The full HTTP
// behaviour is covered by packages/conformance.
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {createServer, sniffImage, type LuachServer} from '../src/index.ts';

let dir: string;
let s: LuachServer;
const SECRET = 'unit-test-secret-0123456789';

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'luach-app-'));
  s = createServer({dataDir: dir, internalSecret: SECRET, clock: () => Date.UTC(2026, 11, 2, 10, 0)});
  await s.ready;
});
afterAll(async () => {
  await s.close();
  rmSync(dir, {recursive: true, force: true});
});

const req = (path: string, init: RequestInit = {}) =>
  s.app.request(path, {...init, headers: {host: '127.0.0.1:8770', ...(init.headers as Record<string, string>)}});

describe('app (no TCP peer)', () => {
  it('info works and reports a stale (fail-closed) lock before any schedule', async () => {
    const r = await req('/api/info');
    expect(r.status).toBe(200);
    const body = (await r.json()) as {lock: {stale: boolean}; testMode: boolean; now: number};
    expect(body.lock.stale).toBe(true);
    expect(body.testMode).toBe(false);
    expect(body.now).toBe(Date.UTC(2026, 11, 2, 10, 0));
  });

  it('/internal/* refuses a non-loopback peer even with the right secret', async () => {
    const r = await req('/internal/pair-code', {method: 'POST', headers: {'x-luach-internal': SECRET}});
    expect(r.status).toBe(403);
    expect((await req('/internal/secret')).status).toBe(403);
  });

  it('test endpoints do not exist outside test mode', async () => {
    expect((await req('/__test/clock', {method: 'POST', body: '{"now":0}'})).status).toBe(404);
  });

  it('pair is fail-closed before the board posts its schedule', async () => {
    const r = await req('/api/pair', {method: 'POST', body: JSON.stringify({code: '123456', clientName: 'x'})});
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({error: 'LOCK_UNKNOWN'});
  });

  it('unknown api routes need a token first; static is 404 without a staticDir', async () => {
    const r = await req('/api/nope');
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({error: 'UNAUTHORIZED'});
    expect((await req('/board.html')).status).toBe(404);
  });

  it('rejects a bad Host before anything else', async () => {
    const r = await s.app.request('/api/info', {headers: {host: 'attacker.example'}});
    expect(r.status).toBe(403);
  });

  it('rejects a short internal secret', () => {
    expect(() => createServer({dataDir: dir, internalSecret: 'short'})).toThrow();
  });
});

describe('sniffImage', () => {
  it('recognises jpeg / png / webp magic bytes only', () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBeNull();
  });
});
