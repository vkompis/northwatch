import assert from 'node:assert/strict';
import { RUSSIAN_AIRFIELDS, RUSSIAN_BASES, RUSSIAN_MILITARY_SITES, RUSSIAN_PORTS, russianPortsGeoJSON } from './russianPorts.ts';
import { copernicusDayUrl, imageryFilter, zoomForMetresPerPixel } from './latestImagery.ts';

// Every port once, in the north, on Svalbard or in the Baltic (the Black Sea and the Caspian are
// left out)
{
  const ids = RUSSIAN_PORTS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of RUSSIAN_PORTS) {
    const inside =
      p.sea === 'Isfjorden, Svalbard'
        ? p.lat > 76 && p.lat < 81 && p.lon > 10 && p.lon < 34
        : p.sea === 'Østersjøen'
          ? p.lat > 54 && p.lat < 61 && p.lon > 19 && p.lon < 31
          : p.lat > 60 && p.lat < 82 && p.lon > 28;
    assert.ok(inside, `${p.name} is outside the area`);
    assert.ok(p.note.endsWith('.'), `${p.name} note`);
    if (p.webcam) assert.match(p.webcam.url, /^https?:\/\//, `${p.name} webcam`);
  }
  // Barentsburg's camera on Lenin Square
  assert.ok(RUSSIAN_PORTS.find((p) => p.id === 'barentsburg')?.webcam);
  // The Northern Fleet's submarine bases are there
  for (const id of ['zapadnaya-litsa', 'gadzhiyevo', 'vidyayevo', 'olenya-guba', 'severomorsk']) {
    assert.equal(RUSSIAN_PORTS.find((p) => p.id === id)?.kind, 'naval', id);
  }
  const gj = russianPortsGeoJSON();
  assert.equal(gj.features.length, RUSSIAN_PORTS.length);
  assert.deepEqual(gj.features[0].geometry.coordinates, [RUSSIAN_PORTS[0].lon, RUSSIAN_PORTS[0].lat]);
}

// Airfields: each once, in the north or in Kaliningrad, with a region and wide satellite links
{
  const ids = [...RUSSIAN_PORTS, ...RUSSIAN_AIRFIELDS].map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of RUSSIAN_AIRFIELDS) {
    assert.equal(a.kind, 'air', a.name);
    const inside =
      a.region === 'Kaliningrad'
        ? a.lat > 54.3 && a.lat < 55.3 && a.lon > 19.6 && a.lon < 22.9
        : a.lat > 58 && a.lat < 82 && a.lon > 28;
    assert.ok(inside, `${a.name} is outside the area`);
    assert.ok(a.region && !a.sea, `${a.name} region`);
    assert.ok(a.note.endsWith('.'), `${a.name} note`);
    assert.equal(a.zoom, 12, a.name);
  }
  assert.equal(russianPortsGeoJSON(RUSSIAN_AIRFIELDS).features.length, RUSSIAN_AIRFIELDS.length);
}

// Army bases: near Finland or Norway, each once across every list, shown with the airfields
{
  const ids = [...RUSSIAN_PORTS, ...RUSSIAN_AIRFIELDS, ...RUSSIAN_BASES].map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const b of RUSSIAN_BASES) {
    assert.equal(b.kind, 'army', b.name);
    assert.ok(b.lat > 59 && b.lat < 70 && b.lon > 28 && b.lon < 36, `${b.name} is not near Finland or Norway`);
    assert.ok(b.region && !b.sea, `${b.name} region`);
    assert.ok(b.note.endsWith('.'), `${b.name} note`);
    assert.ok(b.zoom && b.zoom >= 12, `${b.name} zoom`);
  }
  assert.equal(RUSSIAN_MILITARY_SITES.length, RUSSIAN_AIRFIELDS.length + RUSSIAN_BASES.length);
  // The northern shipyards, each on its own yard
  for (const id of ['sevmash', 'zvezdochka', 'srz-35', 'snezhnogorsk', 'roslyakovo']) {
    const y = RUSSIAN_PORTS.find((p) => p.id === id);
    assert.ok(y?.yard && y.kind === 'naval', id);
  }
}

// Catalogue filter and browser link for one day
{
  const f1 = imageryFilter('sentinel-1', 28.38, 59.68, new Date('2026-10-01T00:00:00Z'));
  assert.ok(f1.includes("contains(Name,'_IW_GRDH_1SDV')"));
  assert.ok(f1.includes("POINT(28.38000 59.68000)"));
  assert.ok(f1.endsWith('ContentDate/Start gt 2026-10-01T00:00:00.000Z'));
  const f2 = imageryFilter('sentinel-2', 28.38, 59.68, new Date('2026-10-01T00:00:00Z'));
  assert.ok(f2.includes("'S2MSI2A'") && f2.includes('le 30'));
  const url = new URL(copernicusDayUrl('sentinel-2', 28.38, 59.68, '2026-11-26', 12));
  assert.equal(url.searchParams.get('datasetId'), 'S2_L2A_CDAS');
  assert.equal(url.searchParams.get('fromTime'), '2026-11-26T00:00:00.000Z');
  assert.equal(url.searchParams.get('zoom'), '12');
  const s1 = new URL(copernicusDayUrl('sentinel-1', 1, 2, '2026-12-02')).searchParams;
  assert.equal(s1.get('datasetId'), 'S1_CDAS_IW_VVVH');
  assert.equal(s1.get('layerId'), 'IW-DV-VV-DECIBEL-GAMMA0-ORTHORECTIFIED');
}

// Port close-ups: about 300 m on the scale bar, so the zoom rises towards the south
{
  assert.equal(zoomForMetresPerPixel(69.07), 14); // Severomorsk
  assert.equal(zoomForMetresPerPixel(59.68), 14);
  assert.equal(zoomForMetresPerPixel(44.6), 15);
  const mpp = (lat: number) => (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoomForMetresPerPixel(lat);
  for (const p of RUSSIAN_PORTS) assert.ok(mpp(p.lat) > 2.5 && mpp(p.lat) < 5.6, p.name);
}

console.log('russianPorts.test.ts: ok');
