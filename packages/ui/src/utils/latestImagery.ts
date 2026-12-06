/**
 * The newest Sentinel image over a point, from the Copernicus Data Space catalogue (free, no
 * key, open to any web page), and a Copernicus Browser link that opens on that day.
 * Sentinel-1 is radar: it sees through cloud and the polar night. Sentinel-2 is optical: only
 * images with at most 30 % cloud count, and there are none in the polar night.
 */

export type Imagery = 'sentinel-1' | 'sentinel-2';

const CATALOGUE = 'https://catalogue.dataspace.copernicus.eu/odata/v1/Products';

/**
 * Copernicus Browser's "VV – decibel gamma0, orthorectified" layer for Sentinel-1 IW: the radar
 * view radar links open on (scripts-runner/darkVessels.ts uses the same).
 */
export const SENTINEL1_LAYER_ID = 'IW-DV-VV-DECIBEL-GAMMA0-ORTHORECTIFIED';
const LOOKBACK_DAYS = 60;
const MAX_CLOUD = 30;

const point = (lon: number, lat: number) =>
  `OData.CSC.Intersects(area=geography'SRID=4326;POINT(${lon.toFixed(5)} ${lat.toFixed(5)})')`;

/** Catalogue filter: what Copernicus Browser shows as Sentinel-1 IW VV/VH or Sentinel-2 L2A */
export function imageryFilter(kind: Imagery, lon: number, lat: number, since: Date): string {
  const after = `ContentDate/Start gt ${since.toISOString()}`;
  if (kind === 'sentinel-1') {
    return `Collection/Name eq 'SENTINEL-1' and contains(Name,'_IW_GRDH_1SDV') and ${point(lon, lat)} and ${after}`;
  }
  return (
    `Collection/Name eq 'SENTINEL-2' and ` +
    `Attributes/OData.CSC.StringAttribute/any(att:att/Name eq 'productType' and att/OData.CSC.StringAttribute/Value eq 'S2MSI2A') and ` +
    `Attributes/OData.CSC.DoubleAttribute/any(att:att/Name eq 'cloudCover' and att/OData.CSC.DoubleAttribute/Value le ${MAX_CLOUD}) and ` +
    `${point(lon, lat)} and ${after}`
  );
}

/**
 * Whole zoom level where the map has about `metresPerPixel` at this latitude (Web Mercator
 * stretches towards the poles). At ~3.9 m a pixel, Copernicus Browser's scale bar reads about
 * 300 m and the screen shows a port and its quays, some 5 km across.
 */
export function zoomForMetresPerPixel(lat: number, metresPerPixel = 3.9): number {
  const z = Math.log2((156543.03 * Math.cos((lat * Math.PI) / 180)) / metresPerPixel);
  return Math.max(1, Math.min(18, Math.round(z)));
}

/** Copernicus Browser on one day's images at the point */
export function copernicusDayUrl(kind: Imagery, lon: number, lat: number, day: string, zoom = 13): string {
  const params = new URLSearchParams({
    zoom: String(zoom),
    lat: lat.toFixed(5),
    lng: lon.toFixed(5),
    themeId: 'DEFAULT-THEME',
    datasetId: kind === 'sentinel-1' ? 'S1_CDAS_IW_VVVH' : 'S2_L2A_CDAS',
    fromTime: `${day}T00:00:00.000Z`,
    toTime: `${day}T23:59:59.999Z`,
    dateMode: 'SINGLE',
  });
  if (kind === 'sentinel-1') {
    params.set('layerId', SENTINEL1_LAYER_ID);
  } else {
    params.set('layerId', '1_TRUE_COLOR');
    params.set('cloudCoverage', String(MAX_CLOUD));
  }
  return `https://browser.dataspace.copernicus.eu/?${params}`;
}

/** The day (UTC, YYYY-MM-DD) of the newest image over the point in the last 60 days, or null */
export async function latestImageDay(
  kind: Imagery,
  lon: number,
  lat: number,
  opts: { now?: Date; signal?: AbortSignal } = {}
): Promise<string | null> {
  const since = new Date((opts.now ?? new Date()).getTime() - LOOKBACK_DAYS * 86400e3);
  const q = new URLSearchParams({
    $filter: imageryFilter(kind, lon, lat, since),
    $orderby: 'ContentDate/Start desc',
    $top: '1',
    $select: 'ContentDate',
  });
  const res = await fetch(`${CATALOGUE}?${q}`, { signal: opts.signal });
  if (!res.ok) throw new Error(`Copernicus catalogue HTTP ${res.status}`);
  const start = (await res.json())?.value?.[0]?.ContentDate?.Start;
  return typeof start === 'string' && /^\d{4}-\d{2}-\d{2}/.test(start) ? start.slice(0, 10) : null;
}
