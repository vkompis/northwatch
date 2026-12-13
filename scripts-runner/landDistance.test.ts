import assert from 'node:assert/strict';
import { coastLines, indexCoast, kmToCoast } from './landDistance';

// An island 0.1° square off Norway, and a ring reaching out of the map's area
{
  const island: [number, number][] = [
    [10, 70],
    [10.1, 70],
    [10.1, 70.1],
    [10, 70.1],
    [10, 70],
  ];
  const lines = coastLines([island]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].length, 5);
  const index = indexCoast(lines);
  // 1 km south of the island's south shore
  const kmPerDegLat = 111.32;
  const south = kmToCoast(index, 10.05, 70 - 1 / kmPerDegLat, 5);
  assert.ok(Math.abs(south - 1) < 0.01, String(south));
  // Off its corner, the corner is nearest
  const kx = 111.32 * Math.cos((70 * Math.PI) / 180);
  const corner = kmToCoast(index, 10 - 3 / kx, 70 - 4 / kmPerDegLat, 10);
  assert.ok(Math.abs(corner - 5) < 0.05, String(corner));
  // Further than asked about
  assert.equal(kmToCoast(index, 12, 70, 5), Infinity);

  // Only the part inside the area is kept, with the point either side of it
  const long: [number, number][] = [
    [80, 60],
    [70, 60],
    [60, 60],
    [50, 60],
    [50, 40],
  ];
  assert.deepEqual(coastLines([long]), [[[80, 60], [70, 60], [60, 60], [50, 60], [50, 40]]]);
  assert.deepEqual(coastLines([[[100, 10], [110, 10]]]), []);
}

console.log('landDistance.test.ts: ok');
