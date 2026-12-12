import assert from 'node:assert/strict';
import { nightLightsDay, nightLightsTileUrl, visibleRects } from './nightLights.ts';

assert.equal(nightLightsDay(new Date('2026-12-12T00:30:00Z')), '2026-12-11');
assert.equal(
  nightLightsTileUrl('2026-12-11', 4, 8, 3),
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance/default/2026-12-11/GoogleMapsCompatible_Level8/4/3/8.png'
);

// The Mediterranean, the Gulf of Mexico and Siberia (41.0–55.8° N): nothing
assert.deepEqual(visibleRects(4, 8, 6), []);
assert.deepEqual(visibleRects(4, 3, 6), []);
assert.deepEqual(visibleRects(4, 13, 5), []);

// Northern Norway (z4 x8 y3: 0–22.5° E, 66.5–74.0° N) is wholly inside
assert.deepEqual(visibleRects(4, 8, 3), [[0, 0, 256, 256]]);

// Southern Norway (z4 x8 y4: 55.8–66.5° N) is inside, z4 x8 y5 (41.0–55.8° N) only its top part
assert.deepEqual(visibleRects(4, 8, 4), [[0, 0, 256, 256]]);
{
  const [[x, y, w, h], ...rest] = visibleRects(4, 8, 5);
  assert.equal(rest.length, 0);
  assert.deepEqual([x, y, w], [0, 0, 256]);
  // 54° N lies about a seventh of the way down the tile
  assert.ok(h > 30 && h < 40, `h ${h}`);
}

// The tile across 45° E (z2: 0–90° E, 66.5–85° N): the Atlantic box west of it, the Arctic box east
{
  const rects = visibleRects(2, 2, 0);
  const area = rects.reduce((s, [, , w, h]) => s + w * h, 0);
  assert.equal(rects.length, 2);
  assert.ok(Math.abs(area - 256 * 256) < 1, `area ${area}`);
}

// One tile at zoom 0 shows only the strip north of 54° N, the top third
{
  const rects = visibleRects(0, 0, 0);
  assert.ok(rects.every(([, y, , h]) => y >= 0 && y + h <= 256 * 0.33), JSON.stringify(rects));
}

console.log('nightLights.test.ts: ok');
