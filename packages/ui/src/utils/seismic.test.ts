import assert from 'node:assert/strict';
import { seismicCollection, seismicKind, seismicKindLabel, seismicUrl } from './seismic.ts';
import { inNorthArea } from './northArea.ts';

assert.ok(seismicUrl(new Date('2026-12-12T10:00:00Z')).includes('start=2026-11-12'));
assert.equal(seismicKind('ke'), 'earthquake');
assert.equal(seismicKind('sx'), 'explosion');
assert.equal(seismicKind('km'), 'other');
assert.equal(seismicKind(undefined), 'earthquake');
assert.equal(seismicKindLabel('kx'), 'Eksplosjon');

assert.ok(inNorthArea(15, 78)); // Svalbard
assert.ok(inNorthArea(-20, 64)); // Iceland
assert.ok(inNorthArea(100, 77)); // Severnaya Zemlya
assert.ok(!inNorthArea(-150, 62)); // Alaska south of the Arctic box
assert.ok(!inNorthArea(60, 60)); // the Urals

const fc = seismicCollection({
  features: [
    { id: 'a', geometry: { coordinates: [7.7, 76.5, -4] }, properties: { unid: 'a', mag: 2.9, time: '2026-12-10T01:00:00Z', evtype: 'ke', flynn_region: 'SVALBARD REGION', auth: 'NORSAR' } },
    { id: 'b', geometry: { coordinates: [-150.5, 63.2, -120] }, properties: { unid: 'b', mag: 2.3, time: '2026-12-11T01:00:00Z', evtype: 'ke' } },
    { id: 'c', geometry: { coordinates: [54.8, 73.4, 0] }, properties: { unid: 'c', mag: 4.1, time: '2026-12-11T05:00:00Z', evtype: 'sx', flynn_region: 'NOVAYA ZEMLYA' } },
  ],
});
assert.deepEqual(fc.features.map((f) => f.properties.id), ['c', 'a']);
assert.equal(fc.features[0].properties.kind, 'explosion');
assert.equal(fc.features[1].properties.depthKm, 4);

console.log('seismic.test.ts: ok');
