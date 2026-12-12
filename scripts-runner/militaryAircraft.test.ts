import assert from 'node:assert/strict';
import { isRussianIcao, militaryAircraftCollection } from './militaryAircraft';

assert.ok(isRussianIcao('154a12'));
assert.ok(!isRussianIcao('478123'));
assert.ok(!isRussianIcao('ae1234'));

const now = Date.parse('2026-12-12T12:00:00Z');
const feed = {
  now,
  ac: [
    // P-8 over the Norwegian Sea
    { hex: 'ae6857', flight: 'PELICAN1 ', r: '169330', t: 'P8', alt_baro: 25000, gs: 410, track: 45, lat: 70.1, lon: 15.2, seen_pos: 3 },
    // Russian aircraft over the Barents Sea, on the ground flag absent
    { hex: '154a12', flight: 'RFF1234', t: 'IL38', alt_geom: 8000, gs: 300, true_heading: 270, lat: 71, lon: 35, seen: 10 },
    // Outside the watched area (Hawaii)
    { hex: '7cf9c9', flight: 'ASY336', t: 'A332', alt_baro: 'ground', lat: 21.3, lon: -157.9, seen_pos: 5 },
    // Position too old
    { hex: 'ae0001', t: 'C17', lat: 65, lon: 10, seen_pos: 900 },
    // No position
    { hex: 'ae0002', t: 'K35R' },
  ],
};
const fc = militaryAircraftCollection(feed);
assert.equal(fc.features.length, 2);
assert.equal(fc.meta.worldwide, 5);
const [p8, il38] = fc.features.map((f) => f.properties);
assert.equal(p8.callsign, 'PELICAN1');
assert.equal(p8.altitudeFt, 25000);
assert.equal(p8.russian, 0);
assert.equal(p8.positionTime, '2026-12-12T11:59:57.000Z');
assert.equal(il38.russian, 1);
assert.equal(il38.altitudeFt, 8000);
assert.equal(il38.track, 270);
assert.deepEqual(fc.features[0].geometry.coordinates, [15.2, 70.1]);

console.log('militaryAircraft tests passed');
