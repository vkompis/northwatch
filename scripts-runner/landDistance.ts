/**
 * How far a point at sea is from land, so ships lying together off a port while they wait to go
 * in are not taken for ships meeting at sea.
 *
 * Land is Natural Earth's 1:10m land and minor islands (public domain), fetched once from its
 * GitHub copy and kept in data/cache/land as the coastline inside the map's area. Only the
 * coastline is kept: a ship is always outside the land, so its nearest coast is what counts.
 */
import fs from 'fs';
import path from 'path';
import { dataCache, ensureDir } from './paths';

const SOURCES = [
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson',
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_minor_islands.geojson',
];
/** The map's area with room to spare: the Baltic to the Kara Sea, Greenland to the Urals */
const AREA = { west: -45, south: 50, east: 75, north: 86 };
const CELL_DEG = 0.1;
const FILE_VERSION = 1;

type LonLat = [number, number];
/** The coastline as runs of points, each run a line along the coast */
type CoastFile = { version: number; source: string[]; fetchedAt: string; lines: LonLat[][] };

const inArea = ([lon, lat]: LonLat) => lon >= AREA.west && lon <= AREA.east && lat >= AREA.south && lat <= AREA.north;

/** The parts of a ring inside the area, each with the point either side so no edge is lost */
export function coastLines(rings: LonLat[][]): LonLat[][] {
  const out: LonLat[][] = [];
  for (const ring of rings) {
    let run: LonLat[] = [];
    for (let i = 0; i < ring.length; i++) {
      if (inArea(ring[i])) {
        if (!run.length && i > 0) run.push(ring[i - 1]);
        run.push(ring[i]);
      } else if (run.length) {
        run.push(ring[i]);
        out.push(run);
        run = [];
      }
    }
    if (run.length >= 2) out.push(run);
  }
  return out.map((l) => l.map(([lon, lat]) => [Number(lon.toFixed(4)), Number(lat.toFixed(4))] as LonLat));
}

function ringsOf(geojson: any): LonLat[][] {
  const rings: LonLat[][] = [];
  for (const f of geojson?.features || []) {
    const g = f?.geometry;
    const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) for (const ring of poly) rings.push(ring);
  }
  return rings;
}

/** Every coast segment, and which grid cells each one passes */
export type CoastIndex = { seg: Float64Array; cells: Map<number, number[]> };

const cellKey = (ix: number, iy: number) => ix * 100_000 + iy;

export function indexCoast(lines: LonLat[][]): CoastIndex {
  const n = lines.reduce((s, l) => s + Math.max(0, l.length - 1), 0);
  const seg = new Float64Array(n * 4);
  const cells = new Map<number, number[]>();
  let k = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++, k++) {
      const [x1, y1] = line[i - 1];
      const [x2, y2] = line[i];
      seg.set([x1, y1, x2, y2], k * 4);
      for (let ix = Math.floor(Math.min(x1, x2) / CELL_DEG); ix <= Math.floor(Math.max(x1, x2) / CELL_DEG); ix++) {
        for (let iy = Math.floor(Math.min(y1, y2) / CELL_DEG); iy <= Math.floor(Math.max(y1, y2) / CELL_DEG); iy++) {
          const key = cellKey(ix, iy);
          const list = cells.get(key);
          if (list) list.push(k);
          else cells.set(key, [k]);
        }
      }
    }
  }
  return { seg, cells };
}

/** Km from the point to the nearest coast, or Infinity when no coast is within `maxKm` */
export function kmToCoast(index: CoastIndex, lon: number, lat: number, maxKm: number): number {
  const ky = 111.32;
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const dLat = maxKm / ky;
  const dLon = maxKm / Math.max(kx, 1e-6);
  const seen = new Set<number>();
  let best = Infinity;
  for (let ix = Math.floor((lon - dLon) / CELL_DEG); ix <= Math.floor((lon + dLon) / CELL_DEG); ix++) {
    for (let iy = Math.floor((lat - dLat) / CELL_DEG); iy <= Math.floor((lat + dLat) / CELL_DEG); iy++) {
      for (const k of index.cells.get(cellKey(ix, iy)) || []) {
        if (seen.has(k)) continue;
        seen.add(k);
        // Point to segment, on a plane around the point
        const ax = (index.seg[k * 4] - lon) * kx;
        const ay = (index.seg[k * 4 + 1] - lat) * ky;
        const bx = (index.seg[k * 4 + 2] - lon) * kx;
        const by = (index.seg[k * 4 + 3] - lat) * ky;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best) best = d;
      }
    }
  }
  return best <= maxKm ? best : Infinity;
}

async function fetchCoast(file: string): Promise<CoastFile> {
  const lines: LonLat[][] = [];
  for (const url of SOURCES) {
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    lines.push(...coastLines(ringsOf(await res.json())));
  }
  const coast: CoastFile = { version: FILE_VERSION, source: SOURCES, fetchedAt: new Date().toISOString(), lines };
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(coast));
  return coast;
}

let loading: Promise<CoastIndex | null> | null = null;

/**
 * The coast index, read from the cache or fetched the first time. Null when it could not be had;
 * the caller then goes on without it, and the next call tries again after a while.
 */
export function coastIndex(): Promise<CoastIndex | null> {
  if (loading) return loading;
  const file = dataCache('land', 'coast.json');
  loading = (async () => {
    let coast: CoastFile | null = null;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved?.version === FILE_VERSION && Array.isArray(saved.lines)) coast = saved;
    } catch {
      /* not fetched yet */
    }
    coast ||= await fetchCoast(file);
    const index = indexCoast(coast.lines);
    console.log(`[land] coastline ready: ${index.seg.length / 4} segments`);
    return index;
  })().catch((e) => {
    console.warn('[land] coastline unavailable:', e?.message || e);
    // Try again in an hour
    setTimeout(() => {
      loading = null;
    }, 3600e3).unref?.();
    return null;
  });
  return loading;
}
