/**
 * Two of Kystverket's datasets, both open data (NLOD 2.0), from Kystverket's own WFS:
 * - Hovedled og biled: the main and secondary fairways set by the fairway regulation
 *   (farledsforskriften), as lines.
 *   https://kartkatalog.geonorge.no/metadata/8ff1538a-a93c-4391-8d6f-3555fc37819c
 * - ISPS havneanlegg: port facilities that take ships in international traffic, and so fall
 *   under the ISPS code for port security. No contact details are kept.
 *   https://kartkatalog.geonorge.no/metadata/dc9b4d63-8597-4971-92a4-9f665abc3e21
 */
import fs from 'fs';
import path from 'path';
import { gmlLines, gmlText, lineGeometry } from './gmlPolygons';

const WFS =
  'https://services.kystverket.no/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature' +
  '&srsName=urn:ogc:def:crs:EPSG::4326&typeName=';
/** Kystverket's names for the layers: "GJELDENDE-Hovedled og biled" and "ISPS havneanlegg" */
const FAIRWAY_LAYER = 'layer_552';
const ISPS_LAYER = 'layer_420';
export const FAIRWAY_FILE = 'hovedled-biled.geojson';
export const ISPS_FILE = 'isps-havneanlegg.geojson';
const META_FILE = 'kystverket.meta.json';
const UA = { 'User-Agent': 'NorthWatch map (Kystverket sync, weekly)' };

export type KystverketFetchResult = { ok: boolean; fairways?: number; isps?: number; error?: string };

/** Raised when the files change, so the server fetches again instead of waiting two weeks */
export const KYSTVERKET_DATA_VERSION = 1;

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

/** Both layers; one that fails keeps its previous file and the other is still written */
export async function fetchKystverketToFile(dir: string): Promise<KystverketFetchResult> {
  const before = readKystverketMeta(dir) || {};
  const result: KystverketFetchResult = { ok: true };
  const errors: string[] = [];
  fs.mkdirSync(dir, { recursive: true });
  try {
    const features = parseFairways(await getLayer(FAIRWAY_LAYER));
    writeLayer(dir, FAIRWAY_FILE, features, before.fairways || 0, 'fairways');
    result.fairways = features.length;
  } catch (e: any) {
    errors.push(e?.message || String(e));
  }
  try {
    const features = parseIspsFacilities(await getLayer(ISPS_LAYER));
    writeLayer(dir, ISPS_FILE, features, before.isps || 0, 'ISPS port facilities');
    result.isps = features.length;
  } catch (e: any) {
    errors.push(e?.message || String(e));
  }
  if (result.fairways != null || result.isps != null) {
    fs.writeFileSync(
      path.join(dir, META_FILE),
      JSON.stringify(
        {
          fetchedAt: new Date().toISOString(),
          // Only when both came through, so a missing layer is tried again at the next start
          version: errors.length ? before.version ?? null : KYSTVERKET_DATA_VERSION,
          fairways: result.fairways ?? before.fairways ?? 0,
          isps: result.isps ?? before.isps ?? 0,
        },
        null,
        2
      )
    );
  }
  if (errors.length) {
    result.ok = result.fairways != null && result.isps != null;
    result.error = errors.join('; ');
  }
  return result;
}
