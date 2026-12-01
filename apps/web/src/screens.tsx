// Board screens on a fixed 1920x1080 stage. Layout ported from docs/design/reference/Board.dc.html;
// every value comes from the model (engine), nothing is typed into a screen.
import type {ComponentChildren} from 'preact';
import type {BoardModel, HolyInfo, Row, ScreenId} from './model';
import {ClassicPage} from './classic';
import {Ornament} from './ornaments';
import type {Theme} from './themes';

type JSXStyle = Record<string, string | number>;

function Frame({t, r, children, style}: {t: Theme; r: string; children: ComponentChildren; style?: JSXStyle}) {
  return <section style={{display: 'flex', padding: t.frameW, borderRadius: r, background: t.frame, boxShadow: t.shadow, minWidth: 0, ...style}}>{children}</section>;
}
function Inner({t, r, bg, children, style}: {t: Theme; r: string; bg?: string; children: ComponentChildren; style?: JSXStyle}) {
  return <div style={{flex: 1, minWidth: 0, borderRadius: r, background: bg ?? t.panel, display: 'flex', flexDirection: 'column', ...style}}>{children}</div>;
}
function H2({t, size, children, pad = '6px 30px', mb = '10px'}: {t: Theme; size: number; children: ComponentChildren; pad?: string; mb?: string}) {
  return <h2 style={{margin: `0 auto ${mb} auto`, fontFamily: t.title, fontWeight: t.tW, fontSize: `${size}px`, color: t.hFg, background: t.hBg, padding: pad, borderRadius: t.hR, border: `3px solid ${t.hBorder}`, whiteSpace: 'nowrap'}}>{children}</h2>;
}
function Rows({t, rows, size, pad = '6px 0', line = true, hiPad = false}: {t: Theme; rows: Row[]; size: number; pad?: string; line?: boolean; hiPad?: boolean}) {
  return (
    <>
      {rows.map((r, i) => (
        <div key={i} style={{display: 'flex', justifyContent: 'space-between', gap: '16px', fontSize: `${size}px`, padding: hiPad ? '5px 12px' : pad, margin: hiPad ? '0 -12px' : 0,
          borderRadius: '10px', background: r.hi ? t.hiBg : 'transparent', fontWeight: r.hi ? 700 : 400, borderBottom: line ? `1px solid ${t.rowLine}` : 'none'}}>
          <span>{r.l}</span><span style={{fontFamily: t.num, fontWeight: 700, whiteSpace: 'nowrap'}}>{r.v}</span>
        </div>
      ))}
    </>
  );
}
const Sep = ({t, w, m = '0'}: {t: Theme; w: string; m?: string}) => <div style={{width: w, height: '4px', background: t.sep, opacity: 0.8, margin: m, flex: 'none'}} />;

// ------------------------------------------------------------------ header + ribbon

function Header({t, m, shulName, showClock, right}: {t: Theme; m: BoardModel; shulName: string; showClock: boolean; right?: ComponentChildren}) {
  const box = (children: ComponentChildren, align: 'start' | 'end') => (
    <div style={{justifySelf: align, padding: t.frameW, borderRadius: '18px', background: t.frame, boxShadow: t.shadow}}>
      <div style={{background: t.panel, borderRadius: '14px', padding: '8px 30px', display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '200px'}}>{children}</div>
    </div>
  );
  return (
    <header style={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'center', gap: '28px'}}>
      {box(<><span style={{fontSize: '28px', color: t.muted}}>{m.dayLabel}</span><span style={{fontWeight: 900, fontSize: '42px', lineHeight: 1.1, color: t.text, whiteSpace: 'nowrap'}}>{m.dateText}</span></>, 'start')}
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px'}}>
        <span style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '50px', color: t.nameColor, whiteSpace: 'nowrap'}}>{shulName}</span>
        <span style={{fontSize: '24px', color: t.bgMuted}}>{m.cityHe}</span>
      </div>
      {right !== undefined ? box(right, 'end')
        : showClock ? box(<span style={{fontFamily: t.num, fontWeight: 800, fontSize: '64px', lineHeight: 1.15, color: t.accent}}>{m.timeText}</span>, 'end')
          : box(<><span style={{fontSize: '28px', color: t.muted}}>{m.shabbat.titles || 'שבת קודש'}</span><span style={{fontWeight: 900, fontSize: '42px', lineHeight: 1.1, whiteSpace: 'nowrap'}}>{m.shabbat.name}</span></>, 'end')}
    </header>
  );
}

function Ribbon({t, items}: {t: Theme; items: string[]}) {
  if (!items.length) return null;
  return (
    <div style={{padding: t.frameW, borderRadius: '999px', background: t.frame}}>
      <div style={{background: t.ribbonBg, color: t.ribbonFg, borderRadius: '999px', padding: '10px 40px', display: 'flex', justifyContent: 'center', gap: '24px', fontSize: '32px', whiteSpace: 'nowrap', overflow: 'hidden'}}>
        {items.map((x, i) => <>{i > 0 && <span style={{color: t.sep}}>•</span>}<span>{x}</span></>)}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ weekday screens

function Main({t, m}: {t: Theme; m: BoardModel}) {
  const centerMsg = m.messages[0];
  // short Shabbat list: up to 4 prayers + the end of Shabbat (always kept)
  const sp = m.shabbatPrayers;
  const shabbatShort = sp.length > 5 ? [...sp.slice(0, 4), sp[sp.length - 1]!] : sp;
  return (
    <div style={{flex: 1, display: 'grid', gridTemplateColumns: '440px minmax(0, 1fr) 440px', gap: '30px'}}>
      <Frame t={t} r={t.sideR}>
        <Inner t={t} r={t.sideR} style={{padding: `${t.sideTop} 28px 20px 28px`, gap: '2px'}}>
          <H2 t={t} size={34}>{m.prayersTitle}</H2>
          <Rows t={t} rows={m.todayPrayers.slice(0, 5)} size={34} hiPad />
          <div style={{margin: '12px auto 4px auto', fontFamily: t.title, fontWeight: t.tW, fontSize: '28px', color: t.accent}}>שבת קודש</div>
          <Rows t={t} rows={shabbatShort} size={30} pad="4px 0" line={false} />
        </Inner>
      </Frame>
      <Frame t={t} r={t.archR}>
        <Inner t={t} r={t.archR} bg={t.centerBg} style={{color: t.centerFg, alignItems: 'center', padding: '70px 50px 26px 50px', gap: '14px'}}>
          <div style={{fontFamily: t.num, fontWeight: 800, fontSize: '150px', lineHeight: 1, letterSpacing: '2px'}}>{m.timeText}</div>
          <Sep t={t} w="70%" />
          {m.next && <>
            <div style={{fontSize: '30px', color: t.centerMuted}}>{m.next.label}</div>
            <div style={{fontWeight: 900, fontSize: '60px', lineHeight: 1.1, textAlign: 'center'}}>{m.next.text}</div>
          </>}
          {(centerMsg || m.exceptions.length > 0) && (
            <div style={{marginTop: 'auto', width: '100%', boxSizing: 'border-box', background: t.msgBg, color: t.msgFg, borderRadius: '18px', border: `3px solid ${t.sep}`, padding: '16px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', textAlign: 'center'}}>
              <span style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '30px', color: t.msgTitle}}>{centerMsg ? 'הודעות הקהילה' : 'בתפילה היום'}</span>
              <span style={{fontSize: '32px', lineHeight: 1.35}}>{centerMsg ?? m.exceptions.slice(0, 3).map(i => i.text).join(' · ')}</span>
            </div>
          )}
        </Inner>
      </Frame>
      <Frame t={t} r={t.sideR}>
        <Inner t={t} r={t.sideR} style={{padding: `${t.sideTop} 28px 20px 28px`, gap: '1px'}}>
          <H2 t={t} size={34}>{m.zmanimTitle}</H2>
          <Rows t={t} rows={m.zmanimShort} size={30} line={false} hiPad />
        </Inner>
      </Frame>
    </div>
  );
}

function Zmanim({t, m}: {t: Theme; m: BoardModel}) {
  return (
    <Frame t={t} r={t.panelR} style={{flex: 1}}>
      <Inner t={t} r={t.panelR} style={{padding: '26px 60px', gap: '10px'}}>
        <H2 t={t} size={44} pad="6px 40px">{m.zmanimTitle}</H2>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridAutoFlow: 'column', gridTemplateRows: `repeat(${Math.ceil(m.zmanimAll.length / 2)}, auto)`, columnGap: '90px', rowGap: '4px'}}>
          {m.zmanimAll.map((r, i) => (
            <div key={i} style={{display: 'flex', justifyContent: 'space-between', fontSize: '38px', padding: '6px 14px', borderRadius: '10px', background: r.hi ? t.hiBg : 'transparent', fontWeight: r.hi ? 700 : 400, borderBottom: `1px solid ${t.rowLine}`}}>
              <span>{r.l}</span><span style={{fontFamily: t.num, fontWeight: 700}}>{r.v}</span>
            </div>
          ))}
        </div>
        <div style={{marginTop: 'auto', textAlign: 'center', fontSize: '26px', color: t.muted}}>{m.profileNote} · השוו ללוח הרב</div>
      </Inner>
    </Frame>
  );
}

function Prayers({t, m}: {t: Theme; m: BoardModel}) {
  const col = (title: string, rows: Row[]) => (
    <Frame t={t} r={t.panelR}>
      <Inner t={t} r={t.panelR} style={{padding: '26px 50px', gap: '8px'}}>
        <H2 t={t} size={44} pad="6px 40px" mb="14px">{title}</H2>
        <Rows t={t} rows={rows} size={46} pad="8px 0" />
      </Inner>
    </Frame>
  );
  return <div style={{flex: 1, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '40px'}}>{col(m.prayersTitle, m.todayPrayers)}{col('תפילות שבת', m.shabbatPrayers)}</div>;
}

function ShabbatCenter({t, title, name, lines, big = 104}: {t: Theme; title: string; name: string; lines: string[]; big?: number}) {
  return (
    <Frame t={t} r={t.archR}>
      <Inner t={t} r={t.archR} bg={t.centerBg} style={{color: t.centerFg, alignItems: 'center', justifyContent: 'center', padding: '60px 50px 30px 50px', gap: '12px', textAlign: 'center'}}>
        {title && <div style={{fontSize: '32px', color: t.centerMuted}}>{title}</div>}
        <div style={{fontFamily: t.title, fontWeight: t.tW, fontSize: `${big}px`, lineHeight: 1.05}}>{name}</div>
        <Sep t={t} w="60%" m="8px 0" />
        {lines.filter(Boolean).map((l, i) => <div key={i} style={{fontSize: '34px', lineHeight: 1.3}}>{l}</div>)}
      </Inner>
    </Frame>
  );
}

function Shabbat({t, m}: {t: Theme; m: BoardModel}) {
  const s = m.shabbat;
  return (
    <div style={{flex: 1, display: 'grid', gridTemplateColumns: '460px minmax(0, 1fr) 460px', gap: '30px'}}>
      <Frame t={t} r={t.panelR}>
        <Inner t={t} r={t.panelR} style={{padding: '22px 30px', gap: '4px'}}>
          <H2 t={t} size={36}>זמני השבת</H2>
          <Rows t={t} rows={[{l: 'הדלקת נרות', v: s.candles, hi: true}, {l: 'צאת השבת', v: s.havdalah, hi: true}, {l: 'רבנו תם', v: s.rt}].filter(r => r.v)} size={36} line={false} hiPad />
          {s.note && <div style={{marginTop: 'auto', fontSize: '28px', padding: '12px', borderRadius: '12px', background: t.hiBg, textAlign: 'center'}}>{s.note}</div>}
        </Inner>
      </Frame>
      <ShabbatCenter t={t} title={s.titles} name={s.name} lines={[s.torah, s.maftir, s.haftara]} />
      <Frame t={t} r={t.panelR}>
        <Inner t={t} r={t.panelR} style={{padding: '22px 30px', gap: '14px', textAlign: 'center'}}>
          {s.side ? <>
            <H2 t={t} size={36} mb="6px">{s.side.title}</H2>
            <div style={{fontSize: '38px', lineHeight: 1.35, fontWeight: 700}}>{s.side.main}</div>
            <div style={{fontSize: '28px', color: t.muted, lineHeight: 1.35}}>{s.side.sub}</div>
          </> : <>
            <H2 t={t} size={36} mb="6px">תפילות השבת</H2>
            <div style={{textAlign: 'start'}}><Rows t={t} rows={s.prayers} size={32} pad="6px 0" /></div>
          </>}
        </Inner>
      </Frame>
    </div>
  );
}

function ItemList({t, title, rows}: {t: Theme; title: string; rows: Row[]}) {
  return (
    <Frame t={t} r={t.panelR} style={{flex: 1}}>
      <Inner t={t} r={t.panelR} style={{padding: '26px 70px', gap: '16px'}}>
        <H2 t={t} size={48} pad="6px 44px">{title}</H2>
        {rows.map((r, i) => (
          <div key={i} style={{display: 'flex', flexDirection: 'column', gap: '4px', padding: '16px 26px', borderRadius: '16px', background: t.hiBg, borderInlineStart: r.hi ? `10px solid ${t.accent}` : 'none'}}>
            <span style={{fontSize: '46px', fontWeight: 700}}>{r.l}</span>
            {r.v && <span style={{fontSize: '30px', color: t.muted}}>{r.v}</span>}
          </div>
        ))}
      </Inner>
    </Frame>
  );
}

function Messages({t, m}: {t: Theme; m: BoardModel}) {
  return (
    <Frame t={t} r={t.panelR} style={{flex: 1}}>
      <Inner t={t} r={t.panelR} style={{padding: '26px 70px', gap: '22px'}}>
        <H2 t={t} size={48} pad="6px 44px" mb="6px">הודעות הקהילה</H2>
        {m.messages.slice(0, 5).map((x, i) => (
          <div key={i} style={{display: 'flex', gap: '26px', alignItems: 'center', padding: '18px 26px', borderRadius: '16px', background: t.hiBg}}>
            <span style={{flex: 'none', width: '18px', height: '18px', borderRadius: '50%', background: t.accent}} />
            <span style={{fontSize: '44px', lineHeight: 1.3}}>{x}</span>
          </div>
        ))}
      </Inner>
    </Frame>
  );
}

function Learning({t, m}: {t: Theme; m: BoardModel}) {
  return (
    <Frame t={t} r={t.panelR} style={{flex: 1}}>
      <Inner t={t} r={t.panelR} style={{padding: '26px 70px', gap: '10px'}}>
        <H2 t={t} size={46} pad="6px 44px">הלימוד היומי</H2>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '80px', rowGap: '6px'}}>
          {m.learning.map((r, i) => (
            <div key={i} style={{display: 'flex', flexDirection: 'column', padding: '10px 0', borderBottom: `1px solid ${t.rowLine}`}}>
              <span style={{fontSize: '28px', color: t.muted}}>{r.l}</span>
              <span style={{fontSize: '42px', fontWeight: 700}}>{r.v}</span>
            </div>
          ))}
        </div>
      </Inner>
    </Frame>
  );
}

function Omer({t, m}: {t: Theme; m: BoardModel}) {
  const o = m.omer!;
  return (
    <Frame t={t} r={t.panelR} style={{flex: 1}}>
      <div style={{flex: 1, borderRadius: t.panelR, background: t.centerBg, color: t.centerFg, display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '60px', padding: '40px 70px', alignItems: 'center'}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: '20px'}}>
          <div style={{fontSize: '32px', color: t.centerMuted}}>{o.label}</div>
          <div style={{display: 'flex', alignItems: 'baseline', gap: '24px'}}>
            <span style={{fontFamily: t.num, fontWeight: 800, fontSize: '220px', lineHeight: 0.9}}>{o.day}</span>
            <span style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '64px'}}>{o.word}</span>
          </div>
          <div style={{fontSize: '50px', lineHeight: 1.35}}>{o.text}</div>
          <div style={{fontSize: '36px', color: t.centerMuted}}>{o.sefira}</div>
        </div>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '12px'}}>
          {Array.from({length: 49}, (_, i) => (
            <div key={i} style={{aspectRatio: '1', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', fontWeight: 700,
              background: i < o.day ? t.sep : 'rgba(127,127,127,0.12)', color: i < o.day ? '#FFFFFF' : t.centerMuted}}>{i + 1}</div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

function Menorah({t, lit}: {t: Theme; lit: number}) {
  // Candles are placed right to left; the first night's candle is the rightmost. Shamash in the middle.
  const xs = [70, 140, 210, 280, 414, 484, 554, 624];
  const litXs = xs.slice(8 - Math.min(8, Math.max(0, lit)));
  const flame = (cx: number, top: number) => <path key={`f${cx}`} d={`M${cx} ${top} C${cx + 10} ${top + 14} ${cx + 10} ${top + 24} ${cx} ${top + 30} C${cx - 10} ${top + 24} ${cx - 10} ${top + 14} ${cx} ${top} Z`} fill="#F2A93B" />;
  return (
    <svg width="720" height="250" viewBox="0 0 720 250" aria-hidden="true">
      <g fill={t.sep}>
        <rect x="60" y="120" width="600" height="14" rx="7" /><rect x="352" y="134" width="16" height="80" rx="4" /><rect x="290" y="214" width="140" height="18" rx="9" />
        {xs.map(x => <rect key={x} x={x} y="70" width="26" height="50" rx="4" />)}
        <rect x="347" y="40" width="26" height="80" rx="4" />
      </g>
      {lit > 0 && flame(360, 6)}
      {litXs.map(x => flame(x + 13, 36))}
    </svg>
  );
}

function Chanukah({t, m}: {t: Theme; m: BoardModel}) {
  const c = m.chanukah!;
  return (
    <Frame t={t} r={t.archR} style={{flex: 1}}>
      <Inner t={t} r={t.archR} bg={t.centerBg} style={{color: t.centerFg, alignItems: 'center', justifyContent: 'center', gap: '18px', padding: '60px 60px 34px 60px', textAlign: 'center'}}>
        <Menorah t={t} lit={c.lit} />
        <div style={{fontFamily: t.title, fontWeight: t.tW, fontSize: '76px', lineHeight: 1.1}}>{c.title}</div>
        {c.note && <div style={{fontSize: '40px', lineHeight: 1.4}}>{c.note}</div>}
        {c.sub && <div style={{fontSize: '32px', color: t.centerMuted}}>{c.sub}</div>}
      </Inner>
    </Frame>
  );
}

function Memorial({t, m}: {t: Theme; m: BoardModel}) {
  const list = m.classic.memorial;
  const candle = <svg width="44" height="80" viewBox="0 0 44 80" aria-hidden="true"><path d="M22 4 C30 16 30 24 22 30 C14 24 14 16 22 4 Z" fill="#E8A33A" /><rect x="12" y="32" width="20" height="44" rx="3" fill={t.accent} /></svg>;
  return (
    <Frame t={t} r={t.panelR} style={{flex: 1}}>
      <Inner t={t} r={t.panelR} style={{padding: '22px 60px', alignItems: 'center', gap: '18px'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: '26px'}}>{candle}<H2 t={t} size={52} pad="6px 44px" mb="0">לעילוי נשמת · אזכרות השבוע</H2>{candle}</div>
        <div style={{flex: 1, width: '100%', display: 'grid', gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, list.length))}, minmax(0, 1fr))`, gap: '22px', alignContent: 'center'}}>
          {list.slice(0, 9).map((n, i) => (
            <div key={i} style={{display: 'flex', padding: '4px', borderRadius: '14px', background: t.frame}}>
              <div style={{flex: 1, borderRadius: '10px', background: n.today ? t.hiBg : t.panel, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', textAlign: 'center', padding: '18px'}}>
                <span style={{fontSize: '38px', fontWeight: 700}}>{n.name}</span>
                <span style={{fontSize: '28px', color: t.muted}}>{n.today ? `היום, ${n.dateText}` : n.dateText}</span>
              </div>
            </div>
          ))}
        </div>
        <div style={{fontSize: '30px', color: t.muted}}>ת.נ.צ.ב.ה</div>
      </Inner>
    </Frame>
  );
}

// ------------------------------------------------------------------ Shabbat / Yom Tov (frozen)

export function HolyScreen({t, h, shulName, m, clock}: {t: Theme; h: HolyInfo; shulName: string; m: BoardModel; clock: string | null}) {
  const r = h.reading;
  return (
    <Stage t={t}>
      <Header t={t} m={{...m, dayLabel: h.dayLabel, dateText: h.datesText}} shulName={shulName} showClock={false}
        right={clock ? <span style={{fontFamily: t.num, fontWeight: 800, fontSize: '64px', lineHeight: 1.15, color: t.accent}}>{clock}</span>
          : <span style={{fontFamily: t.title, fontWeight: t.tW, fontSize: h.greeting.length > 14 ? '34px' : '44px', lineHeight: 1.3, color: t.accent, whiteSpace: 'nowrap'}}>{h.greeting}</span>} />
      <div style={{flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '460px minmax(0, 1fr) 460px', gap: '30px'}}>
        <Frame t={t} r={t.panelR}>
          <Inner t={t} r={t.panelR} style={{padding: '22px 30px', gap: '4px'}}>
            <H2 t={t} size={36}>{h.window.kind === 'shabbat' ? 'זמני השבת' : 'זמני החג'}</H2>
            <Rows t={t} rows={h.rows} size={36} line={false} hiPad />
            {h.notes.length > 0 && (
              <div style={{marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px'}}>
                <div style={{fontSize: '26px', color: t.muted, textAlign: 'center'}}>בתפילה</div>
                {h.notes.map((n, i) => <div key={i} style={{fontSize: h.notes.join('').length > 90 ? '24px' : '28px', lineHeight: 1.3, padding: '10px 12px', borderRadius: '12px', background: t.hiBg, textAlign: 'center'}}>{n}</div>)}
              </div>
            )}
          </Inner>
        </Frame>
        <ShabbatCenter t={t} title={h.title} name={r ? r.name : h.title} lines={r ? [r.torah, r.maftir, r.haftara] : []} big={(r?.name.length ?? 0) > 9 ? 84 : 104} />
        <Frame t={t} r={t.panelR}>
          <Inner t={t} r={t.panelR} style={{padding: '22px 30px', gap: '4px'}}>
            <H2 t={t} size={36}>זמני התפילות</H2>
            <Rows t={t} rows={h.prayers} size={h.prayers.length > 6 ? 28 : 34} pad="6px 0" />
          </Inner>
        </Frame>
      </div>
      <div style={{textAlign: 'center', fontSize: '26px', color: t.bgMuted}}>{h.caption}</div>
    </Stage>
  );
}

// ------------------------------------------------------------------ stage

export function Stage({t, children, pad, gap = '20px'}: {t: Theme; children: ComponentChildren; pad?: string; gap?: string}) {
  return (
    <div dir="rtl" style={{position: 'relative', width: '1920px', height: '1080px', overflow: 'hidden', background: t.bg, color: t.text, fontFamily: t.body}}>
      <Ornament t={t} />
      <div style={{position: 'absolute', inset: 0, boxSizing: 'border-box', padding: pad ?? t.pad, display: 'flex', flexDirection: 'column', gap}}>{children}</div>
    </div>
  );
}

export function WeekdayScreen({t, m, screen, shulName, layout = 'modern'}: {t: Theme; m: BoardModel; screen: ScreenId; shulName: string; layout?: 'classic' | 'modern'}) {
  if (screen === 'main' && layout === 'classic') return <ClassicPage t={t} m={m} shulName={shulName} />;
  const body = {
    main: () => <Main t={t} m={m} />,
    zmanim: () => <Zmanim t={t} m={m} />,
    prayers: () => <Prayers t={t} m={m} />,
    shabbat: () => <Shabbat t={t} m={m} />,
    today: () => <ItemList t={t} title="בתפילה היום" rows={m.todayItems} />,
    messages: () => <Messages t={t} m={m} />,
    learning: () => <Learning t={t} m={m} />,
    omer: () => (m.omer ? <Omer t={t} m={m} /> : <Main t={t} m={m} />),
    chanukah: () => (m.chanukah ? <Chanukah t={t} m={m} /> : <Main t={t} m={m} />),
    memorial: () => <Memorial t={t} m={m} />,
  }[screen];
  return (
    <Stage t={t}>
      <Header t={t} m={m} shulName={shulName} showClock={screen !== 'main'} />
      <div style={{flex: 1, minHeight: 0, display: 'flex'}}>{body()}</div>
      <Ribbon t={t} items={m.ribbon} />
    </Stage>
  );
}

export function NeutralScreen({text, sub}: {text: string; sub: string}) {
  return (
    <div dir="rtl" style={{width: '1920px', height: '1080px', background: '#FFFBF1', color: '#13295E', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '30px', fontFamily: "'Frank Ruhl Libre', serif"}}>
      <div style={{fontSize: '80px', fontFamily: "'Suez One', serif"}}>{text}</div>
      <div style={{fontSize: '40px', color: '#5B6A86'}}>{sub}</div>
    </div>
  );
}
