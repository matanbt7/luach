// The board's link to the device server it runs on (packages/server-node, or the Android/Windows shell).
// The device server is the single source of truth: settings and content come from it, phones change them
// through it, and it refuses every change on Shabbat / Yom Tov using the schedule this board posts.
// When the page is not served by a device server (Vite dev, the design demo), the board runs in "demo" mode.
import {useEffect, useRef, useState} from 'preact/hooks';
import {
  INTERNAL_SECRET_HEADER, type ContentV1, type DocEnvelope, type InfoResponse, type PairCodeResponse, type SettingsV1,
  type WizardDoc,
} from '@luach/contract';
import {HDate} from '@hebcal/core';
import {holyWindows, zonedTime, civilDateIn, type BoardConfig} from '@luach/engine';

export type DocState<T> = DocEnvelope<T> | null;

export interface DeviceState {
  mode: 'probing' | 'demo' | 'device';
  info?: InfoResponse;
  settings?: DocState<SettingsV1>;
  content?: DocState<ContentV1>;
  wizard?: DocState<WizardDoc>;
  /** documents loaded at least once (null = not written yet) */
  loaded: boolean;
  error?: string;
}

export interface Device {
  state: DeviceState;
  /** a fresh one-time pairing code + QR nonce (invalidates the previous one) */
  pairCode(): Promise<PairCodeResponse | null>;
  /** URL a phone on the same network opens */
  adminUrl(hash?: string): string;
  postSchedule(cfg: BoardConfig | null, opts: {enterLeadMin: number; exitLagMin: number}, now: Date): Promise<void>;
}

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

export function useDevice(): Device {
  const [state, setState] = useState<DeviceState>({mode: 'probing', loaded: false});
  const auth = useRef<{secret: string; token: string} | null>(null);

  async function api<T>(path: string, init: RequestInit = {}): Promise<{status: number; body: T | null}> {
    const headers = new Headers(init.headers);
    if (auth.current) headers.set('authorization', `Bearer ${auth.current.token}`);
    if (init.body) headers.set('content-type', 'application/json');
    const r = await fetch(path, {...init, headers, cache: 'no-store'});
    const text = await r.text();
    return {status: r.status, body: text ? (JSON.parse(text) as T) : null};
  }
  async function internal<T>(path: string, body: unknown, retry = true): Promise<T> {
    const r = await fetch(path, {method: 'POST', cache: 'no-store', body: JSON.stringify(body),
      headers: {'content-type': 'application/json', [INTERNAL_SECRET_HEADER]: auth.current?.secret ?? ''}});
    // the server makes a new internal secret on every start (power cut, update): fetch it again once
    if (r.status === 403 && retry) {
      const s = await fetch('/internal/secret', {cache: 'no-store'});
      if (s.ok) {
        const {secret} = (await s.json()) as {secret: string};
        auth.current = {secret, token: auth.current?.token ?? ''};
        return internal<T>(path, body, false);
      }
    }
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return (await r.json()) as T;
  }
  async function getDoc<T>(name: string): Promise<DocState<T>> {
    const r = await api<DocEnvelope<T>>(`/api/docs/${name}`);
    if (r.status === 404) return null;
    if (r.status !== 200 || !r.body) throw new Error(`docs/${name}: ${r.status}`);
    return r.body;
  }
  async function refreshInfo(): Promise<void> {
    const r = await api<InfoResponse>('/api/info');
    if (r.body) setState(s => ({...s, info: r.body!}));
  }

  useEffect(() => {
    let stop = false;
    let es: EventSource | null = null;
    let hb: ReturnType<typeof setInterval> | undefined;
    (async () => {
      // 1. is there a device server behind this page? (?demo=1 forces the stand-alone demo with its local settings)
      if (new URLSearchParams(location.search).has('demo')) { setState({mode: 'demo', loaded: true}); return; }
      let info: InfoResponse | null = null;
      try {
        const r = await fetch('/api/info', {cache: 'no-store'});
        const j = r.ok && (r.headers.get('content-type') ?? '').includes('json') ? (await r.json()) as InfoResponse : null;
        if (j && j.app === 'luach') info = j;
      } catch { /* no server */ }
      if (!info) { setState({mode: 'demo', loaded: true}); return; }
      setState({mode: 'device', info, loaded: false});

      // 2. the board's own credentials (loopback-only secret -> board token); retry until the server answers
      for (let i = 0; !stop; i++) {
        try {
          const s = await fetch('/internal/secret', {cache: 'no-store'});
          const {secret} = (await s.json()) as {secret: string};
          auth.current = {secret, token: ''};
          const {token} = await internal<{token: string}>('/internal/token', {clientName: 'board'});
          auth.current = {secret, token};
          break;
        } catch (e) {
          setState(st => ({...st, error: `לא מצליח להתחבר לשרת המכשיר (${String(e)})`}));
          await sleep(Math.min(30000, 1000 * 2 ** i));
        }
      }
      if (stop) return;

      // 3. documents + live updates
      const load = async (name: 'settings' | 'content' | 'wizard'): Promise<void> => {
        try {
          const d = await getDoc<unknown>(name);
          setState(st => ({...st, [name]: d}));
        } catch (e) { setState(st => ({...st, error: String(e)})); }
      };
      await Promise.all([load('settings'), load('content'), load('wizard')]);
      setState(st => ({...st, loaded: true, error: undefined}));

      es = new EventSource(`/api/events?access_token=${encodeURIComponent(auth.current!.token)}`);
      es.addEventListener('doc-changed', ev => {
        const {name} = JSON.parse((ev as MessageEvent).data) as {name: 'settings' | 'content' | 'wizard'};
        void load(name);
      });
      for (const ev of ['lock-changed', 'time-offset']) es.addEventListener(ev, () => void refreshInfo());
      // 'ready' also follows every reconnect (server restart): anything may have changed meanwhile
      es.addEventListener('ready', () => {
        void refreshInfo();
        void Promise.all([load('settings'), load('content'), load('wizard')]);
        window.dispatchEvent(new Event('luach:schedule-needed'));
      });
      es.addEventListener('schedule-needed', () => window.dispatchEvent(new Event('luach:schedule-needed')));

      // 4. heartbeat (diagnostics; the shell's watchdog reloads a board that stops beating)
      const beat = (): void => { void internal('/internal/heartbeat', {page: 'board'}).catch(() => undefined); };
      beat();
      hb = setInterval(beat, 30_000); // the Android shell reloads a board silent for 2 minutes
    })();
    return () => { stop = true; es?.close(); if (hb) clearInterval(hb); };
  }, []);

  return {
    state,
    async pairCode() {
      if (!auth.current) return null;
      try { return await internal<PairCodeResponse>('/internal/pair-code', {}); } catch { return null; }
    },
    adminUrl(hash = '') {
      const lan = state.info?.lanAddresses.find(a => /^\d+\.\d+\.\d+\.\d+$/.test(a)) ?? location.hostname;
      const port = state.info?.port ?? Number(location.port || 80);
      return `http://${lan}:${port}/admin.html${hash ? `#${hash}` : ''}`;
    },
    async postSchedule(cfg, opts, now) {
      if (!auth.current) return;
      await internal('/internal/holy-windows', holySchedule(cfg, opts, now));
    },
  };
}

const DAY = 86_400_000;

/**
 * The schedule the device server enforces (no changes inside a window). From 2 days back to 120 days ahead.
 * Without settings (first setup) the location is unknown, so the board posts a deliberately WIDE schedule in
 * the device's own time zone: from noon of every erev Shabbat / erev Yom Tov until 03:00 after it ends.
 */
export function holySchedule(cfg: BoardConfig | null, opts: {enterLeadMin: number; exitLagMin: number}, now: Date):
  {validFrom: string; validTo: string; windows: {enter: string; exit: string; kind: 'shabbat' | 'yomtov' | 'mixed'; label: string}[]} {
  const from = new Date(now.getTime() - 2 * DAY);
  const to = new Date(now.getTime() + 120 * DAY);
  const tz = cfg?.tzid ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Asia/Jerusalem';
  const c0 = civilDateIn(from, tz);
  const c1 = civilDateIn(to, tz);
  const hd0 = new HDate(new Date(c0.y, c0.m - 1, c0.d, 12));
  const hd1 = new HDate(new Date(c1.y, c1.m - 1, c1.d, 12));
  const probe: BoardConfig = cfg ?? {latitude: 31.778, longitude: 35.235, tzid: tz, il: tz === 'Asia/Jerusalem', nusach: 'ashkenaz'};
  const ws = holyWindows(hd0, hd1, probe, opts).map(w => {
    if (cfg) return {enter: w.enter.toISOString(), exit: w.exit.toISOString(), kind: w.kind, label: w.label};
    const erev = w.days[0]!.prev().greg();
    const last = w.days[w.days.length - 1]!.next().greg();
    return {
      enter: zonedTime({y: erev.getFullYear(), m: erev.getMonth() + 1, d: erev.getDate()}, 12, 0, tz).toISOString(),
      exit: zonedTime({y: last.getFullYear(), m: last.getMonth() + 1, d: last.getDate()}, 3, 0, tz).toISOString(),
      kind: w.kind, label: w.label,
    };
  });
  // merge overlaps (the wide windows of a run that ends and a run that starts two days later never overlap,
  // but keep the server's "sorted, non-overlapping" rule safe anyway)
  const merged: typeof ws = [];
  for (const w of ws.sort((a, b) => a.enter.localeCompare(b.enter))) {
    const prev = merged[merged.length - 1];
    if (prev && w.enter < prev.exit) { if (w.exit > prev.exit) prev.exit = w.exit; prev.kind = 'mixed'; } else merged.push({...w});
  }
  return {validFrom: from.toISOString(), validTo: to.toISOString(), windows: merged};
}
