import {Location, Zmanim, HDate} from '@hebcal/core';
import type {BoardConfig} from './types';
import {safeElevation} from './zmanimProfiles';

export function makeLocation(cfg: BoardConfig): Location {
  // hebcal throws "elevation must be zero or positive": Beit She'an (-120 m), Tiberias, Dead Sea.
  // Clamp to 0 (sea level), the same as the published luach sites do (verified vs karvenu.co.il).
  return new Location(cfg.latitude, cfg.longitude, cfg.il, cfg.tzid, cfg.cityName,
    cfg.il ? 'IL' : undefined, undefined, safeElevation(cfg.elevation));
}

/** true when elevation-adjusted sunrise/sunset should be used. */
export const useElev = (cfg: BoardConfig): boolean => !!cfg.useElevation && safeElevation(cfg.elevation) > 0;

/** hebcal Zmanim for a Hebrew/civil day at the shul. */
export function zmanimOn(cfg: BoardConfig, hd: HDate): Zmanim {
  return new Zmanim(makeLocation(cfg), hd, useElev(cfg));
}
