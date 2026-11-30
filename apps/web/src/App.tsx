// The board: clock, screen rotation, Shabbat / Yom Tov mode, demo settings.
import {useEffect, useMemo, useRef, useState} from 'preact/hooks';
import {fmtTime, zonedTime} from '@luach/engine';
import {cityOf, loadConfig, saveConfig, type DemoConfig} from './config';
import {computeModel, type ScreenId} from './model';
import {HolyScreen, NeutralScreen, WeekdayScreen} from './screens';
import {Settings} from './Settings';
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
  const [minute, setMinute] = useState(() => Math.floor((Date.now() + offset) / 60000));
  const [showSettings, setShowSettings] = useState(false);
  const pinned = params.get('screen') as ScreenId | null;
  const [idx, setIdx] = useState(0);
  const scale = useScale();

  const setCfg = (c: DemoConfig): void => { setCfgState(c); saveConfig(c); };

  // clock: wake every second, re-render only when the minute changes
  useEffect(() => {
    setMinute(Math.floor((Date.now() + offset) / 60000));
    const id = setInterval(() => setMinute(Math.floor((Date.now() + offset) / 60000)), 1000);
    return () => clearInterval(id);
  }, [offset]);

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
  const model = useMemo(() => (valid ? computeModel(now, cfg) : null), [now, cfg, valid]);
  const holy = model?.holy ?? null;
  const simulating = offset !== 0;

  // rotation (weekday: cfg.rotateSec; holy + rotate policy: at least 60 s)
  const holyRotation: ('holy' | ScreenId)[] = holy && cfg.shabbatPolicy === 'rotate'
    ? ['holy', 'zmanim', ...(model!.todayItems.length ? ['today' as const] : [])] : ['holy'];
  const list: ('holy' | ScreenId)[] = holy ? holyRotation : (model?.screens ?? ['main']);
  const secs = holy ? Math.max(60, cfg.rotateSec) : cfg.rotateSec;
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
      const canSettings = !holy || simulating;
      if ((e.key === 's' || e.key === 'S' || e.key === 'Enter' || e.key === 'ד') && canSettings) { setShowSettings(true); return; }
      if (holy) return;
      if (e.key === 'ArrowLeft') setIdx(i => (i + 1) % list.length);
      if (e.key === 'ArrowRight') setIdx(i => (i - 1 + list.length) % list.length);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [showSettings, holy, simulating, listKey]);

  const t = theme(cfg.theme);
  let stage;
  if (!model) {
    stage = <NeutralScreen text="יש לכוון את השעון" sub="השעה במכשיר אינה נכונה. אפשר לכוון מהטלפון או מההגדרות." />;
  } else {
    const current = pinned && (list as string[]).includes(pinned) ? pinned : list[idx % list.length]!;
    stage = current === 'holy' && holy
      ? <HolyScreen t={t} h={holy} m={model} shulName={cfg.shulName} clock={cfg.showClockOnShabbat ? model.timeText : null} />
      : <WeekdayScreen t={t} m={model} screen={current as ScreenId} shulName={cfg.shulName} />;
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
      {(!holy || simulating) && !showSettings && (
        <button type="button" aria-label="הגדרות" onClick={() => setShowSettings(true)}
          style={{position: 'fixed', bottom: '10px', left: '10px', width: '44px', height: '44px', borderRadius: '50%', border: 0, background: 'rgba(0,0,0,0.35)', color: '#fff', fontSize: '22px', cursor: 'pointer', opacity: 0.55}}>⚙</button>
      )}
      {showSettings && (
        <Settings cfg={cfg} setCfg={setCfg} now={now} tzid={tzid} simulating={simulating}
          setSimulated={(ms) => { setOffset(ms == null ? 0 : ms - Date.now()); setIdx(0); }}
          screens={model?.screens ?? []} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
