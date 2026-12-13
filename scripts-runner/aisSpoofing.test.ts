import assert from 'node:assert/strict';
import {
  findSameSpotClusters,
  findSpoofRing,
  jumpReasons,
  noteReport,
  noteSameSpotClusters,
  ringReason,
  spoofingReasons,
  sweepSpoofing,
  trackReasons,
  valueReasons,
} from './aisSpoofing';

const T0 = Date.parse('2026-10-29T00:00:00Z');
const min = 60_000;

/** A ship sailing east along 70°N at `kn`, one fix every `stepMin` minutes. */
function steady(n: number, kn: number, stepMin: number, start = T0, lon0 = 10) {
  const degPerMin = (kn * 1.852) / 60 / (111.32 * Math.cos((70 * Math.PI) / 180));
  return Array.from({ length: n }, (_, i) => ({ t: start + i * stepMin * min, lon: lon0 + i * stepMin * degPerMin, lat: 70 }));
}

// Values AIS cannot carry, and speeds no slow ship reaches
{
  assert.equal(valueReasons({ course: 424 }).length, 1);
  assert.match(valueReasons({ course: 424 })[0], /kurs på 424°/);
  assert.deepEqual(valueReasons({ course: 360 }), []);
  assert.deepEqual(valueReasons({ course: 511 }), []);
  assert.deepEqual(valueReasons({ course: 359.9 }), []);
  assert.equal(valueReasons({ heading: 400 }).length, 1);
  assert.deepEqual(valueReasons({ heading: 511 }), []);
  assert.match(valueReasons({ speed: 41, shipType: 'Cargo' })[0], /41 kn, umulig for et lasteskip/);
  assert.match(valueReasons({ speed: 62, shipType: 'Fishing' })[0], /umulig for et fiskefartøy$/);
  assert.match(valueReasons({ speed: 54, shipType: 'Tanker' })[0], /umulig for et tankskip$/);
  assert.deepEqual(valueReasons({ speed: 39, shipType: 'Cargo' }), []);
  assert.deepEqual(valueReasons({ speed: 45, shipType: 'High speed craft' }), []);
  assert.deepEqual(valueReasons({ speed: 51, shipType: 'Not available' }), []);
  assert.deepEqual(valueReasons({ speed: 102.3, shipType: 'Tanker' }), []);
  assert.deepEqual(valueReasons({ speed: 63, shipType: 'Fishing' }), []);
  assert.deepEqual(valueReasons({ speed: null, course: null, heading: null }), []);
}

// A ship sailing normally, fast or slow, raises nothing
{
  assert.deepEqual(jumpReasons(steady(40, 14, 5)), []);
  assert.deepEqual(jumpReasons(steady(40, 45, 1)), []);
}

// A long gap is not a jump: 300 km in 10 hours is 16 kn
{
  const a = steady(5, 12, 5);
  const b = steady(5, 12, 5, T0 + 10 * 3600e3, 10 + 300 / (111.32 * Math.cos((70 * Math.PI) / 180)));
  assert.deepEqual(jumpReasons([...a, ...b]), []);
}

// One bad fix, out and back, is a glitch, not a pattern
{
  const fixes = steady(30, 12, 5);
  fixes[12] = { ...fixes[12], lon: fixes[12].lon + 4 };
  assert.deepEqual(jumpReasons(fixes), []);
  // Nor are two of them in six hours of fixes
  fixes[25] = { ...fixes[25], lat: 71.5 };
  assert.deepEqual(jumpReasons(fixes), []);
}

// Two transmitters on one MMSI: the position flips between two places
{
  const fixes = Array.from({ length: 10 }, (_, i) => ({ t: T0 + i * 2 * min, lon: i % 2 ? 18 : 10, lat: 70 }));
  const r = jumpReasons(fixes);
  assert.equal(r.length, 1);
  assert.match(r[0].text, /hoppet 9 ganger mellom steder opptil 30\d km fra hverandre/);
}

// A jump the ship keeps reporting from
{
  const a = steady(4, 10, 5);
  const b = steady(4, 10, 5, a[3].t + 10 * min, 16);
  const r = jumpReasons([...a, ...b]);
  assert.equal(r.length, 1);
  assert.match(r[0].text, /^Hoppet \d+ km på 10 min \(\d+ kn\) og fortsatte å melde fra det nye stedet/);
  assert.equal(r[0].at, new Date(b[0].t).toISOString());
  // ...but not when only one fix came before it (the first fix may be the bad one)
  assert.deepEqual(jumpReasons([a[3], ...b]), []);
  // ...nor when the new place lasted under 10 minutes
  assert.deepEqual(jumpReasons([...a, ...b.slice(0, 2)]), []);
}

// SC 609's last 24 hours from BarentsWatch: course 424° etc., and a 187 km jump it stayed at
{
  const rows: [string, number, number, number, number][] = [
    ['2026-10-29T04:17:39Z', 16.843, 72.082, 3, 125],
    ['2026-10-29T04:27:48Z', 17.355, 72.265, 2, 493],
    ['2026-10-29T05:42:47Z', 17.875, 73.942, 2, 129],
    ['2026-10-29T05:51:47Z', 17.68, 74.16, 0, 474],
    ['2026-10-29T06:00:47Z', 17.617, 74.215, 1, 118],
    ['2026-10-29T09:45:47Z', 15.82, 73.668, 1, 393],
    ['2026-10-29T09:51:47Z', 15.74, 73.498, 1, 81],
    ['2026-10-29T11:21:46Z', 8.782, 71.543, 0, 4],
    ['2026-10-29T14:41:36Z', 10.652, 70.858, 37, 424],
  ];
  const r = trackReasons(rows.map(([t, lon, lat, speed, course]) => ({ t: Date.parse(t), lon, lat, speed, course, shipType: 'Cargo' })));
  assert.equal(r.filter((x) => x.kind === 'values').length, 1);
  assert.match(r[0].text, /kurs på 424°/);
  assert.equal(r[0].at, '2026-10-29T14:41:36.000Z');
  assert.ok(r.some((x) => x.kind === 'jumps' && /^Hoppet 18\d km på 75 min/.test(x.text)));
}

// Live tracker: both feeds, out of order, sampled, kept six hours, ships only
{
  const now = T0 + 3 * 3600e3;
  const mmsi = '677049600';
  for (const f of steady(3, 10, 10, now - 90 * min)) noteReport(mmsi, f, now);
  for (const f of steady(4, 10, 10, now - 50 * min, 18)) noteReport(mmsi, f, now);
  const r = spoofingReasons(mmsi, now);
  assert.equal(r.length, 1);
  assert.match(r[0].text, /fortsatte å melde fra det nye stedet/);
  // The same fix from the other feed a few seconds later changes nothing
  noteReport(mmsi, { t: now - 50 * min + 5000, lon: 18, lat: 70 }, now);
  assert.equal(spoofingReasons(mmsi, now).length, 1);
  // A bad value counts while a feed still shows the report, however old, and six hours after
  noteReport(mmsi, { t: now - 5 * min, lon: 18.2, lat: 70, course: 424 }, now);
  assert.equal(spoofingReasons(mmsi, now).length, 2);
  noteReport(mmsi, { t: now - 5 * min, lon: 18.2, lat: 70, course: 424 }, now + 10 * 3600e3);
  assert.deepEqual(spoofingReasons(mmsi, now + 10 * 3600e3).map((r) => r.at), [new Date(now - 5 * min).toISOString()]);
  assert.equal(spoofingReasons(mmsi, now + 17 * 3600e3).length, 0);
  sweepSpoofing(now + 17 * 3600e3);
  assert.equal(spoofingReasons(mmsi, now + 17 * 3600e3).length, 0);
  // Net buoys and aircraft are left alone
  noteReport('586706003', { t: now, lon: 10, lat: 70, course: 424 }, now);
  noteReport('111257514', { t: now, lon: 10, lat: 70, speed: 140, shipType: 'Cargo' }, now);
  assert.deepEqual(spoofingReasons('586706003', now), []);
  assert.deepEqual(spoofingReasons('111257514', now), []);
}

// Several ships at one spot at impossible speeds: spoofed GPS (seen 2026-10-30 south of Moscow)
{
  const now = T0;
  const spot = (mmsi: string, name: string, speed: unknown, shipType = 'Not available', d = 0, t = now) => ({
    mmsi, name, speed, shipType, t, lon: 38.232 + d / 1000, lat: 54.094,
  });
  const seen = [
    spot('273429690', 'GESPER', 102.3, 'Towing', 1),
    spot('273431970', 'PROTEY', 53.8, 'Not available', 2),
    spot('273364290', 'ZUBR', 11.6, 'Reserved', 3),
    spot('273335020', 'SEVRUGA', 102.3, 'Tug', 4),
    spot('613003743', 'BONIFACY', 59, 'Not available', 5),
    spot('273380040', 'DIRAX', 56.2, 'Not available', 6),
    spot('248195000', 'CYCLADES', 63, 'Cargo', 7),
    spot('273356450', 'FORT', 49.9, 'Not available', 8),
    spot('273396190', 'ALTAIR', null, 'Tug', 9),
    spot('273314450', 'KAMSKAYA', null, 'Cargo', 10),
    // Far away: not part of it
    { mmsi: '257956000', name: 'FRIDA KNUTSEN', speed: 12, shipType: 'Tanker', t: now, lon: 5, lat: 60 },
  ];
  const clusters = findSameSpotClusters(seen, now);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].ships.length, 10);
  // 102.3 and 63 are "not available", so they do not count as fast
  assert.equal(clusters[0].fast, 4);

  // Every ship in it is marked, also those reporting no speed, and the note names the others
  noteSameSpotClusters(seen, now);
  const why = spoofingReasons('273396190', now);
  assert.equal(why.length, 1);
  assert.equal(why[0].kind, 'same-spot');
  assert.match(why[0].text, /samme posisjon som 9 andre skip \(GESPER, PROTEY, ZUBR, SEVRUGA og 5 til\), og 4 av de 10 melder 30 kn/);
  assert.deepEqual(spoofingReasons('257956000', now), []);
  // It stays for six hours after the group last reported from there
  noteSameSpotClusters([], now + 3600e3);
  assert.equal(spoofingReasons('613003743', now + 3600e3).length, 1);
  assert.equal(spoofingReasons('613003743', now + 7 * 3600e3).length, 0);

  // A crowded harbour is not spoofing: many ships, none fast
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r) => ({ ...r, speed: 0.2 })), now), []);
  // Too few ships, or too few of them fast
  assert.deepEqual(findSameSpotClusters(seen.slice(1, 5).map((r) => ({ ...r, speed: 50 })), now), []);
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r, i) => ({ ...r, speed: i < 2 ? 50 : 1 })), now), []);
  // Fast ferries or patrol boats in company can really do this
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r) => ({ ...r, speed: 35, shipType: 'High speed craft' })), now), []);
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r) => ({ ...r, speed: 35, shipType: 'Military ops' })), now), []);
  // Reports hours apart, spread out, or from non-ship stations do not count
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r) => ({ ...r, speed: 50, t: now - 3 * 3600e3 })), now), []);
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r, i) => ({ ...r, speed: 50, lon: 38 + i / 10 })), now), []);
  assert.deepEqual(findSameSpotClusters(seen.slice(0, 10).map((r, i) => ({ ...r, speed: 50, mmsi: `58670600${i}` })), now), []);
}

// A ring: spoofed GPS sends the fixes round a circle, jumping across it while the ship says it lies still
{
  const lat0 = 60.4755;
  const lon0 = 27.9551;
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  // Golden-angle steps: each fix lands far round the ring from the last, all the way round
  const at = (i: number, r: number, a: number) => ({
    lon: lon0 + (r * Math.sin(a)) / kx,
    lat: lat0 + (r * Math.cos(a)) / 111.32,
  });
  const ring = Array.from({ length: 40 }, (_, i) => ({
    t: T0 + i * 15 * min,
    ...at(i, 5.5 + (i % 3) * 0.2, i * 2.39996),
    speed: i % 4 ? 0 : null,
  }));
  // The real position at anchor 15 km south, now and then
  const anchor = Array.from({ length: 6 }, (_, i) => ({ t: T0 + (i * 6 + 3) * 15 * min + 60_000, lon: 28.0345, lat: 60.337, speed: 0.1 }));
  const found = findSpoofRing([...ring, ...anchor]);
  assert.ok(found, 'ring found');
  assert.equal(found.fixes.length, 40);
  assert.ok(Math.abs(found.ring.radiusKm - 5.7) < 0.3, String(found.ring.radiusKm));
  assert.ok(Math.abs(found.ring.lat - lat0) < 0.01 && Math.abs(found.ring.lon - lon0) < 0.02);
  // The anchorage is not on it
  assert.ok(!found.fixes.some((f) => f.lat === 60.337));
  const [reason] = ringReason(found);
  assert.equal(reason.kind, 'ring');
  assert.match(reason.text, /ring med 5,\d km radius, 40 ganger/);
  assert.equal(reason.at, new Date(ring[39].t).toISOString());
  assert.deepEqual(reason.ring, found.ring);
  assert.ok(trackReasons(ring).some((r) => r.kind === 'ring'));

  // A ship really sailing round a circle at 12 kn says so, and moves on steadily: no ring
  const sailed = Array.from({ length: 40 }, (_, i) => ({
    t: T0 + i * 15 * min,
    ...at(i, 5.5, (i * 12 * 1.852 * 0.25) / 5.5),
    speed: 12,
  }));
  assert.equal(findSpoofRing(sailed), null);
  // Swinging round the anchor is far too small to count
  const swing = Array.from({ length: 40 }, (_, i) => ({ t: T0 + i * 15 * min, ...at(i, 0.3, i * 2.39996), speed: 0 }));
  assert.equal(findSpoofRing(swing), null);
  // Too few fixes, or only one side of the circle
  assert.equal(findSpoofRing(ring.slice(0, 10)), null);
  assert.equal(findSpoofRing(ring.filter((f) => f.lat > lat0)), null);
  // A ship going straight is never a ring
  assert.equal(findSpoofRing(steady(60, 12, 15)), null);

  // The live check finds it too, from fixes 10 min or more apart
  const live = Array.from({ length: 30 }, (_, i) => ({
    t: Date.now() - (30 - i) * 11 * min,
    ...at(i, 5.5, i * 2.39996),
    speed: 0,
  }));
  for (const f of live) noteReport('461000234', f, Date.now());
  assert.ok(spoofingReasons('461000234').some((r) => r.kind === 'ring'));
}

console.log('aisSpoofing tests passed');
