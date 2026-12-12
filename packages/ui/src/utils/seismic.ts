/**
 * Earthquakes and explosions from the EMSC catalogue (seismicportal.eu, FDSN event service,
 * open with CORS), kept to the North Atlantic and the Arctic Ocean (northArea.ts). The Nordic
 * networks (NORSAR, Bergen) report into it, so small events off Norway and Svalbard are there.
 */
import { inNorthArea } from './northArea';

export const SEISMIC_DAYS = 30;

export function seismicUrl(now = new Date(), days = SEISMIC_DAYS): string {
  const start = new Date(now.getTime() - days * 24 * 3600e3).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    format: 'json',
    start,
    minlat: '54',
    maxlat: '90',
    minlon: '-180',
    maxlon: '180',
    limit: '2000',
  });
  return `https://www.seismicportal.eu/fdsnws/event/1/query?${params}`;
}

/**
 * EMSC event types: the second letter says what it was (e earthquake, x explosion, m mining
 * or induced, r rock burst), the first whether known (k) or suspected (s).
 */
export function seismicKind(evtype: unknown): 'earthquake' | 'explosion' | 'other' {
  const t = String(evtype ?? '').toLowerCase();
  if (t.endsWith('x')) return 'explosion';
  if (!t || t.endsWith('e')) return 'earthquake';
  return 'other';
}

const KIND_LABEL: Record<string, string> = {
  ke: 'Jordskjelv',
  se: 'Mulig jordskjelv',
  kx: 'Eksplosjon',
  sx: 'Mulig eksplosjon',
  km: 'Gruve- eller menneskeskapt skjelv',
  sm: 'Mulig gruve- eller menneskeskapt skjelv',
  kr: 'Fjellskred eller bergslag',
  sr: 'Mulig fjellskred eller bergslag',
};

export function seismicKindLabel(evtype: unknown): string {
  return KIND_LABEL[String(evtype ?? '').toLowerCase()] ?? 'Seismisk hendelse';
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Points for the events in the northern area, newest first */
export function seismicCollection(body: any) {
  const features = [];
  for (const f of Array.isArray(body?.features) ? body.features : []) {
    const [lon, lat, depth] = f?.geometry?.coordinates ?? [];
    if (num(lon) == null || num(lat) == null || !inNorthArea(lon, lat)) continue;
    const p = f.properties ?? {};
    features.push({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [lon, lat] },
      properties: {
        id: String(p.unid ?? f.id ?? ''),
        mag: num(p.mag),
        magType: p.magtype ?? null,
        region: p.flynn_region ?? null,
        time: p.time ?? null,
        // EMSC gives depth as a negative height
        depthKm: num(depth) == null ? null : Math.abs(depth),
        evtype: p.evtype ?? null,
        kind: seismicKind(p.evtype),
        agency: p.auth ?? null,
      },
    });
  }
  features.sort((a, b) => String(b.properties.time).localeCompare(String(a.properties.time)));
  return { type: 'FeatureCollection' as const, features };
}
