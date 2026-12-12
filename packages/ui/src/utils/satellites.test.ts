import assert from 'node:assert/strict';
import {
  deadReckon,
  distanceKm,
  groundTrack,
  imagingSatellites,
  nextPasses,
  rhumbDestination,
  subPoint,
  sunElevation,
  swathRing,
} from './satellites.ts';

// CelesTrak records from 12 Dec 2026: Sentinel-1A and 1B are off the working orbit
const RECORDS = [{"OBJECT_NAME": "SENTINEL-1A", "OBJECT_ID": "2014-016A", "EPOCH": "2026-12-12T07:19:00.427584", "MEAN_MOTION": 14.61995928, "ECCENTRICITY": 0.00013725, "INCLINATION": 98.1572, "RA_OF_ASC_NODE": 351.0511, "ARG_OF_PERICENTER": 84.3728, "MEAN_ANOMALY": 275.763, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": 39634, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 67600, "BSTAR": 0.00017154523, "MEAN_MOTION_DOT": 8.13e-06, "MEAN_MOTION_DDOT": 0}, {"OBJECT_NAME": "SENTINEL-1B", "OBJECT_ID": "2016-025A", "EPOCH": "2026-12-12T05:37:47.324928", "MEAN_MOTION": 14.99697656, "ECCENTRICITY": 0.00166763, "INCLINATION": 98.075, "RA_OF_ASC_NODE": 53.695, "ARG_OF_PERICENTER": 272.7384, "MEAN_ANOMALY": 87.1929, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": 41456, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 57046, "BSTAR": 5.0486408e-05, "MEAN_MOTION_DOT": 5.59e-06, "MEAN_MOTION_DDOT": 0}, {"OBJECT_NAME": "SENTINEL-1C", "OBJECT_ID": "2024-235A", "EPOCH": "2026-12-12T06:44:53.718720", "MEAN_MOTION": 14.59199415, "ECCENTRICITY": 0.00012601, "INCLINATION": 98.1823, "RA_OF_ASC_NODE": 351.0423, "ARG_OF_PERICENTER": 89.0974, "MEAN_ANOMALY": 271.037, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": 62261, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 10738, "BSTAR": 2.2338458e-05, "MEAN_MOTION_DOT": 6e-07, "MEAN_MOTION_DDOT": 0}, {"OBJECT_NAME": "SENTINEL-2A", "OBJECT_ID": "2015-028A", "EPOCH": "2026-12-12T07:50:01.451616", "MEAN_MOTION": 14.30823988, "ECCENTRICITY": 0.00012344, "INCLINATION": 98.5646, "RA_OF_ASC_NODE": 58.5618, "ARG_OF_PERICENTER": 94.912, "MEAN_ANOMALY": 265.2204, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": 40697, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 59920, "BSTAR": 3.2857476e-05, "MEAN_MOTION_DOT": 4.3e-07, "MEAN_MOTION_DDOT": 0}, {"OBJECT_NAME": "LANDSAT 9", "OBJECT_ID": "2021-088A", "EPOCH": "2026-12-12T02:52:36.375744", "MEAN_MOTION": 14.57110383, "ECCENTRICITY": 0.00010903, "INCLINATION": 98.2096, "RA_OF_ASC_NODE": 53.9508, "ARG_OF_PERICENTER": 100.7919, "MEAN_ANOMALY": 259.3402, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": 49260, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 27691, "BSTAR": 6.8582051e-05, "MEAN_MOTION_DOT": 2.64e-06, "MEAN_MOTION_DDOT": 0}];

const sats = imagingSatellites(RECORDS);
assert.deepEqual(sats.map((s) => s.name), ['Landsat 9', 'Sentinel-1C', 'Sentinel-2A']);

const at = new Date('2026-12-12T12:00:00Z');
const s1 = sats.find((s) => s.name === 'Sentinel-1C')!;
const s2 = sats.find((s) => s.name === 'Sentinel-2A')!;
const p1 = subPoint(s1, at)!;
assert.ok(p1.altKm > 680 && p1.altKm < 720, `Sentinel-1 at ${p1.altKm} km`);
assert.ok(subPoint(s2, at)!.altKm > 780 && subPoint(s2, at)!.altKm < 810);

// One orbit is about 99 minutes and reaches about 82° from the equator
const track = groundTrack(s1, at, 99, 30);
const maxLat = Math.max(...track.map(([, lat]) => Math.abs(lat)));
assert.ok(maxLat > 81 && maxLat < 82.5, `max latitude ${maxLat}`);
// Continuous: no jump of half the world between samples
for (let i = 1; i < track.length; i++) assert.ok(Math.abs(track[i][0] - track[i - 1][0]) < 180);
// About 7 km/s on the ground: 200 km a 30 s step
const step = distanceKm(track[0][0], track[0][1], track[1][0], track[1][1]);
assert.ok(step > 180 && step < 230, `step ${step} km`);

const ring = swathRing(track.slice(0, 20), [250, 620]);
assert.deepEqual(ring[0], ring[ring.length - 1]);
assert.equal(ring.length, 41);
// The strip lies 250–620 km to the side of the track
const edge = distanceKm(track[5][0], track[5][1], ring[5][0], ring[5][1]);
assert.ok(Math.abs(edge - 250) < 1, `near edge ${edge}`);

// Polar night in Tromsø, high sun at the equator at an equinox noon
assert.ok(sunElevation(18.95, 69.65, new Date('2026-12-12T11:00:00Z')) < 0);
assert.ok(sunElevation(0, 0, new Date('2026-03-20T12:07:00Z')) > 85);

// Sentinel-1C passes off Tromsø a few times in two days, always on its right
const passes = nextPasses(sats, 18.95, 69.65, at, 48);
const radar = passes.filter((p) => p.family === 'sentinel-1');
assert.ok(radar.length >= 2 && radar.length <= 8, `${radar.length} radar passes`);
for (const p of radar) assert.ok(p.crossKm >= 250 && p.crossKm <= 620);
// No optical passes in the polar night
assert.equal(passes.filter((p) => p.family !== 'sentinel-1').length, 0);
// Sorted, all in the window
for (let i = 1; i < passes.length; i++) assert.ok(passes[i].time >= passes[i - 1].time);
assert.ok(passes.every((p) => Date.parse(p.time) >= at.getTime() && Date.parse(p.time) <= at.getTime() + 48 * 3600e3));

// Sentinel-2A sees Malta in daylight within its ten-day repeat, at about 10:45 local time
const south = nextPasses(sats, 14.5, 36, at, 11 * 24).filter((p) => p.family === 'sentinel-2');
assert.ok(south.length >= 1, 'an optical pass over Malta in eleven days');
for (const p of south) {
  const solarHour = (new Date(p.time).getUTCHours() + new Date(p.time).getUTCMinutes() / 60 + 14.5 / 15) % 24;
  assert.ok(solarHour > 10 && solarHour < 11.5, `local solar time ${solarHour}`);
}
assert.ok(south.every((p) => (p.sunDeg ?? 0) >= 5));

// A ship keeping its course: due north adds latitude only, due east keeps it
{
  const [x1, y1] = rhumbDestination(18.95, 69.65, 0, 111.19);
  assert.ok(Math.abs(x1 - 18.95) < 1e-9 && Math.abs(y1 - 70.65) < 0.01, `${x1} ${y1}`);
  const [x2, y2] = rhumbDestination(18.95, 69.65, 90, 100);
  assert.ok(Math.abs(y2 - 69.65) < 1e-9 && Math.abs(distanceKm(18.95, 69.65, x2, y2) - 100) < 0.5, `${x2} ${y2}`);
  // 10 knots for six hours from the last signal is 111 km; lying still stays put
  const motion = { courseDeg: 0, speedKn: 10, at: new Date('2026-12-12T00:00:00Z') };
  const [, y3] = deadReckon(18.95, 69.65, motion, Date.parse('2026-12-12T06:00:00Z'));
  assert.ok(Math.abs(y3 - (69.65 + 111.12 / 111.19)) < 0.01, `${y3}`);
  assert.deepEqual(deadReckon(18.95, 69.65, { ...motion, speedKn: 0.2 }, Date.parse('2026-12-13T00:00:00Z')), [18.95, 69.65]);
}

// Passes for a ship under way are worked out where it will be, not where it was
{
  const motion = { courseDeg: 270, speedKn: 14, at };
  const moving = nextPasses(sats, 18.95, 69.65, at, 48, 30, motion);
  assert.ok(moving.length >= 1);
  for (const p of moving) {
    const [x, y] = deadReckon(18.95, 69.65, motion, Date.parse(p.time));
    assert.ok(Math.abs(p.lon - x) < 1e-9 && Math.abs(p.lat - y) < 1e-9, p.name);
    assert.ok(p.crossKm >= 250 && p.crossKm <= 620);
  }
  // Westward along 69.6° N the later passes are hundreds of km from Tromsø
  const last = moving[moving.length - 1];
  assert.ok(distanceKm(18.95, 69.65, last.lon, last.lat) > 200, `${last.lon}`);
  assert.notDeepEqual(
    moving.map((p) => p.time),
    passes.map((p) => p.time),
  );
  // Still passes are at the point itself
  assert.ok(passes.every((p) => p.lon === 18.95 && p.lat === 69.65));
}

console.log('satellites.test.ts: ok');
