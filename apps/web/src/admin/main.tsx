// Gabbai's phone / PC interface (admin.html), served by the device. Pair once with the code on the TV,
// then: prayer times, messages and content, settings, device. First run: the setup wizard.
import {render} from 'preact';
import {useEffect, useState} from 'preact/hooks';
import '../fonts';
import {defaultContent, type DocName} from '@luach/contract';
import {ApiFail, api, explain, getToken, loadPending, savePending, subscribe, type ContentV1, type InfoResponse, type SettingsV1, type WizardDoc} from './api';
import type {DocEnvelope} from '@luach/contract';
import {Btn, C, Card, Field, Notice, Text} from './ui';
import {ContentPage, DevicePage, PrayersPage, SettingsPage} from './pages';
import {Wizard} from './Wizard';

export interface Docs {
  settings: DocEnvelope<SettingsV1> | null;
  content: DocEnvelope<ContentV1> | null;
  wizard: DocEnvelope<WizardDoc> | null;
}
export interface Ctx {
  info: InfoResponse;
  docs: Docs;
  /** saves a whole document; on Shabbat it is queued and saved automatically after the lock ends */
  save(name: DocName, data: unknown): Promise<boolean>;
  reload(): Promise<void>;
  msg(kind: 'ok' | 'error' | 'warn', text: string): void;
}

type Tab = 'home' | 'prayers' | 'content' | 'settings' | 'device';
const TABS: [Tab, string][] = [['home', 'ראשי'], ['prayers', 'תפילות'], ['content', 'תוכן'], ['settings', 'הגדרות'], ['device', 'מכשיר']];

function readHash(): {pair?: string; setup: boolean} {
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  return {pair: h.get('pair') ?? undefined, setup: h.get('setup') === '1'};
}

function Pair({onDone}: {onDone(): void}) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    setBusy(true); setErr('');
    try { await api.pair({code: code.replace(/\D/g, '')}); onDone(); } catch (e) { setErr(explain(e)); } finally { setBusy(false); }
  };
  return (
    <Card title="חיבור הטלפון ללוח">
      <p style={{margin: 0, fontSize: '16px', lineHeight: 1.6}}>על מסך הלוח מופיע קוד בן 6 ספרות. (אם הוא לא מופיע: לחצו OK בשלט.) הקלידו אותו כאן:</p>
      <Field label="קוד חיבור"><Text value={code} onChange={setCode} placeholder="123 456" max={7} dir="ltr" /></Field>
      {err && <Notice kind="error">{err}</Notice>}
      <Btn onClick={() => void go()} disabled={busy || code.replace(/\D/g, '').length !== 6} wide>חיבור</Btn>
      <p style={{margin: 0, fontSize: '13px', color: C.muted}}>הטלפון צריך להיות באותה רשת Wi-Fi של הלוח. החיבור נשמר בטלפון הזה בלבד.</p>
    </Card>
  );
}

function Home({ctx, go}: {ctx: Ctx; go(t: Tab): void}) {
  const {info, docs} = ctx;
  const lock = info.lock;
  const skew = Math.round((info.now - Date.now()) / 1000);
  const alive = info.boardHeartbeatAt && Date.now() - Date.parse(info.boardHeartbeatAt) < 3 * 60_000;
  const pending = loadPending();
  return (
    <>
      <Card title={docs.settings?.data.shul.name ?? 'הלוח'}>
        {lock.locked
          ? <Notice kind="warn">הלוח במצב {lock.kind === 'shabbat' ? 'שבת' : 'חג'}{lock.until ? ` עד ${new Date(lock.until).toLocaleTimeString('he-IL', {hour: '2-digit', minute: '2-digit'})}` : ''}. אי אפשר לשנות דבר עד אז.</Notice>
          : lock.stale ? <Notice kind="warn">הלוח עוד לא עדכן את לוח השבתות שלו. ודאו שמסך הלוח דולק.</Notice>
            : <Notice kind="ok">הלוח מחובר ופתוח לעריכה.</Notice>}
        {!alive && <Notice kind="warn">מסך הלוח לא דיווח בדקות האחרונות. בדקו שהוא דולק ושהדפדפן פתוח.</Notice>}
        {Math.abs(skew) > 60 && <Notice kind="warn">השעון של הלוח שונה מהשעון של הטלפון ב-{Math.round(Math.abs(skew) / 60)} דקות. אפשר לכוון בלשונית "מכשיר".</Notice>}
        {pending.length > 0 && <Notice kind="info">{pending.length} שינויים ממתינים לשמירה אחרי צאת השבת.</Notice>}
      </Card>
      <Card title="מה לעשות">
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px'}}>
          <Btn kind="secondary" onClick={() => go('prayers')}>זמני תפילות</Btn>
          <Btn kind="secondary" onClick={() => go('content')}>הודעות ושמחות</Btn>
          <Btn kind="secondary" onClick={() => go('settings')}>עיצוב והגדרות</Btn>
          <Btn kind="secondary" onClick={() => go('device')}>שעון וגיבוי</Btn>
        </div>
      </Card>
    </>
  );
}

function App() {
  const hash = readHash();
  const [stage, setStage] = useState<'boot' | 'pair' | 'app'>('boot');
  const [info, setInfo] = useState<InfoResponse | null>(null);
  const [docs, setDocs] = useState<Docs>({settings: null, content: null, wizard: null});
  const [tab, setTab] = useState<Tab>('home');
  const [toast, setToast] = useState<{kind: 'ok' | 'error' | 'warn'; text: string} | null>(null);
  const [fatal, setFatal] = useState('');

  const msg = (kind: 'ok' | 'error' | 'warn', text: string): void => {
    setToast({kind, text});
    if (kind === 'ok') setTimeout(() => setToast(t => (t?.text === text ? null : t)), 3000);
  };

  async function reload(): Promise<void> {
    const [i, settings, content, wizard] = await Promise.all([
      api.info(), api.get<SettingsV1>('settings'), api.get<ContentV1>('content'), api.get<WizardDoc>('wizard'),
    ]);
    setInfo(i);
    setDocs({settings, content, wizard});
  }

  async function flushPending(): Promise<void> {
    const list = loadPending();
    if (!list.length) return;
    const left = [];
    for (const p of list) {
      try {
        const cur = await api.get<unknown>(p.name);
        await api.put(p.name, cur?.rev ?? 0, p.schemaVersion, p.data);
      } catch (e) { if (e instanceof ApiFail && (e.code === 'HOLY_LOCKED' || e.code === 'LOCK_UNKNOWN')) left.push(p); }
    }
    savePending(left);
    if (left.length < list.length) { msg('ok', 'השינויים שחיכו לצאת השבת נשמרו.'); await reload(); }
  }

  useEffect(() => {
    (async () => {
      try {
        if (hash.pair && !getToken()) {
          try { await api.pair({nonce: hash.pair}); } catch (e) { setFatal(explain(e)); }
        }
        history.replaceState(null, '', location.pathname + (hash.setup ? '#setup=1' : ''));
        if (!getToken()) { setStage('pair'); return; }
        await reload();
        setStage('app');
        void flushPending();
      } catch (e) {
        if (e instanceof ApiFail && e.status === 401) setStage('pair'); else setFatal(explain(e));
      }
    })();
  }, []);

  useEffect(() => {
    if (stage !== 'app') return;
    return subscribe((type) => {
      if (type === 'doc-changed' || type === 'wizard') void reload().catch(() => undefined);
      if (type === 'lock-changed' || type === 'time-offset' || type === 'ready') {
        void api.info().then(i => { setInfo(i); if (!i.lock.locked && !i.lock.stale) void flushPending(); }).catch(() => undefined);
      }
    });
  }, [stage]);

  const save = async (name: DocName, data: unknown): Promise<boolean> => {
    if (!info) return false;
    const sv = info.schemaVersions[name];
    const rev = docs[name]?.rev ?? 0;
    try {
      await api.put(name, rev, sv, data);
      await reload();
      msg('ok', 'נשמר. הלוח מתעדכן.');
      return true;
    } catch (e) {
      if (e instanceof ApiFail && e.code === 'HOLY_LOCKED') {
        savePending([...loadPending().filter(p => p.name !== name), {name, schemaVersion: sv, data, at: new Date().toISOString()}]);
      }
      msg('error', explain(e));
      return false;
    }
  };

  let body;
  if (fatal) body = <Card title="אין חיבור"><Notice kind="error">{fatal}</Notice><Btn onClick={() => location.reload()} wide>נסו שוב</Btn></Card>;
  else if (stage === 'boot') body = <p style={{textAlign: 'center', color: C.muted}}>מתחבר ללוח…</p>;
  else if (stage === 'pair') body = <Pair onDone={() => { void reload().then(() => setStage('app')).catch(e => setFatal(explain(e))); }} />;
  else if (info) {
    const ctx: Ctx = {info, docs, save, reload, msg};
    if (!docs.settings) body = <Wizard ctx={ctx} />;
    else body = (
      <>
        {tab === 'home' && <Home ctx={ctx} go={setTab} />}
        {tab === 'prayers' && <PrayersPage ctx={ctx} />}
        {tab === 'content' && <ContentPage ctx={ctx} content={docs.content?.data ?? defaultContent()} />}
        {tab === 'settings' && <SettingsPage ctx={ctx} />}
        {tab === 'device' && <DevicePage ctx={ctx} />}
      </>
    );
  }

  const showTabs = stage === 'app' && !!docs.settings && !fatal;
  return (
    <div dir="rtl" style={{minHeight: '100vh', background: C.bg, color: C.text, fontFamily: "'Heebo', sans-serif"}}>
      <header style={{position: 'sticky', top: 0, zIndex: 5, background: C.navy, color: '#F8E7A6', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `3px solid ${C.gold}`}}>
        <span style={{fontFamily: "'Suez One', serif", fontSize: '20px'}}>ניהול לוח בית הכנסת</span>
        {info?.lock.locked && <span style={{fontSize: '14px', background: '#F8E7A6', color: C.navy, borderRadius: '999px', padding: '2px 10px'}}>מצב שבת</span>}
      </header>
      <main style={{maxWidth: '720px', margin: '0 auto', padding: '16px 16px 110px', display: 'flex', flexDirection: 'column', gap: '16px'}}>
        {toast && <div onClick={() => setToast(null)}><Notice kind={toast.kind === 'ok' ? 'ok' : toast.kind === 'warn' ? 'warn' : 'error'}>{toast.text}</Notice></div>}
        {body}
      </main>
      {showTabs && (
        <nav style={{position: 'fixed', bottom: 0, left: 0, right: 0, background: '#fff', borderTop: `1px solid ${C.line}`, display: 'grid', gridTemplateColumns: `repeat(${TABS.length}, 1fr)`, paddingBottom: 'env(safe-area-inset-bottom)'}}>
          {TABS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => { setTab(id); scrollTo(0, 0); }}
              style={{font: 'inherit', fontSize: '15px', fontWeight: tab === id ? 800 : 500, minHeight: '56px', border: 0, background: 'transparent', color: tab === id ? C.navy : C.muted, borderTop: `3px solid ${tab === id ? C.gold : 'transparent'}`, cursor: 'pointer'}}>{label}</button>
          ))}
        </nav>
      )}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
