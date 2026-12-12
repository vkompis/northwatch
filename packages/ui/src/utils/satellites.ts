/**
 * Where the free imaging satellites are, where they go next, and when they next pass over a
 * point: Sentinel-1 (radar), Sentinel-2 and Landsat 8/9 (optical). Orbits come from CelesTrak's
 * open element sets and are run forward with SGP4 (satellite.js).
 *
 * A pass is "possible imagery", not a promise: Sentinel-1 follows a fixed acquisition plan and
 * images the open sea mostly in a narrow wave mode, and Sentinel-2 only images land and coastal
 * waters. The swaths are simplified: Sentinel-1 looks to the right of its track, from about
 * 250 km (EW mode's near edge) to 620 km (IW and EW's far edge); the optical satellites look
 * straight down.
 */
import { degreesLat, degreesLong, eciToGeodetic, gstime, json2satrec, propagate, type SatRec } from 'satellite.js';

export type SatFamily = 'sentinel-1' | 'sentinel-2' | 'landsat';

export const SAT_FAMILY: Record<
  SatFamily,
  {
    label: string;
    kind: 'radar' | 'optical';
    /** Across the track, km; positive to the right of the direction of flight */
    swathKm: [number, number];
    /** Mean motion (revolutions a day) of the working orbit; retired satellites are moved off it */
    meanMotion: [number, number];
    color: string;
    sees: string;
  }
> = {
  'sentinel-1': {
    label: 'Sentinel-1',
    kind: 'radar',
    swathKm: [250, 620],
    meanMotion: [14.585, 14.6],
    color: '#c084fc',
    sees: 'Radar: ser gjennom skyer og mørke. Skip vises som lyse prikker.',
  },
  'sentinel-2': {
    label: 'Sentinel-2',
    kind: 'optical',
    swathKm: [-145, 145],
    meanMotion: [14.3, 14.316],
    color: '#fb923c',
    sees: 'Optisk, 10 m: bare i dagslys og uten skyer, og bare over land og kystnært farvann.',
  },
  landsat: {
    label: 'Landsat',
    kind: 'optical',
    swathKm: [-93, 93],
    meanMotion: [14.565, 14.578],
    color: '#5eead4',
    sees: 'Optisk, 15–30 m: bare i dagslys og uten skyer.',
  },
};

export type ImagingSat = { name: string; family: SatFamily; epoch: string; satrec: SatRec };

const FAMILY_OF: [RegExp, SatFamily][] = [
  [/^SENTINEL-1[A-Z]$/, 'sentinel-1'],
  [/^SENTINEL-2[A-Z]$/, 'sentinel-2'],
  [/^LANDSAT [89]$/, 'landsat'],
];

/** The imaging satellites on their working orbit, from CelesTrak's JSON (OMM) records */
export function imagingSatellites(records: any[]): ImagingSat[] {
  const out: ImagingSat[] = [];
  const seen = new Set<number>();
  for (const r of records || []) {
    const name = String(r?.OBJECT_NAME ?? '').trim().toUpperCase();
    const family = FAMILY_OF.find(([re]) => re.test(name))?.[1];
    if (!family || seen.has(r.NORAD_CAT_ID)) continue;
    const [lo, hi] = SAT_FAMILY[family].meanMotion;
    if (!(r.MEAN_MOTION >= lo && r.MEAN_MOTION <= hi)) continue;
    try {
      out.push({ name: displayName(name), family, epoch: String(r.EPOCH), satrec: json2satrec(r) });
      seen.add(r.NORAD_CAT_ID);
    } catch {
      /* a record SGP4 cannot use */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** "SENTINEL-1C" → "Sentinel-1C", "LANDSAT 9" → "Landsat 9" */
const displayName = (n: string) => n.charAt(0) + n.slice(1).toLowerCase().replace(/-(\d)([a-z])$/, (_, d, l) => `-${d}${l.toUpperCase()}`);

export type SubPoint = { lon: number; lat: number; altKm: number };

export function subPoint(sat: ImagingSat, at: Date): SubPoint | null {
  const pv = propagate(sat.satrec, at);
  if (!pv || typeof pv.position !== 'object') return null;
  const g = eciToGeodetic(pv.position, gstime(at));
  return { lon: degreesLong(g.longitude), lat: degreesLat(g.latitude), altKm: g.height };
}

const R = 6371;
const rad = Math.PI / 180;

export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const h =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle bearing, degrees clockwise from north */
export function bearing(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  const x =
    Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** The point `km` away along `bearingDeg` */
export function destination(lon: number, lat: number, bearingDeg: number, km: number): [number, number] {
  const d = km / R;
  const b = bearingDeg * rad;
  const φ1 = lat * rad;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(b));
  const λ2 = lon * rad + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
  return [λ2 / rad, φ2 / rad];
}

/** The point `km` away on a constant compass course (a rhumb line), as a ship steers */
export function rhumbDestination(lon: number, lat: number, courseDeg: number, km: number): [number, number] {
  const d = km / R;
  const θ = courseDeg * rad;
  const φ1 = lat * rad;
  const Δφ = d * Math.cos(θ);
  const φ2 = Math.max(-89.9 * rad, Math.min(89.9 * rad, φ1 + Δφ));
  const Δψ = Math.log(Math.tan(Math.PI / 4 + φ2 / 2) / Math.tan(Math.PI / 4 + φ1 / 2));
  const q = Math.abs(Δψ) > 1e-12 ? (φ2 - φ1) / Δψ : Math.cos(φ1);
  const λ2 = lon * rad + (d * Math.sin(θ)) / q;
  return [((λ2 / rad + 540) % 360) - 180, φ2 / rad];
}

/** A ship's course and speed from one AIS position, to work out where it will be */
export type Motion = { courseDeg: number; speedKn: number; at: Date };

/** Where the ship is at time `t` if it keeps its course and speed (dead reckoning) */
export function deadReckon(lon: number, lat: number, motion: Motion | null, t: number): [number, number] {
  if (!motion || !(motion.speedKn >= MIN_MOVING_KN)) return [lon, lat];
  const km = (motion.speedKn * 1.852 * (t - motion.at.getTime())) / 3600e3;
  return rhumbDestination(lon, lat, motion.courseDeg, km);
}

/** Slower than this the ship is lying still, as far as a satellite image cares */
export const MIN_MOVING_KN = 0.5;

/** Longitudes made continuous (may pass ±180), so a line across the date line draws straight */
function unwrap(points: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [lon, lat] of points) {
    let l = lon;
    const prev = out[out.length - 1];
    if (prev) while (l - prev[0] > 180) l -= 360;
    if (prev) while (prev[0] - l > 180) l += 360;
    out.push([l, lat]);
  }
  return out;
}

/** The ground track from `from` for `minutes`, sampled every `stepSec` */
export function groundTrack(sat: ImagingSat, from: Date, minutes: number, stepSec = 30): [number, number][] {
  const pts: [number, number][] = [];
  for (let s = 0; s <= minutes * 60; s += stepSec) {
    const p = subPoint(sat, new Date(from.getTime() + s * 1000));
    if (p) pts.push([p.lon, p.lat]);
  }
  return unwrap(pts);
}

/** The strip the satellite can image along a ground track, as a polygon ring */
export function swathRing(track: [number, number][], swathKm: [number, number]): [number, number][] {
  if (track.length < 2) return [];
  const near: [number, number][] = [];
  const far: [number, number][] = [];
  for (let i = 0; i < track.length; i++) {
    const a = track[Math.max(0, i - 1)];
    const b = track[Math.min(track.length - 1, i + 1)];
    const right = bearing(a[0], a[1], b[0], b[1]) + 90;
    near.push(destination(track[i][0], track[i][1], right, swathKm[0]));
    far.push(destination(track[i][0], track[i][1], right, swathKm[1]));
  }
  const ring = unwrap([...near, ...far.reverse()]);
  // Keep the ring in the same world copy as the track
  const shift = Math.round((track[0][0] - ring[0][0]) / 360) * 360;
  const shifted = ring.map(([lon, lat]) => [lon + shift, lat] as [number, number]);
  return [...shifted, shifted[0]];
}

/** The sun's height over the horizon, degrees (NOAA's short formula, good to a fraction of a degree) */
export function sunElevation(lon: number, lat: number, at: Date): number {
  const d = at.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * rad;
  const ha = gmst + lon * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}

export type Pass = {
  name: string;
  family: SatFamily;
  /** When the point is abeam the satellite */
  time: string;
  /** Distance from the ground track, km; positive to the right of the direction of flight */
  crossKm: number;
  /** Optical only: the sun's height at the point then */
  sunDeg: number | null;
  /** Where the point is then: moved along its course when it is a ship under way */
  lon: number;
  lat: number;
};

/** The optical satellites need the sun this high to see anything */
const MIN_SUN_DEG = 5;

/**
 * Times in the next `hours` when the point lies in a satellite's swath. Sampled every
 * `stepSec`; each closest approach is then found to within a few seconds. With `motion` the
 * point is a ship that keeps its course and speed from (lon, lat) at `motion.at`.
 */
export function nextPasses(
  sats: ImagingSat[],
  lon: number,
  lat: number,
  from: Date,
  hours = 48,
  stepSec = 30,
  motion: Motion | null = null,
): Pass[] {
  const out: Pass[] = [];
  const t0 = from.getTime();
  const where = (t: number) => deadReckon(lon, lat, motion, t);
  const dist = (sat: ImagingSat, t: number) => {
    const p = subPoint(sat, new Date(t));
    const [x, y] = where(t);
    return p ? distanceKm(x, y, p.lon, p.lat) : Infinity;
  };
  for (const sat of sats) {
    const fam = SAT_FAMILY[sat.family];
    const reach = Math.max(Math.abs(fam.swathKm[0]), Math.abs(fam.swathKm[1])) + 300;
    let d0 = dist(sat, t0 - stepSec * 1000);
    let d1 = dist(sat, t0);
    for (let t = t0 + stepSec * 1000; t <= t0 + hours * 3600e3; t += stepSec * 1000) {
      const d2 = dist(sat, t);
      if (d1 <= d0 && d1 < d2 && d1 < reach) {
        // Closest approach lies within a step of t - step: narrow it down
        let best = t - stepSec * 1000;
        let bestD = d1;
        for (let s = best - stepSec * 1000; s <= best + stepSec * 1000; s += 2000) {
          const ds = dist(sat, s);
          if (ds < bestD) {
            bestD = ds;
            best = s;
          }
        }
        const here = subPoint(sat, new Date(best));
        const ahead = subPoint(sat, new Date(best + 10_000));
        if (here && ahead) {
          const [px, py] = where(best);
          const heading = bearing(here.lon, here.lat, ahead.lon, ahead.lat);
          const toPoint = bearing(here.lon, here.lat, px, py);
          const side = Math.sin((toPoint - heading) * rad) >= 0 ? 1 : -1;
          const crossKm = side * bestD;
          const sunDeg = fam.kind === 'optical' ? sunElevation(px, py, new Date(best)) : null;
          const inSwath = crossKm >= fam.swathKm[0] && crossKm <= fam.swathKm[1];
          if (inSwath && (sunDeg == null || sunDeg >= MIN_SUN_DEG) && best >= t0) {
            out.push({ name: sat.name, family: sat.family, time: new Date(best).toISOString(), crossKm, sunDeg, lon: px, lat: py });
          }
        }
      }
      d0 = d1;
      d1 = d2;
    }
  }
  return out.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
}

const CELESTRAK = 'https://celestrak.org/NORAD/elements/gp.php';
const CACHE_KEY = 'svalmap.imagingSats.v1';
/** CelesTrak asks not to fetch the same data more often than every two hours */
const CACHE_MS = 6 * 3600e3;

let loading: Promise<ImagingSat[]> | null = null;

/**
 * The imaging satellites, from CelesTrak at most every six hours per browser (kept in
 * localStorage); an older copy is used when CelesTrak cannot be reached.
 */
export function loadImagingSatellites(): Promise<ImagingSat[]> {
  loading ??= (async () => {
    let cached: { at: number; records: any[] } | null = null;
    try {
      cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    } catch {
      /* none */
    }
    if (cached && Date.now() - cached.at < CACHE_MS) return imagingSatellites(cached.records);
    try {
      const lists = await Promise.all(
        ['NAME=SENTINEL', 'NAME=LANDSAT'].map(async (q) => {
          const r = await fetch(`${CELESTRAK}?${q}&FORMAT=json`);
          if (!r.ok) throw new Error(`CelesTrak ${r.status}`);
          return (await r.json()) as any[];
        })
      );
      const records = lists.flat().filter((r) => FAMILY_OF.some(([re]) => re.test(String(r?.OBJECT_NAME).toUpperCase())));
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), records }));
      } catch {
        /* storage full or blocked */
      }
      return imagingSatellites(records);
    } catch (e) {
      if (cached) return imagingSatellites(cached.records);
      loading = null;
      throw e;
    }
  })();
  return loading;
}
