/**
 * Military aircraft that broadcast ADS-B, from adsb.lol's open feed of aircraft its community
 * tags as military (https://api.adsb.lol/v2/mil, ODbL, no key). Kept: those in the watched
 * area (the North Atlantic and the Baltic, as for ships) with a position. Russian aircraft
 * (ICAO addresses 140000–15FFFF) are marked, though they rarely broadcast.
 *
 * Credit adsb.lol (https://adsb.lol, data under ODbL).
 */
import axios from 'axios';
import { inWatchArea } from './aisstreamClient';

const FEED = 'https://api.adsb.lol/v2/mil';
/** Aircraft move fast; the feed is cheap. Ask at most once a minute */
const REFRESH_MS = 60_000;
/** A position older than this is not shown */
const MAX_POSITION_AGE_S = 300;

/** Russia's block of ICAO 24-bit addresses */
export function isRussianIcao(hex: string): boolean {
  const n = parseInt(hex, 16);
  return Number.isFinite(n) && n >= 0x140000 && n <= 0x15ffff;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** GeoJSON points for the aircraft in the watched area, from one answer of the feed */
export function militaryAircraftCollection(feed: any, nowMs = Date.now()) {
  const list: any[] = Array.isArray(feed?.ac) ? feed.ac : [];
  const at = num(feed?.now) ?? nowMs;
  const features = [];
  for (const a of list) {
    const lat = num(a?.lat);
    const lon = num(a?.lon);
    if (lat == null || lon == null || !inWatchArea(lat, lon)) continue;
    const age = num(a.seen_pos) ?? num(a.seen) ?? 0;
    if (age > MAX_POSITION_AGE_S) continue;
    const hex = String(a.hex || '').replace(/^~/, '').toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(hex)) continue;
    const onGround = a.alt_baro === 'ground';
    features.push({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [lon, lat] },
      properties: {
        hex,
        callsign: String(a.flight || '').trim() || null,
        registration: a.r || null,
        type: a.t || null,
        description: a.desc || null,
        operator: a.ownOp || null,
        altitudeFt: onGround ? 0 : num(a.alt_baro) ?? num(a.alt_geom),
        onGround: onGround ? 1 : 0,
        speedKn: num(a.gs),
        track: num(a.track) ?? num(a.true_heading) ?? num(a.mag_heading) ?? 0,
        squawk: a.squawk || null,
        russian: isRussianIcao(hex) ? 1 : 0,
        positionTime: new Date(at - age * 1000).toISOString(),
      },
    });
  }
  return {
    type: 'FeatureCollection' as const,
    features,
    meta: {
      source: 'adsb.lol',
      licence: 'ODbL',
      fetchedAt: new Date(at).toISOString(),
      worldwide: list.length,
      inArea: features.length,
    },
  };
}

type Collection = ReturnType<typeof militaryAircraftCollection>;
let cache: { data: Collection; fetchedAt: number } | null = null;
let inflight: Promise<Collection | null> | null = null;

/** The military aircraft now, asked at most once a minute; the last good answer if the feed fails */
export function getMilitaryAircraft(): Promise<Collection | null> {
  if (cache && Date.now() - cache.fetchedAt < REFRESH_MS) return Promise.resolve(cache.data);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const { data } = await axios.get(FEED, { timeout: 20_000 });
      const collection = militaryAircraftCollection(data);
      cache = { data: collection, fetchedAt: Date.now() };
      return collection;
    } catch (e: any) {
      console.warn('[adsb.lol] fetch failed', e?.message || String(e));
      return cache?.data ?? null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
