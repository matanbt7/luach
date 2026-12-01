// Phone / PC admin client for the device API (packages/contract/src/api.ts).
// One token per phone, from a one-time pairing code. Every save says plainly why it failed
// (Shabbat lock, someone else saved first, invalid field), in Hebrew.
import type {
  ContentV1, DocEnvelope, DocName, InfoResponse, LockState, SettingsV1, TokenInfo, WizardDoc,
} from '@luach/contract';

const TOKEN_KEY = 'luach.admin.token';
const PENDING_KEY = 'luach.admin.pending';

export const getToken = (): string | null => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t: string | null): void => {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
};

export class ApiFail extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Hebrew explanation of an API error, for the gabbai. */
export function explain(e: unknown): string {
  if (!(e instanceof ApiFail)) return 'אין חיבור ללוח. ודאו שהטלפון מחובר לאותה רשת Wi-Fi ושהלוח דולק.';
  switch (e.code) {
    case 'HOLY_LOCKED': return 'הלוח נעול בשבת ובחג. השינוי יישמר אוטומטית אחרי צאת השבת, אם הדף נשאר פתוח, או בכניסה הבאה.';
    case 'LOCK_UNKNOWN': return 'הלוח עוד לא עדכן את לוח השבתות שלו. ודאו שמסך הלוח דולק, ונסו שוב בעוד דקה.';
    case 'REV_CONFLICT': return 'מישהו אחר שמר שינוי באותו זמן. טענו מחדש ונסו שוב.';
    case 'VALIDATION': return `יש שדה לא תקין: ${issuesText(e.extra.issues)}`;
    case 'UNAUTHORIZED': return 'הטלפון הזה כבר לא מחובר ללוח. צריך לחבר אותו מחדש עם קוד.';
    case 'PAIR_INVALID': return 'הקוד שגוי או שפג תוקפו. בדקו את הקוד שעל מסך הלוח.';
    case 'PAIR_RATE_LIMIT': return `יותר מדי ניסיונות. נסו שוב בעוד ${String(e.extra.retryAfterSec ?? 60)} שניות.`;
    case 'TOO_LARGE': return 'התוכן ארוך מדי.';
    default: return `שגיאה (${e.code}): ${e.message}`;
  }
}
function issuesText(issues: unknown): string {
  if (!Array.isArray(issues)) return '';
  return issues.slice(0, 3).map(i => `${(i as {path?: unknown[]}).path?.join('.') ?? ''} ${(i as {message?: string}).message ?? ''}`).join('; ');
}

async function call<T>(path: string, init: RequestInit = {}): Promise<{body: T; etag: string | null}> {
  const headers = new Headers(init.headers);
  const tok = getToken();
  if (tok) headers.set('authorization', `Bearer ${tok}`);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  let r: Response;
  try { r = await fetch(path, {...init, headers, cache: 'no-store'}); } catch { throw new Error('network'); }
  const text = await r.text();
  const json = text ? JSON.parse(text) as unknown : null;
  if (!r.ok) {
    // server error body: {error: CODE, message, ...extra}
    const err = (json ?? {}) as {error?: string; message?: string} & Record<string, unknown>;
    if (r.status === 401) setToken(null);
    throw new ApiFail(r.status, err.error ?? String(r.status), err.message ?? '', err);
  }
  return {body: json as T, etag: r.headers.get('etag')};
}

export const api = {
  info: async (): Promise<InfoResponse> => (await call<InfoResponse>('/api/info')).body,
  async pair(req: {code?: string; nonce?: string}): Promise<void> {
    const clientName = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'טלפון Android' : 'מחשב';
    const {body} = await call<{token: string}>('/api/pair', {method: 'POST', body: JSON.stringify({...req, clientName})});
    setToken(body.token);
  },
  async get<T>(name: DocName): Promise<DocEnvelope<T> | null> {
    try { return (await call<DocEnvelope<T>>(`/api/docs/${name}`)).body; } catch (e) {
      if (e instanceof ApiFail && e.status === 404) return null;
      throw e;
    }
  },
  /** Saves a whole document over revision `rev` (0 = new). Returns the new revision. */
  async put(name: DocName, rev: number, schemaVersion: number, data: unknown): Promise<number> {
    const {body} = await call<{rev: number}>(`/api/docs/${name}`, {
      method: 'PUT', headers: {'if-match': `"${rev}"`}, body: JSON.stringify({schemaVersion, data}),
    });
    return body.rev;
  },
  async batch(docs: {name: DocName; ifMatch?: number; schemaVersion: number; data: unknown}[]): Promise<void> {
    await call('/api/docs:batch', {method: 'POST', body: JSON.stringify({docs})});
  },
  /** Sets the board's clock from this phone's clock (half the round trip is added on the server). */
  async syncTime(): Promise<void> {
    const t0 = Date.now();
    await api.info();
    const rttMs = Date.now() - t0;
    await call('/api/time', {method: 'POST', body: JSON.stringify({clientNow: Date.now(), rttMs})});
  },
  tokens: async (): Promise<TokenInfo[]> => (await call<TokenInfo[]>('/api/tokens')).body,
  async dropToken(id: string): Promise<void> { await call(`/api/tokens/${id}`, {method: 'DELETE'}); },
};

export type {ContentV1, InfoResponse, LockState, SettingsV1, WizardDoc};

// ---------------------------------------------------------------- saves that wait for motzaei Shabbat
export interface Pending {name: DocName; schemaVersion: number; data: unknown; at: string}
export function loadPending(): Pending[] {
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]') as Pending[]; } catch { return []; }
}
export function savePending(p: Pending[]): void {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

/** Live events (doc changes, lock changes). EventSource cannot send headers: the token goes in the query. */
export function subscribe(on: (type: string, data: unknown) => void): () => void {
  const tok = getToken();
  if (!tok) return () => undefined;
  const es = new EventSource(`/api/events?access_token=${encodeURIComponent(tok)}`);
  for (const type of ['ready', 'doc-changed', 'lock-changed', 'wizard', 'time-offset']) {
    es.addEventListener(type, ev => { try { on(type, JSON.parse((ev as MessageEvent).data)); } catch { on(type, null); } });
  }
  return () => es.close();
}
