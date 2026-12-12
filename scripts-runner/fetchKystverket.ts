/**
 * Kystverket's datasets, open data (NLOD 2.0), from Kystverket's own WFS:
 * - Hovedled og biled: the main and secondary fairways set by the fairway regulation
 *   (farledsforskriften), as lines.
 *   https://kartkatalog.geonorge.no/metadata/8ff1538a-a93c-4391-8d6f-3555fc37819c
 * - ISPS havneanlegg: port facilities that take ships in international traffic, and so fall
 *   under the ISPS code for port security. No contact details are kept.
 *   https://kartkatalog.geonorge.no/metadata/dc9b4d63-8597-4971-92a4-9f665abc3e21
 * - Trafikkseparasjonssystem and the recommended routes between them, set by the
 *   sjøtrafikkforskriften: where large ships in transit along the coast are to sail.
 * - LNG omlasting: the places off Honningsvåg approved for moving LNG from ship to ship, with
 *   their 540 and 840 m safety zones.
 * - Losbordingsfelt: where pilots board, so a ship waiting there is waiting for its pilot.
 */
import fs from 'fs';
import path from 'path';
import { gmlLines, gmlPolygons, gmlText, lineGeometry, polygonGeometry } from './gmlPolygons';

const WFS =
  'https://services.kystverket.no/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature' +
  '&srsName=urn:ogc:def:crs:EPSG::4326&typeName=';
/** Kystverket's names for the layers: "GJELDENDE-Hovedled og biled" and "ISPS havneanlegg" */
const FAIRWAY_LAYER = 'layer_552';
const ISPS_LAYER = 'layer_420';
/** "TSS områder", "Anbefalte ruter 2021", "LNG omlasting" (+ its two safety zones), "Losbordingsfelt" */
const TSS_LAYER = 'layer_706';
const ROUTE_LAYER = 'layer_702';
const LNG_LAYER = 'layer_521';
const LNG_ZONE_LAYERS = { 540: 'layer_522', 840: 'layer_523' } as const;
const PILOT_LAYER = 'layer_29';
export const FAIRWAY_FILE = 'hovedled-biled.geojson';
export const ISPS_FILE = 'isps-havneanlegg.geojson';
export const TSS_FILE = 'trafikkseparasjon.geojson';
export const LNG_FILE = 'lng-omlasting.geojson';
export const PILOT_FILE = 'losbordingsfelt.geojson';
const META_FILE = 'kystverket.meta.json';
const UA = { 'User-Agent': 'NorthWatch map (Kystverket sync, weekly)' };

/** What each file is called in the meta, and so in the log */
const COUNTS = ['fairways', 'isps', 'tss', 'lng', 'pilot'] as const;
type CountKey = (typeof COUNTS)[number];

export type KystverketFetchResult = { ok: boolean; error?: string } & Partial<Record<CountKey, number>>;

/** Raised when the files change, so the server fetches again instead of waiting two weeks */
export const KYSTVERKET_DATA_VERSION = 2;

/** The features of one layer in a MapServer WFS answer */
function wfsMembers(xml: string, layer: string): string[] {
  return [...xml.matchAll(new RegExp(`<ms:${layer}\\b[^>]*>([\\s\\S]*?)</ms:${layer}>`, 'g'))].map((m) => m[1]);
}

export function parseFairways(xml: string): any[] {
  const out: any[] = [];
  for (const x of wfsMembers(xml, FAIRWAY_LAYER)) {
    const geometry = lineGeometry(gmlLines(x));
    if (!geometry) continue;
    const type = gmlText(x, 'farledtype', 'ms')?.toLowerCase();
    const number = Number(gmlText(x, 'farlednummer', 'ms'));
    out.push({
      type: 'Feature',
      geometry,
      properties: {
        name: gmlText(x, 'navn', 'ms'),
        kind: type === 'hovedled' || type === 'biled' ? type : null,
        number: Number.isInteger(number) && number > 0 ? number : null,
      },
    });
  }
  return out;
}

/** Kystverket's words for what a facility handles, as they read in a sentence */
const FACILITY_FUNCTIONS: Record<string, string> = {
  'annet offshore': 'annen offshore',
  // Sic in the register
  'offshore forskyning': 'offshore forsyning',
  kjemikalie: 'kjemikalier',
};

export function parseIspsFacilities(xml: string): any[] {
  const out: any[] = [];
  for (const x of wfsMembers(xml, ISPS_LAYER)) {
    const pos = x.match(/<gml:pos[^>]*>\s*(-?[\d.]+)\s+(-?[\d.]+)\s*<\/gml:pos>/);
    if (!pos) continue;
    const lat = Number(pos[1]);
    const lon = Number(pos[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const functions = (gmlText(x, 'functionsnor', 'ms') || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .map((s) => FACILITY_FUNCTIONS[s] ?? s);
    const owner = gmlText(x, 'ownertypenor', 'ms')?.toLowerCase();
    // Owner and operator companies are left out, and the register has no people or contact details
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5] },
      properties: {
        // The facility's number in IMO's register (GISIS), e.g. NOAHM-0001
        id: gmlText(x, 'portfacilityno', 'ms'),
        name: gmlText(x, 'locationnamenor', 'ms'),
        port: gmlText(x, 'harbour', 'ms'),
        functions: [...new Set(functions)].join(', ') || null,
        owner: owner === 'offentlig' || owner === 'privat' ? owner : null,
        status: gmlText(x, 'portfacilitystatusnor', 'ms'),
        municipality: gmlText(x, 'councilname', 'ms'),
        county: gmlText(x, 'countyname', 'ms'),
      },
    });
  }
  return out;
}

/** A point feature's position, "lat lon" in the GML */
function gmlPoint(x: string): [number, number] | null {
  const pos = x.match(/<gml:pos[^>]*>\s*(-?[\d.]+)\s+(-?[\d.]+)\s*<\/gml:pos>/);
  const lat = Number(pos?.[1]);
  const lon = Number(pos?.[2]);
  return pos && Number.isFinite(lat) && Number.isFinite(lon)
    ? [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]
    : null;
}

/** Polygons inside Norway's waters; the register has a stray copy of some zones at 0° N */
function seaPolygons(x: string): number[][][][] {
  return gmlPolygons(x).filter((rings) => rings[0].every(([lon, lat]) => lat > 55 && lat < 85 && lon > -15 && lon < 40));
}

const TSS_PARTS: Record<string, string> = {
  seilingsled: 'lane',
  separasjonssone: 'separation',
  aktsomhetsområde: 'caution',
};

/**
 * The traffic separation schemes (lanes, the zones between them, areas to take care in) and
 * the recommended routes that join them up, as one file: `kind` is lane, separation, caution
 * or route, `system` the scheme's name in the regulation.
 */
export function parseTrafficSeparation(tssXml: string, routeXml: string): any[] {
  const out: any[] = [];
  for (const x of wfsMembers(tssXml, TSS_LAYER)) {
    const geometry = polygonGeometry(seaPolygons(x));
    const kind = TSS_PARTS[(gmlText(x, 'objekttype', 'ms') || '').toLowerCase()];
    if (!geometry || !kind) continue;
    out.push({ type: 'Feature', geometry, properties: { kind, system: gmlText(x, 'tss_navn', 'ms') } });
  }
  for (const x of wfsMembers(routeXml, ROUTE_LAYER)) {
    const geometry = lineGeometry(gmlLines(x));
    if (!geometry) continue;
    out.push({
      type: 'Feature',
      geometry,
      properties: {
        kind: 'route',
        // "Anbefalt seilingsrute mellom trafikkseparasjonssystemene Utenfor Vardø og Utenfor Slettnes"
        name: gmlText(x, 'omraadenav', 'ms'),
        system: gmlText(x, 'tss_navn', 'ms'),
        regulation: gmlText(x, 'forskrifts', 'ms'),
      },
    });
  }
  return out;
}

/** The LNG ship-to-ship places as points, and each one's safety zones (540 and 840 m) */
export function parseLngTransfer(pointXml: string, zoneXml: Record<540 | 840, string>): any[] {
  const sites: { name: string; at: [number, number] }[] = [];
  for (const x of wfsMembers(pointXml, LNG_LAYER)) {
    const at = gmlPoint(x);
    const name = gmlText(x, 'name', 'ms');
    if (at && name) sites.push({ name, at });
  }
  const out: any[] = sites.map((s) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: s.at },
    properties: { kind: 'site', name: s.name },
  }));
  for (const radius of [540, 840] as const) {
    const seen = new Set<string>();
    for (const x of wfsMembers(zoneXml[radius], LNG_ZONE_LAYERS[radius])) {
      for (const rings of seaPolygons(x)) {
        // The register has some zones two or three times over
        const key = rings[0].slice(0, 3).join(';');
        if (seen.has(key)) continue;
        seen.add(key);
        // The zones round a place: named after the place nearest their middle
        const n = rings[0].length;
        const mid = rings[0].reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
        const site = sites
          .map((s) => ({ s, d: Math.hypot((s.at[0] - mid[0]) * Math.cos((mid[1] * Math.PI) / 180), s.at[1] - mid[1]) }))
          .sort((a, b) => a.d - b.d)[0];
        out.push({
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: rings },
          properties: { kind: 'zone', name: site && site.d < 0.03 ? site.s.name : null, radius },
        });
      }
    }
  }
  return out;
}

/**
 * The register's limits read "Max LOA 1103, Kun etter avtale1": footnote numbers stuck to the
 * words (and to the 110 m), from a table that is not in the data
 */
export function pilotNote(text: string | null): string | null {
  if (!text) return null;
  const s = text
    .replace(/Max LOA (\d{3})\d\b/gi, 'største lengde $1 m')
    .replace(/([a-zæøå])\d\b/gi, '$1')
    .replace(/(\d)\.(\d{3})\s*BT/g, '$1 $2 BT')
    .replace(/\s*>\s*/g, ' over ')
    .replace(/, (\p{Lu})/gu, (_, c: string) => `, ${c.toLowerCase()}`)
    .trim();
  return s ? s[0].toUpperCase() + s.slice(1) : null;
}

export function parsePilotBoarding(xml: string): any[] {
  const out: any[] = [];
  for (const x of wfsMembers(xml, PILOT_LAYER)) {
    const at = gmlPoint(x);
    const name = gmlText(x, 'losbordingsfelt', 'ms');
    if (!at || !name) continue;
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at },
      properties: {
        name,
        municipality: gmlText(x, 'kommune', 'ms'),
        note: pilotNote(gmlText(x, 'merknad_begrensning', 'ms')),
        detail: gmlText(x, 'merknad2', 'ms'),
      },
    });
  }
  return out;
}

export function readKystverketMeta(dir: string): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, META_FILE), 'utf8'));
  } catch {
    return null;
  }
}

async function getLayer(layer: string): Promise<string> {
  const res = await fetch(WFS + layer, { headers: UA });
  if (!res.ok) throw new Error(`Kystverket WFS ${layer}: HTTP ${res.status}`);
  return res.text();
}

function writeLayer(dir: string, file: string, features: any[], previous: number, what: string) {
  if (!features.length || (previous && features.length < previous * 0.6)) {
    throw new Error(`only ${features.length} ${what} read (had ${previous}); keeping the previous file`);
  }
  fs.writeFileSync(path.join(dir, file), JSON.stringify({ type: 'FeatureCollection', features }));
}

/** Every file; one that fails keeps its previous copy and the others are still written */
export async function fetchKystverketToFile(dir: string): Promise<KystverketFetchResult> {
  const before = readKystverketMeta(dir) || {};
  const result: KystverketFetchResult = { ok: true };
  const errors: string[] = [];
  fs.mkdirSync(dir, { recursive: true });
  const jobs: { key: CountKey; file: string; what: string; read: () => Promise<any[]> }[] = [
    { key: 'fairways', file: FAIRWAY_FILE, what: 'fairways', read: async () => parseFairways(await getLayer(FAIRWAY_LAYER)) },
    { key: 'isps', file: ISPS_FILE, what: 'ISPS port facilities', read: async () => parseIspsFacilities(await getLayer(ISPS_LAYER)) },
    {
      key: 'tss',
      file: TSS_FILE,
      what: 'traffic separation parts and routes',
      read: async () => parseTrafficSeparation(await getLayer(TSS_LAYER), await getLayer(ROUTE_LAYER)),
    },
    {
      key: 'lng',
      file: LNG_FILE,
      what: 'LNG transfer places and zones',
      read: async () =>
        parseLngTransfer(await getLayer(LNG_LAYER), {
          540: await getLayer(LNG_ZONE_LAYERS[540]),
          840: await getLayer(LNG_ZONE_LAYERS[840]),
        }),
    },
    { key: 'pilot', file: PILOT_FILE, what: 'pilot boarding places', read: async () => parsePilotBoarding(await getLayer(PILOT_LAYER)) },
  ];
  // One at a time: a public server
  for (const job of jobs) {
    try {
      const features = await job.read();
      writeLayer(dir, job.file, features, before[job.key] || 0, job.what);
      result[job.key] = features.length;
    } catch (e: any) {
      errors.push(`${job.key}: ${e?.message || String(e)}`);
    }
  }
  if (COUNTS.some((k) => result[k] != null)) {
    const counts = Object.fromEntries(COUNTS.map((k) => [k, result[k] ?? before[k] ?? 0]));
    fs.writeFileSync(
      path.join(dir, META_FILE),
      JSON.stringify(
        {
          fetchedAt: new Date().toISOString(),
          // Only when all came through, so a missing layer is tried again at the next start
          version: errors.length ? before.version ?? null : KYSTVERKET_DATA_VERSION,
          ...counts,
        },
        null,
        2
      )
    );
  }
  if (errors.length) {
    result.ok = false;
    result.error = errors.join('; ');
  }
  return result;
}
