import assert from 'node:assert/strict';
import { searchLoadedVessels } from './localVesselSearch.ts';

const ship = (mmsi: string, name: string, imo: string | null = null, extra: Record<string, unknown> = {}) =>
  ({ mmsi, name, imo, lon: 10, lat: 60, sanctioned: 0, shadowfleet: 0, sanctionedMaster: 0, military: 0, research: 0, ...extra }) as any;

const fleet = [
  ship('273273370', 'MERIDIAN', '9418482', { sanctioned: 1, shadowfleet: 1 }),
  ship('257984000', 'KV JAN MAYEN'),
  ship('273413400', 'AKADEMIK IOFFE', '8507731'),
  ship('211212560', 'BORBY'),
  ship('257000001', 'MARIDIAN'),
  ship('259000002', ''),
];

// Names: whole name, then its start, then a word, then anywhere
assert.deepEqual(searchLoadedVessels(fleet, 'meridian').map((h) => h.vessel_name), ['MERIDIAN']);
assert.deepEqual(searchLoadedVessels(fleet, 'jan').map((h) => h.vessel_name), ['KV JAN MAYEN']);
assert.deepEqual(searchLoadedVessels(fleet, 'IDIAN').map((h) => h.vessel_name), ['MARIDIAN', 'MERIDIAN']);
assert.deepEqual(searchLoadedVessels(fleet, 'ma').map((h) => h.vessel_name), ['MARIDIAN', 'KV JAN MAYEN']);
// Digits: an exact MMSI or IMO, or the start of one from three digits
assert.equal(searchLoadedVessels(fleet, '273273370')[0].vessel_name, 'MERIDIAN');
assert.equal(searchLoadedVessels(fleet, '9418482')[0].vessel_name, 'MERIDIAN');
assert.deepEqual(searchLoadedVessels(fleet, '2734').map((h) => h.mmsi), ['273413400']);
assert.deepEqual(searchLoadedVessels(fleet, '27'), []);
// Too short, flags passed on as booleans
assert.deepEqual(searchLoadedVessels(fleet, 'm'), []);
const hit = searchLoadedVessels(fleet, 'meridian')[0];
assert.equal(hit.sanctioned, true);
assert.equal(hit.shadowfleet, true);
assert.equal(hit.military, false);

console.log('localVesselSearch.test.ts: ok');
