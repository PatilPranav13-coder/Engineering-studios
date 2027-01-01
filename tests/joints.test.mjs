import test from "node:test";
import assert from "node:assert/strict";
import {
  project,
  read,
  solid,
  snapshot,
  commit,
  tab,
  travel,
  replace,
} from "../src/model.ts";
import {
  drive,
  duplicateJoints,
  makeJoint,
  solveJoints,
  jointTravel,
  jointTree,
} from "../src/joints.ts";
import { gearProfile, bezierControls } from "../src/gears.ts";
import { gearbox } from "../src/gearbox.ts";
import { quadcopter } from "../src/quad.ts";
import { propagate } from "../src/parameters.ts";
import { startKernel, display, body } from "../src/kernel.ts";
import { collisions } from "../src/scan.ts";
import { buildPart } from "../src/modelling.ts";
import { physical } from "../src/inspect.ts";
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);
const vector = (v, t) => t.forEach((n, i) => close(v[i], n));
const pair = () => {
  const a = solid("Box"),
    b = solid("Cylinder");
  b.position = [30, 0, 0];
  return [a, b];
};
test("Fixed mates follow a moving parent through undo, redo and native reload", () => {
  const [a, b] = pair(),
    p = project("pair", [a, b]);
  p.document.joints = [makeJoint(a, b, "Fixed")];
  const moved = commit(
    tab(p),
    replace(p, [{ ...a, position: [1, 2, 3], rotation: [0, 0, 90] }, b]),
  );
  vector(moved.doc.document.items[1].position, [1, 32, 3]);
  assert.deepEqual(read(snapshot(moved.doc)), moved.doc);
  assert.deepEqual(travel(moved).doc, p);
  assert.deepEqual(travel(travel(moved), true).doc, moved.doc);
  const invalid = structuredClone(moved.doc);
  invalid.document.items[1].position[1] = 91;
  assert.throws(() => read(snapshot(invalid)), /disagrees with its joint/);
});
test("Revolute pivot, sliding child and arbitrary order are solved in parent frames", () => {
  const [a, b] = pair(),
    c = solid("Box");
  const hinge = makeJoint(a, b),
    rail = makeJoint(b, c, "Slider", true);
  hinge.pivot = [-30, 0, 0];
  hinge.anchor = [0, 0, 0];
  hinge.travel = 90;
  rail.axis = 0;
  rail.travel = 12;
  const items = solveJoints([b, c, a], [rail, hinge]);
  vector(items[0].position, [0, 30, 0]);
  vector(items[1].position, [0, 42, 0]);
  vector(items[1].rotation, [0, 0, 90]);
  assert.deepEqual(
    jointTree([rail, hinge]).map((r) => r.depth),
    [0, 1],
  );
  assert.equal(solveJoints(items, [rail, hinge]), items);
  a.rotation = [90, 0, 0];
  vector(solveJoints([b, c, a], [rail, hinge])[1].position, [0, 0, 42]);
});
test("Frame capture preserves tilted components even near Euler singularities", () => {
  for (const y of [0, 90, -90, 89.9999, 34]) {
    const [a, b] = pair();
    a.rotation = [43, y, -36];
    b.rotation = [22, -y, 74];
    const j = makeJoint(a, b);
    vector(solveJoints([a, b], [j])[1].position, b.position);
    const turned = solveJoints([a, b], [{ ...j, travel: 57 }]);
    const reset = solveJoints(turned, [j]);
    vector(solveJoints(reset, [j])[1].position, b.position);
  }
});
test("Joint graph rejects cycles, missing endpoints, duplicate parents, incompatible coupling, invalid limits and broken coordinates", () => {
  const [a, b] = pair(),
    c = solid("Box"),
    j = makeJoint(a, b),
    k = makeJoint(b, c),
    items = [a, b, c];
  for (const set of [
    [j, makeJoint(b, a)],
    [j, j],
    [{ ...j, child: "missing" }],
    [{ ...j, travel: 361 }],
    [{ ...j, min: 361 }],
    [{ ...j, axis: 5 }],
    [{ ...j, pivot: [0, NaN, 1] }],
    [
      { ...j, driver: c.id },
      { ...k, driver: b.id },
    ],
    [j, { ...k, kind: "Slider", driver: b.id }],
    [
      { ...j, travel: 360 },
      { ...k, driver: b.id, ratio: 2 },
    ],
  ]) {
    assert.throws(() => solveJoints(items, set));
  }
});
test("Four coupled drone shafts, caps and height references survive a parameter edit", async () => {
  const p = quadcopter(),
    d = p.document;
  d.joints = drive(d.joints, d.joints[0].child, 38);
  d.parameters.find((v) => v.name === "Motor_Height").formula = "21 mm";
  d.parameters.find((v) => v.name === "Wheelbase").formula = "280 mm";
  const next = commit(tab(p), replace(p, await propagate(d.items, d))).doc;
  const data = read(snapshot(next)).document;
  const values = jointTravel(data.joints);
  for (const [i, j] of data.joints
    .filter((j) => j.kind === "Revolute")
    .entries()) {
    const rotor = data.items.find((it) => it.id === j.child),
      cap = data.items.find(
        (it) => it.component === rotor.component && it.name.endsWith("cap"),
      );
    close(values.get(j.child), i % 2 ? -38 : 38);
    close(Math.hypot(...rotor.position.slice(0, 2)), 140);
    close(rotor.position[2], 33);
    close(cap.position[2], 36);
  }
});
test("Gearbox pivots and index marks move by the signed 20/40 speed ratio", () => {
  const p = gearbox(),
    d = p.document;
  const list = drive(d.joints, d.joints[1].child, 180);
  const result = solveJoints(d.items, list);
  vector(result.find((i) => i.name === "Input index").position, [-41, 0, 30]);
  vector(result.find((i) => i.name === "Output index").position, [30, 24, 30]);
  close(
    jointTravel(list).get(result.find((i) => i.name === "Output shaft").id),
    -90,
  );
  assert.deepEqual(read(snapshot(p)), p);
});
test("Odd tooth counts update both shaft centres, the speed ratio and the driven tooth phase", async () => {
  const p = gearbox(),
    d = structuredClone(p.document);
  d.parameters[1].formula = "35";
  d.parameters[2].formula = "2.5 mm";
  d.items = await propagate(d.items, d);
  const next = commit(tab(p), { ...p, document: d }).doc;
  const q = read(snapshot(next)),
    out = q.document;
  const [a, b] = out.items.filter((i) => i.kind === "Spur gear");
  close(b.position[0] - a.position[0], 68.75);
  close(b.rotation[2], 180 - 180 / 35);
  close(out.joints.find((j) => j.driver).ratio, -20 / 35);
  out.joints.find((j) => j.driver).ratio = 0.5;
  assert.throws(() => read(snapshot(q)), /Joint formulas/);
  const bad = structuredClone(p);
  bad.document.joints[0].formulas.anchor0 = "30 deg";
  assert.throws(() => commit(tab(p), bad), /Expected mm/);
});
test("Flanks follow the analytic involute to within 0.00001 mm for the test sizes", () => {
  let max = 0;
  for (const n of [18, 20, 35, 40, 41, 42, 80]) {
    const m = 20,
      d = { Teeth: n, Module: m, Backlash: 0.12 };
    const profile = gearProfile(d);
    const pitch = (n * m) / 2,
      base = pitch * Math.cos(Math.PI / 9);
    const from = Math.max(
        0.001,
        Math.sqrt(Math.max(0, ((pitch - 1.25 * m) / base) ** 2 - 1)),
      ),
      to = Math.sqrt(((pitch + m) / base) ** 2 - 1);
    const alpha =
      Math.PI / (2 * n) -
      d.Backlash / (2 * pitch) +
      Math.tan(Math.PI / 9) -
      Math.PI / 9;
    for (const side of [-1, 1]) {
      const controls = bezierControls(profile.flank(side, 0));
      for (let i = 0; i <= 1000; i++) {
        const u = i / 1000,
          t = from + (to - from) * u;
        const a = side * (alpha - t + Math.atan(t));
        const r = base * Math.hypot(1, t);
        let curve = controls;
        while (curve.length > 1)
          curve = curve
            .slice(1)
            .map((p, k) =>
              p.map((x, axis) => x * u + (1 - u) * curve[k][axis]),
            );
        max = Math.max(
          max,
          Math.hypot(
            curve[0][0] - r * Math.cos(a),
            curve[0][1] - r * Math.sin(a),
          ),
        );
      }
    }
  }
  assert.ok(max < 1e-5, String(max));
});
test("Copying a branch remaps internal joints and freezes motion when the driver is external", () => {
  const d = gearbox().document;
  const driven = drive(d.joints, d.joints[1].child, 90);
  const ids = (list) =>
    new Map(list.map((i) => [i.id, { id: i.id + "-copy" }]));
  const group = duplicateJoints(driven, ids(d.items));
  assert.equal(group.length, 10);
  assert.equal(group.find((j) => j.driver).driver, driven[1].child + "-copy");
  const branch = duplicateJoints(
    driven,
    ids(d.items.filter((i) => i.component === "Output")),
  );
  assert.equal(branch.length, 4);
  assert.equal(branch[0].driver, undefined);
  close(branch[0].travel, -45);
  assert.equal(driven.find((j) => j.driver).formulas.ratio, "Speed_ratio");
});
await startKernel();
test("The reducer fits the software renderer's triangle budget", () => {
  for (const it of gearbox().document.items.filter(
    (i) => i.kind === "Spur gear",
  )) {
    const shape = body(it.kind, it.dims);
    try {
      assert.ok(display(shape).triangles.length / 3 < 20000);
    } finally {
      shape.delete();
    }
  }
});
test("OCCT uses the committed slider pose for the measured body and interference", () => {
  const [a, b] = pair(),
    j = makeJoint(a, b, "Slider");
  j.axis = 0;
  assert.equal(collisions([a, b]).length, 0);
  const pose = solveJoints([a, b], [{ ...j, travel: -16 }]);
  const shape = buildPart(pose[1], pose, true);
  vector(physical(shape).center, [14, 0, 14]);
  shape.delete();
  assert.ok(collisions(pose)[0].volume > 0);
});
test("Spur teeth clear their partner across a tooth pitch and interfere with incorrect phase", () => {
  const d = gearbox().document;
  const gears = (items) => items.filter((it) => it.kind === "Spur gear");
  for (const travel of [0, 4.5, 9, 13.5, 18]) {
    const moved = solveJoints(
      d.items,
      drive(d.joints, d.joints[1].child, travel),
    );
    assert.equal(collisions(gears(moved)).length, 0);
  }
  const [one, two] = gears(d.items);
  assert.ok(collisions([one, { ...two, rotation: [0, 0, 0] }])[0].volume > 0);
});
