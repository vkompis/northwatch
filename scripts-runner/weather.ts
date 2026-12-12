/**
 * Wind and waves for the North Atlantic and the Arctic: NOAA's GFS (10 m wind) and WAVEWATCH III
 * (significant wave height, peak direction and period), both public domain, through PacIOOS'
 * open ERDDAP server. Packed into one 0.5° grid per forecast step so the map can draw the
 * colours and the moving particles without a weather service of its own.
 *
 * WAVEWATCH III's grid stops at 77.5° N; north of that the waves are missing (mostly sea ice).
 */

const ERDDAP = 'https://pae-paha.pacioos.hawaii.edu/erddap/griddap';

/** The grid the map gets: south-west corner, step and size; row 0 is the southernmost */
export const WEATHER_GRID = { lon0: -60, lat0: 50, step: 0.5, nx: 281, ny: 71 } as const;
/** Hours ahead the map can show */
export const WEATHER_STEPS = [0, 12, 24, 48] as const;
const WAVES_MAX_LAT = 77.5;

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

type Table = { columnNames: string[]; rows: any[][] };

const tenths = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) : null);

/** Index in the packed grid for an ERDDAP longitude (0–360) and latitude, or -1 outside it */
export function cellIndex(lon360: number, lat: number): number {
  const lon = lon360 > 180 ? lon360 - 360 : lon360;
  const col = Math.round((lon - WEATHER_GRID.lon0) / WEATHER_GRID.step);
  const row = Math.round((lat - WEATHER_GRID.lat0) / WEATHER_GRID.step);
  if (col < 0 || col >= WEATHER_GRID.nx || row < 0 || row >= WEATHER_GRID.ny) return -1;
  return row * WEATHER_GRID.nx + col;
}

/** Packs ERDDAP's wind and wave tables (several longitude pieces each) into one grid */
export function packWeather(windTables: Table[], waveTables: Table[], time: string, nowMs = Date.now()): WeatherGrid {
  const n = WEATHER_GRID.nx * WEATHER_GRID.ny;
  const empty = () => new Array<number | null>(n).fill(null);
  const out: WeatherGrid = {
    time,
    fetchedAt: new Date(nowMs).toISOString(),
    grid: WEATHER_GRID,
    u: empty(),
    v: empty(),
    hs: empty(),
    dir: empty(),
    per: empty(),
    source: 'NOAA GFS og WAVEWATCH III via PacIOOS ERDDAP',
  };
  for (const t of windTables) {
    const c = (name: string) => t.columnNames.indexOf(name);
    const [lat, lon, u, v] = [c('latitude'), c('longitude'), c('ugrd10m'), c('vgrd10m')];
    for (const r of t.rows) {
      const i = cellIndex(r[lon], r[lat]);
      if (i < 0) continue;
      out.u[i] = tenths(r[u]);
      out.v[i] = tenths(r[v]);
    }
  }
  for (const t of waveTables) {
    const c = (name: string) => t.columnNames.indexOf(name);
    const [lat, lon, hs, dir, per] = [c('latitude'), c('longitude'), c('Thgt'), c('Tdir'), c('Tper')];
    for (const r of t.rows) {
      const i = cellIndex(r[lon], r[lat]);
      if (i < 0) continue;
      out.hs[i] = tenths(r[hs]);
      out.dir[i] = typeof r[dir] === 'number' && Number.isFinite(r[dir]) ? Math.round(r[dir]) : null;
      out.per[i] = tenths(r[per]);
    }
  }
  return out;
}

/** ERDDAP's longitudes run 0–360: the grid's west part is one request, its east part another */
function lonPieces(): [number, number][] {
  const west = WEATHER_GRID.lon0;
  const east = WEATHER_GRID.lon0 + (WEATHER_GRID.nx - 1) * WEATHER_GRID.step;
  return [
    [west + 360, 359.5],
    [0, east],
  ];
}

async function erddap(dataset: string, query: string): Promise<Table> {
  const url = `${ERDDAP}/${dataset}.json?${query.replace(/\[/g, '%5B').replace(/\]/g, '%5D')}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!r.ok) throw new Error(`ERDDAP ${dataset} ${r.status}`);
  return (await r.json()).table;
}

async function loadWeather(stepHours: number): Promise<WeatherGrid> {
  const time = forecastTime(Date.now(), stepHours);
  const latN = WEATHER_GRID.lat0 + (WEATHER_GRID.ny - 1) * WEATHER_GRID.step;
  const wind: Table[] = [];
  const waves: Table[] = [];
  // One at a time: a public server
  for (const [a, b] of lonPieces()) {
    const box = `[(${WEATHER_GRID.lat0}):(${latN})][(${a}):(${b})]`;
    wind.push(await erddap('ncep_global', `ugrd10m[(${time})]${box},vgrd10m[(${time})]${box}`));
    const wbox = `[(0.0)][(${WEATHER_GRID.lat0}):(${WAVES_MAX_LAT})][(${a}):(${b})]`;
    waves.push(await erddap('ww3_global', `Thgt[(${time})]${wbox},Tdir[(${time})]${wbox},Tper[(${time})]${wbox}`));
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
