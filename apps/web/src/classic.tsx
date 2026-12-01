// "Classic" one-page layout: the arrangement common to Israeli shul boards (see docs/design/IDEAS-FROM-MARKET.md):
// weekday prayers on the right, Shabbat prayers on the left, a message board in the middle, a clock with the
// zmanim around it, and an information strip at the bottom. Drawn with our own ornaments and theme tokens.
import type {ComponentChildren} from 'preact';
import {useEffect, useState} from 'preact/hooks';
import type {BoardModel, Row} from './model';
import {Stage} from './screens';
import type {Theme} from './themes';

const labelColors = (t: Theme): {bg: string; fg: string} =>
  t.hBg === 'transparent' ? {bg: t.accent, fg: '#FFFFFF'} : {bg: t.hBg, fg: t.hFg};

/** Gold scroll-work corner (our own drawing), mirrored for each corner. */
function Corner({color, pos}: {color: string; pos: 'tl' | 'tr' | 'bl' | 'br'}) {
  const flip = {tl: '', tr: 'scale(-1,1)', bl: 'scale(1,-1)', br: 'scale(-1,-1)'}[pos];
  const place = {
    tl: {top: '5px', left: '5px'}, tr: {top: '5px', right: '5px'}, bl: {bottom: '5px', left: '5px'}, br: {bottom: '5px', right: '5px'},
  }[pos];
  return (
    <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true" style={{position: 'absolute', ...place, pointerEvents: 'none'}}>
      <g transform={flip ? `translate(23 23) ${flip} translate(-23 -23)` : undefined} fill="none" stroke={color} stroke-linecap="round">
        <path d="M3 43 V16 C3 8.8 8.8 3 16 3 H43" stroke-width="3" />
        <path d="M9 36 C9 20 20 9 36 9" stroke-width="2" />
        <path d="M14 14 C18 9 25 11 23 17 C21 22 15 20 17 16" stroke-width="2" />
        <circle cx="38" cy="9" r="2.4" fill={color} stroke="none" />
        <circle cx="9" cy="38" r="2.4" fill={color} stroke="none" />
      </g>
    </svg>
  );
}

function Candle({color}: {color: string}) {
  return (
    <svg width="20" height="34" viewBox="0 0 20 34" aria-hidden="true" style={{flex: 'none'}}>
      <path d="M10 1 C15 8 15 12 10 15 C5 12 5 8 10 1 Z" fill="#F2A93B" />
      <rect x="6" y="16" width="8" height="17" rx="2" fill={color} />
    </svg>
  );
}

/** A framed parchment panel with gold corners and a title tab sitting on the top edge. */
export function Panel({t, title, children, bg, fg, style, inner}: {
  t: Theme; title?: string; children: ComponentChildren; bg?: string; fg?: string;
  style?: Record<string, string | number>; inner?: Record<string, string | number>;
}) {
  const lc = labelColors(t);
  return (
    <section style={{position: 'relative', display: 'flex', minHeight: 0, minWidth: 0, padding: t.frameW, borderRadius: t.panelR, background: t.frame, boxShadow: t.shadow, ...style}}>
      <div style={{position: 'relative', flex: 1, minWidth: 0, minHeight: 0, boxSizing: 'border-box', borderRadius: t.panelR, background: bg ?? t.panel, color: fg ?? t.text,
        padding: title ? '34px 24px 14px' : '18px 24px', display: 'flex', flexDirection: 'column', overflow: 'hidden', ...inner}}>
        {(['tl', 'tr', 'bl', 'br'] as const).map(p => <Corner key={p} color={t.sep} pos={p} />)}
        {children}
      </div>
      {title && (
        <div style={{position: 'absolute', top: '-20px', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '10px',
          background: lc.bg, color: lc.fg, border: `3px solid ${t.sep}`, borderRadius: '12px', padding: '2px 26px', whiteSpace: 'nowrap',
          fontFamily: t.title, fontWeight: t.tW, fontSize: '30px', lineHeight: 1.25}}>
          {t.titleCandle && <Candle color={lc.fg} />}{title}{t.titleCandle && <Candle color={lc.fg} />}
        </div>
      )}
    </section>
  );
}

function ListRows({t, rows, size}: {t: Theme; rows: Row[]; size: number}) {
  return (
    <>
      {rows.map((r, i) => (
        <div key={i} style={{display: 'flex', justifyContent: 'space-between', gap: '14px', fontSize: `${size}px`, lineHeight: 1.3, padding: '3px 10px', margin: '0 -10px',
          borderRadius: '8px', borderBottom: `1px solid ${t.rowLine}`, background: r.hi ? t.hiBg : 'transparent', color: r.hi ? t.text : undefined, fontWeight: r.hi ? 700 : 400}}>
          <span style={{minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{r.l}</span>
          <span style={{fontFamily: t.num, fontWeight: 700, whiteSpace: 'nowrap'}}>{r.v}</span>
        </div>
      ))}
    </>
  );
}

/** Analog clock (gold or silver). Only on weekdays: on Shabbat the frozen screen has no running clock. */
function AnalogClock({t, time, size}: {t: Theme; time: string; size: number}) {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const silver = t.metal === 'silver';
  const ring = silver ? ['#6E7682', '#F4F6F8', '#AEB6C0'] : ['#7A5316', '#F8E7A6', '#C99A3E'];
  const face = silver ? ['#FFFFFF', '#E6EAF0', '#B9C1CC'] : ['#FFF8E1', '#EDD08A', '#B8862F'];
  const hand = silver ? '#13244A' : '#2A1A0A';
  const hourA = ((h % 12) + m / 60) * 30;
  const minA = m * 6;
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id="clkRing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color={ring[0]} /><stop offset="0.35" stop-color={ring[1]} /><stop offset="0.6" stop-color={ring[2]} /><stop offset="1" stop-color={ring[0]} />
        </linearGradient>
        <radialGradient id="clkFace" cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stop-color={face[0]} /><stop offset="0.65" stop-color={face[1]} /><stop offset="1" stop-color={face[2]} />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill="url(#clkRing)" />
      <circle cx="100" cy="100" r="86" fill="url(#clkFace)" stroke={ring[0]} stroke-width="1.5" />
      {Array.from({length: 60}, (_, i) => {
        const big = i % 5 === 0;
        return <line key={i} x1="100" y1={big ? 18 : 19} x2="100" y2={big ? 28 : 23} stroke={hand} stroke-width={big ? 3 : 1} transform={`rotate(${i * 6} 100 100)`} opacity={big ? 0.9 : 0.55} />;
      })}
      {[['12', 100, 46], ['3', 156, 108], ['6', 100, 166], ['9', 44, 108]].map(([n, x, y]) => (
        <text key={n} x={x} y={y} text-anchor="middle" font-family="'Frank Ruhl Libre', serif" font-weight="700" font-size="22" fill={hand}>{n}</text>
      ))}
      <line x1="100" y1="100" x2="100" y2="54" stroke={hand} stroke-width="7" stroke-linecap="round" transform={`rotate(${hourA} 100 100)`} />
      <line x1="100" y1="100" x2="100" y2="32" stroke={hand} stroke-width="4" stroke-linecap="round" transform={`rotate(${minA} 100 100)`} />
      <circle cx="100" cy="100" r="7" fill={ring[2]} stroke={hand} stroke-width="2" />
    </svg>
  );
}

function ZmanCells({t, rows}: {t: Theme; rows: Row[]}) {
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '7px', justifyContent: 'center', minWidth: 0}}>
      {rows.map((r, i) => (
        <div key={i} style={{display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'baseline', padding: '3px 12px', borderRadius: '8px',
          border: `2px solid ${t.sep}`, background: r.hi ? t.hiBg : t.panel, color: t.text, fontWeight: r.hi ? 700 : 400, fontSize: '25px', lineHeight: 1.3}}>
          <span style={{whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0}}>{r.l}</span>
          <span style={{fontFamily: t.num, fontWeight: 700, whiteSpace: 'nowrap'}}>{r.v}</span>
        </div>
      ))}
    </div>
  );
}

function HeaderBox({t, top, main}: {t: Theme; top: string; main: string}) {
  return (
    <div style={{padding: t.frameW, borderRadius: '16px', background: t.frame, boxShadow: t.shadow, minWidth: 0}}>
      <div style={{background: t.panel, borderRadius: '12px', padding: '6px 26px', display: 'flex', flexDirection: 'column', alignItems: 'center', color: t.text}}>
        <span style={{fontSize: '24px', color: t.muted, whiteSpace: 'nowrap'}}>{top}</span>
        <span style={{fontWeight: 900, fontSize: '38px', lineHeight: 1.1, whiteSpace: 'nowrap'}}>{main}</span>
      </div>
    </div>
  );
}

/** Cycles 0..n-1 every `ms` (weekdays only: the frozen Shabbat screen never uses the classic page). */
function useCycle(n: number, ms: number): number {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (n < 2) return;
    const id = setInterval(() => setI(x => x + 1), ms);
    return () => clearInterval(id);
  }, [n, ms]);
  return n ? i % n : 0;
}

export function ClassicPage({t, m, shulName}: {t: Theme; m: BoardModel; shulName: string}) {
  const c = m.classic;
  const leftKinds = [c.memorial.length ? 'memorial' : '', c.mazaltov.length ? 'mazaltov' : '', 'shabbat'].filter(Boolean);
  const leftKind = leftKinds[useCycle(leftKinds.length, 12_000)] ?? 'shabbat';
  const padX = parseInt(t.classicPad.split(' ')[1] ?? '40', 10);
  const side = padX > 120 ? 360 : 410;
  // board: community messages; with none, the fixed conduct line becomes the board text
  const boardLines = m.messages.length ? m.messages.slice(0, 3) : (c.conduct ? [c.conduct] : []);
  const conductFooter = m.messages.length && c.conduct ? c.conduct : '';
  const rightBottom: {title: string; rows: Row[]} = c.shiurim.length
    ? {title: 'שיעורי תורה', rows: c.shiurim.slice(0, 5).map(s => ({l: s, v: ''}))}
    : {title: 'הלימוד היומי', rows: m.learning.slice(0, 4)};
  const s = m.shabbat;
  const lc = labelColors(t);

  return (
    <Stage t={t} pad={t.classicPad} gap="16px">
      <header style={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'center', gap: '24px'}}>
        <div style={{justifySelf: 'start'}}><HeaderBox t={t} top={m.dayLabel} main={m.dateText} /></div>
        <div style={{padding: t.frameW, borderRadius: '999px', background: t.frame, boxShadow: t.shadow}}>
          <div style={{borderRadius: '999px', background: t.msgBg, color: t.msgFg, padding: '8px 60px', display: 'flex', flexDirection: 'column', alignItems: 'center', border: `2px solid ${t.sep}`}}>
            <span style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '48px', lineHeight: 1.15, color: t.msgTitle, whiteSpace: 'nowrap'}}>{shulName}</span>
            <span style={{fontSize: '22px', opacity: 0.9}}>{m.cityHe}</span>
          </div>
        </div>
        <div style={{justifySelf: 'end'}}><HeaderBox t={t} top={s.titles || 'שבת קודש'} main={s.name} /></div>
      </header>

      <div style={{flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `${side}px minmax(0, 1fr) ${side}px`, gap: '24px', paddingTop: '16px'}}>
        {/* right (RTL first): weekday prayers + shiurim / daily learning */}
        <div style={{display: 'grid', gridTemplateRows: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: '36px', minHeight: 0}}>
          <Panel t={t} title={m.prayersTitle === 'תפילות מחר' ? 'תפילות מחר' : 'זמני תפילות'}>
            <ListRows t={t} rows={m.todayPrayers.slice(0, 9)} size={32} />
          </Panel>
          <Panel t={t} title={rightBottom.title}>
            {rightBottom.rows.map((r, i) => (
              <div key={i} style={{fontSize: '24px', lineHeight: 1.3, padding: '3px 0', borderBottom: `1px solid ${t.rowLine}`, textAlign: 'center'}}>
                {r.v ? <><span style={{color: t.muted}}>{r.l}: </span><b>{r.v}</b></> : r.l}
              </div>
            ))}
          </Panel>
        </div>

        {/* center: message board, reminders, clock + zmanim */}
        <div style={{display: 'flex', flexDirection: 'column', gap: '16px', minHeight: 0, minWidth: 0}}>
          <Panel t={t} bg={t.msgBg} fg={t.msgFg} style={{flex: 1}} inner={{justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: '10px', padding: '20px 40px'}}>
            {boardLines.length ? boardLines.map((l, i) => (
              <div key={i} style={{fontFamily: t.title, fontWeight: t.tW, fontSize: boardLines.length > 1 ? '38px' : '50px', lineHeight: 1.3, color: i === 0 ? t.msgTitle : t.msgFg}}>{l}</div>
            )) : <div style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '56px', color: t.msgTitle}}>{s.name}</div>}
            {conductFooter && <div style={{marginTop: '6px', fontSize: '26px', opacity: 0.85}}>{conductFooter}</div>}
          </Panel>

          {c.reminders.length > 0 && (
            <div style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px'}}>
              {c.reminders.map((r, i) => (
                <span key={i} style={{background: lc.bg, color: lc.fg, border: `2px solid ${t.sep}`, borderRadius: '10px', padding: '4px 18px', fontSize: '26px', fontWeight: 700, whiteSpace: 'nowrap'}}>{r}</span>
              ))}
            </div>
          )}

          <div style={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 250px minmax(0, 1fr)', alignItems: 'center', gap: '16px'}}>
            <ZmanCells t={t} rows={c.zmanim.slice(0, 6)} />
            <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px'}}>
              <AnalogClock t={t} time={m.timeText} size={240} />
              {m.next && <div style={{fontSize: '22px', fontWeight: 700, color: t.bgMuted, textAlign: 'center', whiteSpace: 'nowrap'}}>{m.next.label}: {m.next.text}</div>}
            </div>
            <ZmanCells t={t} rows={c.zmanim.slice(6)} />
          </div>
        </div>

        {/* left: Shabbat prayers + mazal tov / the coming Shabbat */}
        <div style={{display: 'grid', gridTemplateRows: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: '36px', minHeight: 0}}>
          <Panel t={t} title="תפילות שבת">
            <ListRows t={t} rows={m.shabbatPrayers.slice(0, 9)} size={30} />
          </Panel>
          {leftKind === 'memorial' ? (
            <Panel t={t} title="לעילוי נשמת" inner={{justifyContent: 'center', textAlign: 'center', gap: '8px'}}>
              {c.memorial.slice(0, 3).map((n, i) => (
                <div key={i} style={{lineHeight: 1.3}}>
                  <div style={{fontSize: '27px', fontWeight: 700}}>{n.name}</div>
                  <div style={{fontSize: '21px', color: t.muted}}>{n.today ? `היום, ${n.dateText}` : n.dateText}</div>
                </div>
              ))}
            </Panel>
          ) : leftKind === 'mazaltov' ? (
            <Panel t={t} title="שהשמחה במעונם" inner={{justifyContent: 'center', textAlign: 'center', gap: '8px'}}>
              {c.mazaltov.slice(0, 3).map((l, i) => <div key={i} style={{fontSize: '28px', fontWeight: 700, lineHeight: 1.3}}>{l}</div>)}
            </Panel>
          ) : (
            <Panel t={t} title={s.side ? s.side.title : 'השבת הקרובה'} inner={{justifyContent: 'center', textAlign: 'center', gap: '6px'}}>
              {s.side ? <>
                <div style={{fontSize: '26px', fontWeight: 700, lineHeight: 1.3}}>{s.side.main}</div>
                <div style={{fontSize: '20px', color: t.muted, lineHeight: 1.3}}>{s.side.sub}</div>
              </> : <>
                <div style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '36px'}}>{s.name}</div>
                {s.haftara && <div style={{fontSize: '22px', color: t.muted}}>{s.haftara}</div>}
                {s.note && <div style={{fontSize: '24px', fontWeight: 700}}>{s.note}</div>}
              </>}
            </Panel>
          )}
        </div>
      </div>

      <div style={{padding: t.frameW, borderRadius: '14px', background: t.frame}}>
        <div style={{background: t.ribbonBg, color: t.ribbonFg, borderRadius: '10px', padding: '6px 30px', display: 'flex', justifyContent: 'center', gap: '22px', fontSize: '28px', whiteSpace: 'nowrap', overflow: 'hidden'}}>
          {c.ribbon.map((x, i) => <>{i > 0 && <span style={{color: t.sep}}>◆</span>}<span>{x}</span></>)}
        </div>
      </div>
    </Stage>
  );
}
