/**
 * Reading the wind and wave grid the API packs (scripts-runner/weather.ts): values at any point,
 * the colour ramps and the colour image in Web Mercator for the map.
 */

export type WeatherGridSpec = { lon0: number; lat0: number; step: number; nx: number; ny: number };

export type WeatherData = {
  time: string;
  fetchedAt: string;
  grid: WeatherGridSpec;
  u: (number | null)[];
  v: (number | null)[];
  hs: (number | null)[];
  dir: (number | null)[];
  per: (number | null)[];
  source: string;
};

export const WEATHER_STEPS = [0, 12, 24, 48] as const;
export type WeatherStep = (typeof WEATHER_STEPS)[number];

/** Wind, m/s: calm blue through green and yellow to storm red and purple */
export const WIND_RAMP: [number, [number, number, number]][] = [
  [0, [44, 62, 143]],
  [4, [43, 131, 186]],
  [8, [68, 179, 157]],
  [12, [156, 207, 99]],
  [16, [246, 215, 67]],
  [20, [243, 156, 53]],
  [25, [215, 48, 31]],
  [32, [142, 1, 82]],
];

/** Significant wave height, m */
export const WAVE_RAMP: [number, [number, number, number]][] = [
  [0, [30, 58, 138]],
  [1, [37, 99, 235]],
  [2, [6, 182, 212]],
  [3, [16, 185, 129]],
  [4, [250, 204, 21]],
  [6, [249, 115, 22]],
  [8, [220, 38, 38]],
  [12, [126, 34, 206]],
];

export function rampColor(ramp: [number, [number, number, number]][], v: number): [number, number, number] {
  if (v <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) {
    const [b, cb] = ramp[i];
    if (v <= b) {
      const [a, ca] = ramp[i - 1];
      const t = (v - a) / (b - a);
      return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t];
    }
  }
  return ramp[ramp.length - 1][1];
}

/** CSS gradient for the map key */
export const rampCss = (ramp: [number, [number, number, number]][]) =>
  `linear-gradient(to right, ${ramp.map(([v, c], i) => `rgb(${c.join(',')}) ${(i / (ramp.length - 1)) * 100}%`).join(', ')})`;

export function gridBounds(g: WeatherGridSpec): [number, number, number, number] {
  return [g.lon0, g.lat0, g.lon0 + (g.nx - 1) * g.step, g.lat0 + (g.ny - 1) * g.step];
}

/**
 * Bilinear value at a point from a packed array (tenths), or null outside the grid or where all
 * four corners are missing. Next to land, the corners that have a value share the weight.
 */
export function sample(g: WeatherGridSpec, values: ArrayLike<number | null>, lon: number, lat: number): number | null {
  return sampleWeighted(g, values, lon, lat)?.value ?? null;
}

/**
 * As sample(), with how much of the bilinear weight had a value (1 at sea, falling towards 0
 * where the corners are land), so the colour can fade out along the coast instead of stopping
 * in 0.5° steps.
 */
export function sampleWeighted(
  g: WeatherGridSpec,
  values: ArrayLike<number | null>,
  lon: number,
  lat: number
): { value: number; weight: number } | null {
  const fx = (lon - g.lon0) / g.step;
  const fy = (lat - g.lat0) / g.step;
  if (fx < 0 || fy < 0 || fx > g.nx - 1 || fy > g.ny - 1) return null;
  const x0 = Math.min(Math.floor(fx), g.nx - 2);
  const y0 = Math.min(Math.floor(fy), g.ny - 2);
  const tx = fx - x0;
  const ty = fy - y0;
  const corners: [number, number][] = [
    [y0 * g.nx + x0, (1 - tx) * (1 - ty)],
    [y0 * g.nx + x0 + 1, tx * (1 - ty)],
    [(y0 + 1) * g.nx + x0, (1 - tx) * ty],
    [(y0 + 1) * g.nx + x0 + 1, tx * ty],
  ];
  let sum = 0;
  let weight = 0;
  for (const [i, w] of corners) {
    const v = values[i];
    if (v == null) continue;
    sum += v * w;
    weight += w;
  }
  return weight > 1e-6 ? { value: sum / weight / 10, weight } : null;
}

/** Waves as a vector field: towards where they go, length the peak period (s) */
export function waveVectors(d: WeatherData): { x: (number | null)[]; y: (number | null)[] } {
  const x: (number | null)[] = [];
  const y: (number | null)[] = [];
  for (let i = 0; i < d.dir.length; i++) {
    const dir = d.dir[i];
    const per = d.per[i];
    if (dir == null || per == null || d.hs[i] == null) {
      x.push(null);
      y.push(null);
      continue;
    }
    const to = ((dir + 180) * Math.PI) / 180;
    // Kept in tenths like the rest, so sample() reads them the same way
    x.push(Math.sin(to) * per);
    y.push(Math.cos(to) * per);
  }
  return { x, y };
}

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOfMercY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

/**
 * The colour image over the grid's bounds, its rows spaced in Web Mercator so MapLibre's image
 * source (which stretches linearly between the corners) puts every pixel in the right place.
 */
export function fieldImage(
  g: WeatherGridSpec,
  /** The value at a point, or [value, opacity 0–1] */
  value: (lon: number, lat: number) => number | [number, number] | null,
  ramp: [number, [number, number, number]][],
  width = 1024
): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer>; coordinates: [number, number][] } {
  const [w, s, e, n] = gridBounds(g);
  const yN = mercY(n);
  const yS = mercY(s);
  const height = Math.round((width * (yN - yS)) / (((e - w) * Math.PI) / 180));
  const data = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  const fadePx = Math.max(1, Math.round(Math.min(width, height) * 0.06));
  for (let py = 0; py < height; py++) {
    const lat = latOfMercY(yN - ((py + 0.5) / height) * (yN - yS));
    for (let px = 0; px < width; px++) {
      const lon = w + ((px + 0.5) / width) * (e - w);
      const got = value(lon, lat);
      if (got == null) continue;
      const [v, alpha] = typeof got === 'number' ? [got, 1] : got;
      if (alpha <= 0) continue;
      const [r, gg, b] = rampColor(ramp, v);
      const o = (py * width + px) * 4;
      data[o] = r;
      data[o + 1] = gg;
      data[o + 2] = b;
      // Fade out towards the edges, so the field has no hard border on the map
      const edge = Math.min(px + 0.5, width - px - 0.5, py + 0.5, height - py - 0.5) / fadePx;
      data[o + 3] = Math.round(255 * alpha * Math.min(1, edge));
    }
  }
  return {
    width,
    height,
    data,
    coordinates: [
      [w, n],
      [e, n],
      [e, s],
      [w, s],
    ],
  };
}

/** Opacity along the coast from sampleWeighted's weight: none below a quarter, full from 0.8 */
export function coastFade(weight: number): number {
  const t = Math.min(1, Math.max(0, (weight - 0.25) / 0.55));
  return t * t * (3 - 2 * t);
}

const COMPASS = ['nord', 'nordøst', 'øst', 'sørøst', 'sør', 'sørvest', 'vest', 'nordvest'];
/** 225 → "sørvest" */
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Where the wind blows from, degrees, from its east and north parts */
export const windFrom = (u: number, v: number) => ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;

/*
 * Past weather straight from PacIOOS' ERDDAP server (open, CORS for all), for the ship timeline:
 * GFS wind from December 2022 and WAVEWATCH III waves from 2017, every three hours. The API's
 * forecast grids (scripts-runner/weather.ts) are packed with the same functions.
 */

export type ErddapTable = { columnNames: string[]; rows: any[][] };

const ERDDAP = 'https://pae-paha.pacioos.hawaii.edu/erddap/griddap';
/** WAVEWATCH III's grid stops here; north of it is mostly sea ice */
export const WAVES_MAX_LAT = 77.5;
export const WEATHER_SOURCE = 'NOAA GFS og WAVEWATCH III via PacIOOS ERDDAP';

/** The three-hourly time nearest a moment, as ERDDAP takes it: "2026-12-05T12:00:00Z" */
export function nearestWeatherTime(ms: number): string {
  const threeH = 3 * 3600e3;
  return new Date(Math.round(ms / threeH) * threeH).toISOString().replace('.000Z', 'Z');
}

/** Index in a grid for an ERDDAP longitude (0–360) and latitude, or -1 outside it */
export function gridCell(g: WeatherGridSpec, lon360: number, lat: number): number {
  let lon = lon360;
  while (lon < g.lon0 - 1e-9) lon += 360;
  while (lon >= g.lon0 + 360 - 1e-9) lon -= 360;
  const col = Math.round((lon - g.lon0) / g.step);
  const row = Math.round((lat - g.lat0) / g.step);
  if (col < 0 || col >= g.nx || row < 0 || row >= g.ny) return -1;
  return row * g.nx + col;
}

const tenths = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) : null);

/** ERDDAP's wind and wave tables (one or more longitude pieces each) as the grid's arrays */
export function packErddap(
  g: WeatherGridSpec,
  windTables: ErddapTable[],
  waveTables: ErddapTable[]
): Pick<WeatherData, 'u' | 'v' | 'hs' | 'dir' | 'per'> {
  const n = g.nx * g.ny;
  const empty = () => new Array<number | null>(n).fill(null);
  const out = { u: empty(), v: empty(), hs: empty(), dir: empty(), per: empty() };
  for (const t of windTables) {
    const c = (name: string) => t.columnNames.indexOf(name);
    const [lat, lon, u, v] = [c('latitude'), c('longitude'), c('ugrd10m'), c('vgrd10m')];
    for (const r of t.rows) {
      const i = gridCell(g, r[lon], r[lat]);
      if (i < 0) continue;
      out.u[i] = tenths(r[u]);
      out.v[i] = tenths(r[v]);
    }
  }
  for (const t of waveTables) {
    const c = (name: string) => t.columnNames.indexOf(name);
    const [lat, lon, hs, dir, per] = [c('latitude'), c('longitude'), c('Thgt'), c('Tdir'), c('Tper')];
    for (const r of t.rows) {
      const i = gridCell(g, r[lon], r[lat]);
      if (i < 0) continue;
      out.hs[i] = tenths(r[hs]);
      out.dir[i] = typeof r[dir] === 'number' && Number.isFinite(r[dir]) ? Math.round(r[dir]) : null;
      out.per[i] = tenths(r[per]);
    }
  }
  return out;
}

/** ERDDAP's longitudes run 0–360: a grid across 0° is two requests */
export function erddapLonPieces(g: WeatherGridSpec): [number, number][] {
  const west = g.lon0;
  const east = g.lon0 + (g.nx - 1) * g.step;
  if (east - west >= 359.5) return [[0, 359.5]];
  const w = ((west % 360) + 360) % 360;
  const e = ((east % 360) + 360) % 360;
  return w <= e
    ? [[w, e]]
    : [
        [w, 359.5],
        [0, e],
      ];
}

export type ErddapRequest = { dataset: 'ncep_global' | 'ww3_global'; query: string };

/** The wind and wave requests for a grid at a time; no wave request north of 77.5° N */
export function erddapRequests(g: WeatherGridSpec, time: string): ErddapRequest[] {
  const latN = g.lat0 + (g.ny - 1) * g.step;
  const out: ErddapRequest[] = [];
  for (const [a, b] of erddapLonPieces(g)) {
    const box = `[(${g.lat0}):(${latN})][(${a}):(${b})]`;
    out.push({ dataset: 'ncep_global', query: `ugrd10m[(${time})]${box},vgrd10m[(${time})]${box}` });
    const wS = Math.max(g.lat0, -WAVES_MAX_LAT);
    const wN = Math.min(latN, WAVES_MAX_LAT);
    if (wN > wS) {
      const wbox = `[(0.0)][(${wS}):(${wN})][(${a}):(${b})]`;
      out.push({ dataset: 'ww3_global', query: `Thgt[(${time})]${wbox},Tdir[(${time})]${wbox},Tper[(${time})]${wbox}` });
    }
  }
  return out;
}

export const erddapUrl = (r: ErddapRequest) =>
  `${ERDDAP}/${r.dataset}.json?${r.query.replace(/\[/g, '%5B').replace(/\]/g, '%5D')}`;

/**
 * A 0.5° grid over a ship's track with room around it, at most 70° by 36° (then centred on the
 * track), so a past moment costs one small request per dataset.
 */
export function trackWeatherGrid(points: { lon: number; lat: number }[]): WeatherGridSpec | null {
  const pts = points.filter((p) => Number.isFinite(p.lon) && Number.isFinite(p.lat));
  if (!pts.length) return null;
  let w = Math.min(...pts.map((p) => p.lon)) - 8;
  let e = Math.max(...pts.map((p) => p.lon)) + 8;
  let s = Math.min(...pts.map((p) => p.lat)) - 4;
  let n = Math.max(...pts.map((p) => p.lat)) + 4;
  if (e - w > 70) {
    const c = (w + e) / 2;
    w = c - 35;
    e = c + 35;
  }
  if (n - s > 36) {
    const c = (s + n) / 2;
    s = c - 18;
    n = c + 18;
  }
  s = Math.max(s, -85);
  n = Math.min(n, 85);
  w = Math.floor(w * 2) / 2;
  e = Math.ceil(e * 2) / 2;
  s = Math.floor(s * 2) / 2;
  n = Math.ceil(n * 2) / 2;
  return { lon0: w, lat0: s, step: 0.5, nx: Math.round((e - w) / 0.5) + 1, ny: Math.round((n - s) / 0.5) + 1 };
}

export const gridKey = (g: WeatherGridSpec) => `${g.lon0},${g.lat0},${g.step},${g.nx},${g.ny}`;

/** Wind and waves over a grid at a past (or forecast) time, fetched in the browser */
export async function loadWeatherAt(time: string, g: WeatherGridSpec, signal?: AbortSignal): Promise<WeatherData> {
  const get = async (r: ErddapRequest) => {
    const res = await fetch(erddapUrl(r), { signal });
    if (!res.ok) throw new Error(`ERDDAP ${r.dataset} ${res.status}`);
    return (await res.json()).table as ErddapTable;
  };
  const reqs = erddapRequests(g, time);
  const windReqs = reqs.filter((r) => r.dataset === 'ncep_global');
  const waveReqs = reqs.filter((r) => r.dataset === 'ww3_global');
  // Wind is needed; waves may fail on their own (outside their grid) without losing the wind
  const [wind, waves] = await Promise.all([
    Promise.all(windReqs.map(get)),
    Promise.allSettled(waveReqs.map(get)),
  ]);
  const waveTables = waves.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  return { time, fetchedAt: new Date().toISOString(), grid: g, ...packErddap(g, wind, waveTables), source: WEATHER_SOURCE };
}
