import assert from 'node:assert/strict';
import { compass, fieldImage, rampColor, sample, WIND_RAMP, waveVectors, windFrom, type WeatherData } from './weather.ts';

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

console.log('weather.test.ts: ok');
