// First-run setup on the phone. Every step is written to the "wizard" document so the TV shows the
// progress ("ממשיכים בטלפון…"); the last step writes the real settings and the board starts.
import {useMemo, useState} from 'preact/hooks';
import {HDate} from '@hebcal/core';
import {SettingsV1Schema, THEMES, defaultContent, type SettingsDraft} from '@luach/contract';
import {civilDateIn, fmtTime, fmtTimeRounded, resolvePrayerTimes, shabbatTimes, upcomingShabbat} from '@luach/engine';
import {CITIES, cityId, toBoardConfig} from '../config';
import {configFromDocs, toEnginePrayers} from '../docsMap';
import {THEME_LABEL, type ThemeId} from '../themes';
import {WIZARD_STEPS} from '../tv';
import {api, explain} from './api';
import {PROFILE_LABEL, candleSuggestion, communityPreset, locationOf, prayerTemplate, settingsFromDraft, type Profile} from './defaults';
import type {Ctx} from './main';
import {Btn, C, Card, Field, Notice, Num, Radio, Select, Text, Time, Toggle} from './ui';

export function Wizard({ctx}: {ctx: Ctx}) {
  const saved = ctx.docs.wizard?.data;
  const [step, setStep] = useState(saved && !saved.done ? saved.step : 0);
  const [d, setD] = useState<SettingsDraft>(() => (saved && !saved.done ? saved.draft : {}));
  const [tpl, setTpl] = useState({shacharit: '06:30', minchaBeforeSunset: 15, arvit: 'tzeit', shabbatShacharit: '08:00'});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const full = useMemo(() => settingsFromDraft({...d, prayers: d.prayers ?? prayerTemplate(tpl)}), [d, tpl]);
  const preview = useMemo(() => {
    try {
      const now = new Date(ctx.info.now);
      const cfg = toBoardConfig(configFromDocs(full, defaultContent(), now));
      const c = civilDateIn(now, cfg.tzid);
      const sat = upcomingShabbat(new HDate(new Date(c.y, c.m - 1, c.d, 12)));
      const st = shabbatTimes(sat, cfg);
      return {
        candles: fmtTime(st.candleLighting, cfg.tzid), havdalah: fmtTimeRounded(st.havdalahExact, cfg.tzid, 'up'),
        today: resolvePrayerTimes(toEnginePrayers(full.prayers), c, cfg).map(p => `${p.name} ${p.text}`).join(' · '),
      };
    } catch { return null; }
  }, [full]);

  async function go(next: number): Promise<void> {
    setErr('');
    const draft = next >= 5 && !d.prayers ? {...d, prayers: prayerTemplate(tpl)} : d;
    if (next >= 6 && step === 5) draft.prayers = prayerTemplate(tpl);
    setD(draft);
    setStep(next);
    try {
      await api.put('wizard', ctx.docs.wizard?.rev ?? 0, ctx.info.schemaVersions.wizard, {step: next, draft, updatedBy: 'phone'});
      await ctx.reload();
    } catch (e) { setErr(explain(e)); }
  }

  async function finish(): Promise<void> {
    setBusy(true); setErr('');
    const settings = settingsFromDraft({...d, prayers: d.prayers ?? prayerTemplate(tpl)});
    const v = SettingsV1Schema.safeParse(settings);
    if (!v.success) { setErr(`חסר משהו: ${v.error.issues.slice(0, 2).map(i => `${i.path.join('.')} ${i.message}`).join('; ')}`); setBusy(false); return; }
    try {
      const sv = ctx.info.schemaVersions;
      const docs: Parameters<typeof api.batch>[0] = [{name: 'settings', ifMatch: 0, schemaVersion: sv.settings, data: v.data}];
      if (!ctx.docs.content) docs.push({name: 'content', ifMatch: 0, schemaVersion: sv.content, data: defaultContent()});
      docs.push({name: 'wizard', ifMatch: ctx.docs.wizard?.rev ?? 0, schemaVersion: sv.wizard, data: {step: 7, draft: {}, updatedBy: 'phone', done: true}});
      await api.batch(docs);
      await ctx.reload();
      ctx.msg('ok', 'הלוח מוכן! אפשר לראות אותו על המסך.');
    } catch (e) { setErr(explain(e)); } finally { setBusy(false); }
  }

  const loc = full.location;
  const nav = (
    <div style={{display: 'flex', gap: '10px', justifyContent: 'space-between'}}>
      {step > 0 ? <Btn kind="secondary" onClick={() => void go(step - 1)}>הקודם</Btn> : <span />}
      {step < 7 ? <Btn onClick={() => void go(step + 1)} disabled={step === 0 && !(d.shul?.name ?? '').trim()}>הבא</Btn>
        : <Btn onClick={() => void finish()} disabled={busy}>הפעלת הלוח</Btn>}
    </div>
  );

  return (
    <>
      <div style={{display: 'flex', gap: '4px'}}>
        {WIZARD_STEPS.map((s, i) => <div key={s} title={s} style={{flex: 1, height: '6px', borderRadius: '3px', background: i <= step ? C.gold : C.line}} />)}
      </div>
      <Card title={`${step + 1}. ${WIZARD_STEPS[step]}`}>
        {step === 0 && <>
          <p style={{margin: 0, lineHeight: 1.6}}>כמה שאלות קצרות, והלוח יציג זמנים נכונים לבית הכנסת שלכם. אפשר לשנות הכל אחר כך.</p>
          <Field label="שם בית הכנסת"><Text value={d.shul?.name ?? ''} max={80} placeholder="בית הכנסת אוהל משה" onChange={name => setD({...d, shul: {...d.shul, name}})} /></Field>
        </>}
        {step === 1 && <>
          <Field label="עיר" hint="בחו״ל או למיקום מדויק: אפשר לשנות אחר כך בהגדרות > מיקום.">
            <Select value={d.location?.cityId ?? ''} onChange={id => { const c = CITIES.find(x => cityId(x) === id); if (c) setD({...d, location: locationOf(c), shabbat: {...d.shabbat, candleMins: candleSuggestion(locationOf(c))}}); }}
              options={[['', 'בחרו עיר…'] as [string, string], ...CITIES.map(c => [cityId(c), c.he] as [string, string])]} />
          </Field>
        </>}
        {step === 2 && <>
          <Radio<Profile> value={(d.community?.profile ?? 'ashkenaz') as Profile}
            onChange={p => { const {motzash, ...community} = communityPreset(p); setD({...d, community, shabbat: {...d.shabbat, motzash}}); }}
            options={(Object.entries(PROFILE_LABEL) as [Profile, string][]).map(([k, l]) => [k, l])} />
          <span style={{fontSize: '14px', color: C.muted}}>הנוסח קובע שיטת זמנים, הפטרה, נוסח הספירה וקידוש לבנה. כל דבר אפשר לשנות.</span>
        </>}
        {step === 3 && <>
          <Field label={`הדלקת נרות: דקות לפני השקיעה (מנהג ${CITIES.find(c => cityId(c) === loc.cityId)?.he ?? 'העיר'}: ${candleSuggestion(loc)})`}>
            <Num value={full.shabbat.candleMins} min={0} max={90} onChange={candleMins => setD({...d, shabbat: {...d.shabbat, candleMins}})} />
          </Field>
          <Field label="צאת השבת">
            <Select<string> value={full.shabbat.motzash.method === 'deg' ? 'deg' : full.shabbat.motzash.method} onChange={m => setD({...d, shabbat: {...d.shabbat,
              motzash: m === 'deg' ? {method: 'deg', value: 8.5} : m === 'rt' ? {method: 'rt', value: 72} : m === 'mins' ? {method: 'mins', value: 42} : {method: 'orHachaim30'}}})}
              options={[['deg', 'צאת הכוכבים (8.5°)'], ['orHachaim30', '30 דקות אחרי השקיעה (אור החיים)'], ['mins', '42 דקות אחרי השקיעה'], ['rt', 'רבנו תם']]} />
          </Field>
          {preview && <Notice kind="info">השבת הקרובה: הדלקת נרות <b>{preview.candles}</b>, צאת השבת <b>{preview.havdalah}</b>. השוו ללוח של בית הכנסת.</Notice>}
        </>}
        {step === 4 && <>
          <Radio value={full.shabbat.mode.policy} onChange={policy => setD({...d, shabbat: {...d.shabbat, mode: {...full.shabbat.mode, ...d.shabbat?.mode, policy}}})} options={[
            ['fixed', 'מסך קבוע אחד (מומלץ)', 'בשבת מופיע מסך שבת אחד שלא משתנה, ואף אחד לא נוגע בלוח. כך פוסקים המחמירים.'],
            ['rotate', 'התחלפות איטית', 'מסכים שנקבעו מראש, דקה לפחות כל אחד. רק באישור רב הקהילה.'],
            ['off', 'מסך כבוי בשבת', 'המסך שחור מכניסת השבת ועד צאתה.'],
          ]} />
          {full.shabbat.mode.policy === 'rotate' && <Field label="שם הרב שאישר"><Text value={full.shabbat.mode.approvedBy ?? ''} max={80} onChange={approvedBy => setD({...d, shabbat: {...d.shabbat, mode: {...full.shabbat.mode, ...d.shabbat?.mode, approvedBy: approvedBy || undefined}}})} /></Field>}
          <span style={{fontSize: '14px', color: C.muted}}>הלוח עובר לבד למצב שבת 30 דקות לפני הדלקת הנרות, וחוזר 10 דקות אחרי צאת השבת. בשבת הלוח לא מקבל שום שינוי, גם לא מהטלפון.</span>
        </>}
        {step === 5 && <>
          <p style={{margin: 0, lineHeight: 1.6}}>זמני התפילות העיקריים. אחר כך, בלשונית "תפילות", אפשר להוסיף מניינים, ראש חודש, תעניות ועוד.</p>
          <Field label="שחרית בימי חול"><Time value={tpl.shacharit} onChange={shacharit => setTpl({...tpl, shacharit})} /></Field>
          <Field label="מנחה בימי חול: כמה דקות לפני השקיעה" hint="מעוגל ל-5 דקות, שעה אחת לכל השבוע."><Num value={tpl.minchaBeforeSunset} min={0} max={120} onChange={minchaBeforeSunset => setTpl({...tpl, minchaBeforeSunset})} /></Field>
          <Toggle checked={tpl.arvit === 'tzeit'} onChange={v => setTpl({...tpl, arvit: v ? 'tzeit' : '20:00'})}>ערבית בצאת הכוכבים</Toggle>
          {tpl.arvit !== 'tzeit' && <Field label="ערבית בשעה"><Time value={tpl.arvit} onChange={arvit => setTpl({...tpl, arvit})} /></Field>}
          <Field label="שחרית בשבת"><Time value={tpl.shabbatShacharit} onChange={shabbatShacharit => setTpl({...tpl, shabbatShacharit})} /></Field>
          {preview && <Notice kind="info">היום זה ייראה כך: {preview.today}</Notice>}
        </>}
        {step === 6 && <>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: '6px'}}>
            {THEMES.map(th => (
              <button key={th} type="button" onClick={() => setD({...d, display: {...d.display, theme: th}})}
                style={{font: 'inherit', fontSize: '15px', minHeight: '44px', padding: '6px 12px', borderRadius: '10px', border: `2px solid ${full.display.theme === th ? C.navy : C.line}`, background: full.display.theme === th ? C.navy : '#fff', color: full.display.theme === th ? '#F8E7A6' : C.text, cursor: 'pointer'}}>{THEME_LABEL[th as ThemeId] ?? th}</button>
            ))}
          </div>
          <Radio value={full.display.layout} onChange={layout => setD({...d, display: {...d.display, layout}})} options={[
            ['classic', 'קלאסי', 'תפילות בצדדים, לוח הודעות, שעון וזמני היום'], ['modern', 'מרווח', 'שעה גדולה במרכז והתפילה הבאה']]} />
          <span style={{fontSize: '14px', color: C.muted}}>הבחירה מופיעה על מסך הלוח אחרי הסיום.</span>
        </>}
        {step === 7 && <>
          <div style={{lineHeight: 1.8}}>
            <div><b>בית הכנסת:</b> {full.shul.name}</div>
            <div><b>עיר:</b> {CITIES.find(c => cityId(c) === loc.cityId)?.he ?? '—'}</div>
            <div><b>נוסח:</b> {PROFILE_LABEL[full.community.profile as Profile]}</div>
            {preview && <div><b>שבת הקרובה:</b> הדלקה {preview.candles}, צאת השבת {preview.havdalah}</div>}
            <div><b>בשבת:</b> {full.shabbat.mode.policy === 'fixed' ? 'מסך קבוע' : full.shabbat.mode.policy === 'rotate' ? 'התחלפות איטית' : 'מסך כבוי'}</div>
            <div><b>עיצוב:</b> {THEME_LABEL[full.display.theme as ThemeId]}</div>
          </div>
          <Notice kind="info">מומלץ להראות לרב את דף אישור הרב שבמדריך, ולהשוות שבוע אחד מול הלוח של בית הכנסת.</Notice>
        </>}
        {err && <Notice kind="error">{err}</Notice>}
        {nav}
      </Card>
    </>
  );
}
