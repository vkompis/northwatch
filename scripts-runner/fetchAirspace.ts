/**
 * Norwegian airports and the no-drone zones around them.
 * - Zones: the 5 km zones from Avinor's public drone map (an ArcGIS feature service), where a
 *   drone needs the tower's permission. https://www.avinor.no/praktisk-info/drone/dronekart/
 * - Airports: OurAirports (public domain), the ones with a zone plus the larger airports.
 */
import fs from 'fs';
import path from 'path';

const AVINOR_ZONES =
  'https://services-eu1.arcgis.com/WCiVfG6duh6vR43N/arcgis/rest/services/Dronerestriksjonsomraader_gdb/FeatureServer/0/query';
const OURAIRPORTS_CSV = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
export const DRONE_ZONES_FILE = 'drone-zones.geojson';
export const AIRPORTS_FILE = 'airports-norway.geojson';
const META_FILE = 'airspace.meta.json';
const UA = { 'User-Agent': 'NorthWatch map (airport sync, weekly)' };

/** Airports that are also air force stations */
const AIR_FORCE_STATIONS: Record<string, string> = {
  ENOL: 'Ørland flystasjon',
  ENEV: 'Evenes flystasjon',
  ENRY: 'Rygge flystasjon',
  ENDU: 'Bardufoss flystasjon',
  ENGM: 'Gardermoen flystasjon',
};

export type AirspaceFetchResult = { ok: boolean; zones?: number; airports?: number; error?: string };

/** Raised when the files change shape, so the server fetches again instead of waiting two weeks */
export const AIRSPACE_DATA_VERSION = 2;

/**
 * Avinor's rules for drones at an air force station (the bullet lines in its contact text),
 * without the sentences that say whom to contact or how. Null for the other airports.
 */
export function stationNote(text: string): string | null {
  const bullets = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('•'))
    .map((l) =>
      l
        .slice(1)
        .split(/(?<=\.)\s+/)
        .filter((sentence) => !/kontakt|tlf|telefon|e-?post|@|\d{2}\s?\d{2}\s?\d{2}\s?\d{2}/i.test(sentence))
        .join(' ')
        .trim()
    )
    .filter((l) => l && !l.endsWith(':'));
  return bullets.length ? bullets.map((l) => `• ${l}`).join('\n') : null;
}

/** The 5 km zones, with what the card needs */
export function droneZoneFeatures(geojson: any): any[] {
  return (geojson?.features ?? [])
    .filter((f: any) => f?.geometry && f.properties?.Zone === '5km')
    .map((f: any) => {
      const p = f.properties;
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          icao: p.ICAO || null,
          iata: p.IATA || null,
          name: p.NAVN ? String(p.NAVN).trim() : null,
          // The airspace round the airport: CTR (control zone) or TIZ (traffic information zone)
          airspace: p.CTR_TIZ === 'CTR' || p.CTR_TIZ === 'TIZ' ? p.CTR_TIZ : null,
          // No phone numbers or e-mail addresses, only the rules at air force stations
          note: stationNote(String(p.KONTAKTDETALJER2 ?? '')),
          ninox: /NINOX/i.test(String(p.TEKST2 ?? '')),
        },
      };
    });
}

/** One CSV line, with quoted fields */
function csvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * Norwegian airports (Svalbard too) that have a drone zone, or are large or medium. Those with a
 * zone take Avinor's Norwegian name and the zone's fields, so the dot and the zone give one card.
 */
export function airportFeatures(csv: string, zones: Map<string, any>): any[] {
  const lines = csv.split(/\r?\n/);
  const head = csvRow(lines[0]);
  const col = (name: string) => head.indexOf(name);
  const [iIdent, iType, iName, iLat, iLon, iCountry, iTown, iIata, iGps] = [
    'ident',
    'type',
    'name',
    'latitude_deg',
    'longitude_deg',
    'iso_country',
    'municipality',
    'iata_code',
    'gps_code',
  ].map(col);
  const out: any[] = [];
  for (const line of lines.slice(1)) {
    if (!line.includes('"NO"') && !line.includes('"SJ"') && !/,(NO|SJ),/.test(line)) continue;
    const r = csvRow(line);
    if (r[iCountry] !== 'NO' && r[iCountry] !== 'SJ') continue;
    const icao = r[iGps] || r[iIdent];
    const big = r[iType] === 'large_airport' || r[iType] === 'medium_airport';
    const zone = zones.get(icao);
    if (!big && !zone) continue;
    const lat = Number(r[iLat]);
    const lon = Number(r[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5] },
      properties: {
        icao,
        iata: r[iIata] || zone?.iata || null,
        name: zone?.name || r[iName],
        town: r[iTown] || null,
        airForce: AIR_FORCE_STATIONS[icao] ?? null,
        droneZone: Boolean(zone),
        airspace: zone?.airspace ?? null,
        note: zone?.note ?? null,
        ninox: zone?.ninox ?? false,
      },
    });
  }
  return out;
}

export function readAirspaceMeta(dir: string): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, META_FILE), 'utf8'));
  } catch {
    return null;
  }
}

/** Both files; a short or failed read keeps the previous ones */
export async function fetchAirspaceToFile(dir: string): Promise<AirspaceFetchResult> {
  try {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: 'ICAO,IATA,NAVN,Zone,CTR_TIZ,KONTAKTDETALJER2,TEKST2',
      outSR: '4326',
      // ~10 m: the zones are 5 km round the runways
      maxAllowableOffset: '0.0001',
      geometryPrecision: '5',
      f: 'geojson',
    });
    const zr = await fetch(`${AVINOR_ZONES}?${params}`, { headers: UA });
    if (!zr.ok) throw new Error(`Avinor drone zones: HTTP ${zr.status}`);
    const zones = droneZoneFeatures(await zr.json());
    const ar = await fetch(OURAIRPORTS_CSV, { headers: UA });
    if (!ar.ok) throw new Error(`OurAirports: HTTP ${ar.status}`);
    const byIcao = new Map<string, any>(zones.filter((z) => z.properties.icao).map((z) => [z.properties.icao, z.properties]));
    const airports = airportFeatures(await ar.text(), byIcao);
    // And the other way: the zone's card gets the town and any air force station
    const towns = new Map<string, string | null>(airports.map((a) => [a.properties.icao, a.properties.town]));
    for (const z of zones) {
      z.properties.town = towns.get(z.properties.icao) ?? null;
      z.properties.airForce = AIR_FORCE_STATIONS[z.properties.icao] ?? null;
      z.properties.droneZone = true;
    }
    const before = readAirspaceMeta(dir) || {};
    if (zones.length < (before.zones || 1) * 0.6 || airports.length < (before.airports || 1) * 0.6) {
      throw new Error(`only ${zones.length} zones and ${airports.length} airports read; keeping the previous files`);
    }
    fs.writeFileSync(path.join(dir, DRONE_ZONES_FILE), JSON.stringify({ type: 'FeatureCollection', features: zones }));
    fs.writeFileSync(path.join(dir, AIRPORTS_FILE), JSON.stringify({ type: 'FeatureCollection', features: airports }));
    fs.writeFileSync(
      path.join(dir, META_FILE),
      JSON.stringify(
        { fetchedAt: new Date().toISOString(), version: AIRSPACE_DATA_VERSION, zones: zones.length, airports: airports.length },
        null,
        2
      )
    );
    return { ok: true, zones: zones.length, airports: airports.length };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}
