// Device API conformance (plan C6 / E). HTTP only: see harness.ts for how to point it at a
// Kotlin or Electron server. Tests run in order and share one server; each test starts 6 hours
// of device time after the previous one, with a clean holy schedule and no clock offset.
import {createHash} from 'node:crypto';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {defaultContent, defaultSettings, defaultWizard} from '@luach/contract';
import {OUTSIDE_MARKER, client, rawGet, startTarget, type Target} from './harness.ts';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 2, 8, 0); // Wednesday 2 Dec 2026

let t: Target;
let call: ReturnType<typeof client>;
let token = '';
let cursor = T0;

const iso = (ms: number) => new Date(ms).toISOString();
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

// 1x1 transparent PNG
const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

async function setClock(now: number, timeOffsetMs = 0): Promise<void> {
  const r = await call('/__test/clock', {json: {now, timeOffsetMs}});
  expect(r.status, 'the target must run in test mode (POST /__test/clock)').toBe(200);
}

async function postSchedule(windows: Array<{enter: number; exit: number; kind?: string; label?: string}>, validFrom: number, validTo: number) {
  return call('/internal/holy-windows', {
    internal: true,
    json: {
      validFrom: iso(validFrom),
      validTo: iso(validTo),
      windows: windows.map((w) => ({enter: iso(w.enter), exit: iso(w.exit), kind: w.kind ?? 'shabbat', label: w.label ?? 'שבת'})),
    },
  });
}

async function pairCode(): Promise<{code: string; nonce: string}> {
  const r = await call('/internal/pair-code', {method: 'POST', internal: true});
  expect(r.status).toBe(200);
  return r.body;
}

async function pair(name = 'conformance'): Promise<string> {
  const {code} = await pairCode();
  const r = await call('/api/pair', {json: {code, clientName: name}});
  expect(r.status).toBe(200);
  return r.body.token;
}

async function rev(name: string): Promise<number> {
  const r = await call(`/api/docs/${name}`, {token});
  if (r.status === 404) return 0;
  expect(r.status).toBe(200);
  return r.body.rev;
}

function putDoc(name: string, ifMatch: number | undefined, data: unknown, schemaVersion = 1, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = {...extra};
  if (ifMatch !== undefined) headers['if-match'] = String(ifMatch);
  return call(`/api/docs/${name}`, {method: 'PUT', token, headers, json: {schemaVersion, data}});
}

beforeAll(async () => {
  t = await startTarget();
  call = client(t);
  await setClock(cursor);
  await postSchedule([], cursor - DAY, cursor + 120 * DAY);
  token = await pair('conformance-main');
});

afterAll(async () => {
  await t?.close();
});

beforeEach(async () => {
  cursor += 6 * HOUR;
  await setClock(cursor);
  const r = await postSchedule([], cursor - DAY, cursor + 120 * DAY);
  expect(r.status).toBe(200);
});

describe('info', () => {
  it('GET /api/info is public and reports clock and lock', async () => {
    const r = await call('/api/info');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({app: 'luach', apiVersion: 1, timeOffsetMs: 0, testMode: true});
    expect(Math.abs(r.body.now - cursor)).toBeLessThan(5000);
    expect(r.body.lock).toMatchObject({locked: false, until: null, stale: false});
    expect(r.body.schemaVersions).toMatchObject({settings: 1, content: 1, wizard: 1});
  });
});

describe('auth', () => {
  it('needs a token on /api/* except info and pair', async () => {
    expect((await call('/api/docs/settings')).status).toBe(401);
    expect((await call('/api/docs/settings', {token: 'x'.repeat(43)})).body.error).toBe('UNAUTHORIZED');
    expect((await call('/api/tokens')).status).toBe(401);
    expect((await call('/api/events')).status).toBe(401);
    expect((await call(`/api/assets/${sha(PNG)}`)).status).toBe(401);
    expect((await call('/api/time', {json: {adjustMs: 1000}})).status).toBe(401);
  });

  it('internal endpoints need the secret', async () => {
    expect((await call('/internal/pair-code', {method: 'POST'})).status).toBe(403);
    expect((await call('/internal/pair-code', {method: 'POST', headers: {'x-luach-internal': 'wrong-secret-wrong-secret'}})).status).toBe(403);
    expect((await call('/internal/holy-windows', {json: {validFrom: iso(cursor), validTo: iso(cursor + DAY), windows: []}})).status).toBe(403);
  });

  it('never hands the internal secret to another origin', async () => {
    const r = await call('/internal/secret', {headers: {origin: 'http://evil.example.com'}});
    expect([403, 404]).toContain(r.status);
    expect(JSON.stringify(r.body)).not.toContain(t.secret);
    const r2 = await call('/internal/secret', {headers: {'sec-fetch-site': 'cross-site'}});
    expect([403, 404]).toContain(r2.status);
  });

  it('rejects cross-origin writes', async () => {
    const r = await putDoc('content', await rev('content'), defaultContent(), 1, {origin: 'http://evil.example.com'});
    expect(r.status).toBe(403);
  });
});

describe('pairing', () => {
  it('pairs with the 6-digit code and returns a 256-bit token', async () => {
    const {code} = await pairCode();
    expect(code).toMatch(/^\d{6}$/);
    const r = await call('/api/pair', {json: {code, clientName: 'phone A'}});
    expect(r.status).toBe(200);
    expect(r.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const list = await call('/api/tokens', {token: r.body.token});
    expect(list.status).toBe(200);
    expect(list.body.find((x: {current: boolean}) => x.current)).toMatchObject({name: 'phone A'});
    expect(JSON.stringify(list.body)).not.toContain(r.body.token);
  });

  it('a code works once', async () => {
    const {code} = await pairCode();
    expect((await call('/api/pair', {json: {code, clientName: 'a'}})).status).toBe(200);
    const again = await call('/api/pair', {json: {code, clientName: 'b'}});
    expect(again.status).toBe(401);
    expect(again.body.error).toBe('PAIR_INVALID');
  });

  it('pairs with the QR nonce', async () => {
    const {nonce} = await pairCode();
    expect((await call('/api/pair', {json: {nonce, clientName: 'qr'}})).status).toBe(200);
  });

  it('rejects a wrong code, an expired code and a malformed request', async () => {
    const {code} = await pairCode();
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await call('/api/pair', {json: {code: wrong, clientName: 'x'}})).body.error).toBe('PAIR_INVALID');
    expect((await call('/api/pair', {json: {code: 'abc', clientName: 'x'}})).status).toBe(400);
    await setClock(cursor + 11 * 60_000); // TTL is 10 minutes
    expect((await call('/api/pair', {json: {code, clientName: 'x'}})).body.error).toBe('PAIR_INVALID');
  });

  it('locks out after 5 wrong codes in a minute', async () => {
    const {code} = await pairCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      expect((await call('/api/pair', {json: {code: wrong, clientName: 'x'}})).status).toBe(401);
    }
    const blocked = await call('/api/pair', {json: {code, clientName: 'x'}});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('PAIR_RATE_LIMIT');
    await setClock(cursor + 61_000);
    expect((await call('/api/pair', {json: {code, clientName: 'x'}})).status).toBe(200);
  });
});

describe('documents', () => {
  it('PUT with If-Match bumps rev; a stale rev gets 409', async () => {
    const r0 = await rev('settings');
    const s = defaultSettings();
    s.shul.name = 'בית כנסת אוהל מועד';
    const put = await putDoc('settings', r0, s);
    expect(put.status).toBe(200);
    expect(put.body.rev).toBe(r0 + 1);
    const got = await call('/api/docs/settings', {token});
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({rev: r0 + 1, schemaVersion: 1});
    expect(got.body.data.shul.name).toBe('בית כנסת אוהל מועד');
    expect(got.headers.get('etag')).toBe(`"${r0 + 1}"`);
    const stale = await putDoc('settings', r0, s);
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({error: 'REV_CONFLICT', rev: r0 + 1});
  });

  it('PUT without If-Match is refused (428)', async () => {
    const r = await putDoc('content', undefined, defaultContent());
    expect(r.status).toBe(428);
    expect(r.body.error).toBe('REV_REQUIRED');
  });

  it('unknown documents are 404', async () => {
    expect((await call('/api/docs/passwords', {token})).status).toBe(404);
    expect((await putDoc('passwords', 0, {})).status).toBe(404);
  });

  it('validates: rotateSec 10, a 1000-char message, an "ad" message', async () => {
    const s = defaultSettings();
    s.shabbat.mode.rotateSec = 10;
    const r1 = await putDoc('settings', await rev('settings'), s);
    expect(r1.status).toBe(400);
    expect(r1.body.error).toBe('VALIDATION');
    expect(JSON.stringify(r1.body.issues)).toContain('rotateSec');

    const msg = {id: 'm1', text: 'x'.repeat(1000), shabbatOk: true, kind: 'info'};
    const r2 = await putDoc('content', await rev('content'), {...defaultContent(), messages: [msg]});
    expect(r2.status).toBe(400);

    const ad = {...msg, text: 'מבצע!', kind: 'ad'};
    const r3 = await putDoc('content', await rev('content'), {...defaultContent(), messages: [ad]});
    expect(r3.status).toBe(400);
    expect(r3.body.error).toBe('VALIDATION');
  });

  it('rejects broken JSON and a newer schemaVersion', async () => {
    const r = await call('/api/docs/content', {method: 'PUT', token, headers: {'if-match': '0', 'content-type': 'application/json'}, raw: '{"schemaVersion":'});
    expect(r.status).toBe(400);
    const r2 = await putDoc('content', await rev('content'), defaultContent(), 99);
    expect(r2.status).toBe(400);
    expect(r2.body.error).toBe('SCHEMA_TOO_NEW');
  });

  it('migrates an old schemaVersion on write', async () => {
    const v0 = {latitude: 32.5, longitude: 35.5, tzid: 'Asia/Jerusalem', il: true, nusach: 'edot', candleLightingMins: 30};
    const r0 = await rev('settings');
    expect((await putDoc('settings', r0, v0, 0)).status).toBe(200);
    const got = await call('/api/docs/settings', {token});
    expect(got.body.schemaVersion).toBe(1);
    expect(got.body.data.location.lat).toBe(32.5);
    expect(got.body.data.shabbat.candleMins).toBe(30);
  });

  it('413 for an oversized document', async () => {
    const big = JSON.stringify({schemaVersion: 1, data: {pad: 'x'.repeat(2 * 1024 * 1024)}});
    const r = await call('/api/docs/content', {method: 'PUT', token, headers: {'if-match': String(await rev('content')), 'content-type': 'application/json'}, raw: big});
    expect(r.status).toBe(413);
    expect(r.body.error).toBe('TOO_LARGE');
  });

  it('batch is all or nothing', async () => {
    const [s0, c0] = [await rev('settings'), await rev('content')];
    const bad = {...defaultContent(), messages: [{id: 'a', text: 'x', shabbatOk: true, kind: 'ad'}]};
    const r = await call('/api/docs:batch', {token, json: {docs: [
      {name: 'settings', schemaVersion: 1, data: defaultSettings()},
      {name: 'content', schemaVersion: 1, data: bad},
    ]}});
    expect(r.status).toBe(400);
    expect([await rev('settings'), await rev('content')]).toEqual([s0, c0]);

    const conflict = await call('/api/docs:batch', {token, json: {docs: [
      {name: 'settings', schemaVersion: 1, data: defaultSettings()},
      {name: 'content', ifMatch: c0 + 5, schemaVersion: 1, data: defaultContent()},
    ]}});
    expect(conflict.status).toBe(409);
    expect([await rev('settings'), await rev('content')]).toEqual([s0, c0]);

    const ok = await call('/api/docs:batch', {token, json: {docs: [
      {name: 'settings', ifMatch: s0, schemaVersion: 1, data: defaultSettings()},
      {name: 'content', schemaVersion: 1, data: defaultContent()},
      {name: 'wizard', schemaVersion: 1, data: defaultWizard()},
    ]}});
    expect(ok.status).toBe(200);
    expect([await rev('settings'), await rev('content')]).toEqual([s0 + 1, c0 + 1]);
  });
});

describe('holy lock', () => {
  it('423 inside a holy window, for every kind of change, until the exit', async () => {
    const enter = cursor - 60_000;
    const exit = cursor + HOUR;
    expect((await postSchedule([{enter, exit, label: 'שבת פרשת וישב'}], cursor - DAY, cursor + 120 * DAY)).status).toBe(200);

    const info = await call('/api/info');
    expect(info.body.lock).toMatchObject({locked: true, kind: 'shabbat', until: iso(exit)});

    const s = defaultSettings();
    const put = await putDoc('settings', await rev('settings'), s);
    expect(put.status).toBe(423);
    expect(put.body).toMatchObject({error: 'HOLY_LOCKED', until: iso(exit)});

    expect((await call('/api/time', {token, json: {clientNow: cursor, rttMs: 0}})).status).toBe(423);
    expect((await call('/api/time', {token, json: {adjustMs: 60_000}})).status).toBe(423);
    expect((await call('/api/docs:batch', {token, json: {docs: [{name: 'content', schemaVersion: 1, data: defaultContent()}]}})).status).toBe(423);
    expect((await call(`/api/assets/${sha(PNG)}`, {method: 'PUT', token, headers: {'content-type': 'image/png'}, raw: PNG})).status).toBe(423);
    expect((await call(`/api/assets/${sha(PNG)}`, {method: 'DELETE', token})).status).toBe(423);
    expect((await call('/api/tokens/abc', {method: 'DELETE', token})).status).toBe(423);
    const {code} = await pairCode(); // /internal is not locked: the board keeps working
    expect((await call('/api/pair', {json: {code, clientName: 'x'}})).status).toBe(423);
    // Reads still work.
    expect((await call('/api/docs/settings', {token})).status).toBe(200);

    await setClock(exit + 1000);
    expect((await call('/api/info')).body.lock.locked).toBe(false);
    expect((await putDoc('settings', await rev('settings'), s)).status).toBe(200);
    expect((await call('/api/time', {token, json: {adjustMs: 0}})).status).toBe(200);
  });

  it('a repost cannot cut short the window in force', async () => {
    const exit = cursor + HOUR;
    await postSchedule([{enter: cursor - 60_000, exit}], cursor - DAY, cursor + 120 * DAY);
    await postSchedule([], cursor - DAY, cursor + 120 * DAY);
    expect((await call('/api/info')).body.lock).toMatchObject({locked: true, until: iso(exit)});
    expect((await putDoc('content', await rev('content'), defaultContent())).status).toBe(423);
    await setClock(exit);
    expect((await putDoc('content', await rev('content'), defaultContent())).status).toBe(200);
  });

  it('fails closed (503) when the schedule does not cover the next 24 hours', async () => {
    await postSchedule([], cursor - DAY, cursor + 12 * HOUR);
    const info = await call('/api/info');
    expect(info.body.lock).toMatchObject({locked: false, stale: true});
    const r = await putDoc('content', await rev('content'), defaultContent());
    expect(r.status).toBe(503);
    expect(r.body.error).toBe('LOCK_UNKNOWN');
    expect((await call('/api/pair', {json: {code: '123456', clientName: 'x'}})).status).toBe(503);

    await postSchedule([], cursor - DAY, cursor + 120 * DAY);
    expect((await putDoc('content', await rev('content'), defaultContent())).status).toBe(200);

    await setClock(cursor + 200 * DAY); // the clock ran past the schedule
    expect((await putDoc('content', await rev('content'), defaultContent())).status).toBe(503);
  });

  it('a lost clock can be fixed to a time the schedule covers, but not into a window', async () => {
    // Device clock reset a year back (power cut, no RTC): stale by its own clock.
    await setClock(cursor - 365 * DAY);
    expect((await call('/api/info')).body.lock.stale).toBe(true);
    // Proposed time inside a window: refused.
    await postSchedule([{enter: cursor - 60_000, exit: cursor + HOUR}], cursor - DAY, cursor + 120 * DAY);
    expect((await call('/api/time', {token, json: {clientNow: cursor, rttMs: 0}})).status).toBe(423);
    // Proposed time outside the schedule: unknown.
    expect((await call('/api/time', {token, json: {clientNow: cursor + 300 * DAY, rttMs: 0}})).status).toBe(503);
    // Proposed time covered and clear: accepted, and the lock state is known again.
    const ok = await call('/api/time', {token, json: {clientNow: cursor + 2 * HOUR, rttMs: 0}});
    expect(ok.status).toBe(200);
    const info = await call('/api/info');
    expect(info.body.lock.stale).toBe(false);
    expect(Math.abs(info.body.now - (cursor + 2 * HOUR))).toBeLessThan(5000);
  });

  it('rejects a malformed schedule', async () => {
    const r = await postSchedule([{enter: cursor + HOUR, exit: cursor}], cursor - DAY, cursor + 120 * DAY);
    expect(r.status).toBe(400);
  });
});

describe('time', () => {
  it('offset = clientNow - deviceNow + rtt/2', async () => {
    const r = await call('/api/time', {token, json: {clientNow: cursor + 90_000, rttMs: 200}});
    expect(r.status).toBe(200);
    expect(Math.abs(r.body.timeOffsetMs - 90_100)).toBeLessThan(3000);
    const info = await call('/api/info');
    expect(info.body.timeOffsetMs).toBe(r.body.timeOffsetMs);
    const adj = await call('/api/time', {token, json: {adjustMs: -60_000}});
    expect(adj.body.timeOffsetMs).toBe(r.body.timeOffsetMs - 60_000);
    expect((await call('/api/time', {token, json: {clientNow: 12}})).status).toBe(400);
  });
});

describe('assets', () => {
  it('put / get / delete, verified by hash and type', async () => {
    const id = sha(PNG);
    const put = await call(`/api/assets/${id}`, {method: 'PUT', token, headers: {'content-type': 'image/png'}, raw: PNG});
    expect([200, 201]).toContain(put.status);
    const again = await call(`/api/assets/${id}`, {method: 'PUT', token, headers: {'content-type': 'image/png'}, raw: PNG});
    expect(again.status).toBe(200);

    const r = await fetch(`${t.baseUrl}/api/assets/${id}`, {headers: {authorization: `Bearer ${token}`}});
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(PNG))).toBe(true);
    expect((await fetch(`${t.baseUrl}/api/assets/${id}?access_token=${token}`)).status).toBe(200);

    expect((await call(`/api/assets/${id}`, {method: 'DELETE', token})).status).toBe(204);
    expect((await call(`/api/assets/${id}`, {token})).status).toBe(404);
  });

  it('rejects a hash mismatch, a wrong type, a bad id and an oversized image', async () => {
    const wrong = sha('something else');
    const r = await call(`/api/assets/${wrong}`, {method: 'PUT', token, headers: {'content-type': 'image/png'}, raw: PNG});
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('HASH_MISMATCH');
    expect((await call(`/api/assets/${sha(PNG)}`, {method: 'PUT', token, headers: {'content-type': 'image/jpeg'}, raw: PNG})).status).toBe(415);
    const html = '<script>alert(1)</script>';
    expect((await call(`/api/assets/${sha(html)}`, {method: 'PUT', token, headers: {'content-type': 'text/html'}, raw: html})).status).toBe(415);
    expect((await call('/api/assets/..%2f..%2fdevice.json', {token})).status).toBe(404);
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PNG.subarray(0, 8));
    expect((await call(`/api/assets/${sha(big)}`, {method: 'PUT', token, headers: {'content-type': 'image/png'}, raw: big})).status).toBe(413);
  });
});

describe('events (SSE)', () => {
  it('sends ready, then doc-changed after a PUT', async () => {
    const ac = new AbortController();
    const res = await fetch(`${t.baseUrl}/api/events`, {headers: {authorization: `Bearer ${token}`}, signal: ac.signal});
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const waitFor = async (needle: string) => {
      const deadline = Date.now() + 5000;
      while (!buf.includes(needle)) {
        if (Date.now() > deadline) throw new Error(`no "${needle}" in SSE stream: ${buf}`);
        const {value, done} = await reader.read();
        if (done) throw new Error('SSE stream ended');
        buf += decoder.decode(value, {stream: true});
      }
    };
    try {
      await waitFor('event: ready');
      const r0 = await rev('wizard');
      expect((await putDoc('wizard', r0, {...defaultWizard(), step: 3, updatedBy: 'phone'})).status).toBe(200);
      await waitFor('event: doc-changed');
      expect(buf).toContain(`"name":"wizard"`);
      expect(buf).toContain(`"rev":${r0 + 1}`);
      await waitFor('event: wizard');
    } finally {
      ac.abort();
      await reader.cancel().catch(() => undefined);
    }
  });
});

describe('tokens', () => {
  it('lists and revokes tokens', async () => {
    const other = await pair('to-revoke');
    const list = await call('/api/tokens', {token});
    const rec = list.body.find((x: {name: string}) => x.name === 'to-revoke');
    expect(rec).toBeTruthy();
    expect((await call(`/api/tokens/${rec.id}`, {method: 'DELETE', token})).status).toBe(204);
    expect((await call('/api/tokens', {token: other})).status).toBe(401);

    const third = await pair('third');
    expect((await call('/api/tokens', {method: 'DELETE', token})).status).toBe(204);
    expect((await call('/api/tokens', {token: third})).status).toBe(401);
    const mine = await call('/api/tokens', {token});
    expect(mine.status).toBe(200);
    expect(mine.body).toHaveLength(1);
  });
});

describe('transport security', () => {
  it('rejects Host headers that are not an IP, localhost or *.local (DNS rebinding)', async () => {
    expect((await rawGet(t, '/api/info', {host: 'evil.example.com'})).status).toBe(403);
    expect((await rawGet(t, '/api/info', {host: 'localhost.evil.com:8770'})).status).toBe(403);
    expect((await rawGet(t, '/api/info', {host: '127.0.0.1.nip.io'})).status).toBe(403);
    expect((await rawGet(t, '/api/info', {host: 'luach-tv.local:8770'})).status).toBe(200);
    expect((await rawGet(t, '/api/info', {host: '192.168.1.20:8770'})).status).toBe(200);
    expect((await rawGet(t, '/api/info', {host: '[::1]:8770'})).status).toBe(200);
    expect((await rawGet(t, '/api/info', {host: 'localhost'})).status).toBe(200);
  });

  it('static files: no traversal, no dotfiles, no listing', async () => {
    for (const p of [
      '/..%2f..%2fetc/passwd',
      '/..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/%2e%2e%2fsecret.txt',
      '/..%5csecret.txt',
      '/board.html/..%2f..%2fsecret.txt',
      '/..%252fsecret.txt',
      '/.env',
      '/%2eenv',
      '/C:%5cWindows%5cwin.ini',
      '/nul',
      '/api/../../secret.txt',
    ]) {
      const r = await rawGet(t, p);
      expect(r.status, p).toBe(404);
      expect(r.body, p).not.toContain(OUTSIDE_MARKER);
    }
    if (t.inProcess) {
      const r = await rawGet(t, '/board.html');
      expect(r.status).toBe(200);
      expect(r.body).toContain('<title>board</title>');
      expect((await fetch(`${t.baseUrl}/board.html`)).headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect((await rawGet(t, '/')).status).toBe(404);
    }
  });

  it('API responses are not cacheable and not sniffable', async () => {
    const r = await call('/api/info');
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
});
