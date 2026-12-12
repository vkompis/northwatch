/**
 * Three Geonorge datasets for the sea, all free to reuse:
 * - Forsvarets skyte- og øvingsfelt i sjø (Forsvarsbygg, NLOD), from the 2021 draft regulation, by WFS
 * - Dumpefelt i sjø (Kartverket, CC BY 4.0): dumping grounds, most for ammunition, none in use
 * - Ankringsområder (Kystverket, NLOD 2.0): where ships anchor, and where ships and rigs are laid up
 * The last two have no WFS, so the nationwide GML is ordered from Geonorge's download API (no login).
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
const ANCHORAGE_UUID = 'd6a20e09-fa68-4d57-ab43-c22e755ff60a';
const ORDER_API = 'https://nedlasting.geonorge.no/api/order';
export const FIRING_FILE = 'skytefelt-sjo.geojson';
export const DUMPING_FILE = 'dumpefelt.geojson';
export const ANCHORAGE_FILE = 'ankringsomrader.geojson';
const META_FILE = 'sea-areas.meta.json';
const UA = { 'User-Agent': 'NorthWatch map (sea area sync, weekly)' };

export type SeaAreaFetchResult = {
  ok: boolean;
  firing?: number;
  dumping?: number;
  anchorage?: number;
  error?: string;
};

/** Raised when the files change, so the server fetches again instead of waiting two weeks */
export const SEA_AREAS_DATA_VERSION = 2;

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

/** Kystverket's three kinds, each with its own name, id and class (1 is the most used, 3 the least) */
const ANCHORAGE_KINDS = [
  { tag: 'AnkringsområdeForSjøtransport', kind: 'anchorage', prefix: 'ankring', classTag: 'ankerKlassifisering' },
  { tag: 'OpplagsområdeForSjøtransport', kind: 'layup', prefix: 'opplag', classTag: 'opplagKlassifisering' },
  { tag: 'RiggområdeISjø', kind: 'rig', prefix: 'rigg', classTag: 'riggKlassifisering' },
] as const;

export function parseAnchorages(xml: string): any[] {
  const out: any[] = [];
  for (const k of ANCHORAGE_KINDS) {
    // Not \b: "RiggområdeISjø" ends in a letter that is not a word character to a RegExp
    for (const m of xml.matchAll(new RegExp(`<app:${k.tag}(?=[\\s>])[^>]*>([\\s\\S]*?)</app:${k.tag}>`, 'g'))) {
      const geometry = polygonGeometry(gmlPolygons(m[1]));
      if (!geometry) continue;
      const level = Number(gmlText(m[1], k.classTag));
      out.push({
        type: 'Feature',
        geometry,
        properties: {
          id: gmlText(m[1], `${k.prefix}Id`),
          kind: k.kind,
          name: gmlText(m[1], `${k.prefix}Navn`),
          level: level >= 1 && level <= 3 ? level : null,
        },
      });
    }
  }
  return out;
}

/** The nationwide GML of a Geonorge dataset, through the download API */
async function orderGeonorgeGml(metadataUuid: string): Promise<string> {
  const res = await fetch(ORDER_API, {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderLines: [
        {
          metadataUuid,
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geonorge-'));
  try {
    const zipPath = path.join(dir, 'download.zip');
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

/** All three layers; one that fails keeps its previous file and the others are still written */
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
    const features = parseDumpingGrounds(await orderGeonorgeGml(DUMPING_UUID));
    writeLayer(dir, DUMPING_FILE, features, before.dumping || 0, 'dumping grounds');
    result.dumping = features.length;
  } catch (e: any) {
    errors.push(e?.message || String(e));
  }
  try {
    const features = parseAnchorages(await orderGeonorgeGml(ANCHORAGE_UUID));
    writeLayer(dir, ANCHORAGE_FILE, features, before.anchorage || 0, 'anchorages');
    result.anchorage = features.length;
  } catch (e: any) {
    errors.push(e?.message || String(e));
  }
  if (result.firing != null || result.dumping != null || result.anchorage != null) {
    fs.writeFileSync(
      path.join(dir, META_FILE),
      JSON.stringify(
        {
          fetchedAt: new Date().toISOString(),
          // Only when all three came through, so a missing layer is tried again at the next start
          version: errors.length ? before.version ?? null : SEA_AREAS_DATA_VERSION,
          firing: result.firing ?? before.firing ?? 0,
          dumping: result.dumping ?? before.dumping ?? 0,
          anchorage: result.anchorage ?? before.anchorage ?? 0,
        },
        null,
        2
      )
    );
  }
  if (errors.length) {
    result.ok = result.firing != null && result.dumping != null && result.anchorage != null;
    result.error = errors.join('; ');
  }
  return result;
}
