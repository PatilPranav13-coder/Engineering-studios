import { test } from "node:test";
import assert from "node:assert/strict";
import { importSTEP, isShape3D } from "replicad";
import { startKernel, check, display, body, sizes } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import {
  validateGraph,
  meshKey,
  operations,
  validateBody,
} from "../src/operations.ts";
import {
  project,
  sketch,
  solid,
  read,
  snapshot,
  curve,
  commit,
  tab,
  replace,
  travel,
} from "../src/model.ts";
import { drivenPlate } from "../src/sketch/constraints.ts";
import { create } from "../src/sketch/geometry.ts";
import { defaultsFor } from "../src/math.ts";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { solve } from "../src/sketch/solve.ts";
await startKernel();
const close = (a, b, t = 1e-6) =>
  assert.ok(Math.abs(a - b) < t * Math.max(1, Math.abs(b)), a + " vs " + b);
const layer = (...entities) => ({ ...sketch(), entities });
const circle = (x, r, z = 0) => ({
  ...layer(
    create("Circle", [
      [x, 0],
      [x + r, 0],
    ]),
  ),
  position: [0, 0, z],
});
const rect = (x, y, w, h) =>
  layer(
    create("Rectangle", [
      [x, y],
      [x + w, y + h],
    ]),
  );
const feature = (kind, inputs, dims = {}) => {
  const s = solid(kind);
  Object.assign(s.dims, dims);
  s.dependencies = inputs.map((i) => i.id);
  return s;
};
const build = (kind, inputs, dims = {}) =>
  buildPart(feature(kind, inputs, dims), inputs);
const volume = (kind, inputs, dims = {}) => check(build(kind, inputs, dims));
test("Cone, torus and regular prism have analytic volume and indexed mesh picks", () => {
  for (const [kind, expected] of [
    ["Cone", (225 * Math.PI * 28) / 3],
    ["Torus", 2 * Math.PI ** 2 * 18 * 25],
    ["Prism", (3 * Math.sqrt(3) * 15 ** 2 * 20) / 2],
  ]) {
    const s = body(kind, sizes[kind]),
      m = display(s);
    close(m.volume, expected);
    assert.ok(m.faceNumbers.every((n) => n > 0));
    assert.ok(m.edgeNumbers.every((n) => n > 0));
  }
  assert.throws(() => body("Torus", { Major: 3, Minor: 4 }));
  assert.throws(() => body("Prism", { Sides: 2, Height: 3, Radius: 5 }));
});
test("Constraint edit rebuilds plate with four through holes, translated STEP retains volume", async () => {
  const s = { ...sketch(), ...drivenPlate() },
    pad = feature("Extrude", [s], { Depth: 8 });
  s.position = [1, 2, 5];
  pad.position = [3, 0, 0];
  const doc = project("Driven plate", [s, pad]),
    expected = (w) => (w * 60 - (4 - Math.PI) * 36 - 64 * Math.PI) * 8;
  const first = buildPart(pad, [s]);
  close(check(first), expected(100));
  assert.equal(first.faces.length, 14);
  const next = structuredClone(s);
  next.rules[1].value = 130;
  const solver = await make_gcs_wrapper();
  try {
    next.entities = solve(solver, next).entities;
  } finally {
    solver.destroy_gcs_module();
  }
  const history = commit(tab(doc), replace(doc, [next, pad]));
  assert.notEqual(meshKey(pad, [s]), meshKey(pad, [next]));
  assert.equal(travel(history).doc.document.items[0].rules[1].value, 100);
  const reopened = read(snapshot(history.doc)),
    result = buildPart(pad, reopened.document.items, true);
  close(check(result), expected(130));
  close(result.boundingBox.center[0], 19);
  close(result.boundingBox.center[2], 9);
  const back = await importSTEP(result.blobSTEP());
  assert.ok(isShape3D(back));
  close(check(back), expected(130));
  assert.equal(back.faces.length, 14);
});
test("Pad, pocket, reverse extrusion and invalid cuts", () => {
  const base = solid("Box"),
    top = circle(0, 5, 20);
  close(volume("Pad", [base, top]), 15000 + 125 * Math.PI);
  close(volume("Pocket", [base, top]), 15000 - 125 * Math.PI);
  close(build("Extrude", [top], { Depth: -9 }).boundingBox.center[2], 15.5);
  assert.throws(() => volume("Pocket", [base, circle(50, 4, 20)]));
  assert.throws(() => volume("Pad", [base, circle(50, 4, 20)]));
  assert.throws(() =>
    volume("Extrude", [
      layer(
        create("Line", [
          [0, 0],
          [1, 0],
        ]),
      ),
    ]),
  );
});
test("Revolve and groove with annular cross sections", () => {
  const s = rect(3, 0, 2, 5);
  s.rotation = [90, 0, 0];
  close(volume("Revolve", [s]), Math.PI * 16 * 5);
  close(volume("Revolve", [s], { Angle: 90 }), (Math.PI * 16 * 5) / 4);
  close(volume("Groove", [solid("Box"), s]), 15000 - Math.PI * 16 * 5);
});
test("Extrude a curve equation, loft and sweep along a vertical sketch", () => {
  const section = circle(0, 3),
    end = circle(0, 6, 10);
  const eq = curve({
    ...defaultsFor("Parametric 2D"),
    expression: "3*cos(t)",
    second: "3*sin(t)",
  });
  close(volume("Extrude", [eq]), 90 * Math.PI);
  close(volume("Loft", [section, end]), (10 * Math.PI * (9 + 18 + 36)) / 3);
  const spine = layer(
    create("Line", [
      [0, 0],
      [0, 10],
    ]),
  );
  spine.rotation = [90, 0, 0];
  close(volume("Sweep", [section, spine]), 90 * Math.PI);
});
test("Boolean operations and planar split conserve analytic volumes", () => {
  const a = solid("Box"),
    b = solid("Box");
  b.position = [10, 0, 0];
  for (const [kind, v] of [
    ["Union", 20000],
    ["Subtract", 5000],
    ["Intersect", 10000],
    ["Combine", 30000],
  ])
    close(volume(kind, [a, b]), v);
  const split = build("Split", [a]);
  assert.equal(split.solids.length, 2);
  close(check(split), 15000);
  b.position = [50, 0, 0];
  assert.throws(() => volume("Intersect", [a, b]));
  assert.throws(() => volume("Union", [a, b]));
});
test("Indexed edge blends, shell, draft and planar offsets", () => {
  const a = solid("Box");
  for (const k of ["Fillet", "Chamfer"]) assert.ok(volume(k, [a]) < 15000);
  close(volume("Shell", [a], { Face: 6 }), 15000 - 26 * 21 * 18);
  close(volume("Draft", [a]), 15000 - 25 * 200 * Math.tan((5 * Math.PI) / 180));
  close(volume("Offset face", [a], { Face: 6 }), 16500);
  close(volume("Offset face", [a], { Face: 6, Offset: -3 }), 12750);
  assert.throws(() => volume("Fillet", [a], { Edge: 27 }));
});
test("Face tools preserve bore, recess and reinforcing feature geometry", () => {
  const a = solid("Box");
  close(volume("Hole", [a], { Face: 6 }), 15000 - 90 * Math.PI);
  close(
    volume("Counterbore", [a], { Face: 6 }),
    15000 - Math.PI * (25 * 3 + 9 * 9),
  );
  close(
    volume("Countersink", [a], { Face: 6 }),
    15000 - Math.PI * (36 + 18 + 9 + 9 * 9),
  );
  close(volume("Boss", [a], { Face: 6 }), 15000 + 125 * Math.PI);
  close(volume("Rib", [a], { Face: 6 }), 15000 + 20 * 8 * 3);
  close(volume("Gusset", [a], { Face: 6 }), 15000 + (15 * 12 * 3) / 2);
  const t = build("Thread", []);
  assert.equal(t.solids.length, 1);
  assert.ok(
    check(t) > Math.PI * 15 * 5.16 ** 2 && check(t) < Math.PI * 15 * 6 ** 2,
  );
});
test("Linear, circular, grid and mirror operations place solid occurrences", () => {
  const a = solid("Box");
  a.position = [80, 0, 0];
  for (const [k, n] of [
    ["Linear pattern", 3],
    ["Circular pattern", 6],
    ["Grid pattern", 6],
  ]) {
    const result = build(k, [a]);
    assert.equal(result.solids.length, n);
    close(check(result), 15000 * n);
  }
  close(build("Mirror", [a]).boundingBox.center[0], -80);
});
test("Missing, circular, wrong-kind, duplicate and excessive dependencies fail safely", () => {
  const a = solid("Box"),
    b = feature("Linear pattern", [a], { Count: 64 }),
    c = feature("Grid pattern", [b], { Columns: 4, Rows: 5 });
  assert.throws(() => validateGraph([b, a]));
  assert.throws(() => validateGraph([a, b, c]));
  assert.throws(() => validateGraph([a, feature("Extrude", [a])]));
  assert.throws(() => validateGraph([a, feature("Union", [a, a])]));
  assert.throws(() => commit(tab(project()), project("Missing", [b])));
  assert.throws(() => validateBody("Extrude", { Depth: NaN }));
  assert.throws(() =>
    validateBody("Thread", { Pitch: 0.01, Diameter: 10, Length: 40 }),
  );
  for (const [k, d] of Object.entries(operations)) validateBody(k, d);
});
