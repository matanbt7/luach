// Shared admin UI: mobile-first, RTL, large touch targets (44px+), plain Hebrew.
import type {ComponentChildren} from 'preact';
import {DAY_TYPES, ZMAN_IDS, type PrayerDef} from '@luach/contract';
import {DAY_TYPE_LABEL, ZMAN_LABEL} from './defaults';

export const C = {
  bg: '#FBF6EA', card: '#FFFFFF', navy: '#13295E', gold: '#C99A3E', text: '#1B2A4A', muted: '#5B6A86', line: '#E7DCC3',
  ok: '#1E6B3A', warn: '#8A5A00', err: '#8B1A1A', soft: '#F6E9C8',
};
const inputStyle = {font: 'inherit', fontSize: '17px', padding: '10px 12px', borderRadius: '10px', border: `1px solid ${C.line}`, background: '#fff', minHeight: '44px', boxSizing: 'border-box', width: '100%', color: C.text} as const;

export function Card({title, children, action}: {title?: string; children: ComponentChildren; action?: ComponentChildren}) {
  return (
    <section style={{background: C.card, borderRadius: '16px', border: `1px solid ${C.line}`, padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px', boxShadow: '0 2px 8px rgba(19,41,94,0.06)'}}>
      {(title || action) && <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px'}}>
        {title && <h2 style={{margin: 0, fontSize: '20px', color: C.navy, fontFamily: "'Suez One', serif", fontWeight: 400}}>{title}</h2>}
        {action}
      </div>}
      {children}
    </section>
  );
}

export function Field({label, hint, children}: {label: string; hint?: string; children: ComponentChildren}) {
  return (
    <label style={{display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '15px', fontWeight: 600, color: C.text}}>
      {label}
      {children}
      {hint && <span style={{fontSize: '13px', fontWeight: 400, color: C.muted, lineHeight: 1.4}}>{hint}</span>}
    </label>
  );
}

export function Text({value, onChange, placeholder, max = 120, dir}: {value: string; onChange(v: string): void; placeholder?: string; max?: number; dir?: 'ltr' | 'rtl'}) {
  return <input style={inputStyle} dir={dir} value={value} maxLength={max} placeholder={placeholder} onInput={e => onChange((e.target as HTMLInputElement).value)} />;
}
export function Num({value, onChange, min, max, step = 1}: {value: number; onChange(v: number): void; min: number; max: number; step?: number}) {
  return <input style={inputStyle} type="number" inputMode="numeric" min={min} max={max} step={step} value={value}
    onInput={e => { const v = Number((e.target as HTMLInputElement).value); if (Number.isFinite(v) && v >= min && v <= max) onChange(v); }} />;
}
export function Time({value, onChange}: {value: string; onChange(v: string): void}) {
  return <input style={{...inputStyle, direction: 'ltr', textAlign: 'right'}} type="time" value={value} onInput={e => { const v = (e.target as HTMLInputElement).value; if (/^\d{2}:\d{2}$/.test(v)) onChange(v); }} />;
}
export function DateIn({value, onChange}: {value: string | undefined; onChange(v: string | undefined): void}) {
  return <input style={{...inputStyle, direction: 'ltr', textAlign: 'right'}} type="date" value={value ?? ''} onInput={e => onChange((e.target as HTMLInputElement).value || undefined)} />;
}
export function Select<T extends string>({value, onChange, options}: {value: T; onChange(v: T): void; options: [T, string][]}) {
  return (
    <select style={inputStyle} value={value} onChange={e => onChange((e.target as HTMLSelectElement).value as T)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
export function Toggle({checked, onChange, children}: {checked: boolean; onChange(v: boolean): void; children: ComponentChildren}) {
  return (
    <label style={{display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '16px', lineHeight: 1.4, minHeight: '44px', paddingTop: '10px'}}>
      <input type="checkbox" checked={checked} onChange={e => onChange((e.target as HTMLInputElement).checked)} style={{width: '22px', height: '22px', flex: 'none', marginTop: '1px'}} />
      <span>{children}</span>
    </label>
  );
}
export function Radio<T extends string>({value, onChange, options}: {value: T; onChange(v: T): void; options: [T, string, string?][]}) {
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '8px'}}>
      {options.map(([v, l, hint]) => (
        <label key={v} style={{display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '10px 12px', borderRadius: '12px', border: `2px solid ${value === v ? C.navy : C.line}`, background: value === v ? '#F2F5FB' : '#fff', cursor: 'pointer'}}>
          <input type="radio" checked={value === v} onChange={() => onChange(v)} style={{width: '20px', height: '20px', flex: 'none', marginTop: '2px'}} />
          <span style={{display: 'flex', flexDirection: 'column', gap: '2px'}}>
            <span style={{fontSize: '16px', fontWeight: 700}}>{l}</span>
            {hint && <span style={{fontSize: '13px', color: C.muted, lineHeight: 1.4}}>{hint}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
export function Chips<T extends string>({value, onChange, options}: {value: T[]; onChange(v: T[]): void; options: [T, string][]}) {
  return (
    <div style={{display: 'flex', flexWrap: 'wrap', gap: '6px'}}>
      {options.map(([v, l]) => {
        const on = value.includes(v);
        return <button key={v} type="button" onClick={() => onChange(on ? value.filter(x => x !== v) : [...value, v])}
          style={{font: 'inherit', fontSize: '15px', minHeight: '40px', padding: '6px 12px', borderRadius: '999px', border: `2px solid ${on ? C.navy : C.line}`, background: on ? C.navy : '#fff', color: on ? '#F8E7A6' : C.text, cursor: 'pointer'}}>{l}</button>;
      })}
    </div>
  );
}
export function Btn({children, onClick, kind = 'primary', disabled, wide}: {children: ComponentChildren; onClick(): void; kind?: 'primary' | 'secondary' | 'danger' | 'link'; disabled?: boolean; wide?: boolean}) {
  const st = {
    primary: {background: C.navy, color: '#F8E7A6', border: `2px solid ${C.navy}`},
    secondary: {background: '#fff', color: C.navy, border: `2px solid ${C.navy}`},
    danger: {background: '#fff', color: C.err, border: `2px solid ${C.err}`},
    link: {background: 'transparent', color: C.navy, border: '2px solid transparent', textDecoration: 'underline'},
  }[kind];
  return <button type="button" disabled={disabled} onClick={onClick}
    style={{font: 'inherit', fontSize: '17px', fontWeight: 700, minHeight: '48px', padding: '8px 18px', borderRadius: '12px', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1, width: wide ? '100%' : undefined, ...st}}>{children}</button>;
}
export function Notice({kind = 'info', children}: {kind?: 'info' | 'warn' | 'error' | 'ok'; children: ComponentChildren}) {
  const col = {info: C.navy, warn: C.warn, error: C.err, ok: C.ok}[kind];
  return <div role={kind === 'error' ? 'alert' : 'status'} style={{borderInlineStart: `5px solid ${col}`, background: kind === 'error' ? '#FBEDED' : kind === 'ok' ? '#EAF5EE' : kind === 'warn' ? '#FFF6E0' : '#EEF2FA', color: C.text, padding: '10px 12px', borderRadius: '8px', fontSize: '15px', lineHeight: 1.5}}>{children}</div>;
}

export const DAY_OPTIONS: [PrayerDef['dayTypes'][number], string][] = DAY_TYPES.map(d => [d, DAY_TYPE_LABEL[d]]);
const ZMAN_OPTIONS: [string, string][] = ZMAN_IDS.filter(z => z !== 'chatzotNight').map(z => [z, ZMAN_LABEL[z] ?? z]);

/** Fixed clock time, or "N minutes before/after a zman" with rounding (and one time for the whole week). */
export function TimeSpec({value, onChange}: {value: PrayerDef['time']; onChange(v: PrayerDef['time']): void}) {
  const fixed = value.type === 'fixed';
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '10px'}}>
      <Select<'fixed' | 'relative'> value={value.type} onChange={v => onChange(v === 'fixed' ? {type: 'fixed', at: '06:30'}
        : {type: 'relative', zman: 'sunset', offsetMin: -15, round: 5, roundDir: 'down', weekFixed: false})}
        options={[['fixed', 'שעה קבועה'], ['relative', 'לפי זמן היום (למשל רבע שעה לפני השקיעה)']]} />
      {fixed ? <Time value={value.at} onChange={at => onChange({type: 'fixed', at})} /> : (() => {
        const v = value as Extract<PrayerDef['time'], {type: 'relative'}>;
        const before = v.offsetMin <= 0;
        return <>
          <div style={{display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '8px', alignItems: 'center'}}>
            <Num value={Math.abs(v.offsetMin)} min={0} max={240} onChange={n => onChange({...v, offsetMin: before ? -n : n})} />
            <Select<'before' | 'after'> value={before ? 'before' : 'after'} onChange={d => onChange({...v, offsetMin: d === 'before' ? -Math.abs(v.offsetMin) : Math.abs(v.offsetMin)})}
              options={[['before', 'דקות לפני'], ['after', 'דקות אחרי']]} />
            <Select value={v.zman} onChange={z => onChange({...v, zman: z as typeof v.zman})} options={ZMAN_OPTIONS} />
          </div>
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px'}}>
            <Select<string> value={String(v.round)} onChange={r => onChange({...v, round: Number(r) as typeof v.round})}
              options={[['1', 'בלי עיגול'], ['5', 'עיגול ל-5 דקות'], ['10', 'עיגול ל-10 דקות'], ['15', 'עיגול לרבע שעה']]} />
            <Select value={v.roundDir} onChange={d => onChange({...v, roundDir: d})} options={[['down', 'עיגול למטה'], ['up', 'עיגול למעלה'], ['nearest', 'לקרוב']]} />
          </div>
          <Toggle checked={v.weekFixed} onChange={w => onChange({...v, weekFixed: w})}>שעה אחת לכל השבוע (לפי היום המוקדם בשבוע, כמו בלוח מודפס)</Toggle>
        </>;
      })()}
    </div>
  );
}
