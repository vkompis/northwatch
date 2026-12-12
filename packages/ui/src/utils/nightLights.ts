/**
 * Night lights from NASA GIBS (NightLightsLayer), cut to the North Atlantic and the Arctic Ocean.
 */
const GIBS_LAYER = 'VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance';
export const TILE = 256;

/**
 * Only the North Atlantic (as far as the ships are watched, from 54° N) and the Arctic Ocean
 * all the way round, as [west, south, east, north]. Tiles are cut to these boxes, and tiles
 * outside them are never fetched.
 */
export const NIGHT_LIGHT_BOUNDS: [number, number, number, number][] = [
  [-80, 54, 45, 85.0511],
  [45, 66, 180, 85.0511],
  [-180, 66, -80, 85.0511],
];

/** Yesterday in UTC: NASA builds each day's picture from the passes that day, so today's is still filling in */
export function nightLightsDay(now = new Date()): string {
  return new Date(now.getTime() - 24 * 3600e3).toISOString().slice(0, 10);
}

export function nightLightsTileUrl(day: string, z: number, x: number, y: number): string {
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${GIBS_LAYER}/default/${day}/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`;
}

const lonAt = (x: number, n: number) => (x / n) * 360 - 180;
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/**
 * The pixel rectangles of a tile that lie inside the boxes, as [x, y, width, height]. Boxes
 * aligned to longitude and latitude stay rectangles in web Mercator, so this is exact.
 */
export function visibleRects(z: number, x: number, y: number): [number, number, number, number][] {
  const n = 2 ** z;
  const west = lonAt(x, n);
  const east = lonAt(x + 1, n);
  const top = Math.PI * (1 - (2 * y) / n);
  const bottom = Math.PI * (1 - (2 * (y + 1)) / n);
  const rects: [number, number, number, number][] = [];
  for (const [w, s, e, nn] of NIGHT_LIGHT_BOUNDS) {
    const x0 = Math.max(0, ((Math.max(w, west) - west) / (east - west)) * TILE);
    const x1 = Math.min(TILE, ((Math.min(e, east) - west) / (east - west)) * TILE);
    const y0 = Math.max(0, ((top - Math.min(mercY(nn), top)) / (top - bottom)) * TILE);
    const y1 = Math.min(TILE, ((top - Math.max(mercY(s), bottom)) / (top - bottom)) * TILE);
    if (x1 > x0 && y1 > y0) rects.push([x0, y0, x1 - x0, y1 - y0]);
  }
  return rects;
}
