import assert from 'node:assert/strict';
import { isoTime, looksLikeCompany, vesselIdentityFrom } from './vesselIdentity';

assert.equal(isoTime('2012-05-25 15:16:29 UTC'), '2012-05-25T15:16:29.000Z');
assert.equal(isoTime('2021-08-06T10:49:26Z'), '2021-08-06T10:49:26.000Z');
assert.equal(isoTime(''), null);

assert.ok(looksLikeCompany('SEA STAR SHIPPING LTD'));
assert.ok(looksLikeCompany('OOO "ARKTIKA"'));
assert.ok(looksLikeCompany('ООО РЫБАК'));
assert.ok(!looksLikeCompany('IVAN PETROV'));

const now = Date.parse('2026-12-12T12:00:00Z');
// A tanker that went Liberia → Gabon → Cook Islands → Panama, with a stray identity and an unrelated entry
const entries = [
  {
    selfReportedInfo: [
      { id: 'a', ssvid: '636012345', shipname: 'OCEAN PRIDE', flag: 'LBR', imo: '9123456', transmissionDateFrom: '2015-01-01 00:00:00 UTC', transmissionDateTo: '2022-06-01 00:00:00 UTC', messagesCounter: 50000 },
      { id: 'b', ssvid: '626000111', shipname: 'PRIDE', flag: 'GAB', imo: '9123456', transmissionDateFrom: '2024-02-01T00:00:00Z', transmissionDateTo: '2024-11-01T00:00:00Z', messagesCounter: 9000 },
      { id: 'c', ssvid: '518999000', shipname: 'PRIDE', flag: 'COK', imo: '9123456', transmissionDateFrom: '2024-11-05T00:00:00Z', transmissionDateTo: '2025-09-01T00:00:00Z', messagesCounter: 7000 },
      { id: 'd', ssvid: '352001234', shipname: 'NOVA', flag: 'PAN', imo: '9123456', transmissionDateFrom: '2025-09-10T00:00:00Z', transmissionDateTo: '2026-12-10T00:00:00Z', messagesCounter: 4000 },
      // Same identity again later: joins the one before
      { id: 'e', ssvid: '352001234', shipname: 'NOVA', flag: 'PAN', imo: null, transmissionDateFrom: '2026-12-10T00:00:00Z', transmissionDateTo: '2026-12-12T00:00:00Z', messagesCounter: 100 },
      // A few stray messages
      { id: 'f', ssvid: '352001234', shipname: 'XX', flag: 'PAN', transmissionDateFrom: '2026-01-01T00:00:00Z', transmissionDateTo: '2026-01-01T01:00:00Z', messagesCounter: 3 },
    ],
    registryInfo: [
      { shipname: 'OCEAN PRIDE', flag: 'LBR', imo: '9123456', ssvid: '636012345', transmissionDateFrom: '2015-01-01T00:00:00Z', transmissionDateTo: '2026-10-01T00:00:00Z' },
    ],
    registryOwners: [
      { name: 'SEA STAR SHIPPING LTD', flag: 'MHL', dateFrom: '2015-01-01T00:00:00Z', dateTo: '2022-06-01T00:00:00Z' },
      { name: 'JOHN SMITH', flag: 'GBR', dateFrom: '2022-06-01T00:00:00Z', dateTo: '2024-01-01T00:00:00Z' },
    ],
  },
  { selfReportedInfo: [{ id: 'z', ssvid: '111111111', shipname: 'OTHER', flag: 'NOR', imo: '7654321', messagesCounter: 100 }] },
];

const got = vesselIdentityFrom(entries, { mmsi: '352001234', imo: '9123456' }, now);
assert.equal(got.imo, '9123456');
assert.deepEqual(
  got.ais.map((p) => `${p.name}/${p.flag}/${p.mmsi}`),
  ['OCEAN PRIDE/lr/636012345', 'PRIDE/ga/626000111', 'PRIDE/ck/518999000', 'NOVA/pa/352001234']
);
assert.equal(got.ais[3].to, '2026-12-12T00:00:00.000Z');
assert.equal(got.registry.length, 1);
assert.deepEqual(got.owners.map((o) => o.name), ['SEA STAR SHIPPING LTD', null]);
assert.equal(got.owners[1].flag, 'gb');
assert.equal(got.warnings.length, 3, got.warnings.join('\n'));
assert.match(got.warnings[0], /byttet flagg 3 ganger.*Liberia → Gabon → Cookøyene → Panama/);
// PRIDE and NOVA since 2024; OCEAN PRIDE → PRIDE counts once
assert.match(got.warnings[1], /skiftet navn 2 ganger.*OCEAN PRIDE → PRIDE → NOVA/);
assert.match(got.warnings[2], /AIS-flagget \(Panama\).*registeret \(Liberia\)/);

// A ship that kept its flag has no warnings; an unknown ship has nothing
const steady = vesselIdentityFrom(
  [{ selfReportedInfo: [{ ssvid: '257000000', shipname: 'FJORD', flag: 'NOR', transmissionDateFrom: '2010-01-01T00:00:00Z', transmissionDateTo: '2026-12-01T00:00:00Z' }] }],
  { mmsi: '257000000' },
  now
);
assert.deepEqual(steady.warnings, []);
assert.equal(steady.ais.length, 1);
assert.deepEqual(vesselIdentityFrom([], { mmsi: '257000001' }, now).ais, []);

console.log('vesselIdentity tests passed');
