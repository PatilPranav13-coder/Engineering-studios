import { test } from "node:test";
import assert from "node:assert/strict";
import { boltPattern, suggestMount } from "../src/analysis/mounts.ts";

// A translated 12 x 16 mm rectangular pattern in a tilted plane.
// Deliberately mix curve directions and shuffle the faces.
const z = Math.SQRT1_2;
const hole = (u, v, h = 0, sign = 1) => ({
  kind: "Cylinder",
  area: 16 * Math.PI,
  center: [u + 100, 3 + z * (v + h), z * (v - h)],
  bore: { diameter: 4, length: 4, axis: [0, sign * z, -sign * z] },
});
const ends = { kind: "Plane", area: 30, center: [3, 3, 0], normal: [-1, 0, 0] };
const pad = [hole(-6, -8), hole(6, -8, 0, -1), hole(-6, 8), hole(6, 8)];
const testFaces = [
  hole(-80, 0),
  pad[1],
  ends,
  pad[3],
  hole(0, 0),
  pad[0],
  pad[2],
];
test("recognises an oblique bolt pattern independent of face numbering", () => {
  const actual = suggestMount({
    faces: testFaces,
    vertices: [3, 3, 0, 106, 3, 0],
  });
  assert.deepEqual(actual.holes, [1, 3, 5, 6]);
  assert.ok(Math.abs(actual.span - 20) < 1e-7);
  assert.equal(actual.end, 2);
  assert.deepEqual(boltPattern([...testFaces].reverse()).holes, [0, 1, 3, 5]);
});
test("no support suggested when the plane is inside the part, reversed or ambiguous", () => {
  assert.equal(
    suggestMount({ faces: testFaces, vertices: [1, 3, 0] }).end,
    undefined,
  );
  for (const faces of [
    [...pad, { ...ends, normal: [1, 0, 0] }],
    [...testFaces, ends],
    pad,
  ]) {
    assert.equal(suggestMount({ faces, vertices: [3, 3, 0] }).end, undefined);
  }
});
test("manual picking on missing, ambiguous or incompatible holes", () => {
  const first = pad.slice(1);
  for (const replace of [
    hole(-6, -8, 0.05),
    hole(-6, -8.1),
    { ...pad[0], bore: undefined },
    ...[{ diameter: 3.5 }, { length: 3 }, { axis: [1, 0, 0] }].map((over) => ({
      ...pad[0],
      bore: { ...pad[0].bore, ...over },
    })),
  ])
    assert.equal(boltPattern([replace, ...first]), undefined);
  assert.equal(
    boltPattern([
      ...pad,
      ...pad.map((f) => ({
        ...f,
        center: [f.center[0] + 40, ...f.center.slice(1)],
      })),
    ]),
    undefined,
  );
  assert.equal(
    boltPattern([
      ...pad,
      ...Array.from({ length: 45 }, (_, i) => hole(0, 0, i + 1)),
    ]),
    undefined,
  );
});
