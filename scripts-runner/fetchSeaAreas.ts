/**
 * Two Geonorge datasets for the sea, both free to reuse:
 * - Forsvarets skyte- og øvingsfelt i sjø (Forsvarsbygg, NLOD), from the 2021 draft regulation, by WFS
 * - Dumpefelt i sjø (Kartverket, CC BY 4.0): dumping grounds, most for ammunition, none in use.
 *   There is no WFS, so the nationwide GML is ordered from Geonorge's download API (no login).
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { gmlPolygons, gmlText, polygonGeometry } from './gmlPolygons';

const FIRING_WFS =
  'https://wfs.geonorge.no/skwms1/wfs.ovingsfeltsjo?service=WFS&version=2.0.0&request=GetFeature' +
  '&typeNames=app:SkytefeltSj%C3%B8&srsName=urn:ogc:def:crs:EPSG::4326';
const DUMPING_UUID = 'd1b5217b-871d-4591-9597-a76f5a5668fc';
const ORDER_API = 'https://nedlasting.geonorge.no/api/order';
export const FIRING_FILE = 'skytefelt-sjo.geojson';
export const DUMPING_FILE = 'dumpefelt.geojson';
const META_FILE = 'sea-areas.meta.json';
const UA = { 'User-Agent': 'NorthWatch map (sea area sync, weekly)' };

export type SeaAreaFetchResult = { ok: boolean; firing?: number; dumping?: number; error?: string };

export function parseFiringRanges(xml: string): any[] {
  const out: any[] = [];
  for (const m of xml.matchAll(/<wfs:member>([\s\S]*?)<\/wfs:member>/g)) {
    const geometry = polygonGeometry(gmlPolygons(m[1]));
    if (!geometry) continue;
    out.push({
      type: 'Feature',
      geometry,
      properties: {
        id: gmlText(m[1], 'lokalId'),
        name: gmlText(m[1], 'skytefeltNavn'),
        origin: gmlText(m[1], 'opphav'),
      },
    });
  }
  return out;
}

export function parseDumpingGrounds(xml: string): any[] {
  const out: any[] = [];
  for (const m of xml.matchAll(/<app:Dumpefelt\b[^>]*>([\s\S]*?)<\/app:Dumpefelt>/g)) {
    const geometry = polygonGeometry(gmlPolygons(m[1]));
    if (!geometry) continue;
    const info = gmlText(m[1], 'informasjonNorsk');
    out.push({
      type: 'Feature',
      geometry,
      properties: {
        id: gmlText(m[1], 'lokalId'),
        // ammunisjon, båtvrak, muddermasser
        kind: gmlText(m[1], 'dumpefelttype'),
        info: info && info !== 'Dumping Ground' ? info : null,
        status: gmlText(m[1], 'sjøstatus'),
      },
    });
  }
  return out;
}

async function fetchDumpingGml(): Promise<string> {
  const res = await fetch(ORDER_API, {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderLines: [
        {
          metadataUuid: DUMPING_UUID,
          areas: [{ code: '0000', type: 'landsdekkende', name: 'Hele landet' }],
          projections: [{ code: '4258' }],
          formats: [{ name: 'GML' }],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Geonorge order: HTTP ${res.status}`);
  const order = await res.json();
  const url = order?.files?.find((f: any) => f?.status === 'ReadyForDownload')?.downloadUrl;
  if (!url) throw new Error('Geonorge order: no file ready');
  const zip = await fetch(url, { headers: UA });
  if (!zip.ok) throw new Error(`Geonorge download: HTTP ${zip.status}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dumpefelt-'));
  try {
    const zipPath = path.join(dir, 'dumpefelt.zip');
    fs.writeFileSync(zipPath, Buffer.from(await zip.arrayBuffer()));
    // One GML in the zip; unzip is on macOS and the GitHub runners
    return execFileSync('unzip', ['-p', zipPath, '*.gml'], { maxBuffer: 50 * 1024 * 1024 }).toString('utf8');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function readSeaAreasMeta(dir: string): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, META_FILE), 'utf8'));
  } catch {
    return null;
  }
}

function writeLayer(dir: string, file: string, features: any[], previous: number, what: string) {
  if (!features.length || (previous && features.length < previous * 0.6)) {
    throw new Error(`only ${features.length} ${what} read (had ${previous}); keeping the previous file`);
  }
  fs.writeFileSync(path.join(dir, file), JSON.stringify({ type: 'FeatureCollection', features }));
}

/** Both layers; one that fails keeps its previous file and the other is still written */
export async function fetchSeaAreasToFile(dir: string): Promise<SeaAreaFetchResult> {
  const before = readSeaAreasMeta(dir) || {};
  const result: SeaAreaFetchResult = { ok: true };
  const errors: string[] = [];
  try {
    const res = await fetch(FIRING_WFS, { headers: UA });
    if (!res.ok) throw new Error(`firing ranges: HTTP ${res.status}`);
    const features = parseFiringRanges(await res.text());
    writeLayer(dir, FIRING_FILE, features, before.firing || 0, 'firing ranges');
    result.firing = features.length;
  } catch (e: any) {
    errors.push(e?.message || String(e));
  }
  try {
    const features = parseDumpingGrounds(await fetchDumpingGml());
    writeLayer(dir, DUMPING_FILE, features, before.dumping || 0, 'dumping grounds');
    result.dumping = features.length;
  } catch (e: any) {
    errors.push(e?.message || String(e));
  }
  if (result.firing != null || result.dumping != null) {
    fs.writeFileSync(
      path.join(dir, META_FILE),
      JSON.stringify(
        {
          fetchedAt: new Date().toISOString(),
          firing: result.firing ?? before.firing ?? 0,
          dumping: result.dumping ?? before.dumping ?? 0,
        },
        null,
        2
      )
    );
  }
  if (errors.length) {
    result.ok = result.firing != null && result.dumping != null;
    result.error = errors.join('; ');
  }
  return result;
}
