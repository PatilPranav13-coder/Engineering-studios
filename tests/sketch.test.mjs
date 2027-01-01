import { corner } from "../src/sketch/corner.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { importSTEP } from "replicad";
import {
  plate,
  edges,
  dist,
  validate,
  parse,
  create,
  transform,
  arcInfo,
  outline,
} from "../src/sketch/geometry.ts";
import { snap, targets, cut } from "../src/sketch/snap.ts";
import { sketchResult } from "../src/sketch/profile.ts";
import { faceFrame, projectCurve, planes } from "../src/sketch/frame.ts";
import {
  sketch,
  solid,
  project,
  snapshot,
  read,
  commit,
  tab,
  replace,
  curve,
} from "../src/model.ts";
import { defaultsFor } from "../src/math.ts";
import { startKernel, body, display } from "../src/kernel.ts";
await startKernel();
const near = (n, v, t = 1e-6) =>
  assert.ok(Math.abs(n - v) < t, n + " differs from " + v);
const pt = (a, b) => near(dist(a, b), 0);
const drawing = (...entities) => ({ ...sketch(), entities });
const line = (a, b) => create("Line", [a, b]);
test("Mixed length units, annotation persistence and malformed data", () => {
  near(parse("0.5in", "mm"), 12.7);
  near(parse("1.2", "ft"), 365.76);
  near(parse("1e-2m", "in"), 10);
  for (const s of ["3inches", "NaN", "4+5", ""])
    assert.throws(() => parse(s, "mm"));
  assert.throws(() => parse("1cm", "scalar"));
  const s = drawing(
      ...plate(),
      create("Text", [[2, 4]]),
      create("Point", [[0, 0]]),
    ),
    p = project("Plate", [s]);
  assert.deepEqual(read(snapshot(p)), p);
  s.entities[0].corner = 31;
  assert.throws(() => read(snapshot(p)));
  s.entities[0].corner = 4;
  s.entities[3].id = s.entities[1].id;
  assert.throws(() => read(snapshot(p)));
  assert.throws(() => validate(line([0, 0], [0, 0])));
  assert.throws(() =>
    validate(
      create("Arc", [
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
    ),
  );
});
test("Rounded plate, through-hole boundaries, STEP import and transformed plane", async () => {
  const s = drawing(...plate());
  s.rotation = planes.YZ;
  s.position = [8, 12, 5];
  const stats = await sketchResult(s, false);
  assert.equal(stats.closed, 5);
  assert.equal(stats.open, 0);
  near(stats.area, 6000 - (4 - Math.PI) * 36 - 64 * Math.PI);
  near(stats.length, 320 - 48 + 44 * Math.PI);
  const step = await sketchResult(s, true);
  const shape = await importSTEP(new Blob([step]));
  assert.equal(shape.edges.length, 12);
  near(
    shape.edges.reduce((a, b) => a + b.length, 0),
    stats.length,
  );
  for (const e of shape.edges) near(e.startPoint.x, 8);
  s.entities[0].style = "Chamfer";
  near((await sketchResult(s, false)).area, 6000 - 72 - 64 * Math.PI);
});
test("Connected lines assemble in mixed order and reject self-intersection", async () => {
  const a = [0, 0],
    b = [0, 4],
    c = [3, 4],
    d = [3, 0];
  const stats = await sketchResult(
    drawing(line(a, b), line(d, c), line(b, c), line(a, d)),
    false,
  );
  assert.equal(stats.closed, 1);
  near(stats.area, 12);
  await assert.rejects(() =>
    sketchResult(drawing(create("Polyline", [a, c, b, d, a])), false),
  );
  await assert.rejects(() =>
    sketchResult(drawing(create("Point", [a])), false),
  );
});
test("Analytic ellipse, polygon, arc, slot and interpolating spline", async () => {
  for (const [kind, p, expected] of [
    [
      "Ellipse",
      [
        [0, 0],
        [3, 7],
      ],
      21 * Math.PI,
    ],
    [
      "Polygon",
      [
        [0, 0],
        [4, 0],
      ],
      24 * Math.sqrt(3),
    ],
    [
      "Slot",
      [
        [0, 0],
        [10, 0],
      ],
      80 + 16 * Math.PI,
    ],
  ]) {
    const s = drawing(validate(create(kind, p)));
    near((await sketchResult(s, false)).area, expected);
  }
  const arc = create("Arc", [
    [0, -2],
    [2, 0],
    [0, 2],
  ]);
  near((await sketchResult(drawing(arc), false)).length, 2 * Math.PI);
  pt(arcInfo(arc.points).center, [0, 0]);
  const spline = create("Spline", [
    [0, 0],
    [5, 3],
    [10, 0],
    [20, 1],
  ]);
  assert.equal(edges(spline).length, 3);
  assert.ok((await sketchResult(drawing(spline), false)).length > 20);
});
test("Numeric editing preserves rotation, reflection, offsets and dimensions", () => {
  const rect = plate()[0];
  const rr = transform(rect, "Rotate", 90);
  pt(outline(rr)[0], [-50, -24]);
  const mirror = transform(rect, "Mirror", 0, 0, [0, 0]);
  pt(mirror.points[0], [50, 30]);
  near(transform(rect, "Scale", 3).corner, 18);
  const copy = transform(rect, "Copy", 20, 3);
  assert.notEqual(rect.id, copy.id);
  pt(copy.points[0], [-30, -27]);
  near(transform(rect, "Offset", 3).width, 106);
  assert.throws(() => transform(rect, "Offset", -31));
});
test("Snaps resolve geometry, circle tangency, grid and alignment", () => {
  const path = line([-10, -1], [10, -1]),
    circle = create("Circle", [
      [0, 0],
      [5, 0],
    ]),
    set = targets([path, circle]);
  const hit = (p, from) => snap(p, set, 0.1, 1, from);
  assert.equal(hit([0, -1]).label, "Midpoint");
  assert.equal(hit([-10, -1]).label, "Endpoint");
  assert.equal(hit([0, 0]).label, "Centre");
  assert.equal(hit([4.9, -1]).label, "Intersection");
  const t = hit([2.5, 4.33], [10, 0]);
  assert.equal(t.label, "Tangent");
  near(t.p[1], Math.sqrt(18.75));
  pt(hit([7.02, 3.04]).p, [7, 3]);
  pt(hit([8.2, 1.22], [3, 1.2]).p, [8.2, 1.2]);
});
test("Trim, extend and split choose the correct segments", () => {
  const p = line([-10, 0], [10, 0]),
    c = create("Circle", [
      [0, 0],
      [5, 0],
    ]);
  const parts = cut(p, [p, c], [2, 0], "Trim");
  assert.equal(parts.length, 2);
  pt(parts[0].points[1], [-5, 0]);
  pt(parts[1].points[0], [5, 0]);
  pt(
    cut(p, [p, line([15, -1], [15, 1])], [9, 0], "Extend")[0].points[1],
    [15, 0],
  );
  pt(cut(p, [p], [1, 1], "Split")[1].points[0], [1, 0]);
});
test("Face frame follows a transformed body and rejects a curved surface", () => {
  const box = solid("Box");
  box.position = [5, 3, 8];
  box.rotation = [12, 30, 45];
  const mesh = display(body(box.kind, box.dims));
  for (let i = 0; i < 6; i++) {
    const frame = faceFrame(box, mesh, i);
    assert.equal(frame.boundary.length, 4);
    assert.ok(frame.rotation.every(Number.isFinite));
  }
  const ball = solid("Sphere");
  assert.throws(() => faceFrame(ball, display(body(ball.kind, ball.dims)), 0));
});
test("Line corners trim both arms and create tangent arcs or bevels", async () => {
  const a = line([10, 0], [0, 0]),
    b = line([0, 0], [0, 10]);
  const [left, right, arc] = corner(a, b, "Fillet", 2);
  pt(left.points[1], [2, 0]);
  pt(right.points[0], [0, 2]);
  pt(arcInfo(arc.points).center, [2, 2]);
  near(
    (await sketchResult(drawing(left, right, arc), false)).length,
    16 + Math.PI,
  );
  const bevel = corner(b, a, "Chamfer", 2);
  near(
    (await sketchResult(drawing(...bevel), false)).length,
    16 + Math.sqrt(8),
  );
  assert.throws(() => corner(a, b, "Fillet", 11));
});
test("Live equation projection and dependency integrity", () => {
  const eq = curve(defaultsFor("Parametric 2D")),
    s = drawing(...plate());
  s.rotation = planes.XZ;
  s.dependencies = [eq.id];
  eq.position = [10, 20, 35];
  const pts = projectCurve(eq, s)[0];
  near(pts[0][1], 35);
  near(pts[0][0], 10 + eq.segments[0][0]);
  const p = project("Linked", [eq, s]);
  assert.deepEqual(read(snapshot(p)), p);
  assert.throws(() => commit(tab(p), replace(p, [s])));
  assert.throws(() => read(snapshot(replace(p, [s]))));
});
