/**
 * Device API v1 (plan C6). Implemented by packages/server-node (dev + Windows/Electron) and by the
 * Kotlin server on Android TV; packages/conformance checks both over HTTP only.
 *
 * Port 8770. JSON bodies are UTF-8. Every error is {error: ErrorCode, message, ...extra}.
 *
 * Public (no token)
 *   GET  /api/info                      -> InfoResponse
 *   POST /api/pair        PairRequest   -> PairResponse | 401 PAIR_INVALID | 429 PAIR_RATE_LIMIT
 * Bearer token (Authorization: Bearer <token>)
 *   GET  /api/docs/:name                -> DocEnvelope, header ETag: "<rev>" | 404 NOT_FOUND
 *   PUT  /api/docs/:name  DocPutRequest, header If-Match: <rev> (0 = create)
 *                                       -> DocPutResponse | 409 REV_CONFLICT{rev} | 428 REV_REQUIRED
 *                                          | 400 VALIDATION{issues} | 400 SCHEMA_TOO_NEW | 413 TOO_LARGE
 *   POST /api/docs:batch  BatchRequest  -> BatchResponse; all or nothing
 *   PUT  /api/assets/:sha256  raw image bytes, Content-Type image/jpeg|png|webp
 *                                       -> 201 | 200 (already there) | 400 HASH_MISMATCH | 415 | 413 | 507
 *   GET  /api/assets/:sha256            -> bytes | 404
 *   DELETE /api/assets/:sha256          -> 204 | 404
 *   POST /api/time        TimeRequest   -> TimeResponse
 *   GET  /api/events                    -> text/event-stream of DeviceEvent, ": keepalive" every 15 s
 *   GET  /api/tokens                    -> TokenInfo[]
 *   DELETE /api/tokens/:id              -> 204 | 404;   DELETE /api/tokens -> revokes every token but the caller's
 *   GET /api/events and GET /api/assets/:sha256 also accept ?access_token=<token>, because
 *   EventSource and <img> cannot send headers. No other endpoint does.
 * Holy lock: every mutating /api/* endpoint (PUT, POST, DELETE, including /api/pair and
 *   /api/time) answers 423 HOLY_LOCKED{until} inside a holy window, and 503 LOCK_UNKNOWN when the
 *   persisted schedule does not cover [now, now+24h] (fail closed).
 * Internal (loopback peer AND header X-Luach-Internal: <per-boot secret>), never locked:
 *   GET  /internal/secret               -> {secret}  loopback + loopback Host + same-origin only
 *   POST /internal/pair-code            -> PairCodeResponse (invalidates the previous code)
 *   POST /internal/holy-windows  HolySchedulePost -> {lock}
 *   POST /internal/heartbeat {page?}    -> {ok, deviceNow}
 *   POST /internal/token {clientName}   -> PairResponse   (the board's own token)
 *   POST /internal/time   TimeRequest   -> TimeResponse   (TV remote; not lock-checked)
 *   POST /internal/alert  AlertEvent    -> {ok}           (broadcast to SSE)
 * Test mode only (server started with testMode / LUACH_TEST=1):
 *   POST /__test/clock {now?, advanceMs?, timeOffsetMs?} -> {deviceNow, timeOffsetMs}
 *
 * Every request must carry a Host header that is an IP literal, "localhost" or "*.local"
 * (DNS-rebinding defence), else 403 FORBIDDEN.
 */
import {z} from 'zod';
import {InstantSchema, text} from './common.ts';
import {DOC_NAMES} from './docs.ts';
import {HOLY_KINDS} from './holy.ts';

export const API_VERSION = 1;
export const DEFAULT_PORT = 8770;
export const INTERNAL_SECRET_HEADER = 'X-Luach-Internal';

// ---------------------------------------------------------------- errors
export const ERROR_STATUS = {
  VALIDATION: 400,
  SCHEMA_TOO_NEW: 400,
  HASH_MISMATCH: 400,
  PAIR_INVALID: 401,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  REV_CONFLICT: 409,
  TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  HOLY_LOCKED: 423,
  REV_REQUIRED: 428,
  PAIR_RATE_LIMIT: 429,
  TOO_MANY: 429,
  INTERNAL: 500,
  LOCK_UNKNOWN: 503,
  QUOTA_EXCEEDED: 507,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;
export const ERROR_CODES = Object.keys(ERROR_STATUS) as ErrorCode[];

export interface ValidationIssue {
  path: (string | number)[];
  message: string;
}

export interface ErrorBody {
  error: ErrorCode;
  message: string;
  /** HOLY_LOCKED: when changes are accepted again. */
  until?: string | null;
  /** REV_CONFLICT: the current revision. */
  rev?: number;
  /** VALIDATION: what was wrong (at most 50). */
  issues?: ValidationIssue[];
  /** PAIR_RATE_LIMIT / TOO_MANY: seconds to wait. */
  retryAfterSec?: number;
}

// ---------------------------------------------------------------- limits
export const LIMITS = {
  /** Default cap for any JSON request body. */
  jsonBodyBytes: 1024 * 1024,
  /** Cap for POST /api/docs:batch (all three documents). */
  batchBodyBytes: 1024 * 1024 + 256 * 1024,
  assetBytes: 5 * 1024 * 1024,
  assetQuotaBytes: 200 * 1024 * 1024,
  maxTokens: 50,
  maxSseClients: 32,
  sseKeepaliveMs: 15_000,
  pairCodeTtlMs: 10 * 60_000,
  pairMaxFailuresPerWindow: 5,
  pairWindowMs: 60_000,
  pairLockoutMs: 60_000,
  /** A code is burned after this many wrong guesses in total. */
  pairMaxFailuresPerCode: 10,
  docRevisionsKept: 20,
} as const;

export const ASSET_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

// ---------------------------------------------------------------- DTOs
export const LockStateSchema = z.strictObject({
  locked: z.boolean(),
  /** Exit instant of the current (merged) window when locked. */
  until: InstantSchema.nullable(),
  kind: z.enum(HOLY_KINDS).nullable(),
  label: z.string().nullable(),
  /** No persisted schedule covers [now, now+24h]: mutations answer 503 until the board reposts. */
  stale: z.boolean(),
  /** End of the persisted schedule, if any. */
  validTo: InstantSchema.nullable(),
});
export type LockState = z.infer<typeof LockStateSchema>;

export interface InfoResponse {
  app: 'luach';
  apiVersion: number;
  serverVersion: string;
  /** "node" | "android" | "electron". */
  platform: string;
  deviceId: string;
  /** Device clock + timeOffsetMs: what the board uses as "now". Epoch ms. */
  now: number;
  /** Raw device clock, epoch ms. */
  deviceNow: number;
  timeOffsetMs: number;
  lock: LockState;
  schemaVersions: Record<(typeof DOC_NAMES)[number], number>;
  lanAddresses: string[];
  port: number;
  testMode: boolean;
  /** Last POST /internal/heartbeat from the board (diagnostics; the shell owns the watchdog). */
  boardHeartbeatAt: string | null;
}

export const PairRequestSchema = z
  .strictObject({
    code: z.string().regex(/^\d{6}$/).optional(),
    nonce: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional(),
    clientName: text(1, 60),
  })
  .refine((r) => (r.code === undefined) !== (r.nonce === undefined), {message: 'send exactly one of code or nonce'});
export type PairRequest = z.infer<typeof PairRequestSchema>;

export interface PairResponse {
  /** 256-bit secret, base64url. Shown once; the device keeps only its SHA-256. */
  token: string;
  tokenId: string;
}

export interface PairCodeResponse {
  /** 6 digits, typed by hand. */
  code: string;
  /** 128-bit, in the QR: /admin.html#pair=<nonce>. */
  nonce: string;
  expiresAt: string;
}

export const DocPutRequestSchema = z.strictObject({
  schemaVersion: z.number().int().min(0).max(10_000),
  data: z.unknown(),
});
export type DocPutRequest = z.infer<typeof DocPutRequestSchema>;

export interface DocPutResponse {
  rev: number;
  schemaVersion: number;
}

export const BatchRequestSchema = z.strictObject({
  docs: z
    .array(
      z.strictObject({
        name: z.enum(DOC_NAMES),
        /** Optional optimistic check; omit to overwrite (restore from backup). */
        ifMatch: z.number().int().min(0).optional(),
        schemaVersion: z.number().int().min(0).max(10_000),
        data: z.unknown(),
      }),
    )
    .min(1)
    .max(DOC_NAMES.length),
}).refine((b) => new Set(b.docs.map((d) => d.name)).size === b.docs.length, {message: 'each document at most once'});
export type BatchRequest = z.infer<typeof BatchRequestSchema>;

export interface BatchResponse {
  docs: Array<{name: (typeof DOC_NAMES)[number]; rev: number; schemaVersion: number}>;
}

/** Either a reading of the phone's clock, or a nudge from the TV remote. */
export const TimeRequestSchema = z.union([
  z.strictObject({
    /** Client clock when the request was sent, epoch ms. */
    clientNow: z.number().int().min(Date.UTC(2020, 0, 1)).max(Date.UTC(2100, 0, 1)),
    /** Round trip measured just before (e.g. GET /api/info). offset = clientNow - deviceNow + rtt/2. */
    rttMs: z.number().int().min(0).max(10_000).optional(),
  }),
  z.strictObject({
    adjustMs: z.number().int().min(-86_400_000).max(86_400_000),
  }),
]);
export type TimeRequest = z.infer<typeof TimeRequestSchema>;

export interface TimeResponse {
  timeOffsetMs: number;
  now: number;
}

export interface TokenInfo {
  id: string;
  name: string;
  createdAt: string;
  lastSeen: string | null;
  current: boolean;
}

export const ClientNameSchema = z.strictObject({clientName: text(1, 60)});
export const HeartbeatSchema = z.strictObject({page: text(0, 40).optional()});

export const AlertEventSchema = z.strictObject({
  id: z.string().max(80),
  title: text(1, 200),
  areas: z.array(text(1, 80)).max(200),
  at: InstantSchema,
});
export type AlertEvent = z.infer<typeof AlertEventSchema>;

export const TestClockSchema = z.strictObject({
  now: z.number().int().min(0).optional(),
  advanceMs: z.number().int().optional(),
  timeOffsetMs: z.number().int().optional(),
});

// ---------------------------------------------------------------- server-sent events
/** event name -> data payload (JSON in the SSE "data:" line). */
export interface DeviceEventMap {
  /** First event on every connection. */
  ready: {lock: LockState; now: number};
  'doc-changed': {name: (typeof DOC_NAMES)[number]; rev: number};
  'lock-changed': LockState;
  /** The wizard document changed (also sent as doc-changed). */
  wizard: {rev: number};
  'time-offset': {timeOffsetMs: number; now: number};
  alert: AlertEvent;
  /** A client wanted to set a time the schedule does not cover; the board should post windows around `at`. */
  'schedule-needed': {at: string};
}
export type DeviceEventName = keyof DeviceEventMap;
export type DeviceEvent = {[K in DeviceEventName]: {type: K; data: DeviceEventMap[K]}}[DeviceEventName];
