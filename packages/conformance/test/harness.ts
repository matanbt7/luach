// Talks to a device server over HTTP only, so the same suite runs against the Node server, the
// Electron build and the Kotlin server on Android.
//
//   BASE_URL=http://127.0.0.1:8770 LUACH_INTERNAL_SECRET=... npx vitest run packages/conformance
//
// Without BASE_URL, server-node is started in-process on a random port, with a temp data dir,
// a temp static dir and test mode. The target must run in test mode (POST /__test/clock) and be
// reached over loopback (adb forward works), because the suite drives the clock and /internal/*.
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export interface Target {
  baseUrl: string;
  secret: string;
  inProcess: boolean;
  close(): Promise<void>;
}

export const OUTSIDE_MARKER = 'LUACH-CONFORMANCE-OUTSIDE-STATIC-ROOT';

export async function startTarget(): Promise<Target> {
  const envBase = process.env.BASE_URL?.replace(/\/+$/, '');
  if (envBase) {
    const secret = process.env.LUACH_INTERNAL_SECRET ?? (await fetchSecret(envBase));
    return {baseUrl: envBase, secret, inProcess: false, close: async () => undefined};
  }
  const {createServer} = await import('@luach/server-node');
  const root = mkdtempSync(join(tmpdir(), 'luach-conformance-'));
  const dataDir = join(root, 'data');
  const staticDir = join(root, 'www');
  mkdirSync(staticDir, {recursive: true});
  writeFileSync(join(staticDir, 'board.html'), '<!doctype html><title>board</title>');
  writeFileSync(join(staticDir, '.env'), 'hidden');
  writeFileSync(join(root, 'secret.txt'), OUTSIDE_MARKER); // one level above the static root
  const server = createServer({dataDir, staticDir, testMode: true});
  const {port} = await server.listen(0, '127.0.0.1');
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    secret: server.internalSecret,
    inProcess: true,
    async close() {
      await server.close();
      rmSync(root, {recursive: true, force: true});
    },
  };
}

async function fetchSecret(base: string): Promise<string> {
  const r = await fetch(`${base}/internal/secret`);
  if (!r.ok) throw new Error(`set LUACH_INTERNAL_SECRET: GET /internal/secret answered ${r.status}`);
  return ((await r.json()) as {secret: string}).secret;
}

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export interface CallOpts {
  method?: string;
  token?: string;
  json?: unknown;
  raw?: Uint8Array | string;
  headers?: Record<string, string>;
  internal?: boolean;
}

export function client(t: Target) {
  async function call<T = any>(path: string, o: CallOpts = {}): Promise<Res<T>> {
    const headers: Record<string, string> = {...o.headers};
    if (o.token) headers.authorization = `Bearer ${o.token}`;
    if (o.internal) headers['x-luach-internal'] = t.secret;
    let body: BodyInit | undefined;
    if (o.json !== undefined) {
      body = JSON.stringify(o.json);
      headers['content-type'] ??= 'application/json';
    } else if (o.raw !== undefined) {
      body = o.raw as BodyInit;
    }
    const r = await fetch(`${t.baseUrl}${path}`, {method: o.method ?? (body ? 'POST' : 'GET'), headers, body});
    const text = await r.text();
    let parsed: unknown = text;
    if ((r.headers.get('content-type') ?? '').includes('json') && text) parsed = JSON.parse(text);
    return {status: r.status, body: parsed as T, headers: r.headers};
  }
  return call;
}

/** A raw HTTP/1.1 request: exact path bytes and any Host header (fetch would normalize both). */
export function rawGet(t: Target, path: string, headers: Record<string, string> = {}): Promise<{status: number; body: string}> {
  const u = new URL(t.baseUrl);
  return new Promise((resolve, reject) => {
    const req = httpRequest({host: u.hostname, port: u.port, method: 'GET', path, headers, setHost: !('host' in headers)}, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d: string) => (body += d));
      res.on('end', () => resolve({status: res.statusCode ?? 0, body}));
    });
    req.on('error', reject);
    req.end();
  });
}
