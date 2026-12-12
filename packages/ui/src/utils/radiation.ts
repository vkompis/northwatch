/**
 * Gamma dose rates measured by STUK's monitoring stations in Finland, from the Finnish
 * Meteorological Institute's open data (CC BY 4.0, WFS with CORS): the latest ten-minute
 * average at each station, including those in Lapland near the Kola Peninsula.
 */

export const RADIATION_URL =
  'https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=stuk::observations::external-radiation::latest::multipointcoverage';

/**
 * Background in Finland is about 0.05–0.3 µSv/h; rain and snowmelt can lift it for a while.
 * STUK's own alarm level is 0.4 µSv/h.
 */
export const RADIATION_ALARM = 0.4;
export type RadiationLevel = 'normal' | 'raised' | 'high';
export function radiationLevel(uSvPerHour: number): RadiationLevel {
  if (uSvPerHour >= 1) return 'high';
  if (uSvPerHour >= RADIATION_ALARM) return 'raised';
  return 'normal';
}

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

/**
 * Stations from FMI's multipoint coverage: the station names in order, a list of
 * "lat lon unixtime" positions, and one row of values per position (the first is the dose rate).
 */
export function radiationCollection(xml: string) {
  const names = [...xml.matchAll(/<gml:name>([^<]*)<\/gml:name>/g)].map((m) => decode(m[1].trim()));
  const positions = (xml.match(/<gmlcov:positions>([\s\S]*?)<\/gmlcov:positions>/)?.[1] ?? '').trim().split(/\s+/);
  const rows = (xml.match(/<gml:doubleOrNilReasonTupleList>([\s\S]*?)<\/gml:doubleOrNilReasonTupleList>/)?.[1] ?? '')
    .trim()
    .split(/\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  // The names list starts with names of the collection itself when there are more names than rows
  const offset = Math.max(0, names.length - rows.length);
  const features = [];
  for (let i = 0; i < rows.length; i++) {
    const lat = Number(positions[i * 3]);
    const lon = Number(positions[i * 3 + 1]);
    const t = Number(positions[i * 3 + 2]);
    const dose = Number(rows[i].split(/\s+/)[0]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(dose)) continue;
    features.push({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [lon, lat] },
      properties: {
        name: names[i + offset] ?? '',
        dose,
        level: radiationLevel(dose),
        time: Number.isFinite(t) ? new Date(t * 1000).toISOString() : null,
      },
    });
  }
  return { type: 'FeatureCollection' as const, features };
}
