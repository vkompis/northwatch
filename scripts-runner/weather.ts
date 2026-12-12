/**
 * Wind and waves for the North Atlantic and the Arctic: NOAA's GFS (10 m wind) and WAVEWATCH III
 * (significant wave height, peak direction and period), both public domain, through PacIOOS'
 * open ERDDAP server. Packed into one 0.5° grid per forecast step so the map can draw the
 * colours and the moving particles without a weather service of its own.
 *
 * WAVEWATCH III's grid stops at 77.5° N; north of that the waves are missing (mostly sea ice).
 */

import {
  erddapRequests,
  erddapUrl,
  gridCell,
  packErddap,
  WEATHER_SOURCE,
  type ErddapTable,
} from '../packages/ui/src/utils/weather';

/** The grid the map gets: south-west corner, step and size; row 0 is the southernmost */
export const WEATHER_GRID = { lon0: -60, lat0: 50, step: 0.5, nx: 281, ny: 71 } as const;
/** Hours ahead the map can show */
export const WEATHER_STEPS = [0, 12, 24, 48] as const;

export type WeatherGrid = {
  /** The forecast time the data is valid for */
  time: string;
  /** When GFS ran, from ERDDAP's answer, if given */
  fetchedAt: string;
  grid: typeof WEATHER_GRID;
  /** Wind towards east and north, tenths of m/s; null where missing */
  u: (number | null)[];
  v: (number | null)[];
  /** Significant wave height, tenths of a metre; null on land and north of 77.5° N */
  hs: (number | null)[];
  /** Direction the waves come from, degrees */
  dir: (number | null)[];
  /** Peak period, tenths of a second */
  per: (number | null)[];
  source: string;
};

/** "2026-12-12T16:40Z", 12 → the 3-hourly time nearest twelve hours from now */
export function forecastTime(nowMs: number, stepHours: number): string {
  const t = nowMs + stepHours * 3600e3;
  const threeH = 3 * 3600e3;
  return new Date(Math.round(t / threeH) * threeH).toISOString().replace('.000Z', 'Z');
}

/** Index in the packed grid for an ERDDAP longitude (0–360) and latitude, or -1 outside it */
export const cellIndex = (lon360: number, lat: number) => gridCell(WEATHER_GRID, lon360, lat);

/** Packs ERDDAP's wind and wave tables (several longitude pieces each) into one grid */
export function packWeather(windTables: ErddapTable[], waveTables: ErddapTable[], time: string, nowMs = Date.now()): WeatherGrid {
  return {
    time,
    fetchedAt: new Date(nowMs).toISOString(),
    grid: WEATHER_GRID,
    ...packErddap(WEATHER_GRID, windTables, waveTables),
    source: WEATHER_SOURCE,
  };
}

async function loadWeather(stepHours: number): Promise<WeatherGrid> {
  const time = forecastTime(Date.now(), stepHours);
  const wind: ErddapTable[] = [];
  const waves: ErddapTable[] = [];
  // One at a time: a public server
  for (const r of erddapRequests(WEATHER_GRID, time)) {
    const res = await fetch(erddapUrl(r), { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`ERDDAP ${r.dataset} ${res.status}`);
    const table = (await res.json()).table as ErddapTable;
    (r.dataset === 'ncep_global' ? wind : waves).push(table);
  }
  return packWeather(wind, waves, time);
}

const CACHE = new Map<number, { at: number; time: string; data: Promise<WeatherGrid> }>();
/** GFS runs every six hours; an hour old is fresh enough */
const CACHE_MS = 3600e3;

export function getWeather(stepHours: number): Promise<WeatherGrid> {
  const time = forecastTime(Date.now(), stepHours);
  const hit = CACHE.get(stepHours);
  if (hit && hit.time === time && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = loadWeather(stepHours);
  CACHE.set(stepHours, { at: Date.now(), time, data });
  data.catch(() => CACHE.delete(stepHours));
  return data;
}
