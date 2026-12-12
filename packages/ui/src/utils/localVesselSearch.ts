/**
 * Ship search without a server: the published copy has no search API, so the search box looks
 * through the ships already loaded in the browser. Digits match the start of an MMSI or IMO;
 * text matches the name, best first: the whole name, its start, the start of a word, anywhere.
 */

import type { VesselFeatureProps } from '../components/VesselLayer';
import type { VesselSearchHit } from '../components/VesselSearch';

const on = (x: unknown) => x === 1 || x === true;

function rank(v: VesselFeatureProps, q: string): number | null {
  if (/^\d+$/.test(q)) {
    if (v.mmsi === q || v.imo === q) return 0;
    if (q.length >= 3 && (v.mmsi.startsWith(q) || (v.imo ?? '').startsWith(q))) return 1;
    return null;
  }
  const name = String(v.name || '').toUpperCase();
  if (!name) return null;
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.includes(` ${q}`)) return 2;
  if (name.includes(q)) return 3;
  return null;
}

export function searchLoadedVessels(vessels: VesselFeatureProps[], query: string, limit = 12): VesselSearchHit[] {
  const q = query.trim().toUpperCase().replace(/\s+/g, ' ');
  if (q.length < 2) return [];
  const found: { v: VesselFeatureProps; r: number }[] = [];
  for (const v of vessels) {
    const r = rank(v, q);
    if (r != null) found.push({ v, r });
  }
  found.sort((a, b) => a.r - b.r || String(a.v.name).localeCompare(String(b.v.name), 'nb'));
  return found.slice(0, limit).map(({ v }) => ({
    mmsi: v.mmsi,
    vessel_name: v.name || null,
    imo: v.imo,
    lon: v.lon ?? 0,
    lat: v.lat ?? 0,
    sanctioned: on(v.sanctioned),
    shadowfleet: on(v.shadowfleet),
    sanctionedMaster: on(v.sanctionedMaster),
    spoofing: null,
    military: on(v.military),
    research: on(v.research),
    shipType: v.shipType,
    timestamp: v.timestamp,
    speed: v.speed,
    course: v.course,
    heading: v.heading,
    status: v.status,
    destination: v.destination,
    eta: v.eta,
  }));
}
