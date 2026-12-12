import assert from 'node:assert/strict';
import { airportFeatures, droneZoneFeatures } from './fetchAirspace';
import { parseDumpingGrounds, parseFiringRanges } from './fetchSeaAreas';

// Avinor: only the 5 km zones, contact text without its heading
const square = { type: 'Polygon', coordinates: [[[10, 60], [10.1, 60], [10.1, 60.1], [10, 60]]] };
const zones = droneZoneFeatures({
  features: [
    { geometry: square, properties: { Zone: '5km', ICAO: 'ENGM', IATA: 'OSL', NAVN: 'Oslo lufthavn, Gardermoen ', CTR_TIZ: 'CTR', KONTAKTDETALJER2: 'Kontaktinformasjon:\nE-post: gm@avinor.no \r\n\r\n• For sivile: ring', TEKST2: 'Denne lufthavnen benytter NINOX DRONE.' } },
    { geometry: square, properties: { Zone: 'Kran', ICAO: 'ENGM' } },
    { geometry: square, properties: { Zone: 'TIZ' } },
    { geometry: null, properties: { Zone: '5km', ICAO: 'ENXX' } },
  ],
});
assert.equal(zones.length, 1);
assert.deepEqual(zones[0].properties, {
  icao: 'ENGM',
  iata: 'OSL',
  name: 'Oslo lufthavn, Gardermoen',
  airspace: 'CTR',
  contact: 'E-post: gm@avinor.no\n• For sivile: ring',
  ninox: true,
});

// OurAirports: Norway and Svalbard, with a zone or large/medium
const csv = [
  '"id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","continent","iso_country","iso_region","municipality","scheduled_service","icao_code","iata_code","gps_code","local_code","home_link","wikipedia_link","keywords"',
  '1,"ENOL","medium_airport","Ørland Airport, ""Main""",63.69889,9.60400,28,"EU","NO","NO-50","Ørland","yes","ENOL","OLA","ENOL","","","",""',
  '2,"ENSB","large_airport","Svalbard Airport",78.24610,15.46560,88,"EU","SJ","SJ-U-A","Longyearbyen","yes","ENSB","LYR","ENSB","","","",""',
  '3,"ENXY","small_airport","Grass strip",61.0,10.0,0,"EU","NO","NO-34","Somewhere","no","","","ENXY","","","",""',
  '4,"ENZZ","small_airport","Small with zone",62.0,11.0,0,"EU","NO","NO-34","Town","yes","","","ENZZ","","","",""',
  '5,"ESSA","large_airport","Arlanda",59.65,17.92,0,"EU","SE","SE-AB","Stockholm","yes","ESSA","ARN","ESSA","","","",""',
].join('\n');
const airports = airportFeatures(
  csv,
  new Map<string, any>([
    ['ENOL', { name: 'Ørland lufthavn', iata: 'OLA', airspace: 'TIZ', contact: 'Tlf: 1', ninox: false }],
    ['ENZZ', { name: null, iata: null, airspace: null, contact: null, ninox: true }],
  ])
);
assert.deepEqual(airports.map((a) => a.properties.icao), ['ENOL', 'ENSB', 'ENZZ']);
// Avinor's Norwegian name over OurAirports' English one
assert.equal(airports[0].properties.name, 'Ørland lufthavn');
assert.equal(airports[0].properties.airForce, 'Ørland flystasjon');
assert.equal(airports[0].properties.droneZone, true);
assert.equal(airports[0].properties.airspace, 'TIZ');
assert.equal(airports[1].properties.droneZone, false);
assert.equal(airports[1].properties.ninox, false);
assert.equal(airports[2].properties.name, 'Small with zone');
assert.equal(airports[2].properties.ninox, true);
// Quoted fields with commas and doubled quotes
assert.equal(
  airportFeatures(csv, new Map()).find((a) => a.properties.icao === 'ENOL')?.properties.name,
  'Ørland Airport, "Main"'
);
assert.deepEqual(airports[1].geometry.coordinates, [15.4656, 78.2461]);

// Geonorge GML: "lat lon" in, [lon, lat] out, holes kept
const firing = parseFiringRanges(`<wfs:member><app:SkytefeltSjø>
<app:lokalId>f35</app:lokalId><app:opphav>Høringsnotat 2021</app:opphav>
<gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>60 5 60 6 61 6 60 5</gml:posList></gml:LinearRing></gml:exterior>
<gml:interior><gml:LinearRing><gml:posList>60.2 5.5 60.2 5.6 60.3 5.6 60.2 5.5</gml:posList></gml:LinearRing></gml:interior></gml:Polygon>
<app:skytefeltNavn>Rauøy I</app:skytefeltNavn></app:SkytefeltSjø></wfs:member>`);
assert.equal(firing.length, 1);
assert.equal(firing[0].properties.name, 'Rauøy I');
assert.equal(firing[0].geometry.type, 'Polygon');
assert.deepEqual(firing[0].geometry.coordinates[0][1], [6, 60]);
assert.equal(firing[0].geometry.coordinates.length, 2);

const dumping = parseDumpingGrounds(`<gml:featureMember><app:Dumpefelt gml:id="a">
<gml:Surface><gml:patches><gml:PolygonPatch><gml:exterior><gml:LinearRing><gml:posList>71 27 71 28 72 28 71 27</gml:posList></gml:LinearRing></gml:exterior></gml:PolygonPatch>
<gml:PolygonPatch><gml:exterior><gml:LinearRing><gml:posList>70 27 70 28 70.5 28 70 27</gml:posList></gml:LinearRing></gml:exterior></gml:PolygonPatch></gml:patches></gml:Surface>
<app:dumpefelttype>ammunisjon</app:dumpefelttype><app:sjøstatus>ikkeIBruk</app:sjøstatus>
<app:informasjonNorsk>Dumpefelt for ammunisjon &amp; sprengstoff</app:informasjonNorsk><app:lokalId>d1</app:lokalId>
</app:Dumpefelt></gml:featureMember>
<gml:featureMember><app:Dumpefeltgrense gml:id="b"></app:Dumpefeltgrense></gml:featureMember>`);
assert.equal(dumping.length, 1);
assert.equal(dumping[0].geometry.type, 'MultiPolygon');
assert.equal(dumping[0].properties.kind, 'ammunisjon');
assert.equal(dumping[0].properties.info, 'Dumpefelt for ammunisjon & sprengstoff');

console.log('fetchAirspace tests passed');
