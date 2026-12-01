// The board: clock, screen rotation, Shabbat / Yom Tov mode, demo settings.
import {useEffect, useMemo, useRef, useState} from 'preact/hooks';
import {fmtTime, zonedTime} from '@luach/engine';
import {cityOf, loadConfig, saveConfig, toBoardConfig, type DemoConfig} from './config';
import {computeModel, holyOpts, type ScreenId} from './model';
import {HolyScreen, NeutralScreen, WeekdayScreen} from './screens';
import {Settings} from './Settings';
import {useDevice} from './device';
import {configFromDocs} from './docsMap';
import {PairOverlay, SetupScreen} from './tv';
import {defaultContent, type PairCodeResponse} from '@luach/contract';
import {theme} from './themes';

/** Earliest believable time: a streamer without a clock battery boots in 1970 or at its build date. */
const MIN_VALID = Date.UTC(2026, 5, 1);

function parseAt(s: string | null, tzid: string): number | null {
  const m = s && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
  if (!m) return null;
  return zonedTime({y: +m[1]!, m: +m[2]!, d: +m[3]!}, +m[4]!, +m[5]!, tzid).getTime();
}

function useScale(): number {
  const calc = (): number => Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  const [s, setS] = useState(calc);
  useEffect(() => {
    const on = (): void => setS(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
}

export function App() {
  const params = new URLSearchParams(location.search);
  const [cfg, setCfgState] = useState<DemoConfig>(() => {
    const c = loadConfig();
    const th = params.get('theme');
    return th ? {...c, theme: th as DemoConfig['theme']} : c;
  });
  const tzid = cityOf(cfg).tzid;
  // simulated time = real time + offset (set from ?at= or from the settings panel)
  const [offset, setOffset] = useState(() => {
    const at = parseAt(params.get('at'), tzid);
    return at == null ? 0 : at - Date.now();
  });
  const dev = useDevice();
  const ds = dev.state;
  const deviceMode = ds.mode === 'device';
  // on the device, "now" is the device server's clock: raw clock + the offset set from a phone (/api/time)
  const serverOffset = deviceMode ? ds.info?.timeOffsetMs ?? 0 : 0;
  const totalOffset = offset + serverOffset;
  const [minute, setMinute] = useState(() => Math.floor((Date.now() + offset) / 60000));
  const [showSettings, setShowSettings] = useState(false);
  const [showPair, setShowPair] = useState(false);
  const [pair, setPair] = useState<PairCodeResponse | null>(null);
  const pinned = params.get('screen') as ScreenId | null;
  const [idx, setIdx] = useState(0);
  const scale = useScale();

  const setCfg = (c: DemoConfig): void => { setCfgState(c); saveConfig(c); };

  // clock: wake every second, re-render only when the minute changes
  useEffect(() => {
    setMinute(Math.floor((Date.now() + totalOffset) / 60000));
    const id = setInterval(() => setMinute(Math.floor((Date.now() + totalOffset) / 60000)), 1000);
    return () => clearInterval(id);
  }, [totalOffset]);

  // keep the screen on (works on localhost; the TV app also sets FLAG_KEEP_SCREEN_ON)
  useEffect(() => {
    let lock: {release(): Promise<void>} | null = null;
    const req = (): void => {
      const wl = (navigator as unknown as {wakeLock?: {request(t: string): Promise<{release(): Promise<void>}>}}).wakeLock;
      wl?.request('screen').then(l => { lock = l; }).catch(() => undefined);
    };
    req();
    const onVis = (): void => { if (document.visibilityState === 'visible') req(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release(); };
  }, []);

  const now = useMemo(() => new Date(minute * 60000), [minute]);
  const valid = now.getTime() >= MIN_VALID;
  // on the device the configuration comes from the settings + content documents (managed from a phone)
  const needsSetup = deviceMode && ds.loaded && !ds.settings;
  const active: DemoConfig | null = useMemo(() => {
    if (!deviceMode) return cfg;
    if (!ds.settings) return null;
    try { return configFromDocs(ds.settings.data, ds.content?.data ?? defaultContent(), now); } catch { return null; }
  }, [deviceMode, cfg, ds.settings, ds.content, now]);
  const model = useMemo(() => (valid && active ? computeModel(now, active) : null), [now, active, valid]);
  const C = active ?? cfg;

  // post the Shabbat/Yom Tov schedule the server enforces: on start, when settings change, daily, and on request
  const dayKey = Math.floor(minute / 1440);
  // nightly refresh at 03:00 on the device (clears memory on cheap streamers); never in Shabbat / Yom Tov mode
  useEffect(() => {
    if (!deviceMode || !valid || model?.holy || offset !== 0) return;
    if (fmtTime(now, (active ?? cfg).location?.tzid ?? cityOf(cfg).tzid) === '03:00') location.reload();
  }, [minute]);
  useEffect(() => {
    if (!deviceMode || !ds.loaded || !valid) return;
    const post = (): void => {
      const engineCfg = active ? toBoardConfig(active) : null;
      dev.postSchedule(engineCfg, active ? holyOpts(active) : {enterLeadMin: 30, exitLagMin: 10}, now).catch(() => undefined);
    };
    post();
    window.addEventListener('luach:schedule-needed', post);
    return () => window.removeEventListener('luach:schedule-needed', post);
  }, [deviceMode, ds.loaded, ds.settings?.rev, dayKey, valid]);

  // pairing code: while the setup screen or the "manage from phone" card is up (codes last 10 minutes)
  const wantPair = deviceMode && (needsSetup || showPair);
  useEffect(() => {
    if (!wantPair) return;
    const get = (): void => { void dev.pairCode().then(setPair); };
    get();
    const id = setInterval(get, 9 * 60_000);
    return () => clearInterval(id);
  }, [wantPair, ds.loaded, ds.wizard?.rev]); // a phone that paired used the code: show a fresh one
  const holy = model?.holy ?? null;
  const simulating = offset !== 0;

  // rotation (weekday: cfg.rotateSec; holy + rotate policy: at least 60 s)
  const holyRotation: ('holy' | ScreenId)[] = holy && C.shabbatPolicy === 'rotate'
    ? ['holy', 'zmanim', ...(model!.screens.includes('today') ? ['today' as const] : [])] : ['holy'];
  const list: ('holy' | ScreenId)[] = holy ? holyRotation : (model?.screens ?? ['main']);
  const secs = holy ? Math.max(60, C.rotateSec) : C.rotateSec;
  const listKey = list.join(',');
  const idxRef = useRef(idx);
  idxRef.current = idx;
  useEffect(() => {
    if (pinned || list.length < 2) return;
    const id = setInterval(() => setIdx(i => (i + 1) % list.length), secs * 1000);
    return () => clearInterval(id);
  }, [listKey, secs, pinned]);

  // keyboard / remote: arrows move between screens on weekdays; S or Enter opens settings.
  // In Shabbat mode the board ignores all input (only a simulated demo may open settings).
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      if (showSettings) { if (e.key === 'Escape') setShowSettings(false); return; }
      if (showPair) { if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Enter') setShowPair(false); return; }
      const canSettings = !holy || simulating;
      if ((e.key === 's' || e.key === 'S' || e.key === 'Enter' || e.key === 'ד') && canSettings) {
        if (deviceMode) { if (!holy) setShowPair(true); } else setShowSettings(true);
        return;
      }
      if (holy) return;
      if (e.key === 'ArrowLeft') setIdx(i => (i + 1) % list.length);
      if (e.key === 'ArrowRight') setIdx(i => (i - 1 + list.length) % list.length);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [showSettings, showPair, holy, simulating, listKey, deviceMode]);

  const t = theme(C.theme);
  let stage;
  if (ds.mode === 'probing' || (deviceMode && !ds.loaded)) {
    stage = <NeutralScreen text="הלוח עולה…" sub={ds.error ?? ''} />;
  } else if (needsSetup) {
    stage = <SetupScreen pair={pair} url={dev.adminUrl(pair ? `pair=${pair.nonce}&setup=1` : 'setup=1')} wizard={ds.wizard?.data ?? null} error={ds.error} />;
  } else if (!valid) {
    stage = <NeutralScreen text="יש לכוון את השעון" sub="השעה במכשיר אינה נכונה, ולכן הלוח לא מציג זמנים. אפשר לכוון מהטלפון." />;
  } else if (!model) {
    stage = <NeutralScreen text="יש לבדוק את ההגדרות" sub="לא הצלחנו לקרוא את הגדרות הלוח. אפשר לתקן מהטלפון." />;
  } else if (holy && C.shabbatPolicy === 'off') {
    stage = <div style={{width: '1920px', height: '1080px', background: '#000'}} />;
  } else {
    const current = pinned && (list as string[]).includes(pinned) ? pinned : list[idx % list.length]!;
    stage = current === 'holy' && holy
      ? <HolyScreen t={t} h={holy} m={model} shulName={C.shulName} clock={C.showClockOnShabbat ? model.timeText : null} />
      : <WeekdayScreen t={t} m={model} screen={current as ScreenId} shulName={C.shulName} layout={C.layout} />;
  }

  return (
    <div style={{position: 'fixed', inset: 0, background: '#000', overflow: 'hidden'}}>
      <div style={{position: 'absolute', left: '50%', top: '50%', width: '1920px', height: '1080px', transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: 'center'}}>
        {stage}
      </div>
      {simulating && model && (
        <div style={{position: 'fixed', top: '8px', left: '8px', background: 'rgba(0,0,0,0.65)', color: '#fff', font: '600 14px Heebo, sans-serif', padding: '6px 12px', borderRadius: '8px', direction: 'rtl'}}>
          הדמיה: {now.toLocaleDateString('he-IL', {timeZone: tzid})} {fmtTime(now, tzid)}{holy ? ' · מצב שבת/חג' : ''}
        </div>
      )}
      {(!holy || simulating) && !showSettings && !showPair && !needsSetup && ds.mode !== 'probing' && (
        <button type="button" aria-label={deviceMode ? 'ניהול מהטלפון' : 'הגדרות'} onClick={() => (deviceMode ? setShowPair(true) : setShowSettings(true))}
          style={{position: 'fixed', bottom: '10px', left: '10px', width: '44px', height: '44px', borderRadius: '50%', border: 0, background: 'rgba(0,0,0,0.35)', color: '#fff', fontSize: '22px', cursor: 'pointer', opacity: 0.55}}>⚙</button>
      )}
      {showPair && deviceMode && !holy && <PairOverlay pair={pair} url={dev.adminUrl(pair ? `pair=${pair.nonce}` : '')} onClose={() => setShowPair(false)} />}
      {showSettings && !deviceMode && (
        <Settings cfg={cfg} setCfg={setCfg} now={now} tzid={tzid} simulating={simulating}
          setSimulated={(ms) => { setOffset(ms == null ? 0 : ms - Date.now()); setIdx(0); }}
          screens={model?.screens ?? []} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
