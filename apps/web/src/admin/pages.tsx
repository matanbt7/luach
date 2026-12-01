// Admin pages: prayers, content, settings, device. Each page edits a copy and saves the whole document.
import {useEffect, useMemo, useState} from 'preact/hooks';
import {
  LAYOUTS, THEMES, ZMAN_IDS, defaultContent, type ContentV1, type PrayerDef, type SettingsV1,
} from '@luach/contract';
import {fmtTime, fmtTimeRounded} from '@luach/engine';
import {CITIES, cityId} from '../config';
import {configFromDocs} from '../docsMap';
import {computeModel} from '../model';
import {THEME_LABEL, type ThemeId} from '../themes';
import {api, explain} from './api';
import {PROFILE_LABEL, ZMAN_LABEL, candleSuggestion, communityPreset, locationOf, newId, prayerTemplate, type Profile} from './defaults';
import type {Ctx} from './main';
import {Btn, C, Card, Chips, DAY_OPTIONS, DateIn, Field, Notice, Num, Radio, Select, Text, TimeSpec, Toggle} from './ui';
import {DAY_TYPE_LABEL} from './defaults';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const SaveBar = ({onSave, dirty, label = 'שמירה'}: {onSave(): void; dirty: boolean; label?: string}) => (
  <div style={{position: 'sticky', bottom: '64px', zIndex: 4, display: 'flex', justifyContent: 'center'}}>
    <div style={{background: dirty ? '#FFF6E0' : 'transparent', borderRadius: '14px', padding: dirty ? '8px' : 0, width: '100%'}}>
      {dirty && <Btn onClick={onSave} wide>{label}</Btn>}
    </div>
  </div>
);

function timeText(t: PrayerDef['time']): string {
  if (t.type === 'fixed') return t.at;
  const n = Math.abs(t.offsetMin);
  const rel = t.offsetMin === 0 ? `ב${ZMAN_LABEL[t.zman]}` : `${n} דק׳ ${t.offsetMin < 0 ? 'לפני' : 'אחרי'} ${ZMAN_LABEL[t.zman]}`;
  return `${rel}${t.round > 1 ? `, מעוגל ל-${t.round}` : ''}${t.weekFixed ? ', קבוע לכל השבוע' : ''}`;
}

// ---------------------------------------------------------------- prayers
export function PrayersPage({ctx}: {ctx: Ctx}) {
  const s = ctx.docs.settings!.data;
  const [list, setList] = useState<PrayerDef[]>(() => clone(s.prayers));
  const [open, setOpen] = useState<string | null>(null);
  const dirty = JSON.stringify(list) !== JSON.stringify(s.prayers);

  // live preview from the unsaved list, computed exactly as the board computes it (model.ts)
  const preview = useMemo(() => {
    try {
      const now = new Date(ctx.info.now);
      const m = computeModel(now, configFromDocs({...s, prayers: list}, ctx.docs.content?.data ?? defaultContent(), now));
      const row = (r: {l: string; v: string}[]) => r.map(x => `${x.l} ${x.v}`);
      return {today: row(m.todayPrayers), todayTitle: m.prayersTitle, shabbat: row(m.shabbatPrayers), shabbatName: m.shabbat.name};
    } catch (e) { return {error: String(e)}; }
  }, [list, s]);

  const up = (id: string, p: Partial<PrayerDef>): void => setList(l => l.map(x => (x.id === id ? {...x, ...p} : x)));
  return (
    <>
      <Card title="זמני תפילות">
        <p style={{margin: 0, fontSize: '15px', lineHeight: 1.6, color: C.muted}}>לכל תפילה: שם, באילו ימים ומתי. אפשר כמה שורות לאותו שם (למשל "שחרית" בחול ו"שחרית" בראש חודש): בכל יום הלוח בוחר את השורה המתאימה ביותר. ביום שישי, "מנחה וקבלת שבת" מחליפה את מנחה של חול.</p>
        {list.length === 0 && <Notice kind="info">עוד אין תפילות. אפשר להתחיל מתבנית ולשנות.</Notice>}
        {list.map(p => (
          <div key={p.id} style={{border: `1px solid ${C.line}`, borderRadius: '12px', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
            <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} style={{all: 'unset', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '8px', minHeight: '44px', alignItems: 'center'}}>
              <span><b style={{fontSize: '17px'}}>{p.name}</b> <span style={{color: C.muted, fontSize: '14px'}}>· {p.dayTypes.map(d => DAY_TYPE_LABEL[d]).join(', ')}</span></span>
              <span style={{fontSize: '15px', color: C.navy, textAlign: 'left'}}>{timeText(p.time)}</span>
            </button>
            {open === p.id && <>
              <Field label="שם התפילה"><Text value={p.name} onChange={name => up(p.id, {name})} max={60} /></Field>
              <Field label="באילו ימים" hint={'ימים מיוחדים (ראש חודש, תענית, חנוכה) גוברים על "חול". שם יום (א׳–ו׳) גובר על "חול".'}>
                <Chips value={p.dayTypes} onChange={dayTypes => dayTypes.length && up(p.id, {dayTypes})} options={DAY_OPTIONS} />
              </Field>
              <Field label="מתי"><TimeSpec value={p.time} onChange={time => up(p.id, {time})} /></Field>
              <div style={{display: 'flex', gap: '8px'}}>
                <Btn kind="danger" onClick={() => setList(l => l.filter(x => x.id !== p.id))}>מחיקה</Btn>
                <Btn kind="secondary" onClick={() => setList(l => { const i = l.findIndex(x => x.id === p.id); const c = {...clone(p), id: newId()}; return [...l.slice(0, i + 1), c, ...l.slice(i + 1)]; })}>שכפול</Btn>
              </div>
            </>}
          </div>
        ))}
        <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap'}}>
          <Btn kind="secondary" onClick={() => { const id = newId(); setList(l => [...l, {id, name: 'תפילה', dayTypes: ['weekday'], time: {type: 'fixed', at: '07:00'}}]); setOpen(id); }}>הוספת תפילה</Btn>
          {list.length === 0 && <Btn kind="secondary" onClick={() => setList(prayerTemplate({shacharit: '06:30', minchaBeforeSunset: 15, arvit: 'tzeit', shabbatShacharit: '08:00'}))}>התחלה מתבנית</Btn>}
        </div>
      </Card>
      <Card title="איך זה ייראה">
        {'error' in preview ? <Notice kind="error">{preview.error}</Notice> : <>
          <div><b>{preview.todayTitle}:</b> {preview.today.join(' · ') || '—'}</div>
          <div><b>שבת {preview.shabbatName}:</b> {preview.shabbat.join(' · ') || '—'}</div>
        </>}
      </Card>
      <SaveBar dirty={dirty} onSave={() => void ctx.save('settings', {...s, prayers: list})} />
    </>
  );
}

// ---------------------------------------------------------------- content
const MONTHS: [string, string][] = [['7', 'תשרי'], ['8', 'חשון'], ['9', 'כסלו'], ['10', 'טבת'], ['11', 'שבט'], ['12', 'אדר (אדר א׳ בשנה מעוברת)'], ['13', 'אדר ב׳'],
  ['1', 'ניסן'], ['2', 'אייר'], ['3', 'סיון'], ['4', 'תמוז'], ['5', 'אב'], ['6', 'אלול']];
const endOfDay = (d: string | undefined): string | undefined => (d ? new Date(`${d}T23:59:00`).toISOString() : undefined);
const dayOf = (iso: string | undefined): string | undefined => (iso ? new Date(iso).toLocaleDateString('en-CA') : undefined);

export function ContentPage({ctx, content}: {ctx: Ctx; content: ContentV1}) {
  const [c, setC] = useState<ContentV1>(() => clone(content));
  const dirty = JSON.stringify(c) !== JSON.stringify(content);
  const set = <K extends keyof ContentV1>(k: K, v: ContentV1[K]): void => setC(x => ({...x, [k]: v}));
  return (
    <>
      <Card title="הודעות הקהילה" action={<Btn kind="secondary" onClick={() => set('messages', [...c.messages, {id: newId('m'), text: '', shabbatOk: true, kind: 'info'}])}>הוספה</Btn>}>
        {c.messages.length === 0 && <span style={{color: C.muted}}>אין הודעות.</span>}
        {c.messages.map((m, i) => (
          <div key={m.id} style={{display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: `1px solid ${C.line}`, paddingBottom: '12px'}}>
            <Text value={m.text} max={280} placeholder="למשל: סעודה שלישית בבית הכנסת" onChange={text => set('messages', c.messages.map((x, j) => (j === i ? {...x, text} : x)))} />
            <Field label="להציג עד (לא חובה)"><DateIn value={dayOf(m.until)} onChange={d => set('messages', c.messages.map((x, j) => (j === i ? {...x, until: endOfDay(d)} : x)))} /></Field>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <Toggle checked={m.shabbatOk} onChange={shabbatOk => set('messages', c.messages.map((x, j) => (j === i ? {...x, shabbatOk} : x)))}>מתאים לשבת</Toggle>
              <Btn kind="link" onClick={() => set('messages', c.messages.filter((_, j) => j !== i))}>מחיקה</Btn>
            </div>
          </div>
        ))}
      </Card>

      <Card title="שהשמחה במעונם" action={<Btn kind="secondary" onClick={() => set('mazaltov', [...c.mazaltov, {id: newId('z'), text: '', shabbatOk: true}])}>הוספה</Btn>}>
        {c.mazaltov.map((m, i) => (
          <div key={m.id} style={{display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: `1px solid ${C.line}`, paddingBottom: '12px'}}>
            <Text value={m.text} max={200} placeholder="למשפחת כהן להולדת הבת" onChange={text => set('mazaltov', c.mazaltov.map((x, j) => (j === i ? {...x, text} : x)))} />
            <Field label="להציג עד"><DateIn value={m.until} onChange={until => set('mazaltov', c.mazaltov.map((x, j) => (j === i ? {...x, until} : x)))} /></Field>
            <Btn kind="link" onClick={() => set('mazaltov', c.mazaltov.filter((_, j) => j !== i))}>מחיקה</Btn>
          </div>
        ))}
      </Card>

      <Card title="שיעורי תורה" action={<Btn kind="secondary" onClick={() => set('shiurim', [...c.shiurim, {id: newId('s'), title: '', dayTypes: ['weekday'], time: {type: 'fixed', at: '20:00'}, shabbatOk: true}])}>הוספה</Btn>}>
        {c.shiurim.map((sh, i) => {
          const upd = (p: Partial<typeof sh>): void => set('shiurim', c.shiurim.map((x, j) => (j === i ? {...x, ...p} : x)));
          return (
            <div key={sh.id} style={{display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: `1px solid ${C.line}`, paddingBottom: '12px'}}>
              <Field label="נושא"><Text value={sh.title} max={120} placeholder="דף יומי" onChange={title => upd({title})} /></Field>
              <Field label="מוסר השיעור (לא חובה)"><Text value={sh.teacher ?? ''} max={80} placeholder="הרב כהן" onChange={t => upd({teacher: t || undefined})} /></Field>
              <Field label="ימים"><Chips value={sh.dayTypes} onChange={dayTypes => dayTypes.length && upd({dayTypes})} options={DAY_OPTIONS} /></Field>
              <Field label="שעה"><TimeSpec value={sh.time} onChange={time => upd({time})} /></Field>
              <Btn kind="link" onClick={() => set('shiurim', c.shiurim.filter((_, j) => j !== i))}>מחיקה</Btn>
            </div>
          );
        })}
      </Card>

      <Card title="נר נשמה ואזכרות" action={<Btn kind="secondary" onClick={() => set('yahrzeits', [...c.yahrzeits, {id: newId('y'), name: '', date: {type: 'hebrew', day: 1, month: 7}, showDaysBefore: 7}])}>הוספה</Btn>}>
        <p style={{margin: 0, fontSize: '14px', color: C.muted, lineHeight: 1.5}}>היארצייט מוצג בשבוע שלפני התאריך העברי. אם ידוע רק התאריך הלועזי, סמנו אם הפטירה הייתה אחרי השקיעה.</p>
        {c.yahrzeits.map((y, i) => {
          const upd = (p: Partial<typeof y>): void => set('yahrzeits', c.yahrzeits.map((x, j) => (j === i ? {...x, ...p} as typeof y : x)));
          return (
            <div key={y.id} style={{display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: `1px solid ${C.line}`, paddingBottom: '12px'}}>
              <Field label="שם הנפטר/ת"><Text value={y.name} max={120} placeholder="ר׳ יוסף בן אברהם ז״ל" onChange={name => upd({name})} /></Field>
              <Select<'hebrew' | 'civil'> value={y.date.type} onChange={t => upd({date: t === 'hebrew' ? {type: 'hebrew', day: 1, month: 7} : {type: 'civil', date: new Date().toLocaleDateString('en-CA'), afterSunset: false}})}
                options={[['hebrew', 'תאריך עברי'], ['civil', 'תאריך לועזי']]} />
              {y.date.type === 'hebrew' ? (
                <div style={{display: 'grid', gridTemplateColumns: '90px 1fr', gap: '8px'}}>
                  <Num value={y.date.day} min={1} max={30} onChange={day => upd({date: {...(y.date as {type: 'hebrew'; day: number; month: number}), day}})} />
                  <Select<string> value={String(y.date.month)} onChange={m => upd({date: {...(y.date as {type: 'hebrew'; day: number; month: number}), month: Number(m)}})} options={MONTHS} />
                </div>
              ) : <>
                <DateIn value={y.date.date} onChange={d => d && upd({date: {...(y.date as {type: 'civil'; date: string; afterSunset: boolean}), date: d}})} />
                <Toggle checked={y.date.afterSunset} onChange={afterSunset => upd({date: {...(y.date as {type: 'civil'; date: string; afterSunset: boolean}), afterSunset}})}>הפטירה הייתה אחרי השקיעה</Toggle>
              </>}
              <Btn kind="link" onClick={() => set('yahrzeits', c.yahrzeits.filter((_, j) => j !== i))}>מחיקה</Btn>
            </div>
          );
        })}
      </Card>
      <SaveBar dirty={dirty} onSave={() => void ctx.save('content', {
        ...c,
        messages: c.messages.filter(m => m.text.trim()),
        mazaltov: c.mazaltov.filter(m => m.text.trim()),
        shiurim: c.shiurim.filter(m => m.title.trim()),
        yahrzeits: c.yahrzeits.filter(m => m.name.trim()),
      })} />
    </>
  );
}

// ---------------------------------------------------------------- settings
const TZ_OPTIONS: [string, string][] = [['Asia/Jerusalem', 'ישראל'], ['America/New_York', 'ניו יורק'], ['America/Chicago', 'שיקגו'], ['America/Los_Angeles', 'לוס אנג׳לס'],
  ['Europe/London', 'לונדון'], ['Europe/Paris', 'פריז'], ['Europe/Moscow', 'מוסקבה'], ['Australia/Melbourne', 'מלבורן'], ['America/Sao_Paulo', 'סאו פאולו'], ['Africa/Johannesburg', 'יוהנסבורג']];

export function SettingsPage({ctx}: {ctx: Ctx}) {
  const orig = ctx.docs.settings!.data;
  const [s, setS] = useState<SettingsV1>(() => clone(orig));
  const dirty = JSON.stringify(s) !== JSON.stringify(orig);
  const set = <K extends keyof SettingsV1>(k: K, v: Partial<SettingsV1[K]>): void => setS(x => ({...x, [k]: {...(x[k] as object), ...v}}));
  const manual = s.location.source === 'manual';
  const needsRav = s.shabbat.mode.policy === 'rotate' || s.shabbat.mode.showClock;
  return (
    <>
      <Card title="בית הכנסת">
        <Field label="שם (מופיע בראש הלוח)"><Text value={s.shul.name} max={80} onChange={name => set('shul', {name})} /></Field>
      </Card>

      <Card title="מיקום">
        <Radio<'city' | 'manual'> value={s.location.source} onChange={src => setS(x => ({...x, location: src === 'city' ? locationOf(CITIES.find(c => c.en === 'Jerusalem')!) : {...x.location, source: 'manual', cityId: undefined}}))}
          options={[['city', 'עיר מהרשימה (ישראל)'], ['manual', 'מיקום מדויק / חו״ל']]} />
        {!manual ? (
          <Field label="עיר" hint="הזמנים מחושבים לפי מיקום העיר והגובה שלה.">
            <Select value={s.location.cityId ?? ''} onChange={id => { const c = CITIES.find(x => cityId(x) === id); if (c) setS(x => ({...x, location: locationOf(c), shabbat: {...x.shabbat, candleMins: candleSuggestion(locationOf(c))}})); }}
              options={CITIES.map(c => [cityId(c), c.he])} />
          </Field>
        ) : <>
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px'}}>
            <Field label="קו רוחב"><Num value={s.location.lat} min={-90} max={90} step={0.0001} onChange={lat => set('location', {lat})} /></Field>
            <Field label="קו אורך"><Num value={s.location.lon} min={-180} max={180} step={0.0001} onChange={lon => set('location', {lon})} /></Field>
          </div>
          <Field label="גובה (מטרים)"><Num value={s.location.elevation} min={-500} max={9000} onChange={elevation => set('location', {elevation})} /></Field>
          <Field label="אזור זמן"><Select value={s.location.tzid} onChange={tzid => set('location', {tzid, il: tzid === 'Asia/Jerusalem'})} options={TZ_OPTIONS} /></Field>
          <Toggle checked={s.location.il} onChange={il => set('location', {il})}>בית הכנסת בארץ ישראל (יום טוב אחד, פרשות של ארץ ישראל)</Toggle>
          <Toggle checked={s.location.walledCity} onChange={walledCity => set('location', {walledCity})}>עיר מוקפת חומה (פורים בט״ו באדר)</Toggle>
        </>}
      </Card>

      <Card title="נוסח ומנהגים">
        <Field label="נוסח הקהילה">
          <Select<Profile> value={s.community.profile} onChange={p => { const {motzash, ...community} = communityPreset(p); setS(x => ({...x, community, shabbat: {...x.shabbat, motzash}})); }}
            options={Object.entries(PROFILE_LABEL) as [Profile, string][]} />
        </Field>
        <Field label="שיטת זמני היום"><Select value={s.community.zmanimProfile} onChange={zmanimProfile => set('community', {zmanimProfile})}
          options={[['gra', 'גר״א ומג״א (רוב לוחות אשכנז)'], ['orHachaim', 'אור החיים (ספרדים)'], ['chazonShamayim', 'חזון שמים'], ['baalHatanya', 'בעל התניא (חב״ד)']]} /></Field>
        <Field label="ספירת העומר"><Select value={s.community.omerWord} onChange={omerWord => set('community', {omerWord})} options={[['בעומר', '...ימים בעומר'], ['לעומר', '...ימים לעומר']]} /></Field>
        <Field label="קידוש לבנה מ..."><Select<string> value={String(s.community.kiddushLevanaDays)} onChange={d => set('community', {kiddushLevanaDays: Number(d) as 3 | 7})} options={[['3', '3 ימים אחרי המולד'], ['7', '7 ימים אחרי המולד']]} /></Field>
        <Field label="תחנון בימים שנחלקו בהם (אסרו חג, פסח שני, ימי העצמאות...)"><Select value={s.community.tachanunNewDays} onChange={tachanunNewDays => set('community', {tachanunNewDays})}
          options={[['community', 'לא להציג (כל קהילה לפי מנהגה)'], ['skip', 'להציג "אין אומרים תחנון"'], ['say', 'אומרים תחנון']]} /></Field>
        <Toggle checked={s.community.showModern} onChange={showModern => set('community', {showModern})}>להציג את יום העצמאות ויום ירושלים</Toggle>
      </Card>

      <Card title="שבת">
        <Field label={`הדלקת נרות: דקות לפני השקיעה (מומלץ: ${candleSuggestion(s.location)})`}><Num value={s.shabbat.candleMins} min={0} max={90} onChange={candleMins => set('shabbat', {candleMins})} /></Field>
        <Field label="צאת השבת">
          <Select<string> value={s.shabbat.motzash.method === 'deg' ? `deg:${s.shabbat.motzash.value ?? 8.5}` : s.shabbat.motzash.method === 'mins' ? `mins:${s.shabbat.motzash.value ?? 42}` : s.shabbat.motzash.method}
            onChange={v => {
              const [m, n] = v.split(':');
              set('shabbat', {motzash: m === 'deg' ? {method: 'deg', value: Number(n)} : m === 'mins' ? {method: 'mins', value: Number(n)} : m === 'rt' ? {method: 'rt', value: 72} : {method: 'orHachaim30'}});
            }}
            options={[['deg:8.5', 'צאת הכוכבים (8.5°)'], ['deg:7.083', 'צאת הכוכבים (7.08°)'], ['orHachaim30', '30 דקות אחרי השקיעה (אור החיים)'], ['mins:42', '42 דקות אחרי השקיעה'], ['mins:50', '50 דקות אחרי השקיעה'], ['rt', 'רבנו תם (72 דקות)']]} />
        </Field>
      </Card>

      <Card title="המסך בשבת ובחג">
        <Radio value={s.shabbat.mode.policy} onChange={policy => set('shabbat', {mode: {...s.shabbat.mode, policy}})} options={[
          ['fixed', 'מסך קבוע אחד', 'ברירת המחדל, לפי המחמירים: מסך שבת אחד שלא משתנה כל השבת.'],
          ['rotate', 'התחלפות איטית', 'מסכים שנקבעו מראש, דקה לפחות כל אחד. רק באישור רב הקהילה.'],
          ['off', 'מסך כבוי', 'המסך שחור מכניסת השבת ועד צאתה.'],
        ]} />
        <Toggle checked={s.shabbat.mode.showClock} onChange={showClock => set('shabbat', {mode: {...s.shabbat.mode, showClock}})}>שעון רץ בשבת (רק אם הרב התיר)</Toggle>
        {needsRav && <Field label="אושר על ידי הרב" hint="חובה להתחלפות או לשעון רץ בשבת (מסמך ההלכה, סעיף 2)."><Text value={s.shabbat.mode.approvedBy ?? ''} max={80} placeholder="הרב ..." onChange={v => set('shabbat', {mode: {...s.shabbat.mode, approvedBy: v || undefined}})} /></Field>}
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px'}}>
          <Field label="כניסה: דקות לפני הדלקת נרות"><Num value={s.shabbat.mode.enterLeadMin} min={0} max={180} onChange={enterLeadMin => set('shabbat', {mode: {...s.shabbat.mode, enterLeadMin}})} /></Field>
          <Field label="יציאה: דקות אחרי צאת השבת"><Num value={s.shabbat.mode.exitLagMin} min={0} max={180} onChange={exitLagMin => set('shabbat', {mode: {...s.shabbat.mode, exitLagMin}})} /></Field>
        </div>
      </Card>

      <Card title="מראה הלוח">
        <div style={{display: 'flex', flexWrap: 'wrap', gap: '6px'}}>
          {THEMES.map(th => (
            <button key={th} type="button" onClick={() => set('display', {theme: th})}
              style={{font: 'inherit', fontSize: '15px', minHeight: '44px', padding: '6px 12px', borderRadius: '10px', border: `2px solid ${s.display.theme === th ? C.navy : C.line}`, background: s.display.theme === th ? C.navy : '#fff', color: s.display.theme === th ? '#F8E7A6' : C.text, cursor: 'pointer'}}>{THEME_LABEL[th as ThemeId] ?? th}</button>
          ))}
        </div>
        <Radio value={s.display.layout} onChange={layout => set('display', {layout})} options={LAYOUTS.map(l => (l === 'classic'
          ? [l, 'קלאסי', 'תפילות חול ושבת בצדדים, לוח הודעות, שעון וזמני היום, פס מידע'] : [l, 'מרווח', 'שעה גדולה במרכז והתפילה הבאה'])) as ['classic' | 'modern', string, string][]} />
        <Toggle checked={s.display.singlePage} onChange={singlePage => set('display', {singlePage})}>דף אחד בלבד, בלי החלפת מסכים</Toggle>
        {!s.display.singlePage && <Field label="החלפת מסך כל (שניות)"><Num value={s.display.rotateSec} min={5} max={300} onChange={rotateSec => set('display', {rotateSec})} /></Field>}
        <Field label="שורה קבועה בלוח ההודעות (ריק = בלי)"><Text value={s.display.conduct ?? ''} max={80} onChange={v => set('display', {conduct: v || undefined})} /></Field>
      </Card>

      <Card title="התאמה ללוח הרב (מתקדם)">
        <p style={{margin: 0, fontSize: '14px', color: C.muted}}>אם לוח הרב שונה בדקה-שתיים בזמן מסוים, אפשר להוסיף או להפחית דקות.</p>
        {ZMAN_IDS.filter(z => z !== 'chatzotNight').map(z => (
          <div key={z} style={{display: 'grid', gridTemplateColumns: '1fr 100px', gap: '8px', alignItems: 'center'}}>
            <span>{ZMAN_LABEL[z]}</span>
            <Num value={s.zmanim.offsets[z] ?? 0} min={-120} max={120} onChange={n => setS(x => { const offsets = {...x.zmanim.offsets}; if (n) offsets[z] = n; else delete offsets[z]; return {...x, zmanim: {...x.zmanim, offsets}}; })} />
          </div>
        ))}
      </Card>
      <SaveBar dirty={dirty} onSave={() => {
        if (needsRav && !s.shabbat.mode.approvedBy) { ctx.msg('error', 'התחלפות בשבת או שעון רץ דורשים את שם הרב שאישר.'); return; }
        void ctx.save('settings', s);
      }} />
    </>
  );
}

// ---------------------------------------------------------------- device
export function DevicePage({ctx}: {ctx: Ctx}) {
  const [tokens, setTokens] = useState<Awaited<ReturnType<typeof api.tokens>> | null>(null);
  const tz = ctx.docs.settings?.data.location.tzid ?? 'Asia/Jerusalem';
  const skewMin = Math.round((ctx.info.now - Date.now()) / 60000);
  // a shul PC (Windows installer) also serves the TV app for streamers on the same network
  const [tvApk, setTvApk] = useState<boolean | null>(null);
  useEffect(() => { fetch('tv.apk', {method: 'HEAD', cache: 'no-store'}).then(r => setTvApk(r.ok)).catch(() => setTvApk(false)); }, []);
  const lan = ctx.info.lanAddresses.find(a => /^\d+\.\d+\.\d+\.\d+$/.test(a));
  const tvUrl = lan ? `http://${lan}:${ctx.info.port}/tv.apk` : '';
  const backup = (): void => {
    const blob = new Blob([JSON.stringify({app: 'luach', exportedAt: new Date().toISOString(), docs: ctx.docs}, null, 2)], {type: 'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `luach-backup-${new Date().toLocaleDateString('en-CA')}.json`;
    a.click();
  };
  const restore = async (f: File): Promise<void> => {
    try {
      const j = JSON.parse(await f.text()) as {app?: string; docs?: Record<string, {schemaVersion: number; data: unknown} | null>};
      if (j.app !== 'luach' || !j.docs) throw new Error('not a luach backup');
      const docs = (['settings', 'content'] as const).filter(n => j.docs![n]).map(n => ({name: n, schemaVersion: j.docs![n]!.schemaVersion, data: j.docs![n]!.data}));
      await api.batch(docs);
      await ctx.reload();
      ctx.msg('ok', 'הגיבוי שוחזר.');
    } catch (e) { ctx.msg('error', e instanceof Error && e.message === 'not a luach backup' ? 'זה לא קובץ גיבוי של הלוח.' : explain(e)); }
  };
  return (
    <>
      <Card title="שעון הלוח">
        <div>השעה בלוח: <b>{fmtTimeRounded(new Date(ctx.info.now), tz, 'down')}</b> · בטלפון: <b>{fmtTime(new Date(), tz)}</b></div>
        {Math.abs(skewMin) >= 1 ? <Notice kind="warn">הפרש של {Math.abs(skewMin)} דקות.</Notice> : <Notice kind="ok">השעון מדויק.</Notice>}
        <Btn kind="secondary" onClick={() => void api.syncTime().then(() => ctx.reload()).then(() => ctx.msg('ok', 'שעון הלוח כוון לפי הטלפון.')).catch(e => ctx.msg('error', explain(e)))}>כיוון שעון הלוח לפי הטלפון</Btn>
        <span style={{fontSize: '13px', color: C.muted}}>לסטרימר בלי סוללת שעון: אחרי הפסקת חשמל בלי אינטרנט הלוח מציג "יש לכוון את השעון" ולא זמנים שגויים.</span>
      </Card>
      <Card title="טלפונים ומחשבים מחוברים" action={<Btn kind="secondary" onClick={() => void api.tokens().then(setTokens).catch(e => ctx.msg('error', explain(e)))}>הצגה</Btn>}>
        {tokens?.map(t => (
          <div key={t.id} style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', borderBottom: `1px solid ${C.line}`, padding: '6px 0'}}>
            <span>{t.name}{t.current ? ' (הטלפון הזה)' : ''}<br /><span style={{fontSize: '13px', color: C.muted}}>מחובר מ-{new Date(t.createdAt).toLocaleDateString('he-IL')}</span></span>
            {t.name !== 'board' && <Btn kind="link" onClick={() => void api.dropToken(t.id).then(() => api.tokens()).then(setTokens).catch(e => ctx.msg('error', explain(e)))}>ניתוק</Btn>}
          </div>
        ))}
      </Card>
      <Card title="גיבוי ושחזור">
        <Btn kind="secondary" onClick={backup}>הורדת גיבוי</Btn>
        <Field label="שחזור מקובץ גיבוי"><input type="file" accept="application/json,.json" onChange={e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void restore(f); }} /></Field>
      </Card>
      {tvApk && tvUrl && (
        <Card title="התקנת הלוח על סטרימר">
          <p style={{margin: 0, fontSize: '15px', lineHeight: 1.6}}>המחשב הזה מגיש את אפליקציית הלוח לסטרימרים באותה רשת. בלי להקליד בשלט:</p>
          <ol style={{margin: 0, paddingInlineStart: '20px', fontSize: '15px', lineHeight: 1.7}}>
            <li>בסטרימר: חיפוש קולי <b>Downloader</b>, והתקנה (חינם).</li>
            <li>בטלפון: אפליקציית השלט של הסטרימר (<b>Google TV</b> או <b>Amazon Fire TV</b>), שיש בה מקלדת של הטלפון.</li>
            <li>ב-Downloader מקלידים מהטלפון את הכתובת:</li>
          </ol>
          <div dir="ltr" style={{fontSize: '20px', fontWeight: 800, background: C.soft, borderRadius: '10px', padding: '10px', textAlign: 'center', userSelect: 'all'}}>{tvUrl}</div>
          <p style={{margin: 0, fontSize: '14px', color: C.muted, lineHeight: 1.5}}>
            אחר כך: "התקנה". אם הסטרימר שואל, מאשרים ל-Downloader להתקין אפליקציות.
            נשאר רק לפתוח את "לוח בית הכנסת" ולסרוק את ה-QR שעל המסך.
          </p>
        </Card>
      )}
      <Card title="מסך הלוח">
        <a href="board.html" style={{color: C.navy, fontSize: '17px'}}>פתיחת מסך הלוח בדפדפן הזה</a>
      </Card>
    </>
  );
}
