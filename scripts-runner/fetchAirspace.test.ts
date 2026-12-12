import assert from 'node:assert/strict';
import { airportFeatures, droneZoneFeatures, stationNote } from './fetchAirspace';
import { parseAnchorages, parseDumpingGrounds, parseFiringRanges } from './fetchSeaAreas';
import { parseFairways, parseIspsFacilities } from './fetchKystverket';

// Avinor: only the 5 km zones, and no contact details
const square = { type: 'Polygon', coordinates: [[[10, 60], [10.1, 60], [10.1, 60.1], [10, 60]]] };
const zones = droneZoneFeatures({
  features: [
    { geometry: square, properties: { Zone: '5km', ICAO: 'ENGM', IATA: 'OSL', NAVN: 'Oslo lufthavn, Gardermoen ', CTR_TIZ: 'CTR', KONTAKTDETALJER2: 'Kontaktinformasjon:\nTlf: (+47) 11 22 33 44. E-post: gm@avinor.no \r\n\r\n• Foto er forbudt. Ring oss.', TEKST2: 'Denne lufthavnen benytter NINOX DRONE.' } },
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
  note: '• Foto er forbudt. Ring oss.',
  ninox: true,
});

// No contact details at all: only the rules at air force stations, without whom to ask
assert.equal(stationNote('Tlf: (+47) 67 03 20 31'), null);
assert.equal(stationNote('Kontakt for oppstart om NINOX-Drone ikke virker.\nE-post: zvsup@avinor.no'), null);
assert.equal(
  stationNote(
    [
      'Kontakt for oppstart og avsluttet flyging om NINOX-Drone ikke virker.',
      'Tlf: (+47) 11 22 33 44. E-post: endu.atc@avinor.no',
      'FOR FLYGING AV DRONE PÅ BARDUFOSS FLYSTASJON:',
      '• Særskilt tillatelse kreves fra 139 Luftving. Kontakt Wing Ops, Tlf: (+47) 11 22 33 44, e-post: a@mil.no',
      '• Det er forbudt å fotografere/rette sensorer mot Bardufoss flystasjon.',
    ].join('\n')
  ),
  '• Særskilt tillatelse kreves fra 139 Luftving.\n• Det er forbudt å fotografere/rette sensorer mot Bardufoss flystasjon.'
);
assert.equal(
  stationNote(
    [
      'FOR FLYGING AV DRONE PÅ ØRLAND FLYSTASJON:',
      '• For sivile: særskilt tillatelse kreves fra 132 Luftving. Kontakt Wing Ops.',
      '• For militært personell: kontakt Wing Ops.',
      'Kontaktdetaljer: Telefon: 11 22 33 44',
    ].join('\n')
  ),
  '• For sivile: særskilt tillatelse kreves fra 132 Luftving.'
);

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
    ['ENOL', { name: 'Ørland lufthavn', iata: 'OLA', airspace: 'TIZ', note: '• Foto er forbudt.', ninox: false }],
    ['ENZZ', { name: null, iata: null, airspace: null, note: null, ninox: true }],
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

// Kystverket's anchorages: three kinds, each with its own field names
const ring = '<gml:Surface><gml:patches><gml:PolygonPatch><gml:exterior><gml:LinearRing><gml:posList>60 5 60 5.1 60.1 5.1 60 5</gml:posList></gml:LinearRing></gml:exterior></gml:PolygonPatch></gml:patches></gml:Surface>';
const anchorages = parseAnchorages(`<gml:featureMember><app:AnkringsområdeForSjøtransport gml:id="a">
<app:område>${ring}</app:område><app:ankringNavn>Ytre Børøyfjorden</app:ankringNavn><app:ankringId>4024</app:ankringId><app:ankerKlassifisering>3</app:ankerKlassifisering>
</app:AnkringsområdeForSjøtransport></gml:featureMember>
<gml:featureMember><app:Ankringsområdegrense gml:id="b"><app:grense><gml:LineString><gml:posList>60 5 60 5.1</gml:posList></gml:LineString></app:grense></app:Ankringsområdegrense></gml:featureMember>
<gml:featureMember><app:RiggområdeISjø gml:id="c"><app:område>${ring}</app:område><app:riggNavn>Åmøyfjorden</app:riggNavn><app:riggId>7</app:riggId><app:riggKlassifisering>1</app:riggKlassifisering></app:RiggområdeISjø></gml:featureMember>
<gml:featureMember><app:OpplagsområdeForSjøtransport gml:id="d"><app:område>${ring}</app:område><app:opplagNavn>Steinsøy</app:opplagNavn><app:opplagId>9</app:opplagId><app:opplagKlassifisering>x</app:opplagKlassifisering></app:OpplagsområdeForSjøtransport></gml:featureMember>`);
assert.deepEqual(
  anchorages.map((f) => f.properties),
  [
    { id: '4024', kind: 'anchorage', name: 'Ytre Børøyfjorden', level: 3 },
    { id: '9', kind: 'layup', name: 'Steinsøy', level: null },
    { id: '7', kind: 'rig', name: 'Åmøyfjorden', level: 1 },
  ]
);
assert.deepEqual(anchorages[0].geometry.coordinates[0][0], [5, 60]);

// Kystverket's fairways (WFS, MapServer GML 3.1.1): lines, in "lat lon"
const fairways = parseFairways(`<gml:featureMember><ms:layer_552 gml:id="layer_552.1">
<gml:boundedBy><gml:Envelope srsName="EPSG:4326"><gml:lowerCorner>63.27 8.15</gml:lowerCorner><gml:upperCorner>63.42 8.71</gml:upperCorner></gml:Envelope></gml:boundedBy>
<ms:msGeometry><gml:LineString srsName="EPSG:4326"><gml:posList srsDimension="2">63.274369 8.158609 63.274369 8.158609 63.280255 8.233983 </gml:posList></gml:LineString></ms:msGeometry>
<ms:navn>Torsetsundet - Dromnessundet</ms:navn><ms:farledtype>Biled</ms:farledtype><ms:farlednummer>2495</ms:farlednummer>
</ms:layer_552></gml:featureMember>
<gml:featureMember><ms:layer_552 gml:id="layer_552.2"><ms:msGeometry><gml:LineString srsName="EPSG:4326"><gml:posList srsDimension="2">60 5 60.1 5.1</gml:posList></gml:LineString></ms:msGeometry>
<ms:navn>Fedje - Mongstad</ms:navn><ms:farledtype>Hovedled</ms:farledtype><ms:farlednummer></ms:farlednummer></ms:layer_552></gml:featureMember>
<gml:featureMember><ms:layer_552 gml:id="layer_552.3"><ms:navn>Ingen geometri</ms:navn></ms:layer_552></gml:featureMember>`);
assert.deepEqual(
  fairways.map((f) => f.properties),
  [
    { name: 'Torsetsundet - Dromnessundet', kind: 'biled', number: 2495 },
    { name: 'Fedje - Mongstad', kind: 'hovedled', number: null },
  ]
);
// The repeated point is dropped
assert.deepEqual(fairways[0].geometry, { type: 'LineString', coordinates: [[8.15861, 63.27437], [8.23398, 63.28026]] });

// ISPS port facilities: no companies and no contact details, and the register's words tidied
const isps = parseIspsFacilities(`<gml:featureMember><ms:layer_420 gml:id="layer_420.2">
<ms:msGeometry><gml:Point srsName="EPSG:4326"><gml:pos>60.411902 5.012398</gml:pos></gml:Point></ms:msGeometry>
<ms:portfacilityno>NOAGO-0001</ms:portfacilityno><ms:locationnamenor>Cruise &amp; Waiting terminal</ms:locationnamenor><ms:harbour>Ågotnes</ms:harbour>
<ms:ownertypenor>Privat</ms:ownertypenor><ms:pfsaapprovalperiodvalidto>13.02.2028</ms:pfsaapprovalperiodvalidto>
<ms:ownercompanyname>KS Coast Center Base</ms:ownercompanyname><ms:operatorcompanyname>CCB AS</ms:operatorcompanyname>
<ms:portfacilitystatusnor>Godkjent</ms:portfacilitystatusnor><ms:functionsnor>Gass, Kjemikalie, Offshore forskyning, Annet offshore, Gass</ms:functionsnor>
<ms:hascruisefunction>Nei</ms:hascruisefunction><ms:councilname>Øygarden</ms:councilname><ms:countyname>Vestland</ms:countyname>
</ms:layer_420></gml:featureMember>
<gml:featureMember><ms:layer_420 gml:id="layer_420.3"><ms:locationnamenor>Uten posisjon</ms:locationnamenor></ms:layer_420></gml:featureMember>`);
assert.equal(isps.length, 1);
assert.deepEqual(isps[0].geometry.coordinates, [5.0124, 60.4119]);
assert.deepEqual(isps[0].properties, {
  id: 'NOAGO-0001',
  name: 'Cruise & Waiting terminal',
  port: 'Ågotnes',
  functions: 'gass, kjemikalier, offshore forsyning, annen offshore',
  owner: 'privat',
  status: 'Godkjent',
  municipality: 'Øygarden',
  county: 'Vestland',
});

console.log('fetchAirspace tests passed');
