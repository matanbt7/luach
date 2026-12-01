// TV-side screens for the device: first-run setup (QR + code, then the wizard's progress on the phone)
// and the "manage from your phone" pairing card.
import type {PairCodeResponse, WizardDoc} from '@luach/contract';
import {QR} from './qr.js';
import {Stage} from './screens';
import {theme} from './themes';

export const WIZARD_STEPS = ['ברוכים הבאים', 'מיקום בית הכנסת', 'נוסח הקהילה', 'זמני שבת', 'מצב שבת', 'זמני תפילות', 'מראה הלוח', 'סיום'];

function QrBox({url, size}: {url: string; size: number}) {
  return <div style={{width: `${size}px`, height: `${size}px`, background: '#fff', padding: '10px', borderRadius: '14px', boxSizing: 'border-box'}}
    dangerouslySetInnerHTML={{__html: QR.toSvg(url, {border: 2, size: size - 20})}} />;
}

function CodeDigits({code, color}: {code: string; color: string}) {
  return <div dir="ltr" style={{fontFamily: "'Heebo', sans-serif", fontWeight: 800, fontSize: '84px', letterSpacing: '14px', color}}>{code.slice(0, 3)} {code.slice(3)}</div>;
}

/** First run: nothing is set up yet. The gabbai scans the QR and sets the board up from the phone. */
export function SetupScreen({pair, url, wizard, error}: {pair: PairCodeResponse | null; url: string; wizard: WizardDoc | null; error?: string}) {
  const t = theme('heichal');
  const onPhone = wizard && wizard.updatedBy.startsWith('phone') && !wizard.done;
  return (
    <Stage t={t} pad="150px 250px 40px 250px" gap="24px">
      <div style={{textAlign: 'center', fontFamily: t.title, fontSize: '64px', color: t.nameColor}}>ברוכים הבאים ללוח בית הכנסת</div>
      <div style={{flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '50px', alignItems: 'center'}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: '22px', fontSize: '36px', lineHeight: 1.4, color: t.text}}>
          {onPhone ? <>
            <div style={{fontFamily: t.title, fontSize: '48px', color: t.accent}}>ממשיכים בטלפון…</div>
            <div style={{display: 'flex', flexDirection: 'column', gap: '8px'}}>
              {WIZARD_STEPS.map((s, i) => (
                <div key={s} style={{display: 'flex', alignItems: 'center', gap: '14px', fontSize: '32px', fontWeight: i === wizard!.step ? 800 : 400, opacity: i > wizard!.step ? 0.55 : 1}}>
                  <span style={{width: '40px', height: '40px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px',
                    background: i < wizard!.step ? t.accent : i === wizard!.step ? t.sep : 'transparent', color: i <= wizard!.step ? '#fff' : t.muted, border: `2px solid ${t.sep}`}}>{i < wizard!.step ? '✓' : i + 1}</span>
                  {s}
                </div>
              ))}
            </div>
          </> : <>
            <div><b>1.</b> פתחו את המצלמה בטלפון וסרקו את הקוד.</div>
            <div><b>2.</b> הטלפון צריך להיות מחובר לאותה רשת Wi-Fi של הלוח.</div>
            <div><b>3.</b> בטלפון יופיע אשף קצר: מיקום, נוסח, זמני שבת ותפילות. כ-5 דקות.</div>
            <div style={{fontSize: '28px', color: t.muted}}>אין מצלמה? היכנסו לכתובת <span dir="ltr" style={{fontWeight: 700}}>{url.replace(/#.*$/, '')}</span> והקלידו את הקוד.</div>
          </>}
        </div>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '18px'}}>
          <div style={{padding: t.frameW, borderRadius: '24px', background: t.frame}}>
            <div style={{background: t.panel, borderRadius: '20px', padding: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px'}}>
              {pair ? <QrBox url={url} size={380} /> : <div style={{width: '380px', height: '380px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '30px', color: t.muted}}>מכין קוד…</div>}
              <div style={{fontSize: '28px', color: t.muted}}>קוד חיבור</div>
              {pair && <CodeDigits code={pair.code} color={t.accent} />}
            </div>
          </div>
        </div>
      </div>
      {error && <div style={{textAlign: 'center', fontSize: '26px', color: '#8B1A1A'}}>{error}</div>}
      <div style={{textAlign: 'center', fontSize: '24px', color: t.bgMuted}}>הקוד מתחלף כל כמה דקות. הלוח עובד בלי אינטרנט: הטלפון מתחבר אליו ישירות ברשת של בית הכנסת.</div>
    </Stage>
  );
}

/** "Manage from the phone": shown on request (remote OK/Enter), never on Shabbat. */
export function PairOverlay({pair, url, onClose}: {pair: PairCodeResponse | null; url: string; onClose(): void}) {
  return (
    <div dir="rtl" onClick={onClose} style={{position: 'fixed', inset: 0, background: 'rgba(10,15,30,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Heebo', sans-serif"}}>
      <div onClick={e => e.stopPropagation()} style={{background: '#FFFBF1', color: '#13295E', borderRadius: '22px', border: '5px solid #D2A548', padding: '28px 40px', display: 'flex', gap: '36px', alignItems: 'center', maxWidth: '92vw'}}>
        {pair ? <QrBox url={url} size={300} /> : <div style={{width: '300px', height: '300px'}} />}
        <div style={{display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '420px'}}>
          <div style={{fontFamily: "'Suez One', serif", fontSize: '36px'}}>ניהול הלוח מהטלפון</div>
          <div style={{fontSize: '20px', lineHeight: 1.5}}>סרקו את הקוד בטלפון שמחובר לאותה רשת. אפשר גם להיכנס לכתובת:</div>
          <div dir="ltr" style={{fontSize: '20px', fontWeight: 700}}>{url.replace(/#.*$/, '')}</div>
          <div style={{fontSize: '20px'}}>ולהקליד את הקוד:</div>
          {pair && <CodeDigits code={pair.code} color="#13295E" />}
          <button type="button" onClick={onClose} style={{alignSelf: 'flex-start', font: 'inherit', fontSize: '20px', padding: '8px 22px', borderRadius: '10px', border: 0, background: '#13295E', color: '#F8E7A6', cursor: 'pointer'}}>סגירה</button>
        </div>
      </div>
    </div>
  );
}
