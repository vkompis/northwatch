import assert from 'node:assert/strict';
import {
  compass,
  erddapLonPieces,
  erddapRequests,
  fieldImage,
  gridCell,
  nearestWeatherTime,
  packErddap,
  rampColor,
  sample,
  sampleWeighted,
  coastFade,
  trackWeatherGrid,
  WIND_RAMP,
  waveVectors,
  windFrom,
  type WeatherData,
} from './weather.ts';

const g = { lon0: 0, lat0: 60, step: 1, nx: 3, ny: 2 };
// Rows from the south: 60° N then 61° N
const values = [10, 20, null, 30, 40, 50];
assert.equal(sample(g, values, 0, 60), 1);
assert.equal(sample(g, values, 0.5, 60.5), 2.5);
assert.equal(sample(g, values, 1, 61), 4);
// Next to a missing corner the others share the weight
assert.equal(sample(g, values, 1.5, 60), 2);
assert.equal(sample(g, values, 2, 60), null);
assert.equal(sample(g, values, -0.1, 60), null);
// The weight falls towards the missing (land) corner, and the colour fades with it
assert.deepEqual(sampleWeighted(g, values, 1, 60), { value: 2, weight: 1 });
assert.equal(sampleWeighted(g, values, 1.5, 60)?.weight, 0.5);
assert.equal(coastFade(1), 1);
assert.equal(coastFade(0.2), 0);
assert.ok(coastFade(0.5) > 0.2 && coastFade(0.5) < 0.6);
assert.equal(sample(g, values, 1, 61.5), null);

assert.deepEqual(rampColor(WIND_RAMP, -3), WIND_RAMP[0][1]);
assert.deepEqual(rampColor(WIND_RAMP, 99), WIND_RAMP[WIND_RAMP.length - 1][1]);
assert.deepEqual(rampColor(WIND_RAMP, 2), [43.5, 96.5, 164.5]);

// Wind from the south-west blows towards the north-east: u and v positive
assert.equal(compass(windFrom(5, 5)), 'sørvest');
assert.equal(compass(windFrom(0, -8)), 'nord');
assert.equal(compass(350), 'nord');

// Waves from the west go east
const d = { grid: g, hs: [20, null, 1, 1, 1, 1], dir: [270, 90, 0, 0, 0, 0], per: [100, 80, 50, 50, 50, 50] } as unknown as WeatherData;
const wv = waveVectors(d);
assert.ok(Math.abs((wv.x[0] as number) - 100) < 1e-9 && Math.abs(wv.y[0] as number) < 1e-9);
assert.equal(wv.x[1], null);
assert.ok(Math.abs((wv.y[2] as number) + 50) < 1e-9);

// The image's rows follow Mercator: between 50° and 80° N, the 65° N line lies 65 % of the way
// down (it would be halfway in plain latitude)
const tall = { lon0: 0, lat0: 50, step: 10, nx: 3, ny: 4 };
const img = fieldImage(tall, (lon, lat) => (lat > 65 ? 30 : 0), WIND_RAMP, 200);
assert.deepEqual(img.coordinates, [[0, 80], [20, 80], [20, 50], [0, 50]]);
const rowOf = (py: number) => img.data[(py * img.width + 50) * 4];
let firstLow = 0;
while (rowOf(firstLow) !== WIND_RAMP[0][1][0]) firstLow++;
assert.ok(Math.abs(firstLow / img.height - 0.652) < 0.01, `${firstLow} of ${img.height}`);

// Past weather: three-hourly times
assert.equal(nearestWeatherTime(Date.parse('2026-12-05T13:20:00Z')), '2026-12-05T12:00:00Z');
assert.equal(nearestWeatherTime(Date.parse('2026-12-05T13:31:00Z')), '2026-12-05T15:00:00Z');

// ERDDAP's 0–360 longitudes into grids west and east of 0°
const north = { lon0: -60, lat0: 50, step: 0.5, nx: 281, ny: 71 };
assert.equal(gridCell(north, 300, 50), 0);
assert.equal(gridCell(north, 359.5, 50), 119);
assert.equal(gridCell(north, 0, 50), 120);
assert.equal(gridCell(north, 80.5, 50), -1);
const east = { lon0: 10, lat0: 60, step: 0.5, nx: 21, ny: 11 };
assert.equal(gridCell(east, 10, 60), 0);
assert.equal(gridCell(east, 20, 65), 10 * 21 + 20);
assert.equal(gridCell(east, 350, 60), -1);
assert.deepEqual(erddapLonPieces(north), [[300, 359.5], [0, 80]]);
assert.deepEqual(erddapLonPieces(east), [[10, 20]]);
assert.deepEqual(erddapLonPieces({ lon0: -20, lat0: 0, step: 0.5, nx: 21, ny: 1 }), [[340, 350]]);

// No wave request north of WAVEWATCH III's grid; clipped to it where the grid reaches past it
const arctic = { lon0: 10, lat0: 78, step: 0.5, nx: 3, ny: 3 };
assert.deepEqual(erddapRequests(arctic, 'T').map((r) => r.dataset), ['ncep_global']);
const svalbard = { lon0: 10, lat0: 74, step: 0.5, nx: 3, ny: 15 };
const wq = erddapRequests(svalbard, '2026-12-05T12:00:00Z');
assert.equal(wq.length, 2);
assert.ok(wq[1].query.includes('[(74):(77.5)][(10):(11)]'), wq[1].query);
assert.ok(wq[0].query.startsWith('ugrd10m[(2026-12-05T12:00:00Z)][(74):(81)][(10):(11)]'), wq[0].query);

// Packing into a small grid east of 0°
const packed = packErddap(
  east,
  [{ columnNames: ['time', 'latitude', 'longitude', 'ugrd10m', 'vgrd10m'], rows: [['T', 60, 10, 4.53, -3.35], ['T', 60, 9.5, 1, 1]] }],
  [{ columnNames: ['time', 'depth', 'latitude', 'longitude', 'Thgt', 'Tdir', 'Tper'], rows: [['T', 0, 65, 20, 3.14, 241.4, 9.8]] }]
);
assert.equal(packed.u.length, 21 * 11);
assert.equal(packed.u[0], 45);
assert.equal(packed.v[0], -33);
assert.equal(packed.hs[10 * 21 + 20], 31);
assert.equal(packed.dir[10 * 21 + 20], 241);

// A grid around a track along the Norwegian coast, padded and snapped to 0.5°
const tg = trackWeatherGrid([
  { lon: 5.3, lat: 60.4 },
  { lon: 14.2, lat: 68.1 },
  { lon: NaN, lat: 0 },
])!;
assert.deepEqual(tg, { lon0: -3, lat0: 56, step: 0.5, nx: 52, ny: 34 });
assert.equal(trackWeatherGrid([]), null);
// Capped at 70° wide, centred on the track
const wide = trackWeatherGrid([{ lon: -50, lat: 60 }, { lon: 60, lat: 60 }])!;
assert.equal(wide.lon0, -30);
assert.equal(wide.nx, 141);

console.log('weather.test.ts: ok');
