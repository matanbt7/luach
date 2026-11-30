// Zmanim by luach / community method ("שיטה"). Port of lab/zmanim-profiles.mjs.
// Each profile returns the same keys so the board can switch method by config.
// Method definitions: knowledge/14-zmanim-methods-by-community.md (sources there).
//
//   gra            hebcal defaults: alot 16.1°, misheyakir 11.5°, tzeit 8.5°, MGA from 72 fixed minutes
//   orHachaim      Sefardi, per Rav Ovadia Yosef (לוח אור החיים): seasonal (zmaniyot) minutes
//   chazonShamayim degrees: alot 16.013° (≈16.1), MGA 19.75°, tzeit 4.9°, motzash 8.5°
//   baalHatanya    Chabad (Alter Rebbe): netz/shkia amiti 1.583°, alot 16.9°, tzeit 6°
//
// Elevation: hebcal throws on negative elevation (Beit She'an -120 m, Tiberias, Dead Sea).
// safeElevation() clamps to 0 (sea level), which is what other luach sites publish too.
import {Zmanim, GeoLocation, HDate} from '@hebcal/core';
import type {BoardConfig, Civil, ZmanKey, ZmanimProfileName} from './types';
import {hdOfCivil} from './time';

export const safeElevation = (e: unknown): number => (typeof e === 'number' && e > 0 ? e : 0);
const addMin = (d: Date, m: number): Date => new Date(d.getTime() + m * 60000);
const midpoint = (a: Date, b: Date): Date => new Date((a.getTime() + b.getTime()) / 2);

export type ProfileZmanim = Record<Exclude<ZmanKey, 'chatzotNight'> | 'motzash', Date>;

export interface ZmanimProfile {
  he: string;
  candleMins: number | null;
  motzashMins?: number;
  compute(z: Zmanim): ProfileZmanim;
}

type ProfileCfg = Pick<BoardConfig, 'cityName' | 'latitude' | 'longitude' | 'elevation' | 'tzid' | 'useElevation'>;

export function makeZmanim(cfg: ProfileCfg, civil: Civil | HDate): Zmanim {
  const gl = new GeoLocation(cfg.cityName ?? 'shul', cfg.latitude, cfg.longitude, safeElevation(cfg.elevation), cfg.tzid);
  const hd = civil instanceof HDate ? civil : hdOfCivil(civil);
  return new Zmanim(gl, hd, !!cfg.useElevation && safeElevation(cfg.elevation) > 0);
}

export const PROFILES: Record<ZmanimProfileName, ZmanimProfile> = {
  gra: {
    he: 'גר"א (ברירת מחדל hebcal)', candleMins: null,
    compute(z) {
      return {
        alot: z.alotHaShachar(), misheyakir: z.misheyakir(), sunrise: z.sunrise(),
        shmaMGA: z.sofZmanShmaMGA(), shmaGRA: z.sofZmanShma(), tfilaMGA: z.sofZmanTfillaMGA(), tfilaGRA: z.sofZmanTfilla(),
        chatzot: z.chatzot(), minchaGedola: z.minchaGedola(), minchaKetana: z.minchaKetana(), plag: z.plagHaMincha(),
        sunset: z.sunset(), tzeit: z.tzeit(8.5), tzeitRT: z.sunsetOffset(72, false), motzash: z.tzeit(8.5),
      };
    },
  },

  // לוח אור החיים / פסקי הגר"ע יוסף. Reproduced from karvenu.co.il + calendar.2net.co.il definitions:
  // zm minute = (sunset - sunrise) / 720
  // alot = sunrise - 72 zm; misheyakir = sunrise - 66 zm; MGA day = alot .. sunset + 72 zm
  // tzeit = sunset + 13.5 zm; RT = sunset + 72 zm; mincha gedola = chatzot + max(30 min, 30 zm)
  // plag = tzeit - 1.25 GRA hours; motzash = sunset + 30 fixed; candles 20 fixed
  orHachaim: {
    he: 'אור החיים (מרן הגר"ע יוסף)', candleMins: 20, motzashMins: 30,
    compute(z) {
      const sr = z.sunrise(), ss = z.sunset();
      const zm = (ss.getTime() - sr.getTime()) / 720 / 60000; // minutes per zmanit minute
      const hourGRA = zm * 60;
      const alot = addMin(sr, -72 * zm), rt = addMin(ss, 72 * zm);
      const hourMGA = (rt.getTime() - alot.getTime()) / 12 / 60000;
      const chatzot = midpoint(sr, ss);
      const tzeit = addMin(ss, 13.5 * zm);
      return {
        alot, misheyakir: addMin(sr, -66 * zm), sunrise: sr,
        shmaMGA: addMin(alot, 3 * hourMGA), shmaGRA: addMin(sr, 3 * hourGRA),
        tfilaMGA: addMin(alot, 4 * hourMGA), tfilaGRA: addMin(sr, 4 * hourGRA),
        chatzot, minchaGedola: addMin(chatzot, Math.max(30, 30 * zm)), minchaKetana: addMin(sr, 9.5 * hourGRA),
        plag: addMin(tzeit, -1.25 * hourGRA), sunset: ss, tzeit, tzeitRT: rt, motzash: addMin(ss, 30),
      };
    },
  },

  // חזון שמים (calendar.2net.co.il definitions)
  chazonShamayim: {
    he: 'חזון שמים', candleMins: 30,
    compute(z) {
      const sr = z.sunrise(), ss = z.sunset();
      const a = z.timeAtAngle(19.75, true), b = z.timeAtAngle(19.75, false);
      const hMGA = (b.getTime() - a.getTime()) / 12 / 60000, hGRA = (ss.getTime() - sr.getTime()) / 12 / 60000;
      const chatzot = midpoint(sr, ss);
      return {
        alot: z.timeAtAngle(16.013, true), misheyakir: z.misheyakir(), sunrise: sr,
        shmaMGA: addMin(a, 3 * hMGA), shmaGRA: addMin(sr, 3 * hGRA), tfilaMGA: addMin(a, 4 * hMGA), tfilaGRA: addMin(sr, 4 * hGRA),
        chatzot, minchaGedola: addMin(chatzot, 30), minchaKetana: addMin(sr, 9.5 * hGRA), plag: addMin(sr, 10.75 * hGRA),
        sunset: ss, tzeit: z.tzeit(4.9), tzeitRT: addMin(ss, 72), motzash: z.tzeit(8.5),
      };
    },
  },

  // חב"ד / בעל התניא, as chabad.org (aid 3209349) + KosherJava define it:
  // day = netz amiti .. shkia amitis (1.583°); alot 16.9°; misheyakir 10.2°; tzeit 6°;
  // motzaei Shabbat/Yom Tov 8.5°; mincha gedola not before chatzot + 30 min; candles 18 min.
  // Chabad does not use MGA hours: shmaMGA/tfilaMGA are set to the Baal HaTanya times.
  baalHatanya: {
    he: 'בעל התניא (חב"ד)', candleMins: 18,
    compute(z) {
      const shma = z.sofZmanShmaBaalHatanya(), tfila = z.sofZmanTfilaBaalHatanya();
      const mg = z.minchaGedolaBaalHatanya(), chatzot = z.chatzot();
      return {
        alot: z.alosBaalHatanya(), misheyakir: z.misheyakirMachmir(), sunrise: z.sunrise(),
        shmaMGA: shma, shmaGRA: shma, tfilaMGA: tfila, tfilaGRA: tfila,
        chatzot, minchaGedola: new Date(Math.max(mg.getTime(), addMin(chatzot, 30).getTime())), minchaKetana: z.minchaKetanaBaalHatanya(),
        plag: z.plagHaminchaBaalHatanya(), sunset: z.sunset(), tzeit: z.tzaisBaalHatanya(), tzeitRT: z.sunsetOffset(72, false),
        motzash: z.tzeit(8.5),
      };
    },
  },
};

export const LABELS_HE: Record<keyof ProfileZmanim, string> = {
  alot: 'עלות השחר', misheyakir: 'טלית ותפילין', sunrise: 'הנץ החמה', shmaMGA: 'סוף ק"ש מג"א', shmaGRA: 'סוף ק"ש גר"א',
  tfilaMGA: 'סוף תפילה מג"א', tfilaGRA: 'סוף תפילה גר"א', chatzot: 'חצות', minchaGedola: 'מנחה גדולה', minchaKetana: 'מנחה קטנה',
  plag: 'פלג המנחה', sunset: 'שקיעה', tzeit: 'צאת הכוכבים', tzeitRT: 'ר"ת', motzash: 'מוצאי שבת',
};

export function zmanimByProfile(cfg: ProfileCfg, civil: Civil | HDate, profile: ZmanimProfileName = 'gra'): ProfileZmanim {
  const p = PROFILES[profile];
  if (!p) throw new Error(`unknown zmanim profile ${profile}`);
  return p.compute(makeZmanim(cfg, civil));
}
