// @luach/server-node: the device API (plan C6) on Hono. Thin on purpose: the rules live here,
// persistence lives behind DocStore / AssetStore / DeviceStore, and the Kotlin server on Android
// implements the same contract (checked by packages/conformance).
//
// Security model (LAN device, no cloud, no TLS):
//  - Host allow-list on every request (IP literal, localhost, *.local): DNS-rebinding defence.
//  - Non-GET requests carrying an Origin must be same-origin (Origin host == Host).
//  - /api/* needs a Bearer token except info and pair. Tokens are 256-bit, stored as SHA-256.
//    GET /api/events and GET /api/assets/:sha also take ?access_token= (EventSource / <img>).
//  - No CORS headers anywhere, so other web origins can neither read responses nor send the
//    custom headers (Authorization, X-Luach-Internal) without a failing preflight.
//  - /internal/*: TCP peer must be loopback AND X-Luach-Internal must equal a per-boot secret.
//    The board (served from 127.0.0.1) fetches the secret from GET /internal/secret, which
//    additionally requires a loopback Host and a same-origin request (Origin / Sec-Fetch-Site),
//    sends no CORS headers and is never cached. A web page in a desktop browser on the same PC
//    cannot read it (cross-origin, no CORS) and a LAN client cannot reach it (loopback only).
//    Not covered: a malicious native program on the device itself. Shells that can inject the
//    secret directly (Android JavascriptInterface, Electron preload) should pass
//    exposeInternalSecret: false.
//  - Holy lock: every mutating /api/* call answers 423 inside a persisted holy window and 503
//    when the schedule does not cover [now, now+24h] (fail closed). /internal/* is exempt.
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {networkInterfaces} from 'node:os';
import {serve, type HttpBindings, type ServerType} from '@hono/node-server';
import {Hono, type Context} from 'hono';
import {streamSSE} from 'hono/streaming';
import {
  API_VERSION, ASSET_TYPES, AlertEventSchema, BatchRequestSchema, ClientNameSchema, DEFAULT_PORT, DOC_NAMES, DOC_SPECS,
  DocPutRequestSchema, HeartbeatSchema, HolySchedulePostSchema, INTERNAL_SECRET_HEADER, LIMITS, PairRequestSchema,
  SchemaVersionError, TestClockSchema, TimeRequestSchema, currentSchemaVersion, isDocName, migrate,
  type AssetType, type DocEnvelope, type DocName, type InfoResponse, type LockState, type PairResponse, type TimeRequest,
  type TokenInfo,
} from '@luach/contract';
import {EventHub} from './events.ts';
import {
  ApiError, errorResponse, isAllowedHost, isLoopbackAddress, isLoopbackHost, issuesOf, json, parseOr400,
  readBody, readJson, remoteAddress,
} from './http.ts';
import {computeLock, keepActiveWindow, mutationGate, timeGate, type Gate} from './lock.ts';
import {Pairing} from './pairing.ts';
import {readStatic} from './static.ts';
import {FsAssetStore} from './storage/fsAssetStore.ts';
import {FsDeviceStore} from './storage/fsDeviceStore.ts';
import {FsDocStore} from './storage/fsDocStore.ts';
import {Mutex} from './storage/atomic.ts';
import {QuotaError, type AssetStore, type DeviceState, type DocStore, type TokenRecord} from './storage/types.ts';

export const SERVER_VERSION = '0.1.0';

export interface CreateServerOptions {
  dataDir: string;
  /** Raw device clock, epoch ms. Default Date.now. */
  clock?: () => number;
  /** Folder with board.html / admin.html. Without it, every non-API path is 404. */
  staticDir?: string;
  /** Enables POST /__test/clock. Also enabled by env LUACH_TEST=1. */
  testMode?: boolean;
  /** Fixed internal secret (tests, or a shell that injects it). Default: env LUACH_INTERNAL_SECRET, else random per boot. */
  internalSecret?: string;
  /** Serve GET /internal/secret to same-origin loopback pages. Default true. */
  exposeInternalSecret?: boolean;
  platform?: string;
  /** Custom stores (default: files under dataDir). */
  stores?: {docs?: DocStore; assets?: AssetStore};
  log?: (msg: string) => void;
}

export interface LuachServer {
  app: Hono<Env>;
  internalSecret: string;
  /** Resolves once the stores are open. Requests wait for it automatically. */
  ready: Promise<void>;
  listen(port?: number, hostname?: string): Promise<{port: number}>;
  close(): Promise<void>;
}

type Env = {Bindings: HttpBindings; Variables: {token: TokenRecord}};

const LOCK_POLL_MS = 1000;
const LAST_SEEN_RESOLUTION_MS = 60_000;

export function createServer(opts: CreateServerOptions): LuachServer {
  const baseClock = opts.clock ?? Date.now;
  const testMode = opts.testMode === true || process.env.LUACH_TEST === '1';
  const internalSecret = opts.internalSecret ?? process.env.LUACH_INTERNAL_SECRET ?? randomBytes(32).toString('base64url');
  if (internalSecret.length < 16) throw new Error('internalSecret must be at least 16 characters');
  const exposeSecret = opts.exposeInternalSecret ?? true;
  const log = opts.log ?? (() => undefined);

  // Test mode moves the clock by a skew; it keeps ticking from there.
  let skewMs = 0;
  const deviceNow = (): number => baseClock() + skewMs;

  const hub = new EventHub();
  const pairing = new Pairing(deviceNow);
  const docMutex = new Mutex();
  const deviceMutex = new Mutex();
  const deviceStore = new FsDeviceStore(opts.dataDir);
  let docs!: DocStore;
  let assets!: AssetStore;
  let device!: DeviceState;
  let port = DEFAULT_PORT;
  let lastHeartbeat: {at: number; page: string} | null = null;
  let lastLockKey = '';
  let lockTimer: ReturnType<typeof setInterval> | undefined;
  let server: ServerType | undefined;

  const effectiveNow = (): number => deviceNow() + device.timeOffsetMs;
  const lockNow = (): LockState => computeLock(device.holy, effectiveNow());
  const lockKey = (l: LockState): string => `${l.locked}|${l.until}|${l.stale}|${l.validTo}`;

  const ready = (async () => {
    docs = opts.stores?.docs ?? (await FsDocStore.open(opts.dataDir));
    assets = opts.stores?.assets ?? (await FsAssetStore.open(opts.dataDir, LIMITS.assetQuotaBytes));
    device = await deviceStore.load();
    await deviceStore.save(device);
    lastLockKey = lockKey(lockNow());
  })();
  ready.catch(() => undefined); // surfaced by listen() / requests

  function checkLockChange(): void {
    const l = lockNow();
    const k = lockKey(l);
    if (k !== lastLockKey) {
      lastLockKey = k;
      hub.emit('lock-changed', l);
    }
  }

  function saveDevice(): Promise<void> {
    const snapshot = structuredClone(device);
    return deviceMutex.run(() => deviceStore.save(snapshot));
  }

  function enforce(gate: Gate): void {
    if (gate.ok) return;
    if (gate.code === 'HOLY_LOCKED') {
      throw new ApiError('HOLY_LOCKED', 'changes are locked during Shabbat and Yom Tov', {until: gate.until});
    }
    throw new ApiError('LOCK_UNKNOWN', 'the device does not know whether this is a holy time; locked until the board posts its schedule');
  }

  const requireUnlocked = (): void => enforce(mutationGate(device.holy, effectiveNow()));

  // ---------------------------------------------------------------- tokens
  const sha256hex = (s: string | Uint8Array): string => createHash('sha256').update(s).digest('hex');

  function mintToken(name: string, replaceSameName: boolean): PairResponse {
    const token = randomBytes(32).toString('base64url');
    if (replaceSameName) device.tokens = device.tokens.filter((t) => t.name !== name);
    const rec: TokenRecord = {
      id: randomBytes(6).toString('hex'),
      name,
      hash: sha256hex(token),
      createdAt: new Date(deviceNow()).toISOString(),
      lastSeen: null,
    };
    device.tokens.push(rec);
    while (device.tokens.length > LIMITS.maxTokens) {
      const seen = (t: TokenRecord) => Date.parse(t.lastSeen ?? t.createdAt);
      const oldest = device.tokens.reduce((a, b) => (seen(b) < seen(a) ? b : a));
      device.tokens = device.tokens.filter((t) => t !== oldest);
    }
    return {token, tokenId: rec.id};
  }

  function findToken(c: Context<Env>, allowQuery: boolean): TokenRecord | null {
    const h = c.req.header('authorization');
    let presented: string | undefined;
    if (h) {
      const m = /^Bearer\s+([A-Za-z0-9_-]{20,100})\s*$/.exec(h);
      presented = m?.[1];
    } else if (allowQuery) {
      presented = c.req.query('access_token');
    }
    if (!presented || presented.length > 100) return null;
    const hash = Buffer.from(sha256hex(presented), 'hex');
    for (const t of device.tokens) {
      const th = Buffer.from(t.hash, 'hex');
      if (th.length === hash.length && timingSafeEqual(th, hash)) return t;
    }
    return null;
  }

  // ---------------------------------------------------------------- app
  const app = new Hono<Env>();

  app.onError((err, c) => {
    if (err instanceof ApiError) return errorResponse(err.code, err.message, err.extra);
    log(`error ${c.req.method} ${c.req.path}: ${(err as Error)?.stack ?? String(err)}`);
    return errorResponse('INTERNAL', 'internal error');
  });

  app.notFound((c) => errorResponse('NOT_FOUND', `no route ${c.req.method} ${c.req.path}`));

  // Host allow-list, same-origin for writes, security headers.
  app.use('*', async (c, next) => {
    await ready;
    const host = c.req.header('host');
    if (!isAllowedHost(host)) return errorResponse('FORBIDDEN', 'Host must be an IP address, localhost or *.local');
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const origin = c.req.header('origin');
      if (origin !== undefined && !sameOrigin(origin, host!)) return errorResponse('FORBIDDEN', 'cross-origin request');
    }
    await next();
    c.res.headers.set('x-content-type-options', 'nosniff');
    c.res.headers.set('referrer-policy', 'no-referrer');
    c.res.headers.set('cross-origin-resource-policy', 'same-origin');
    c.res.headers.set('x-frame-options', 'DENY');
  });

  // Bearer auth on /api/* except info and pair.
  app.use('/api/*', async (c, next) => {
    const p = c.req.path;
    if (p === '/api/info' || p === '/api/pair') return next();
    const allowQuery = c.req.method === 'GET' && (p === '/api/events' || p.startsWith('/api/assets/'));
    const rec = findToken(c, allowQuery);
    if (!rec) return errorResponse('UNAUTHORIZED', 'missing or invalid token');
    c.set('token', rec);
    const now = deviceNow();
    if (!rec.lastSeen || now - Date.parse(rec.lastSeen) > LAST_SEEN_RESOLUTION_MS) {
      rec.lastSeen = new Date(now).toISOString();
      void saveDevice().catch((e) => log(`save device.json: ${String(e)}`));
    }
    return next();
  });

  // ---------------------------------------------------------------- public
  app.get('/api/info', (c) => {
    const body: InfoResponse = {
      app: 'luach',
      apiVersion: API_VERSION,
      serverVersion: SERVER_VERSION,
      platform: opts.platform ?? 'node',
      deviceId: device.deviceId,
      now: effectiveNow(),
      deviceNow: deviceNow(),
      timeOffsetMs: device.timeOffsetMs,
      lock: lockNow(),
      schemaVersions: Object.fromEntries(DOC_NAMES.map((n) => [n, currentSchemaVersion(n)])) as InfoResponse['schemaVersions'],
      lanAddresses: lanAddresses(),
      port,
      testMode,
      boardHeartbeatAt: lastHeartbeat ? new Date(lastHeartbeat.at).toISOString() : null,
    };
    return c.json(body, 200, {'cache-control': 'no-store'});
  });

  app.post('/api/pair', async (c) => {
    requireUnlocked();
    const {value} = await readJson(c, 4096);
    const req = parseOr400(PairRequestSchema, value, 'pair request');
    const r = pairing.redeem({code: req.code, nonce: req.nonce});
    if (!r.ok) {
      if (r.code === 'PAIR_RATE_LIMIT') {
        return errorResponse('PAIR_RATE_LIMIT', 'too many wrong codes; wait and try again', {retryAfterSec: r.retryAfterSec});
      }
      return errorResponse('PAIR_INVALID', 'wrong or expired code');
    }
    const minted = mintToken(req.clientName, false);
    await saveDevice();
    return json(minted);
  });

  // ---------------------------------------------------------------- documents
  async function migrateAndValidate(name: DocName, schemaVersion: number, data: unknown, issuePrefix: (string | number)[]): Promise<unknown> {
    let migrated: DocEnvelope;
    try {
      migrated = migrate(name, {rev: 0, schemaVersion, data});
    } catch (e) {
      if (e instanceof SchemaVersionError) {
        throw new ApiError(e.code === 'SCHEMA_TOO_NEW' ? 'SCHEMA_TOO_NEW' : 'VALIDATION', e.message);
      }
      throw new ApiError('VALIDATION', `cannot migrate ${name}: ${(e as Error).message}`);
    }
    const r = DOC_SPECS[name].schema.safeParse(migrated.data);
    if (!r.success) {
      const issues = issuesOf(r.error).map((i) => ({...i, path: [...issuePrefix, ...i.path]}));
      throw new ApiError('VALIDATION', `invalid ${name}`, {issues});
    }
    return r.data;
  }

  function docName(c: Context<Env>): DocName {
    const n = c.req.param('name') ?? '';
    if (!isDocName(n)) throw new ApiError('NOT_FOUND', `no document "${n.slice(0, 40)}"`);
    return n;
  }

  app.get('/api/docs/:name', async (c) => {
    const name = docName(c);
    const stored = await docs.get(name);
    if (!stored) return errorResponse('NOT_FOUND', `${name} has not been written yet`);
    let doc = stored;
    if (stored.schemaVersion < currentSchemaVersion(name)) doc = migrate(name, stored);
    return json(doc, 200, {etag: `"${doc.rev}"`});
  });

  app.put('/api/docs/:name', async (c) => {
    const name = docName(c);
    const ifMatch = parseIfMatch(c.req.header('if-match'));
    requireUnlocked();
    const spec = DOC_SPECS[name];
    const {value} = await readJson(c, Math.min(spec.maxBytes, LIMITS.jsonBodyBytes));
    const put = parseOr400(DocPutRequestSchema, value, 'document');
    const data = await migrateAndValidate(name, put.schemaVersion, put.data, ['data']);
    const result = await docMutex.run(async () => {
      requireUnlocked();
      const cur = await docs.get(name);
      const curRev = cur?.rev ?? 0;
      if (ifMatch !== curRev) throw new ApiError('REV_CONFLICT', `${name} is at rev ${curRev}`, {rev: curRev});
      const next = {name, rev: curRev + 1, schemaVersion: currentSchemaVersion(name), data};
      await docs.write([next]);
      return next;
    });
    hub.emit('doc-changed', {name, rev: result.rev});
    if (name === 'wizard') hub.emit('wizard', {rev: result.rev});
    return json({rev: result.rev, schemaVersion: result.schemaVersion}, 200, {etag: `"${result.rev}"`});
  });

  app.post('/api/docs:batch', async (c) => {
    requireUnlocked();
    const {value} = await readJson(c, LIMITS.batchBodyBytes);
    const batch = parseOr400(BatchRequestSchema, value, 'batch');
    const prepared: Array<{name: DocName; ifMatch: number | undefined; data: unknown}> = [];
    for (const [i, d] of batch.docs.entries()) {
      const size = Buffer.byteLength(JSON.stringify(d.data ?? null));
      if (size > DOC_SPECS[d.name].maxBytes) throw new ApiError('TOO_LARGE', `${d.name} larger than ${DOC_SPECS[d.name].maxBytes} bytes`);
      prepared.push({name: d.name, ifMatch: d.ifMatch, data: await migrateAndValidate(d.name, d.schemaVersion, d.data, ['docs', i, 'data'])});
    }
    const written = await docMutex.run(async () => {
      requireUnlocked();
      const out = [];
      for (const p of prepared) {
        const curRev = (await docs.get(p.name))?.rev ?? 0;
        if (p.ifMatch !== undefined && p.ifMatch !== curRev) {
          throw new ApiError('REV_CONFLICT', `${p.name} is at rev ${curRev}`, {rev: curRev});
        }
        out.push({name: p.name, rev: curRev + 1, schemaVersion: currentSchemaVersion(p.name), data: p.data});
      }
      await docs.write(out);
      return out;
    });
    for (const d of written) {
      hub.emit('doc-changed', {name: d.name, rev: d.rev});
      if (d.name === 'wizard') hub.emit('wizard', {rev: d.rev});
    }
    return json({docs: written.map(({name, rev, schemaVersion}) => ({name, rev, schemaVersion}))});
  });

  // ---------------------------------------------------------------- assets
  function assetId(c: Context<Env>): string {
    const id = c.req.param('sha256') ?? '';
    if (!/^[0-9a-f]{64}$/.test(id)) throw new ApiError('NOT_FOUND', 'asset ids are 64 lower-case hex chars');
    return id;
  }

  app.put('/api/assets/:sha256', async (c) => {
    const id = assetId(c);
    requireUnlocked();
    const type = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!(ASSET_TYPES as readonly string[]).includes(type)) {
      return errorResponse('UNSUPPORTED_MEDIA', `Content-Type must be one of ${ASSET_TYPES.join(', ')}`);
    }
    const body = await readBody(c, LIMITS.assetBytes);
    if (sniffImage(body) !== type) return errorResponse('UNSUPPORTED_MEDIA', `body is not a valid ${type}`);
    if (sha256hex(body) !== id) return errorResponse('HASH_MISMATCH', 'SHA-256 of the body does not match the URL');
    const existed = await assets.has(id);
    try {
      await assets.put(id, body);
    } catch (e) {
      if (e instanceof QuotaError) return errorResponse('QUOTA_EXCEEDED', e.message);
      throw e;
    }
    return json({sha256: id, size: body.byteLength, type}, existed ? 200 : 201);
  });

  app.get('/api/assets/:sha256', async (c) => {
    const id = assetId(c);
    const bytes = await assets.get(id);
    if (!bytes) return errorResponse('NOT_FOUND', 'no such asset');
    return new Response(bytes, {
      headers: {
        'content-type': sniffImage(bytes) ?? 'application/octet-stream',
        'cache-control': 'private, max-age=31536000, immutable',
        etag: `"${id}"`,
      },
    });
  });

  app.delete('/api/assets/:sha256', async (c) => {
    const id = assetId(c);
    requireUnlocked();
    if (!(await assets.delete(id))) return errorResponse('NOT_FOUND', 'no such asset');
    return c.body(null, 204);
  });

  // ---------------------------------------------------------------- time
  function applyTime(req: TimeRequest, arrivedAt: number, gated: boolean): {timeOffsetMs: number; now: number} {
    const newOffset = 'adjustMs' in req
      ? device.timeOffsetMs + req.adjustMs
      : req.clientNow + Math.round((req.rttMs ?? 0) / 2) - arrivedAt;
    if (gated) {
      const proposed = arrivedAt + newOffset;
      const gate = timeGate(device.holy, arrivedAt + device.timeOffsetMs, proposed);
      if (!gate.ok && gate.code === 'LOCK_UNKNOWN') hub.emit('schedule-needed', {at: new Date(proposed).toISOString()});
      enforce(gate);
    }
    device.timeOffsetMs = newOffset;
    const out = {timeOffsetMs: newOffset, now: deviceNow() + newOffset};
    hub.emit('time-offset', out);
    checkLockChange();
    return out;
  }

  app.post('/api/time', async (c) => {
    const arrivedAt = deviceNow(); // before reading the body
    const {value} = await readJson(c, 4096);
    const req = parseOr400(TimeRequestSchema, value, 'time request');
    const out = applyTime(req, arrivedAt, true);
    await saveDevice();
    return json(out);
  });

  // ---------------------------------------------------------------- events (SSE)
  app.get('/api/events', (c) => {
    if (hub.size >= LIMITS.maxSseClients) return errorResponse('TOO_MANY', 'too many event listeners', {retryAfterSec: 10});
    return streamSSE(c, async (stream) => {
      let chain: Promise<unknown> = Promise.resolve();
      const send = (fn: () => Promise<unknown>) => {
        chain = chain.then(fn).catch(() => undefined);
      };
      let finish!: () => void;
      const done = new Promise<void>((r) => (finish = r));
      const unsubscribe = hub.subscribe(
        (e) => send(() => stream.writeSSE({event: e.type, data: JSON.stringify(e.data)})),
        () => finish(),
      );
      stream.onAbort(() => finish());
      c.req.raw.signal?.addEventListener('abort', () => finish());
      send(() => stream.write('retry: 3000\n\n'));
      send(() => stream.writeSSE({event: 'ready', data: JSON.stringify({lock: lockNow(), now: effectiveNow()})}));
      const keepalive = setInterval(() => send(() => stream.write(': keepalive\n\n')), LIMITS.sseKeepaliveMs);
      await done;
      clearInterval(keepalive);
      unsubscribe();
      await chain;
    });
  });

  // ---------------------------------------------------------------- tokens
  app.get('/api/tokens', (c) => {
    const me = c.get('token');
    const list: TokenInfo[] = device.tokens.map((t) => ({
      id: t.id, name: t.name, createdAt: t.createdAt, lastSeen: t.lastSeen, current: t.id === me.id,
    }));
    return json(list);
  });

  app.delete('/api/tokens/:id', async (c) => {
    requireUnlocked();
    const id = c.req.param('id');
    const before = device.tokens.length;
    device.tokens = device.tokens.filter((t) => t.id !== id);
    if (device.tokens.length === before) return errorResponse('NOT_FOUND', 'no such token');
    await saveDevice();
    return c.body(null, 204);
  });

  app.delete('/api/tokens', async (c) => {
    requireUnlocked();
    const me = c.get('token');
    device.tokens = device.tokens.filter((t) => t.id === me.id);
    await saveDevice();
    return c.body(null, 204);
  });

  // ---------------------------------------------------------------- internal (board only)
  app.get('/internal/secret', (c) => {
    if (!exposeSecret) return errorResponse('NOT_FOUND', 'not available');
    const host = c.req.header('host');
    const origin = c.req.header('origin');
    const site = c.req.header('sec-fetch-site');
    if (!isLoopbackAddress(remoteAddress(c)) || !isLoopbackHost(host)
      || (origin !== undefined && !sameOrigin(origin, host!))
      || (site !== undefined && site !== 'same-origin' && site !== 'none')) {
      return errorResponse('FORBIDDEN', 'loopback same-origin only');
    }
    return json({secret: internalSecret});
  });

  app.use('/internal/*', async (c, next) => {
    if (c.req.path === '/internal/secret') return next();
    const presented = c.req.header(INTERNAL_SECRET_HEADER) ?? '';
    const a = Buffer.from(presented);
    const b = Buffer.from(internalSecret);
    if (!isLoopbackAddress(remoteAddress(c)) || a.length !== b.length || !timingSafeEqual(a, b)) {
      return errorResponse('FORBIDDEN', 'internal endpoints are for the board on this device');
    }
    return next();
  });

  app.post('/internal/pair-code', (c) => json(pairing.issue()));

  app.post('/internal/holy-windows', async (c) => {
    const {value} = await readJson(c, 256 * 1024);
    const posted = parseOr400(HolySchedulePostSchema, value, 'holy schedule');
    const kept = keepActiveWindow(device.holy, posted, effectiveNow());
    device.holy = {...kept, postedAt: new Date(deviceNow()).toISOString()};
    await saveDevice();
    checkLockChange();
    return json({lock: lockNow()});
  });

  app.post('/internal/heartbeat', async (c) => {
    const {value} = await readJson(c, 4096);
    const hb = parseOr400(HeartbeatSchema, value, 'heartbeat');
    lastHeartbeat = {at: deviceNow(), page: hb.page ?? ''};
    return json({ok: true, deviceNow: lastHeartbeat.at});
  });

  app.post('/internal/token', async (c) => {
    const {value} = await readJson(c, 4096);
    const {clientName} = parseOr400(ClientNameSchema, value, 'token request');
    const minted = mintToken(clientName, true);
    await saveDevice();
    return json(minted);
  });

  app.post('/internal/time', async (c) => {
    const arrivedAt = deviceNow();
    const {value} = await readJson(c, 4096);
    const out = applyTime(parseOr400(TimeRequestSchema, value, 'time request'), arrivedAt, false);
    await saveDevice();
    return json(out);
  });

  app.post('/internal/alert', async (c) => {
    const {value} = await readJson(c, 64 * 1024);
    hub.emit('alert', parseOr400(AlertEventSchema, value, 'alert'));
    return json({ok: true});
  });

  // ---------------------------------------------------------------- test mode
  if (testMode) {
    app.post('/__test/clock', async (c) => {
      const {value} = await readJson(c, 4096);
      const t = parseOr400(TestClockSchema, value, 'clock');
      if (t.now !== undefined) skewMs = t.now - baseClock();
      if (t.advanceMs !== undefined) skewMs += t.advanceMs;
      if (t.timeOffsetMs !== undefined) {
        device.timeOffsetMs = t.timeOffsetMs;
        await saveDevice();
      }
      checkLockChange();
      return json({deviceNow: deviceNow(), timeOffsetMs: device.timeOffsetMs, now: effectiveNow()});
    });
  }

  // ---------------------------------------------------------------- static
  app.get('*', async (c) => {
    const path = c.req.path;
    if (path.startsWith('/api/') || path.startsWith('/internal/') || path.startsWith('/__test/') || !opts.staticDir) {
      return errorResponse('NOT_FOUND', 'not found');
    }
    const file = await readStatic(opts.staticDir, new URL(c.req.url).pathname);
    if (!file) return c.text('not found', 404);
    return new Response(file.body, {headers: {'content-type': file.type, 'cache-control': 'no-cache'}});
  });

  // ---------------------------------------------------------------- lifecycle
  return {
    app,
    internalSecret,
    ready,
    async listen(listenPort = DEFAULT_PORT, hostname = '0.0.0.0') {
      await ready;
      if (server) throw new Error('already listening');
      const actual = await new Promise<number>((resolve, reject) => {
        const s = serve({fetch: app.fetch, port: listenPort, hostname}, (info) => resolve(info.port));
        s.once('error', reject);
        server = s;
      });
      port = actual;
      lockTimer = setInterval(checkLockChange, LOCK_POLL_MS);
      lockTimer.unref?.();
      log(`luach device server on http://${hostname}:${actual}`);
      return {port: actual};
    },
    async close() {
      if (lockTimer) clearInterval(lockTimer);
      hub.closeAll();
      const s = server;
      server = undefined;
      if (s) {
        await new Promise<void>((resolve) => {
          s.close(() => resolve());
          (s as {closeAllConnections?: () => void}).closeAllConnections?.();
        });
      }
      await deviceMutex.run(async () => undefined);
      await docMutex.run(async () => undefined);
    },
  };

}


function sameOrigin(origin: string, host: string): boolean {
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function parseIfMatch(h: string | undefined): number {
  if (h === undefined) throw new ApiError('REV_REQUIRED', 'send If-Match: <rev> (0 to create)');
  const m = /^\s*(?:W\/)?"?(\d{1,15})"?\s*$/.exec(h);
  if (!m) throw new ApiError('VALIDATION', 'If-Match must be a revision number');
  return Number(m[1]);
}

/** Magic-byte sniffing: the declared type must match the bytes. */
export function sniffImage(b: Uint8Array): AssetType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

