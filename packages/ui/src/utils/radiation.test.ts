import assert from 'node:assert/strict';
import { radiationCollection, radiationLevel } from './radiation.ts';

assert.equal(radiationLevel(0.12), 'normal');
assert.equal(radiationLevel(0.45), 'raised');
assert.equal(radiationLevel(1.2), 'high');

const xml = `<wfs:FeatureCollection>
<target:Location><gml:name>Ivalo</gml:name></target:Location>
<target:Location><gml:name>Raja-Jooseppi &amp; grense</gml:name></target:Location>
<gmlcov:positions>
                68.65690 27.53800  1797077400
                68.47780 28.30390  1797077400
                </gmlcov:positions>
<gml:doubleOrNilReasonTupleList>
                0.091 0.008
                0.450 0.009
                </gml:doubleOrNilReasonTupleList>
</wfs:FeatureCollection>`;
const fc = radiationCollection(xml);
assert.equal(fc.features.length, 2);
assert.deepEqual(fc.features[0].geometry.coordinates, [27.538, 68.6569]);
assert.equal(fc.features[0].properties.name, 'Ivalo');
assert.equal(fc.features[0].properties.dose, 0.091);
assert.equal(fc.features[1].properties.name, 'Raja-Jooseppi & grense');
assert.equal(fc.features[1].properties.level, 'raised');
assert.equal(fc.features[0].properties.time, new Date(1797077400 * 1000).toISOString());
assert.equal(radiationCollection('<nothing/>').features.length, 0);

console.log('radiation.test.ts: ok');
