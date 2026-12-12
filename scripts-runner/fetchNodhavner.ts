/**
 * Kystverket's emergency harbours (nødhavner): places assessed in advance for bringing a ship
 * in distress to shelter, to avoid or limit acute pollution. About 420 along the coast and on
 * Svalbard, each with a fact sheet. Open data (NLOD 2.0) through Geonorge's WFS.
 * https://kartkatalog.geonorge.no/metadata/7d76ca2a-31c7-482c-8557-e477c9ac12a2
 */
import fs from 'fs';
import path from 'path';

const WFS =
  'https://wfs.geonorge.no/skwms1/wfs.nodhavner?service=WFS&version=2.0.0&request=GetFeature' +
  '&typeNames=app:N%C3%B8dhavn&srsName=urn:ogc:def:crs:EPSG::4326';
export const NODHAVNER_FILE = 'nodhavner.geojson';
const META_FILE = 'nodhavner.meta.json';

export type NodhavnFetchResult = { ok: boolean; featureCount?: number; error?: string };

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<app:${name}>([\\s\\S]*?)</app:${name}>`));
  const s = m?.[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  return s || null;
}

/** GeoJSON points from the WFS answer; in EPSG:4326 the GML gives "lat lon" */
export function parseNodhavnGml(xml: string): any[] {
  const out: any[] = [];
  for (const m of xml.matchAll(/<wfs:member>([\s\S]*?)<\/wfs:member>/g)) {
    const x = m[1];
    const pos = x.match(/<gml:pos>\s*(-?[\d.]+)\s+(-?[\d.]+)\s*<\/gml:pos>/);
    if (!pos) continue;
    const lat = Number(pos[1]);
    const lon = Number(pos[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const info = tag(x, 'informasjon') || '';
    const charts = info.match(/Sjøkart:\s*([^,]*(?:,\s*\d+)*)/)?.[1].trim() || null;
    const category = Number(tag(x, 'kategori'));
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5] },
      properties: {
        id: tag(x, 'uuid') || tag(x, 'lokalId'),
        name: tag(x, 'navn'),
        // 1 the largest ships, 2 the usual traffic, 3 up to 120 m; 99 not set
        category: [1, 2, 3].includes(category) ? category : null,
        county: tag(x, 'fylke'),
        municipality: tag(x, 'kommune'),
        iua: tag(x, 'iua'),
        charts: charts && charts !== '-' ? charts : null,
        factSheetUrl: tag(x, 'lenkeFaktaark'),
        updated: tag(x, 'oppdateringsdato'),
      },
    });
  }
  return out;
}

export function readNodhavnerMeta(dir: string): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, META_FILE), 'utf8'));
  } catch {
    return null;
  }
}

/** Replace the overlay file; a short or failed read keeps the previous one. */
export async function fetchNodhavnerToFile(dir: string): Promise<NodhavnFetchResult> {
  try {
    const res = await fetch(WFS, { headers: { 'User-Agent': 'NorthWatch map (emergency harbour sync, weekly)' } });
    if (!res.ok) throw new Error(`Kystverket nødhavner: HTTP ${res.status}`);
    const features = parseNodhavnGml(await res.text());
    const previous = readNodhavnerMeta(dir)?.featureCount || 0;
    if (!features.length || (previous && features.length < previous * 0.6)) {
      throw new Error(`only ${features.length} harbours read (had ${previous}); keeping the previous file`);
    }
    fs.writeFileSync(path.join(dir, NODHAVNER_FILE), JSON.stringify({ type: 'FeatureCollection', features }));
    fs.writeFileSync(
      path.join(dir, META_FILE),
      JSON.stringify({ fetchedAt: new Date().toISOString(), featureCount: features.length, source: WFS }, null, 2)
    );
    return { ok: true, featureCount: features.length };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}
