import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCylinder, importSTEP, isShape3D, measureVolume } from "replicad";
import {
  body,
  check,
  display,
  place,
  sizes,
  startKernel,
} from "../src/kernel.ts";
await startKernel();
const near = (actual, expected) =>
  assert.ok(
    Math.abs(actual - expected) < 1e-6 * Math.max(expected, 1),
    actual + " vs " + expected,
  );
const cube = () => body("Box", { Width: 10, Depth: 10, Height: 10 });
test("analytic volumes in mm³", () => {
  near(check(cube()), 1000);
  near(check(body("Sphere", { Radius: 3 })), 36 * Math.PI);
  near(check(body("Cylinder", { Radius: 2, Height: 10 })), 40 * Math.PI);
});
test("OCCT union, through hole, fillet, STEP round trip", async () => {
  const tool = makeCylinder(2, 14, [0, 0, -2]);
  near(check(cube().fuse(tool)), 1000 + 16 * Math.PI);
  const cut = cube().cut(tool);
  near(check(cut), 1000 - 40 * Math.PI);
  const rounded = cut.fillet(0.5, (f) => f.inPlane("XY", 10));
  const v = check(rounded);
  assert.ok(v < measureVolume(cut));
  const blob = rounded.blobSTEP();
  assert.match(await blob.text(), /ISO-10303-21/);
  const read = await importSTEP(blob);
  assert.ok(isShape3D(read));
  near(check(read), v);
});
test("bad dimensions and empty differences are rejected", () => {
  assert.throws(() => body("Cylinder", { Radius: 0, Height: 12 }));
  assert.throws(() => check(cube().cut(cube())));
  assert.throws(() => cube().fillet(100));
});
test("rigid placements preserve volume and change bounds", () => {
  const s = place(
    body("Box", { Width: 2, Depth: 4, Height: 6 }),
    [10, 20, 30],
    [0, 0, 90],
  );
  near(check(s), 48);
  s.boundingBox.bounds
    .flat()
    .forEach((v, i) => near(v, [8, 19, 30, 12, 21, 36][i]));
});
for (const [kind, p] of Object.entries(sizes))
  test(kind + " gives a valid display mesh", () => {
    const mesh = display(body(kind, p));
    assert.ok(
      mesh.area > 0 &&
        mesh.triangles.length > 0 &&
        mesh.vertices.every(Number.isFinite) &&
        mesh.points.length > 0,
    );
  });
