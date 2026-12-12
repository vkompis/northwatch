/**
 * Polygons and lines out of GML, without an XML library. In EPSG:4326 and 4258 (as urn) the
 * GML gives "lat lon"; GeoJSON wants [lon, lat].
 */

/** The text of <app:name>…</app:name> (or another namespace's), unescaped, or null */
export function gmlText(xml: string, name: string, ns = 'app'): string | null {
  const m = xml.match(new RegExp(`<${ns}:${name}>([\\s\\S]*?)</${ns}:${name}>`));
  const s = m?.[1]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
  return s || null;
}

function ring(posList: string): number[][] {
  const n = posList.trim().split(/\s+/).map(Number);
  const out: number[][] = [];
  // ~1 m: plenty for a map
  for (let i = 0; i + 1 < n.length; i += 2) out.push([Math.round(n[i + 1] * 1e5) / 1e5, Math.round(n[i] * 1e5) / 1e5]);
  return out;
}

/** Every polygon in a feature's GML (Polygon or Surface patches), with holes */
export function gmlPolygons(xml: string): number[][][][] {
  const polygons: number[][][][] = [];
  for (const p of xml.matchAll(/<gml:(?:Polygon|PolygonPatch)\b[\s\S]*?<\/gml:(?:Polygon|PolygonPatch)>/g)) {
    const block = p[0];
    const outer = block.match(/<gml:exterior>[\s\S]*?<gml:posList[^>]*>([^<]+)<\/gml:posList>/);
    if (!outer) continue;
    const rings = [ring(outer[1])];
    for (const h of block.matchAll(/<gml:interior>[\s\S]*?<gml:posList[^>]*>([^<]+)<\/gml:posList>/g)) rings.push(ring(h[1]));
    if (rings[0].length >= 4) polygons.push(rings);
  }
  return polygons;
}

/** Every line in a feature's GML: a LineString, or the parts of a MultiCurve */
export function gmlLines(xml: string): number[][][] {
  const lines: number[][][] = [];
  for (const l of xml.matchAll(/<gml:LineString\b[^>]*>\s*<gml:posList[^>]*>([^<]+)<\/gml:posList>/g)) {
    // Rounding can leave the same point twice in a row
    const line = ring(l[1]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    if (line.length >= 2) lines.push(line);
  }
  return lines;
}

/** A GeoJSON geometry for those lines, or null when there are none */
export function lineGeometry(lines: number[][][]): any {
  if (!lines.length) return null;
  return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
}

/** A GeoJSON geometry for those polygons, or null when there are none */
export function polygonGeometry(polygons: number[][][][]): any {
  if (!polygons.length) return null;
  return polygons.length === 1
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons };
}
