/**
 * The North Atlantic (as far as the ships are watched, from 54° N) and the Arctic Ocean all
 * the way round, as [west, south, east, north]. The night lights and the earthquakes keep to it.
 */
export const NORTH_AREA_BOUNDS: [number, number, number, number][] = [
  [-80, 54, 45, 85.0511],
  [45, 66, 180, 85.0511],
  [-180, 66, -80, 85.0511],
];

/** Inside the boxes; north of the Mercator edge counts as inside */
export function inNorthArea(lon: number, lat: number): boolean {
  return NORTH_AREA_BOUNDS.some(([w, s, e]) => lon >= w && lon <= e && lat >= s);
}
