import { test } from "node:test";
import assert from "node:assert/strict";
import {
  motionStudy,
  motionCsv,
  motionReport,
} from "../src/analysis/kinematics.ts";
import { quadcopter } from "../src/quad.ts";
import { gearbox } from "../src/gearbox.ts";
import { solid, project } from "../src/model.ts";
import { makeJoint } from "../src/joints.ts";
const near = (a, b, tol = 1e-7) =>
  assert.ok(Math.abs(a - b) < tol, a + " != " + b);
const stroke = (doc, extra = {}) => {
  const driver = doc.joints.find((j) => !j.driver && j.kind !== "Fixed").child;
  return {
    driver,
    target: driver,
    from: 0,
    to: 360,
    seconds: 1,
    steps: 120,
    profile: "Constant",
    point: [0, 0, 0],
    ...extra,
  };
};
test("Kestrel tip motion, handedness and centripetal acceleration", () => {
  const d = quadcopter().document,
    prior = JSON.stringify(d);
  const s = stroke(d, { point: [70, 0, 0], seconds: 0.01 });
  const r = motionStudy(d, s);
  const omega = 200 * Math.PI;
  for (const p of r.samples) {
    near(p.omega[2], omega);
    near(p.speed, 70 * omega);
    near(p.accel, 70 * omega ** 2, 1e-6);
    near(
      p.velocity[0] * p.acceleration[0] + p.velocity[1] * p.acceleration[1],
      0,
      0.001,
    );
  }
  near(r.distance, 140 * Math.PI);
  const opposite = motionStudy(d, {
    ...s,
    target: d.joints.find((j) => j.ratio === -1).child,
  });
  near(opposite.samples[0].omega[2], -omega);
  assert.equal(JSON.stringify(d), prior);
  const csv = motionCsv(r).trim().split("\r\n");
  assert.equal(csv.length, 122);
  assert.ok(csv.every((line) => line.split(",").length === 21));
  assert.match(motionReport(r), /Integrated path length/);
});
test("Output index follows the fixed shaft attachment at minus half rate", () => {
  const d = gearbox().document,
    target = d.items.find((i) => i.name === "Output index").id;
  const r = motionStudy(d, stroke(d, { target }));
  near(r.samples[60].position[1], 24);
  near(r.samples[60].omega[2], -Math.PI);
  near(r.distance, 24 * Math.PI);
  near(r.samples[60].accel, 24 * Math.PI ** 2);
});
test("Quintic reversed slider has stationary endpoints and analytic midpoint speed", () => {
  const parent = solid("Box"),
    child = solid("Cylinder");
  const d = project("Slide", [parent, child]).document;
  d.joints = [{ ...makeJoint(parent, child, "Slider"), axis: 0 }];
  const r = motionStudy(
    d,
    stroke(d, { from: 25, to: -25, seconds: 2, profile: "Smooth" }),
  );
  for (const p of [r.samples[0], r.samples.at(-1)]) {
    near(p.speed, 0);
    near(p.accel, 0);
  }
  near(r.samples[60].velocity[0], -46.875);
  near(r.samples[30].acceleration[0], -70.3125);
  near(r.distance, 50, 1e-5);
});
test("Nested orthogonal revolutes with nonzero pivots match independent position differences", () => {
  const a = solid("Box"),
    b = solid("Box"),
    c = solid("Box");
  a.rotation = [4, 9, 23];
  const d = project("Chain", [a, b, c]).document;
  d.joints = [
    { ...makeJoint(a, b), pivot: [3, 2, 4], anchor: [6, 0, -3] },
    {
      ...makeJoint(b, c),
      driver: b.id,
      ratio: -0.25,
      min: -180,
      axis: 1,
      pivot: [0, 12, 0],
      anchor: [9, 2, 12],
    },
  ];
  const r = motionStudy(
    d,
    stroke(d, {
      target: c.id,
      steps: 500,
      seconds: 2,
      point: [2, 3, 8],
      profile: "Smooth",
    }),
  );
  const at = (k) => r.samples[210 + k].position;
  const h = 2 / 500;
  for (let i = 0; i < 3; i++) {
    const v = (at(-2)[i] - 8 * at(-1)[i] + 8 * at(1)[i] - at(2)[i]) / (12 * h);
    const acc =
      (-at(-2)[i] + 16 * at(-1)[i] - 30 * at(0)[i] + 16 * at(1)[i] - at(2)[i]) /
      (12 * h * h);
    near(r.samples[210].velocity[i], v, 1e-4);
    near(r.samples[210].acceleration[i], acc, 1e-3);
  }
});
test("Reject impossible, unconnected or undersampled motion", () => {
  const d = gearbox().document;
  for (const change of [
    { steps: 20 },
    { seconds: 0 },
    { to: 730 },
    { point: [1, 2, NaN] },
    { target: d.items[0].id },
    { driver: d.joints.find((j) => j.driver).child },
  ]) {
    assert.throws(() => motionStudy(d, stroke(d, change)));
  }
  d.joints.find((j) => j.driver).min = -10;
  assert.throws(() => motionStudy(d, stroke(d)), /limit/);
});
