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
  return weight > 1e-6 ? sum / weight / 10 : null;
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
  value: (lon: number, lat: number) => number | null,
  ramp: [number, [number, number, number]][],
  width = 1024
): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer>; coordinates: [number, number][] } {
  const [w, s, e, n] = gridBounds(g);
  const yN = mercY(n);
  const yS = mercY(s);
  const height = Math.round((width * (yN - yS)) / (((e - w) * Math.PI) / 180));
  const data = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  for (let py = 0; py < height; py++) {
    const lat = latOfMercY(yN - ((py + 0.5) / height) * (yN - yS));
    for (let px = 0; px < width; px++) {
      const lon = w + ((px + 0.5) / width) * (e - w);
      const v = value(lon, lat);
      if (v == null) continue;
      const [r, gg, b] = rampColor(ramp, v);
      const o = (py * width + px) * 4;
      data[o] = r;
      data[o + 1] = gg;
      data[o + 2] = b;
      data[o + 3] = 255;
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

const COMPASS = ['nord', 'nordøst', 'øst', 'sørøst', 'sør', 'sørvest', 'vest', 'nordvest'];
/** 225 → "sørvest" */
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Where the wind blows from, degrees, from its east and north parts */
export const windFrom = (u: number, v: number) => ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
