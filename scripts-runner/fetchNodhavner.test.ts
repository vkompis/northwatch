import assert from 'node:assert/strict';
import { parseNodhavnGml } from './fetchNodhavner';

const member = (inner: string) => `<wfs:member><app:Nødhavn>${inner}</app:Nødhavn></wfs:member>`;
const xml = `<wfs:FeatureCollection>
${member(`<app:uuid>25a7</app:uuid><app:kommune>Narvik</app:kommune><app:informasjon></app:informasjon>
<app:lenkeFaktaark>https://kystinfofiler.kystverket.no/beredskap/Nodhavn/Nordland/Bjerkvik.pdf</app:lenkeFaktaark>
<app:lokalisering><gml:Point srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos>68.537412 17.535667</gml:pos></gml:Point></app:lokalisering>
<app:navn>Bjerkvik</app:navn><app:kategori>1</app:kategori><app:iua>Ofoten</app:iua><app:fylke>Nordland</app:fylke>`)}
${member(`<app:uuid>b2</app:uuid><app:informasjon>Sjøkart: 23, Havnedistrikt: Bergen og Omland</app:informasjon>
<app:lokalisering><gml:Point><gml:pos>60.1 5.2</gml:pos></gml:Point></app:lokalisering>
<app:navn>Hjeltefjorden &amp; Herdla</app:navn><app:kategori>99</app:kategori>`)}
${member(`<app:uuid>c3</app:uuid><app:informasjon>Sjøkart: 4, 401, 452</app:informasjon>
<app:lokalisering><gml:Point><gml:pos>59 10.5</gml:pos></gml:Point></app:lokalisering><app:navn>Tre kart</app:navn>`)}
${member(`<app:navn>Uten posisjon</app:navn>`)}
</wfs:FeatureCollection>`;

const f = parseNodhavnGml(xml);
assert.equal(f.length, 3);
// "lat lon" in the GML, [lon, lat] in GeoJSON
assert.deepEqual(f[0].geometry.coordinates, [17.53567, 68.53741]);
assert.equal(f[0].properties.name, 'Bjerkvik');
assert.equal(f[0].properties.category, 1);
assert.equal(f[0].properties.county, 'Nordland');
assert.equal(f[0].properties.iua, 'Ofoten');
assert.match(f[0].properties.factSheetUrl, /Bjerkvik\.pdf$/);
assert.equal(f[0].properties.charts, null);
assert.equal(f[1].properties.name, 'Hjeltefjorden & Herdla');
assert.equal(f[1].properties.category, null);
assert.equal(f[1].properties.charts, '23');
assert.equal(f[2].properties.charts, '4, 401, 452');

console.log('fetchNodhavner tests passed');
