import { test, after } from "node:test";
import assert from "node:assert/strict";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { create, dist, arcInfo } from "../src/sketch/geometry.ts";
import {
  rule,
  ref,
  lookup,
  drivenPlate,
  verifyRules,
  cloneGeometry,
  vertices,
} from "../src/sketch/constraints.ts";
import { propose } from "../src/sketch/proposal.ts";
import { solve } from "../src/sketch/solve.ts";
import {
  sketch,
  project,
  read,
  snapshot,
  tab,
  commit,
  replace,
  travel,
} from "../src/model.ts";
const gcs = await make_gcs_wrapper();
after(() => gcs.destroy_gcs_module());
const point = (x, y) => create("Point", [[x, y]]);
const line = (a, b) => create("Line", [a, b]);
const circle = (x, y, r) =>
  create("Circle", [
    [x, y],
    [x + r, y],
  ]);
const p = (e, i = 0) => ref(e, "point", i),
  l = (e) => ref(e, "line"),
  c = (e) => ref(e, "circle");
const near = (a, b) =>
  assert.ok(Math.abs(a - b) < 1e-6, a + " differs from " + b);
const pt = (a, b) => near(dist(a, b), 0);
function run(entities, ...relations) {
  const rules = relations.map(([kind, refs, value]) =>
    rule(lookup(entities), kind, refs, value),
  );
  return solve(gcs, { entities, rules });
}
test("Direct dimension edits drive the graph. Fixed coordinates reject drags", () => {
  const g = drivenPlate(),
    edit = structuredClone(g);
  edit.entities[0].width = 145;
  edit.entities[1].radius = 6;
  const result = propose(gcs, edit, g.entities);
  near(result.rules[1].value, 145);
  near(result.rules[5].value, 12);
  for (const e of result.entities.slice(1)) near(e.radius, 6);
  pt(result.entities[4].points[0], [85, 20]);
  edit.entities[0].points[0][0] = 0;
  assert.throws(() => propose(gcs, edit, g.entities), /fixed/);
  near(g.entities[0].width, 100);
});
test("Temporary edits preserve relationships without introducing permanent locks", () => {
  const a = point(0, 0),
    b = point(1, 2);
  const pair = run([a, b], ["Coincident", [p(a), p(b)]]);
  const motion = structuredClone(pair);
  motion.entities[0].points[0] = [15, 5];
  const next = propose(gcs, motion, pair.entities);
  next.entities.forEach((e) => pt(e.points[0], [15, 5]));
  assert.equal(next.rules.length, 1);
  assert.equal(next.dof, 2);
});
test("Unlinked geometry counts towards degrees of freedom, failed edits do not poison future solves", () => {
  const a = circle(1, 4, 3),
    b = create("Rectangle", [
      [0, 0],
      [20, 10],
    ]),
    c1 = line([1, 2], [3, 4]);
  const g = run([a, b, c1], ["Fixed", [p(a)]]);
  assert.equal(g.dof, 9);
  assert.throws(() => run([a], ["Radius", [c(a)], -1]));
  assert.throws(() => run([a], ["Coincident", [p(a), p(a)]]));
  assert.throws(() => run([b], ["Vertical", [l(b)]]));
  assert.equal(solve(gcs, drivenPlate()).dof, 0);
});
test("Rectangle degrees of freedom fall from 4 to zero and dimensions drive position", () => {
  const rect = create("Rectangle", [
    [2, 3],
    [12, 9],
  ]);
  const all = [
    ["Fixed", [p(rect)]],
    ["Distance", [p(rect), p(rect, 1)], 20],
    ["Distance", [p(rect), p(rect, 3)], 8],
  ];
  for (const [i, dof] of [4, 2, 1, 0].entries()) {
    const r = run([rect], ...all.slice(0, i));
    assert.equal(r.dof, dof);
    if (i === 3) pt(vertices(r.entities[0])[2], [22, 11]);
  }
});
test("A fully constrained plate retains four corner offsets and equal bore diameters across resizes", () => {
  const g = drivenPlate();
  for (const [width, height, diameter] of [
    [80, 60, 9],
    [125, 72, 12],
    [160, 90, 6],
  ]) {
    g.rules[1].value = width;
    g.rules[2].value = height;
    g.rules[5].value = diameter;
    const s = solve(gcs, g);
    assert.equal(s.dof, 0);
    assert.deepEqual(s.redundant, []);
    const [base, ...holes] = s.entities;
    near(base.width, width);
    near(base.height, height);
    pt(base.points[0], [-50, -30]);
    holes.forEach((e, i) => {
      near(e.radius, diameter / 2);
      pt(e.points[0], [i < 2 ? -40 : width - 60, i % 2 ? height - 40 : -20]);
    });
  }
});
test("Duplicate rules are reported, incompatible dimensions leave the input untouched", () => {
  const e = circle(1, 2, 4),
    es = [e],
    radius = ["Radius", [c(e)], 4],
    dup = run(es, radius, radius);
  assert.equal(dup.dof, 2);
  assert.equal(dup.redundant.length, 1);
  assert.throws(() => run(es, radius, ["Diameter", [c(e)], 12]), /Conflicting/);
  assert.equal(e.radius, 4);
  near(run(es, ["Diameter", [c(e)], 16]).entities[0].radius, 8);
});
test("Coincident line endpoints, horizontal and vertical form an anchored corner", () => {
  const a = line([0, 0], [9, 1]),
    b = line([10, -1], [9, 7]);
  const result = run(
    [a, b],
    ["Fixed", [p(a)]],
    ["Horizontal", [l(a)]],
    ["Vertical", [l(b)]],
    ["Coincident", [p(a, 1), p(b)]],
    ["Distance", [p(a), p(a, 1)], 10],
    ["Distance", [p(b), p(b, 1)], 8],
  );
  assert.equal(result.dof, 0);
  pt(result.entities[1].points[0], [10, 0]);
  pt(result.entities[1].points[1], [10, 8]);
});
test("Parallel, perpendicular, directed angle and equal length", () => {
  const a = line([0, 0], [10, 0]);
  for (const [kind, end, v, expected] of [
    ["Parallel", [9, 3], undefined, [10, 0]],
    ["Perpendicular", [2, 9], undefined, [0, 10]],
    ["Angle", [7, 6], 30, [Math.sqrt(75), 5]],
  ]) {
    const b = line([0, 0], end);
    const s = run(
      [a, b],
      ["Fixed", [p(a)]],
      ["Fixed", [p(a, 1)]],
      ["Fixed", [p(b)]],
      [kind, [l(a), l(b)], v],
      ["Equal", [l(a), l(b)]],
    );
    assert.equal(s.dof, 0);
    pt(s.entities[1].points[1], expected);
  }
});
test("Concentricity, tangent circle pairs and line tangency", () => {
  const a = circle(0, 0, 4),
    b = circle(9, 0, 3),
    t = line([-10, 6], [8, 5]);
  const fix = [
    ["Fixed", [p(a)]],
    ["Radius", [c(a)], 4],
    ["Radius", [c(b)], 3],
  ];
  const tangent = run([a, b], ...fix, ["Tangent", [c(a), c(b)]]);
  near(Math.hypot(...tangent.entities[1].points[0]), 7);
  pt(
    run([a, b], ...fix, ["Concentric", [c(a), c(b)]]).entities[1].points[0],
    [0, 0],
  );
  const r = run(
    [a, t],
    ...fix.slice(0, 2),
    ["Horizontal", [l(t)]],
    ["Tangent", [l(t), c(a)]],
  );
  near(r.entities[1].points[0][1], 4);
});
test("Symmetry about a fixed axis and midpoint", () => {
  const axis = line([-5, 0], [5, 0]),
    a = point(1, 3),
    b = point(0, -2),
    m = point(0.1, 0.4);
  const r = run(
    [axis, a, b, m],
    ["Fixed", [p(axis)]],
    ["Fixed", [p(axis, 1)]],
    ["Fixed", [p(a)]],
    ["Symmetry", [p(a), p(b), l(axis)]],
    ["Midpoint", [p(m), l(axis)]],
  );
  pt(r.entities[2].points[0], [1, -3]);
  pt(r.entities[3].points[0], [0, 0]);
  assert.equal(r.dof, 0);
});
test("Arc, ellipse, rotated rectangle and slot handles", () => {
  const arc = create("Arc", [
    [0, -2],
    [2, 0],
    [0, 2],
  ]);
  const r = run([arc], ["Radius", [c(arc)], 3]);
  near(arcInfo(r.entities[0].points).r, 3);
  assert.equal(r.dof, 5);
  for (const kind of ["Rectangle", "Ellipse"]) {
    const e = create(kind, [
      [0, 0],
      [20, 10],
    ]);
    e.angle = 35;
    const t = run([e], ["Distance", [p(e), p(e, 1)], 22]);
    near(t.entities[0].width, 22);
    assert.equal(t.dof, 3);
  }
  const slot = create("Slot", [
    [0, 0],
    [10, 0],
  ]);
  near(
    run([slot], ["Diameter", [ref(slot, "size")], 10]).entities[0].radius,
    5,
  );
});
test("Sketch constraints survive file round trips and undo, with new IDs for copies", () => {
  const g = drivenPlate(),
    copy = cloneGeometry(g);
  const s = { ...sketch(), ...g },
    proj = project("Driven", [s, { ...sketch(), ...copy }]);
  assert.deepEqual(read(snapshot(proj)), proj);
  const modified = structuredClone(g);
  modified.rules[1].value = 120;
  const next = solve(gcs, modified);
  const t = commit(
    tab(proj),
    replace(proj, [{ ...s, entities: next.entities, rules: next.rules }]),
  );
  const undo = travel(t);
  assert.equal(undo.doc.document.items[0].rules[1].value, 100);
  assert.equal(travel(undo, true).doc.document.items[0].rules[1].value, 120);
  assert.throws(() => verifyRules(modified));
  s.rules[0].refs[0].entity = "missing";
  assert.throws(() => read(snapshot(proj)));
});
test("Version 3 upgrades and malformed rules cannot bypass validation", () => {
  const s = { ...sketch(), ...drivenPlate() },
    proj = project("upgrade", [s]);
  const old = structuredClone(proj);
  old.version = 3;
  delete old.document.items[0].rules;
  assert.deepEqual(read(snapshot(old)).document.items[0].rules, []);
  for (const delta of [
    { kind: "unknown" },
    { refs: [] },
    { anchor: [1, 9] },
    { id: s.rules[2].id },
    { value: 1 },
  ]) {
    const bad = structuredClone(proj);
    Object.assign(bad.document.items[0].rules[0], delta);
    assert.throws(() => read(snapshot(bad)));
  }
});
