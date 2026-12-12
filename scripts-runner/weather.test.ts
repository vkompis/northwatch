import assert from 'node:assert/strict';
import { cellIndex, forecastTime, packWeather, WEATHER_GRID } from './weather';

// Nearest three-hourly time, with the step added
assert.equal(forecastTime(Date.parse('2026-12-12T16:40:00Z'), 0), '2026-12-12T18:00:00Z');
assert.equal(forecastTime(Date.parse('2026-12-12T16:20:00Z'), 0), '2026-12-12T15:00:00Z');
assert.equal(forecastTime(Date.parse('2026-12-12T16:40:00Z'), 24), '2026-12-13T18:00:00Z');

// ERDDAP longitudes are 0–360; the grid starts at 60° W
const { nx, ny } = WEATHER_GRID;
assert.equal(cellIndex(300, 50), 0);
assert.equal(cellIndex(300.5, 50), 1);
assert.equal(cellIndex(0, 50), 120);
assert.equal(cellIndex(80, 85), (ny - 1) * nx + nx - 1);
assert.equal(cellIndex(80.5, 60), -1);
assert.equal(cellIndex(10, 49.5), -1);
assert.equal(cellIndex(10, 85.5), -1);

const wind = [
  {
    columnNames: ['time', 'latitude', 'longitude', 'ugrd10m', 'vgrd10m'],
    rows: [
      ['2026-12-12T18:00:00Z', 70, 359.5, 4.53, -3.35],
      ['2026-12-12T18:00:00Z', 70, 20, 10.01, 0.04],
    ],
  },
];
const waves = [
  {
    columnNames: ['time', 'depth', 'latitude', 'longitude', 'Thgt', 'Tdir', 'Tper'],
    rows: [
      ['2026-12-12T18:00:00Z', 0, 70, 20, 3.14, 241.4, 9.8],
      // Land
      ['2026-12-12T18:00:00Z', 0, 70, 20.5, null, null, null],
    ],
  },
];
const g = packWeather(wind, waves, '2026-12-12T18:00:00Z', Date.parse('2026-12-12T17:00:00Z'));
assert.equal(g.u.length, nx * ny);
const at = (lon: number, lat: number) => cellIndex(lon, lat);
assert.equal(g.u[at(359.5, 70)], 45);
assert.equal(g.v[at(359.5, 70)], -33);
assert.equal(g.u[at(20, 70)], 100);
assert.equal(g.hs[at(20, 70)], 31);
assert.equal(g.dir[at(20, 70)], 241);
assert.equal(g.per[at(20, 70)], 98);
assert.equal(g.hs[at(20.5, 70)], null);
assert.equal(g.u[at(30, 70)], null);
assert.equal(g.time, '2026-12-12T18:00:00Z');

console.log('weather tests passed');
