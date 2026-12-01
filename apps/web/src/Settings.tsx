// Demo settings panel (the real product uses the setup wizard + the gabbai's phone app).
import {HDate} from '@hebcal/core';
import {civilDateIn, fmtTime, zonedTime} from '@luach/engine';
import {
  CITIES, NUSACH_LABEL, PROFILE_LABEL, cityOf, defaultConfig, suggestedCandleMins, type DemoConfig,
} from './config';
import {SCREEN_LABEL, type ScreenId} from './model';
import {THEME_IDS, THEME_LABEL} from './themes';

interface Props {
  cfg: DemoConfig; setCfg(c: DemoConfig): void; now: Date; tzid: string; simulating: boolean;
  setSimulated(ms: number | null): void; screens: ScreenId[]; onClose(): void;
}

/** Demo instants. Dates of holidays come from the Hebrew calendar, never typed by hand. */
function scenarios(tzid: string): [string, number][] {
  const at = (hd: HDate, h: number, mi: number, dayShift = 0): number => {
    const g = hd.add(dayShift).greg();
    return zonedTime({y: g.getFullYear(), m: g.getMonth() + 1, d: g.getDate()}, h, mi, tzid).getTime();
  };
  const civ = (y: number, m: number, d: number, h: number, mi: number): number => zonedTime({y, m, d}, h, mi, tzid).getTime();
  return [
    ['יום חול בחורף (שני כ׳ כסלו)', civ(2026, 11, 30, 9, 10)],
    ['ערב חנוכה, יום שישי 13:05', at(new HDate(24, 'Kislev', 5787), 13, 5)],
    ['ליל שבת חנוכה 20:00 (מצב שבת)', at(new HDate(24, 'Kislev', 5787), 20, 0)],
    ['מוצאי שבת חנוכה 19:30', at(new HDate(25, 'Kislev', 5787), 19, 30)],
    ['ספירת העומר: ליל כ״ז ניסן 20:30', at(new HDate(26, 'Nisan', 5787), 20, 30)],
    ['ליל הסדר 21:00 (מצב חג)', at(new HDate(14, 'Nisan', 5787), 21, 0)],
    ['ראש השנה תשפ״ח, 10:00', at(new HDate(1, 'Tishrei', 5788), 10, 0)],
    ['שבעה עשר בתמוז 12:00', at(new HDate(17, 'Tamuz', 5787), 12, 0)],
  ];
}

const label = {display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '16px', fontWeight: 600} as const;
const input = {font: 'inherit', fontWeight: 400, fontSize: '17px', padding: '8px 10px', borderRadius: '8px', border: '1px solid #C9B98F', background: '#fff', minHeight: '40px'} as const;

/** A one-line-per-item text box, saved on leaving the box (so Enter works while typing). */
function Lines({label: text, value, max, onSave}: {label: string; value: string[]; max: number; onSave(v: string[]): void}) {
  return (
    <label style={label}>{text}
      <textarea style={{...input, minHeight: '80px'}} value={value.join('\n')}
        onChange={e => onSave((e.target as HTMLTextAreaElement).value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, max))} />
    </label>
  );
}

export function Settings({cfg, setCfg, now, tzid, simulating, setSimulated, screens, onClose}: Props) {
  const up = (p: Partial<DemoConfig>): void => setCfg({...cfg, ...p});
  const city = cityOf(cfg);
  const pad = (n: number): string => String(n).padStart(2, '0');
  const c = civilDateIn(now, tzid);
  const localValue = `${c.y}-${pad(c.m)}-${pad(c.d)}T${fmtTime(now, tzid)}`;

  return (
    <div dir="rtl" style={{position: 'fixed', inset: 0, background: 'rgba(10,15,30,0.55)', display: 'flex', justifyContent: 'flex-start', fontFamily: "'Heebo', sans-serif"}} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{width: 'min(560px, 100%)', height: '100%', overflowY: 'auto', background: '#FFFBF1', color: '#1B2A4A', boxSizing: 'border-box', padding: '24px 26px 40px', display: 'flex', flexDirection: 'column', gap: '18px', boxShadow: '0 0 40px rgba(0,0,0,0.3)'}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <h1 style={{margin: 0, fontFamily: "'Suez One', serif", fontWeight: 400, fontSize: '30px', color: '#13295E'}}>הגדרות הלוח</h1>
          <button type="button" onClick={onClose} style={{...input, cursor: 'pointer', background: '#13295E', color: '#F8E7A6', border: 0, padding: '8px 18px'}}>סגירה</button>
        </div>
        <p style={{margin: 0, fontSize: '15px', color: '#5B6A86'}}>גרסת הדגמה: ההגדרות נשמרות בדפדפן הזה. כל זמן ותאריך מחושב על ידי המנוע לפי העיר והנוסח שתבחרו.</p>

        <label style={label}>שם בית הכנסת
          <input style={input} value={cfg.shulName} maxLength={40} onInput={e => up({shulName: (e.target as HTMLInputElement).value})} />
        </label>
        <label style={label}>עיר
          <select style={input} value={cfg.cityEn} onChange={e => {
            const en = (e.target as HTMLSelectElement).value;
            const c = CITIES.find(x => x.en === en)!;
            up({cityEn: en, candleMins: suggestedCandleMins(c)});
          }}>
            {CITIES.map(c => <option key={c.en} value={c.en}>{c.he}</option>)}
          </select>
        </label>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px'}}>
          <label style={label}>נוסח הקהילה
            <select style={input} value={cfg.nusach} onChange={e => {
              const n = (e.target as HTMLSelectElement).value as DemoConfig['nusach'];
              up({nusach: n, zmanimProfile: n === 'edot' ? 'orHachaim' : n === 'chabad' ? 'baalHatanya' : cfg.zmanimProfile});
            }}>
              {Object.entries(NUSACH_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label style={label}>שיטת הזמנים
            <select style={input} value={cfg.zmanimProfile} onChange={e => up({zmanimProfile: (e.target as HTMLSelectElement).value as DemoConfig['zmanimProfile']})}>
              {Object.entries(PROFILE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <label style={label}>הדלקת נרות: דקות לפני השקיעה (מומלץ ב{city.he}: {suggestedCandleMins(city)})
          <input style={input} type="number" min={0} max={90} value={cfg.candleMins} onInput={e => {
            const v = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(v) && v >= 0 && v <= 90) up({candleMins: Math.round(v)});
          }} />
        </label>

        <fieldset style={{border: '1px solid #E3CF9F', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
          <legend style={{fontWeight: 700, padding: '0 6px'}}>עיצוב</legend>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px'}}>
            {THEME_IDS.map(id => (
              <button key={id} type="button" onClick={() => up({theme: id})}
                style={{...input, cursor: 'pointer', minHeight: '40px', background: cfg.theme === id ? '#13295E' : '#fff', color: cfg.theme === id ? '#F8E7A6' : '#1B2A4A'}}>{THEME_LABEL[id]}</button>
            ))}
          </div>
          <label style={label}>החלפת מסך כל (שניות)
            <input style={input} type="number" min={5} max={300} value={cfg.rotateSec} onInput={e => {
              const v = Number((e.target as HTMLInputElement).value);
              if (Number.isFinite(v) && v >= 5 && v <= 300) up({rotateSec: Math.round(v)});
            }} />
          </label>
          <div style={{display: 'flex', flexDirection: 'column', gap: '6px'}}>
            <span style={{fontSize: '16px', fontWeight: 600}}>מבנה המסך הראשי</span>
            <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
              <input type="radio" name="layout" checked={cfg.layout === 'classic'} onChange={() => up({layout: 'classic'})} />
              קלאסי: תפילות בצדדים, לוח הודעות, שעון וזמני היום, פס מידע
            </label>
            <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
              <input type="radio" name="layout" checked={cfg.layout === 'modern'} onChange={() => up({layout: 'modern'})} />
              מרווח: שעה גדולה במרכז והתפילה הבאה
            </label>
            <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
              <input type="checkbox" checked={cfg.singlePage} onChange={e => up({singlePage: (e.target as HTMLInputElement).checked})} />
              דף אחד בלבד, בלי החלפת מסכים (תזכורות היום מופיעות בתוך הדף)
            </label>
          </div>
          <div style={{fontSize: '14px', color: '#5B6A86'}}>מסכים פעילים עכשיו: {screens.map(s => SCREEN_LABEL[s]).join(' · ')}. מסך מופיע רק כשהוא נכון להיום (עומר בימי הספירה, חנוכה בחנוכה).</div>
        </fieldset>

        <fieldset style={{border: '1px solid #E3CF9F', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
          <legend style={{fontWeight: 700, padding: '0 6px'}}>שבת וחג</legend>
          <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
            <input type="radio" name="pol" checked={cfg.shabbatPolicy === 'fixed'} onChange={() => up({shabbatPolicy: 'fixed'})} />
            מסך קבוע אחד לכל השבת (ברירת מחדל, לפי המחמירים)
          </label>
          <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
            <input type="radio" name="pol" checked={cfg.shabbatPolicy === 'rotate'} onChange={() => up({shabbatPolicy: 'rotate'})} />
            התחלפות איטית (דקה לפחות), רק באישור רב הקהילה
          </label>
          <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
            <input type="checkbox" checked={cfg.showClockOnShabbat} onChange={e => up({showClockOnShabbat: (e.target as HTMLInputElement).checked})} />
            שעון רץ בשבת (רק אם הרב התיר)
          </label>
          <label style={{...label, flexDirection: 'row', alignItems: 'center', fontWeight: 400}}>
            <input type="checkbox" checked={cfg.tachanunMinhagDays === 'skip'} onChange={e => up({tachanunMinhagDays: (e.target as HTMLInputElement).checked ? 'skip' : 'say'})} />
            הקהילה לא אומרת תחנון בימים שנחלקו בהם המנהגים (אסרו חג, פסח שני, א׳–י״ב סיוון...)
          </label>
          <div style={{fontSize: '14px', color: '#5B6A86'}}>הלוח עובר למצב שבת לבד, 30 דקות לפני הדלקת הנרות, וחוזר 10 דקות אחרי צאת השבת. במצב שבת אין שום תגובה למקשים.</div>
        </fieldset>

        <fieldset style={{border: '1px solid #E3CF9F', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
          <legend style={{fontWeight: 700, padding: '0 6px'}}>תוכן הקהילה</legend>
          <Lines label="הודעות הקהילה (שורה לכל הודעה)" value={cfg.messages} max={8} onSave={v => up({messages: v})} />
          <label style={label}>שורה קבועה בלוח ההודעות (ריק = בלי)
            <input style={input} value={cfg.conduct} maxLength={70} onChange={e => up({conduct: (e.target as HTMLInputElement).value.trim()})} />
          </label>
          <Lines label="שהשמחה במעונם (שורה לכל שמחה)" value={cfg.mazaltov} max={3} onSave={v => up({mazaltov: v})} />
          <Lines label="שיעורי תורה (למשל: דף יומי עם הרב כהן · 20:00)" value={cfg.shiurim} max={5} onSave={v => up({shiurim: v})} />
          <div style={{fontSize: '14px', color: '#5B6A86'}}>נשמר כשיוצאים מהתיבה.</div>
        </fieldset>

        <fieldset style={{border: '1px solid #E3CF9F', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
          <legend style={{fontWeight: 700, padding: '0 6px'}}>הדמיית תאריך ושעה</legend>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px'}}>
            {scenarios(tzid).map(([l, ms]) => (
              <button key={l} type="button" onClick={() => setSimulated(ms)} style={{...input, cursor: 'pointer', fontSize: '15px'}}>{l}</button>
            ))}
          </div>
          <label style={label}>תאריך ושעה אחרים
            <input style={input} type="datetime-local" value={localValue} onChange={e => {
              const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec((e.target as HTMLInputElement).value);
              if (m) setSimulated(zonedTime({y: +m[1]!, m: +m[2]!, d: +m[3]!}, +m[4]!, +m[5]!, tzid).getTime());
            }} />
          </label>
          {simulating && <button type="button" onClick={() => setSimulated(null)} style={{...input, cursor: 'pointer', background: '#13295E', color: '#F8E7A6', border: 0}}>חזרה לשעה האמיתית</button>}
        </fieldset>

        <p style={{margin: 0, fontSize: '14px', color: '#5B6A86'}}>זמני התפילות כאן הם דוגמה (שחרית 06:30, מנחה 20 דקות לפני השקיעה, ערבית ב׳ 21:00...). עריכה מלאה של זמני תפילה, אזכרות ושיעורים תגיע בממשק הגבאי.</p>
        <button type="button" onClick={() => { setCfg(defaultConfig()); setSimulated(null); }} style={{...input, cursor: 'pointer'}}>איפוס להגדרות ברירת המחדל</button>
      </div>
    </div>
  );
}
