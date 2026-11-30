// Theme ornament layers, ported 1:1 from docs/design/reference/Board.dc.html.
import type {Theme} from './themes';

const abs = {position: 'absolute', inset: 0} as const;

export function Ornament({t}: {t: Theme}) {
  switch (t.ornament) {
    case 'woodframe':
      return (
        <div style={{position: 'absolute', inset: '22px', padding: '6px', borderRadius: '10px', background: t.frame}}>
          <div style={{width: '100%', height: '100%', borderRadius: '6px', background: 'radial-gradient(ellipse at 50% 35%, #FFFAEE 0%, #F7ECD3 60%, #EEDDB8 100%)'}} />
        </div>
      );
    case 'curtains':
      return (
        <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true" style={abs}>
          <defs>
            <linearGradient id="bdVelvet" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stop-color={t.c1} /><stop offset="0.18" stop-color={t.c2} /><stop offset="0.36" stop-color={t.c1} />
              <stop offset="0.55" stop-color={t.c2} /><stop offset="0.75" stop-color={t.c1} /><stop offset="1" stop-color={t.c2} />
            </linearGradient>
          </defs>
          <path d="M0 0 H330 C300 260 250 520 150 760 C120 830 96 900 90 1080 H0 Z" fill="url(#bdVelvet)" />
          <path d="M1920 0 H1590 C1620 260 1670 520 1770 760 C1800 830 1824 900 1830 1080 H1920 Z" fill="url(#bdVelvet)" />
          <path d="M0 0 H1920 V70 C1840 150 1700 150 1620 80 C1540 150 1400 150 1320 80 C1240 150 1100 150 1020 80 C960 130 960 130 900 80 C820 150 680 150 600 80 C520 150 380 150 300 80 C220 150 80 150 0 70 Z" fill="url(#bdVelvet)" />
          <path d="M0 70 C80 150 220 150 300 80 C380 150 520 150 600 80 C680 150 820 150 900 80 C960 130 960 130 1020 80 C1100 150 1240 150 1320 80 C1400 150 1540 150 1620 80 C1700 150 1840 150 1920 70" fill="none" stroke={t.trim} stroke-width="10" />
          <path d="M148 760 C190 740 230 740 262 770" fill="none" stroke={t.trim} stroke-width="12" stroke-linecap="round" />
          <path d="M1772 760 C1730 740 1690 740 1658 770" fill="none" stroke={t.trim} stroke-width="12" stroke-linecap="round" />
        </svg>
      );
    case 'valance':
      return (
        <svg width="1920" height="170" viewBox="0 0 1920 170" aria-hidden="true" style={{position: 'absolute', left: 0, top: 0}}>
          <defs>
            <linearGradient id="bdSilver" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stop-color="#C9CFD8" /><stop offset="0.25" stop-color="#FFFFFF" /><stop offset="0.5" stop-color="#C9CFD8" /><stop offset="0.75" stop-color="#FFFFFF" /><stop offset="1" stop-color="#C9CFD8" />
            </linearGradient>
          </defs>
          <path d="M0 0 H1920 V60 C1840 140 1700 140 1620 70 C1540 140 1400 140 1320 70 C1240 140 1100 140 1020 70 C960 120 960 120 900 70 C820 140 680 140 600 70 C520 140 380 140 300 70 C220 140 80 140 0 60 Z" fill="url(#bdSilver)" />
          <path d="M0 60 C80 140 220 140 300 70 C380 140 520 140 600 70 C680 140 820 140 900 70 C960 120 960 120 1020 70 C1100 140 1240 140 1320 70 C1400 140 1540 140 1620 70 C1700 140 1840 140 1920 60" fill="none" stroke="#8B95A3" stroke-width="5" />
        </svg>
      );
    case 'skyline':
      return (
        <svg width="1920" height="160" viewBox="0 0 1920 160" aria-hidden="true" style={{position: 'absolute', left: 0, bottom: '60px'}}>
          <path fill="#C9A35A" opacity="0.45" d="M0 160 V110 H60 V90 H80 V110 H140 V80 H150 V70 H160 V80 H170 V110 H260 V96 H272 V110 H330 V88 H346 V110 H420 V60 H430 V20 H436 V0 H442 V20 H448 V60 H458 V110 H540 V100 C560 80 600 80 620 100 V110 H700 V92 H716 V110 H780 V78 H800 V110 H880 V80 C900 30 980 30 1000 80 V110 H1090 V88 H1104 V110 H1180 V100 C1196 86 1224 86 1240 100 V110 H1320 V56 H1330 V44 H1342 V56 H1352 V110 H1440 V92 H1456 V110 H1520 V84 H1540 V110 H1620 V100 C1640 82 1680 82 1700 100 V110 H1780 V90 H1796 V110 H1860 V96 H1872 V110 H1920 V160 Z" />
        </svg>
      );
    case 'columns':
      return (
        <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true" style={abs}>
          <defs>
            <linearGradient id="bdCol" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stop-color="#C9A55E" /><stop offset="0.3" stop-color="#FBF3DC" /><stop offset="0.6" stop-color="#E7D3A0" /><stop offset="1" stop-color="#B38A3E" />
            </linearGradient>
          </defs>
          {[0, 1722].map(dx => (
            <g key={dx} transform={`translate(${dx} 0)`}>
              <rect x="34" y="40" width="130" height="40" rx="6" fill="url(#bdCol)" />
              <rect x="22" y="80" width="154" height="22" rx="4" fill="url(#bdCol)" />
              <rect x="48" y="102" width="102" height="890" fill="url(#bdCol)" />
              <path d="M66 110 V985 M84 110 V985 M102 110 V985 M120 110 V985 M138 110 V985" stroke="#B38A3E" stroke-width="2" opacity="0.6" />
              <rect x="28" y="992" width="142" height="26" rx="4" fill="url(#bdCol)" />
              <rect x="18" y="1018" width="162" height="40" rx="6" fill="url(#bdCol)" />
            </g>
          ))}
        </svg>
      );
    case 'tallit': {
      const band = (pos: 'top' | 'bottom') => (
        <div style={{position: 'absolute', left: 0, right: 0, [pos]: 0, height: '46px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '6px', background: '#FFFFFF'}}>
          <div style={{height: '6px', background: '#1D5FA8'}} /><div style={{height: '12px', background: '#1D5FA8'}} /><div style={{height: '6px', background: '#1D5FA8'}} />
        </div>
      );
      return <>{band('top')}{band('bottom')}</>;
    }
    case 'olive': {
      const leaves = (pts: [number, number, number][]) => pts.map(([x, y, r]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="34" ry="12" transform={`rotate(${r} ${x} ${y})`} />);
      return (
        <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true" style={abs}>
          <g fill="#7C8A45" opacity="0.55">
            <path d="M1920 0 C1800 40 1700 120 1640 230" fill="none" stroke="#6B7A3A" stroke-width="6" />
            {leaves([[1840, 40, -20], [1790, 70, 30], [1745, 100, -35], [1705, 140, 40], [1672, 180, -50]])}
            <path d="M0 1080 C120 1040 220 960 280 850" fill="none" stroke="#6B7A3A" stroke-width="6" />
            {leaves([[80, 1040, -20], [130, 1010, 30], [175, 980, -35], [215, 940, 40], [248, 900, -50]])}
          </g>
          <g fill="#4F5D2F" opacity="0.6"><circle cx="1760" cy="120" r="9" /><circle cx="1690" cy="200" r="9" /><circle cx="160" cy="960" r="9" /><circle cx="230" cy="880" r="9" /></g>
        </svg>
      );
    }
    case 'bigarch':
      return (
        <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true" style={abs}>
          <path d="M360 1080 V520 C360 250 640 60 960 60 C1280 60 1560 250 1560 520 V1080" fill="none" stroke="#C99A3E" stroke-width="5" opacity="0.5" />
          <path d="M390 1080 V524 C390 275 655 92 960 92 C1265 92 1530 275 1530 524 V1080" fill="none" stroke="#C99A3E" stroke-width="2" opacity="0.4" />
          <rect x="0" y="0" width="1920" height="12" fill="#1E2747" />
          <rect x="0" y="12" width="1920" height="4" fill="#C99A3E" />
        </svg>
      );
    default:
      return null;
  }
}
