import test from "node:test";
import assert from "node:assert/strict";
import {
  startKernel,
  body,
  display,
  place,
  sizes,
  check,
} from "../src/kernel.ts";
import {
  physical,
  picked,
  clearance,
  section,
  inspect,
} from "../src/inspect.ts";
import { material, comparePoints, massProperties } from "../src/metrology.ts";
import { solid, project, snapshot, read, commit, tab } from "../src/model.ts";
import { readFile } from "node:fs/promises";
await startKernel();
const near = (n, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(n - expected) <= epsilon, n + " vs " + expected);
const vector = (v, expected) => v.forEach((n, i) => near(n, expected[i]));
const box = () => body("Box", sizes.Box);
test("Global centroid, axial inertias and optimal world bounds after a rotation and translation", () => {
  const shape = place(box(), [100, -20, 5], [90, 0, 0]);
  const p = physical(shape);
  near(p.area, 3700);
  near(p.volume, 15000);
  vector(p.center, [100, -30, 5]);
  vector(p.box.min, [85, -40, -7.5]);
  vector(p.box.max, [115, -20, 17.5]);
  const { mass, inertia } = massProperties(p.volume, p.moments, 7850);
  near(mass, 0.11775);
  vector(
    inertia,
    [20 ** 2 + 25 ** 2, 30 ** 2 + 25 ** 2, 30 ** 2 + 20 ** 2].map(
      (v) => (mass * v) / 12,
    ),
  );
  assert.equal(p.faces, 6);
  assert.equal(p.edges, 12);
});
test("Density edits persist, flow through single-stock operations and reject invalid numbers", () => {
  const s = solid("Cylinder"),
    h = solid("Hole"),
    u = solid("Union");
  h.dependencies = [s.id];
  u.dependencies = [s.id, h.id];
  const p = project("Material", [s, h, u]);
  s.density = 2550;
  const copy = read(snapshot(p)).document.items;
  assert.equal(material(copy[1], copy).density, 2550);
  assert.equal(material(copy[2], copy), undefined);
  h.density = 800;
  assert.equal(material(h, [s, h]).density, 800);
  for (const n of [0, -1, 1e8, NaN, "7.6"]) {
    h.density = n;
    assert.throws(() => read(snapshot(p)), /density/);
    assert.throws(() => commit(tab(p), p), /density/);
  }
});
test("B-rep points and planar and cylindrical face measures stay associated after placement", () => {
  const s = box();
  const mesh = display(s);
  assert.equal(mesh.points.length, 24);
  const moved = place(s, [5, 10, 15], [0, 0, 90]);
  const row = picked(moved, { mode: "Face", number: 1, point: [5, -5, 25] });
  near(row.area, 500);
  vector(row.direction, [0, -1, 0]);
  const plate = body("Cylinder", { Radius: 12, Height: 15 });
  const cylindrical = picked(plate, {
    mode: "Face",
    number: 1,
    point: [12, 0, 7],
  });
  near(cylindrical.area, 360 * Math.PI);
  near(cylindrical.radius, 12);
  const e = picked(plate, { mode: "Edge", number: 1 });
  near(e.length, 24 * Math.PI);
  near(e.radius, 12);
  const sphere = picked(body("Sphere", { Radius: 7 }), {
    mode: "Face",
    number: 1,
    point: [0, 7, 0],
  });
  near(sphere.radius, 7);
  assert.throws(() => picked(plate, { mode: "Edge", number: 7 }), /Pick/);
});
test("Point distances and normal angles distinguish exact vertex pairs and approximate mesh hits", () => {
  const ref = { mode: "Vertex", point: [2, 3, -4], info: {} };
  const diff = comparePoints(ref, { ...ref, point: [2, 6, 0] });
  near(diff.distance, 5);
  assert.equal(diff.approximate, false);
  const f = { mode: "Face", point: ref.point, info: { direction: [1, 0, 0] } };
  near(comparePoints(f, { ...f, info: { direction: [0, 0, 2] } }).angle, 90);
  near(comparePoints(f, { ...f, info: { direction: [-1, 0, 0] } }).angle, 180);
  assert.equal(comparePoints(f, ref).approximate, true);
});
test("Clearance, contact, crossing, coincidence and containment", () => {
  const a = box();
  for (const [dx, name, distance, volume] of [
    [36, "Clear", 6, 0],
    [30, "Contact", 0, 0],
    [21, "Interference", 0, 4500],
    [0, "Interference", 0, 15000],
  ]) {
    const result = clearance(a, box().translate([dx, 0, 0]));
    assert.equal(result.status, name);
    near(result.distance, distance);
    near(result.volume, volume);
    if (volume) assert.ok(result.overlap.triangles.length);
    if (distance)
      near(
        Math.hypot(...result.points[0].map((n, i) => n - result.points[1][i])),
        distance,
      );
  }
  const inside = body("Sphere", { Radius: 2 }).translate([0, 0, 10]);
  near(clearance(a, inside).volume, (32 * Math.PI) / 3);
});
test("Holes do not cause false interference when component bounds overlap", () => {
  const ring = body("Cylinder", { Radius: 20, Height: 15 }).cut(
    body("Cylinder", { Radius: 9, Height: 19 }).translate([0, 0, -2]),
  );
  const shaft = body("Cylinder", { Radius: 8, Height: 20 });
  const gap = clearance(ring, shaft);
  near(gap.distance, 1);
  assert.equal(gap.status, "Clear");
  const cut = section(ring, { axis: 2, offset: 4, reverse: false });
  near(cut.area, Math.PI * (400 - 81));
  near(cut.perimeter, 58 * Math.PI);
  near(cut.volume, cut.area * 4);
  assert.equal(cut.regions, 1);
  assert.ok(cut.cap.lines.length);
});
test("Cutaway and reverse preserve volume for every plane, without changing the source", () => {
  const a = box();
  for (const [axis, offset, area, volume] of [
    [0, -5, 500, 5000],
    [1, 2.5, 600, 9000],
    [2, 12, 750, 9000],
  ]) {
    const result = section(a, { axis, offset, reverse: false });
    const back = section(a, { axis, offset, reverse: true });
    near(result.area, area);
    near(result.volume, volume);
    near(result.volume + back.volume, 15000);
    near(check(a), 15000);
  }
  assert.throws(() => section(a, { axis: 2, offset: 32 }), /inside/);
});
test("Whole modelling graph supplies section and mass properties including separated regions", async () => {
  const d = read(
    await readFile("examples/Parametric plate array.estudio", "utf8"),
  ).document;
  const result = inspect([d.items.at(-1)], d.items, {
    section: { axis: 2, offset: 3, reverse: false },
  });
  assert.equal(result.slice.regions, 2);
  near(result.slice.area, result.properties.volume / 8);
  near(result.slice.volume, 3 * result.slice.area);
  near(result.properties.center[2], 4);
});
