// HTTP plumbing shared by the routes: errors, bounded body reading, Host / loopback checks.
import {isIP} from 'node:net';
import type {Context} from 'hono';
import {ERROR_STATUS, type ErrorBody, type ErrorCode, type ValidationIssue} from '@luach/contract';
import type {z} from 'zod';

export class ApiError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly extra: Partial<ErrorBody> = {}) {
    super(message);
  }
}

export function errorResponse(code: ErrorCode, message: string, extra: Partial<ErrorBody> = {}): Response {
  const body: ErrorBody = {error: code, message, ...extra};
  const headers: Record<string, string> = {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'};
  if (extra.retryAfterSec !== undefined) headers['retry-after'] = String(extra.retryAfterSec);
  return new Response(JSON.stringify(body), {status: ERROR_STATUS[code], headers});
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers},
  });
}

/**
 * Host header allow-list (DNS-rebinding defence): an IP literal, "localhost", or an mDNS
 * "*.local" name, optionally with a port. A rebinding attack needs the victim's browser to send
 * an attacker-controlled DNS name, which this rejects.
 */
export function isAllowedHost(host: string | undefined): boolean {
  if (!host || host.length > 255) return false;
  const name = hostName(host);
  if (name === null) return false;
  if (name === 'localhost' || isIP(name) !== 0) return true;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+local$/i.test(name);
}

/** Host header without the port; null if malformed. */
export function hostName(host: string): string | null {
  const v6 = /^\[([0-9a-fA-F:.]+)\](?::(\d{1,5}))?$/.exec(host);
  if (v6) return isIP(v6[1]!) === 6 ? v6[1]!.toLowerCase() : null;
  const m = /^([^:[\]]+)(?::(\d{1,5}))?$/.exec(host);
  return m ? m[1]!.toLowerCase().replace(/\.$/, '') : null;
}

export function isLoopbackHost(host: string | undefined): boolean {
  const name = host ? hostName(host) : null;
  return name === 'localhost' || (name !== null && isLoopbackAddress(name));
}

export function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const a = addr.toLowerCase();
  if (a === '::1') return true;
  const v4 = a.startsWith('::ffff:') ? a.slice(7) : a;
  return isIP(v4) === 4 && v4.startsWith('127.');
}

/** Peer address of the TCP connection (not a header). Undefined when not served by node (unit tests). */
export function remoteAddress(c: Context): string | undefined {
  const env = c.env as {incoming?: {socket?: {remoteAddress?: string}}} | undefined;
  return env?.incoming?.socket?.remoteAddress;
}

/** Reads at most `max` bytes of the request body, else throws TOO_LARGE (checked before and while reading). */
export async function readBody(c: Context, max: number): Promise<Uint8Array> {
  const len = c.req.header('content-length');
  if (len !== undefined) {
    const n = Number(len);
    if (!Number.isInteger(n) || n < 0) throw new ApiError('VALIDATION', 'bad Content-Length');
    if (n > max) throw new ApiError('TOO_LARGE', `body larger than ${max} bytes`);
  }
  const stream = c.req.raw.body;
  if (!stream) return new Uint8Array(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError('TOO_LARGE', `body larger than ${max} bytes`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const ch of chunks) {
    out.set(ch, off);
    off += ch.byteLength;
  }
  return out;
}

export async function readJson(c: Context, max: number): Promise<{value: unknown; bytes: number}> {
  const bytes = await readBody(c, max);
  if (bytes.byteLength === 0) return {value: {}, bytes: 0};
  try {
    return {value: JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)) as unknown, bytes: bytes.byteLength};
  } catch {
    throw new ApiError('VALIDATION', 'body is not valid UTF-8 JSON');
  }
}

export function issuesOf(error: z.ZodError): ValidationIssue[] {
  return error.issues.slice(0, 50).map((i) => ({
    path: i.path.map((p) => (typeof p === 'symbol' ? String(p) : p)),
    message: i.message,
  }));
}

/** Parses with a zod schema or throws VALIDATION with the issues. */
export function parseOr400<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError('VALIDATION', `invalid ${what}`, {issues: issuesOf(r.error)});
  return r.data;
}
