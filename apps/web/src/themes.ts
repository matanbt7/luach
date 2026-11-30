// Theme tokens: a straight port of docs/design/reference/Board.dc.html (the approved design).
// Keep both in sync (see .claude/skills/shul-theme-designer).
export type Ornament = 'curtains' | 'valance' | 'skyline' | 'woodframe' | 'columns' | 'tallit' | 'olive' | 'bigarch' | 'none';
export type ThemeId = 'heichal' | 'yerushalayim' | 'etz' | 'shayish' | 'malchut' | 'techelet' | 'kesef' | 'zahav' | 'zayit' | 'moderni';

export interface Theme {
  label: string; bg: string; ornament: Ornament; frame: string; frameW: string; panel: string; panelR: string;
  sideR: string; sideTop: string; archR: string; text: string; muted: string; bgMuted: string; nameColor: string;
  accent: string; hBg: string; hFg: string; hBorder: string; hR: string; rowLine: string; hiBg: string;
  centerBg: string; centerFg: string; centerMuted: string; msgBg: string; msgFg: string; msgTitle: string;
  ribbonBg: string; ribbonFg: string; sep: string; title: string; tW: string; body: string; num: string;
  pad: string; shadow: string; c1: string; c2: string; trim: string;
}

const GOLD = 'linear-gradient(135deg, #8E6520, #F8E7A6 30%, #C99A3E 55%, #F8E7A6 80%, #8E6520)';
const SILVER = 'linear-gradient(135deg, #6E7682, #F4F6F8 30%, #AEB6C0 55%, #F4F6F8 80%, #6E7682)';
const BRONZE = 'linear-gradient(135deg, #7A5A2A, #E9CF95 35%, #A9813F 60%, #E9CF95 85%, #7A5A2A)';
const OLIVEG = 'linear-gradient(135deg, #5E6B32, #D9D29A 35%, #8C8A4A 60%, #D9D29A 85%, #5E6B32)';

const base = {
  frame: GOLD, frameW: '5px', panel: '#FFFBF1', panelR: '22px', shadow: 'none', sideTop: '22px',
  title: "'Suez One', serif", tW: '400', body: "'Frank Ruhl Libre', serif", num: "'Heebo', sans-serif",
  text: '#1B2A4A', muted: '#5B6A86', bgMuted: '#5B6A86', nameColor: '#13295E', accent: '#13295E',
  hBg: '#13295E', hFg: '#F8E7A6', hBorder: '#D2A548', hR: '999px', rowLine: '#E3CF9F', hiBg: '#F6E3A9',
  centerBg: 'radial-gradient(ellipse at 50% 0%, #FFFFFF 0%, #FFF7E4 55%, #F6E9C8 100%)', centerFg: '#1B2A4A', centerMuted: '#5B6A86',
  msgBg: '#13295E', msgFg: '#FFF7E4', msgTitle: '#F8E7A6', ribbonBg: '#13295E', ribbonFg: '#FFF7E4', sep: '#D2A548',
  ornament: 'none' as Ornament, c1: '#12285E', c2: '#2B4FA3', trim: '#D2A548', pad: '36px 70px 24px 70px',
};

const THEMES: Record<ThemeId, Partial<Theme> & {label: string; bg: string}> = {
  heichal: {label: 'היכל', ornament: 'curtains', pad: '150px 250px 24px 250px',
    bg: 'radial-gradient(ellipse 900px 520px at 50% 38%, #FFFFFF 0%, rgba(255,255,255,0) 70%), linear-gradient(180deg, #BFD8EF 0%, #DCEBF7 38%, #F4F1E6 78%, #EADFC4 100%)'},
  yerushalayim: {label: 'ירושלים', ornament: 'skyline', frame: BRONZE, panel: 'rgba(255,251,240,0.94)', sideR: '260px 260px 18px 18px', sideTop: '64px', archR: '300px 300px 18px 18px', panelR: '18px',
    text: '#2E2416', muted: '#6F5B3E', bgMuted: '#6F5B3E', nameColor: '#1F2E55', accent: '#1F2E55', hBg: 'transparent', hFg: '#1F2E55', hBorder: 'transparent', hR: '0', rowLine: '#E2D2AE', hiBg: '#F2DFAE',
    centerBg: 'radial-gradient(ellipse at 50% 10%, #FFFFFF 0%, rgba(255,251,240,0.96) 60%)', centerFg: '#2E2416', centerMuted: '#6F5B3E', msgBg: '#1F2E55', msgFg: '#FFF4DC', msgTitle: '#E6C98A', ribbonBg: '#1F2E55', ribbonFg: '#FFF4DC', sep: '#C9A35A', pad: '30px 70px 24px 70px',
    bg: 'radial-gradient(ellipse 1100px 600px at 50% 30%, rgba(255,252,243,0.95) 0%, rgba(255,252,243,0) 75%), repeating-linear-gradient(0deg, rgba(160,130,80,0.10) 0px, rgba(160,130,80,0.10) 2px, transparent 2px, transparent 90px), repeating-linear-gradient(90deg, rgba(160,130,80,0.07) 0px, rgba(160,130,80,0.07) 2px, transparent 2px, transparent 180px), #EFE3C8'},
  etz: {label: 'עץ וקלף', ornament: 'woodframe', panel: '#FFFCF4', panelR: '12px', archR: '170px 170px 12px 12px', text: '#3A2414', muted: '#7A5A3C', bgMuted: '#7A5A3C', nameColor: '#6E1F2A', accent: '#6E1F2A',
    hBg: '#6E1F2A', hFg: '#FFF4DC', hBorder: '#C99A3E', hR: '10px', rowLine: '#EADBB8', hiBg: '#F6E3B0', centerBg: 'radial-gradient(ellipse at 50% 0%, #FFFFFF, #FFF7E2)', centerFg: '#3A2414', centerMuted: '#7A5A3C',
    msgBg: '#6E1F2A', msgFg: '#FFF4DC', msgTitle: '#F3D48C', ribbonBg: '#FBF1DA', ribbonFg: '#6E1F2A', sep: '#B8892E', pad: '56px 70px 52px 70px',
    bg: 'repeating-linear-gradient(92deg, rgba(0,0,0,0.10) 0px, rgba(0,0,0,0.10) 3px, transparent 3px, transparent 17px), repeating-linear-gradient(88deg, rgba(255,220,170,0.08) 0px, rgba(255,220,170,0.08) 2px, transparent 2px, transparent 29px), linear-gradient(180deg, #7A4826, #5A331B)'},
  shayish: {label: 'שיש ועמודים', ornament: 'columns', panel: '#FFFDF8', text: '#3B1F1F', muted: '#7A6464', bgMuted: '#7A6464', nameColor: '#6B1E2A', accent: '#6B1E2A',
    hBg: '#F7EBD2', hFg: '#6B1E2A', hBorder: '#C99A3E', hR: '8px', rowLine: '#EBDDC4', hiBg: '#F3E1B6', centerBg: 'linear-gradient(180deg, #7A2331, #5E1824)', centerFg: '#FFF4E0', centerMuted: '#E9C98C',
    msgBg: '#FFF4E0', msgFg: '#3B1F1F', msgTitle: '#6B1E2A', ribbonBg: '#6B1E2A', ribbonFg: '#FFF4E0', pad: '36px 210px 24px 210px', archR: '260px 260px 22px 22px',
    bg: 'repeating-linear-gradient(115deg, rgba(150,150,160,0.08) 0px, rgba(150,150,160,0.08) 2px, transparent 2px, transparent 160px), repeating-linear-gradient(35deg, rgba(150,150,160,0.06) 0px, rgba(150,150,160,0.06) 1px, transparent 1px, transparent 230px), radial-gradient(ellipse at 50% 30%, #FFFFFF, #EAE6DD 75%)'},
  malchut: {label: 'מלכותי בורדו', panel: '#FFF8EA', text: '#3A1218', muted: '#7A4D52', bgMuted: '#E2C48A', nameColor: '#F8E7C0', accent: '#7A1C2B', title: "'David Libre', serif", tW: '700',
    hBg: '#7A1C2B', hFg: '#F8E7A6', hBorder: '#D2A548', rowLine: '#EBD7B3', hiBg: '#F6E3A9', centerBg: 'radial-gradient(ellipse at 50% 0%, #FFFFFF, #FFF3DA)', centerFg: '#3A1218', centerMuted: '#7A4D52',
    msgBg: '#7A1C2B', msgFg: '#FFF4DC', msgTitle: '#F8E7A6', ribbonBg: '#2A060C', ribbonFg: '#F8E7C0', archR: '300px 300px 22px 22px', pad: '36px 60px 24px 60px',
    bg: 'radial-gradient(ellipse at 50% 35%, #7A1C2B, #4A0E18 70%, #34080F)'},
  techelet: {label: 'תכלת ולבן', ornament: 'tallit', frame: '#2C6CB0', frameW: '3px', panel: '#FFFFFF', panelR: '18px', title: "'Frank Ruhl Libre', serif", tW: '900', body: "'Assistant', sans-serif", num: "'Assistant', sans-serif",
    text: '#0E2A47', muted: '#4E6680', bgMuted: '#4E6680', nameColor: '#1D5FA8', accent: '#1D5FA8', hBg: '#1D5FA8', hFg: '#FFFFFF', hBorder: '#1D5FA8', hR: '12px', rowLine: '#DCE7F3', hiBg: '#E3EEF9',
    centerBg: 'linear-gradient(180deg, #EAF2FB, #FFFFFF)', centerFg: '#0E2A47', centerMuted: '#4E6680', msgBg: '#1D5FA8', msgFg: '#FFFFFF', msgTitle: '#FFFFFF', ribbonBg: '#1D5FA8', ribbonFg: '#FFFFFF', sep: '#5B97D6', archR: '18px', pad: '66px 70px 64px 70px',
    bg: 'radial-gradient(ellipse at 50% 30%, #FFFFFF, #F2F6FB 80%)'},
  kesef: {label: 'כסף ומלכות', ornament: 'valance', frame: SILVER, panel: '#F8F9FB', text: '#13244A', muted: '#56627A', bgMuted: '#C9D6F0', nameColor: '#FFFFFF', accent: '#1C3672',
    hBg: '#DDE2EA', hFg: '#13244A', hBorder: '#AEB6C0', rowLine: '#DFE3EA', hiBg: '#E3E8F1', centerBg: 'linear-gradient(180deg, #FFFFFF, #EEF1F6)', centerFg: '#13244A', centerMuted: '#56627A',
    msgBg: '#1C3672', msgFg: '#FFFFFF', msgTitle: '#DDE2EA', ribbonBg: '#0F2250', ribbonFg: '#FFFFFF', sep: '#AEB6C0', archR: '300px 300px 22px 22px', pad: '130px 70px 24px 70px',
    bg: 'radial-gradient(circle at 30px 30px, rgba(255,255,255,0.08) 0 14px, transparent 15px) 0 0/90px 90px, radial-gradient(circle at 75px 75px, rgba(255,255,255,0.05) 0 8px, transparent 9px) 0 0/90px 90px, linear-gradient(180deg, #2A4F9A, #1C3672)'},
  zahav: {label: 'זהב ושמנת', ornament: 'bigarch', panel: '#FFFBF0', text: '#1E2747', muted: '#5C6582', bgMuted: '#5C6582', nameColor: '#1E2747', accent: '#1E2747',
    hBg: '#1E2747', hFg: '#F3D48C', hBorder: '#C99A3E', hR: '120px 120px 10px 10px', rowLine: '#EADCB8', hiBg: '#F3E1B6', centerBg: 'linear-gradient(180deg, #1E2747, #2E3A66)', centerFg: '#FFF6E0', centerMuted: '#E8C77E',
    msgBg: '#FFF6E0', msgFg: '#1E2747', msgTitle: '#8E6520', ribbonBg: '#1E2747', ribbonFg: '#FFF6E0', sep: '#C99A3E', archR: '360px 360px 22px 22px', pad: '40px 70px 24px 70px',
    bg: 'radial-gradient(ellipse at 50% 30%, #FFFDF6, #F1E6CC 80%)'},
  zayit: {label: 'זית וארץ ישראל', ornament: 'olive', frame: OLIVEG, panel: '#FFFEF8', title: "'Frank Ruhl Libre', serif", tW: '900', text: '#2F3320', muted: '#6B6F52', bgMuted: '#6B6F52', nameColor: '#4F5D2F', accent: '#4F5D2F',
    hBg: '#4F5D2F', hFg: '#F4EFD8', hBorder: '#B9B26A', rowLine: '#E6E1C6', hiBg: '#ECE8CB', centerBg: 'radial-gradient(ellipse at 50% 0%, #FFFFFF, #F6F1DE)', centerFg: '#2F3320', centerMuted: '#6B6F52',
    msgBg: '#4F5D2F', msgFg: '#F4EFD8', msgTitle: '#F4EFD8', ribbonBg: '#4F5D2F', ribbonFg: '#F4EFD8', sep: '#A9A25A', archR: '300px 300px 22px 22px', pad: '40px 110px 24px 110px',
    bg: 'radial-gradient(ellipse at 50% 35%, #FFFDF5, #EFE8D2 80%)'},
  moderni: {label: 'מודרני נקי', frame: 'transparent', frameW: '0px', panel: '#FFFFFF', panelR: '26px', shadow: '0 10px 30px rgba(30,40,60,0.10)', title: "'Rubik', sans-serif", tW: '700', body: "'Rubik', sans-serif", num: "'Rubik', sans-serif",
    text: '#1E2633', muted: '#5D6675', bgMuted: '#5D6675', nameColor: '#1F3A5F', accent: '#1F3A5F', hBg: 'transparent', hFg: '#1F3A5F', hBorder: 'transparent', hR: '0', rowLine: '#ECEEF2', hiBg: '#FCEFD6',
    centerBg: '#1F3A5F', centerFg: '#FFFFFF', centerMuted: '#BFD0E6', msgBg: '#FFFFFF', msgFg: '#1E2633', msgTitle: '#1F3A5F', ribbonBg: '#1F3A5F', ribbonFg: '#FFFFFF', sep: '#E0B354', archR: '26px', pad: '40px 64px 28px 64px',
    bg: '#F7F5F0'},
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const THEME_LABEL: Record<ThemeId, string> = Object.fromEntries(THEME_IDS.map(id => [id, THEMES[id].label])) as Record<ThemeId, string>;

export function theme(id: ThemeId): Theme {
  const t = {...base, ...(THEMES[id] ?? THEMES.heichal)} as Theme;
  if (!t.sideR) t.sideR = t.panelR;
  if (!t.archR) t.archR = t.panelR;
  return t;
}
