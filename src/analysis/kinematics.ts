import { Euler, Vector3 } from "three";
import type { Project, Solid, Item } from "../model.ts";
import type { Vector } from "../dimensions.ts";
import { drive, solveJoints, jointTravel, type Joint } from "../joints.ts";
import { verifyParameters } from "../parameters.ts";

type Document = Project["document"];
export type Stroke = {
  driver: string;
  target: string;
  point: Vector;
  from: number;
  to: number;
  seconds: number;
  profile: "Constant" | "Smooth";
  steps: number;
};
export type Trace = { points: Vector[]; index: number };
const rad = Math.PI / 180;
const vector = (v: Vector) => new Vector3(...v);
function world(body: Solid, v: Vector3) {
  const [x, y, z] = body.rotation;
  return v.applyEuler(new Euler(x * rad, y * rad, z * rad, "ZYX"));
}
const cross = (a: Vector3, b: Vector3) => new Vector3().crossVectors(a, b);
function carry(w: Vector3, alpha: Vector3, r: Vector3) {
  const v = cross(w, r);
  return { v, a: cross(alpha, r).add(cross(w, v)) };
}
export function checkPose(doc: Document, items: Item[]) {
  if (items === doc.items) return;
  verifyParameters({ ...doc, items });
  const moved = new Set(
    items.filter((item, i) => item !== doc.items[i]).map((item) => item.id),
  );
  if (
    items.some(
      (item) =>
        item.type === "Body" &&
        item.kind !== "Instance" &&
        item.dependencies.some((id) => moved.has(id)),
    )
  )
    throw Error(
      "Animate the final body or a linked copy. A moving feature input would need rebuilding each frame.",
    );
}
function input(s: Stroke, t: number) {
  const smooth = s.profile === "Smooth",
    delta = s.to - s.from;
  // Quintic timing has zero first and second derivatives at either end.
  const f = smooth ? t ** 3 * (10 + t * (-15 + 6 * t)) : t;
  const df = smooth ? 30 * t * t * (1 - t) ** 2 : 1;
  const ddf = smooth ? 60 * t * (1 - t) * (1 - 2 * t) : 0;
  return {
    travel: t === 1 ? s.to : s.from + delta * f,
    rate: (delta * df) / s.seconds,
    ramp: (delta * ddf) / s.seconds ** 2,
  };
}
function measure(
  doc: Document,
  s: Stroke,
  chain: Joint[],
  gain: Map<string, number>,
  t: number,
) {
  const { travel, rate, ramp } = input(s, t);
  const joints = drive(doc.joints!, s.driver, travel);
  const items = solveJoints(doc.items, joints);
  checkPose(doc, items);
  const bodies = new Map(
    items
      .filter((it): it is Solid => it.type === "Body")
      .map((it) => [it.id, it]),
  );
  const target = bodies.get(s.target)!;
  let w = new Vector3(),
    alpha = new Vector3();
  const v = new Vector3(),
    a = new Vector3();
  // Transfer velocities and accelerations from the parent origin to the joint,
  // then across the rotating offset from the joint pivot to the child origin.
  for (const j of chain) {
    const child = bodies.get(j.child)!,
      parent = bodies.get(j.parent)!;
    const pivot = world(child, vector(j.pivot));
    const r = vector(child.position).sub(vector(parent.position)).add(pivot);
    const atJoint = carry(w, alpha, r);
    v.add(atJoint.v);
    a.add(atJoint.a);
    const scale = gain.get(j.child)!;
    const axis = world(parent, new Vector3().setComponent(j.axis, 1));
    if (j.kind === "Slider") {
      const sliding = axis.clone().multiplyScalar(rate * scale);
      v.add(sliding);
      a.addScaledVector(axis, ramp * scale).addScaledVector(
        cross(w, sliding),
        2,
      );
    } else if (j.kind === "Revolute") {
      const relative = axis.clone().multiplyScalar(rate * scale * rad);
      alpha.addScaledVector(axis, ramp * scale * rad).add(cross(w, relative));
      w.add(relative);
    }
    const offset = carry(w, alpha, pivot.negate());
    v.add(offset.v);
    a.add(offset.a);
  }
  const arm = world(target, vector(s.point));
  const atPoint = carry(w, alpha, arm);
  v.add(atPoint.v);
  a.add(atPoint.a);
  const p = arm.add(vector(target.position));
  if (![...p, ...v, ...a, ...w, ...alpha].every(Number.isFinite))
    throw Error("Motion exceeds numerical range.");
  return {
    time: t * s.seconds,
    travel,
    rate,
    ramp,
    position: p.toArray(),
    velocity: v.toArray(),
    acceleration: a.toArray(),
    omega: w.toArray(),
    alpha: alpha.toArray(),
    speed: v.length(),
    accel: a.length(),
  };
}
export function motionStudy(
  doc: Document,
  s: Stroke,
  progress?: (percent: number) => void,
) {
  const joints = doc.joints ?? [];
  if (
    !Number.isInteger(s.steps) ||
    s.steps < 20 ||
    s.steps > 2000 ||
    !Number.isFinite(s.seconds) ||
    s.seconds < 1e-5 ||
    s.seconds > 86400 ||
    !["Constant", "Smooth"].includes(s.profile) ||
    !Number.isFinite(s.from) ||
    !Number.isFinite(s.to) ||
    s.from === s.to ||
    !Array.isArray(s.point) ||
    s.point.length !== 3 ||
    !s.point.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e5)
  )
    throw Error(
      "Check the stroke endpoints, local coordinates, duration and intervals.",
    );
  const names = new Map(
    doc.items.filter((it) => it.type === "Body").map((it) => [it.id, it.name]),
  );
  if (!names.has(s.target)) throw Error("Select a component to track.");
  const first = drive(joints, s.driver, s.from);
  solveJoints(doc.items, first);
  jointTravel(drive(joints, s.driver, s.to));
  const byChild = new Map(joints.map((j) => [j.child, j]));
  const gain = new Map<string, number>([[s.driver, 1]]);
  function multiplier(j: Joint): number {
    if (!gain.has(j.child))
      gain.set(
        j.child,
        j.driver ? j.ratio * multiplier(byChild.get(j.driver)!) : 0,
      );
    return gain.get(j.child)!;
  }
  let angle = 0;
  const chain: Joint[] = [];
  for (let j = byChild.get(s.target); j; j = byChild.get(j.parent)) {
    chain.unshift(j);
    const g = multiplier(j);
    if (j.kind === "Revolute") angle += Math.abs(g * (s.to - s.from));
  }
  if (!chain.some((j) => gain.get(j.child)))
    throw Error("The selected component is independent of this driver.");
  const minSteps = Math.ceil(
    (angle * (s.profile === "Constant" ? 1 : 1.875)) / 10,
  );
  if (s.steps < minSteps)
    throw Error(
      "Use at least " +
        minSteps +
        " intervals or reduce travel to resolve the rotation.",
    );
  const samples: ReturnType<typeof measure>[] = [];
  for (let i = 0; i <= s.steps; i++) {
    try {
      samples.push(measure(doc, s, chain, gain, i / s.steps));
    } catch (e) {
      throw Error("Sample " + (i + 1) + " · " + (e as Error).message);
    }
    if (i % 10 === 0 || i === s.steps)
      progress?.(Math.round((100 * i) / s.steps));
  }
  const peak = (key: "speed" | "accel") =>
    samples.reduce((best, p, i) => (p[key] > samples[best][key] ? i : best), 0);
  const distance = samples.reduce(
    (d, p, i) =>
      i
        ? d + ((p.speed + samples[i - 1].speed) * s.seconds) / (2 * s.steps)
        : 0,
    0,
  );
  const rotary = byChild.get(s.driver)!.kind === "Revolute";
  return {
    samples,
    stroke: s,
    rotary,
    driver: names.get(s.driver)!,
    target: names.get(s.target)!,
    peakSpeed: peak("speed"),
    peakAccel: peak("accel"),
    distance,
  };
}
export type MotionResult = ReturnType<typeof motionStudy>;
export const motionLimit =
  "Prescribed rigid motion. Other independent joints hold their saved travel. No forces, contact, flexibility or aerodynamic loads.";
const fmt = (v: number) => Number(v.toPrecision(10));
export function motionCsv(r: MotionResult) {
  const u = r.rotary ? "deg" : "mm";
  return [
    "time_s,travel_" +
      u +
      ",rate_" +
      u +
      "_s,ramp_" +
      u +
      "_s2,x_mm,y_mm,z_mm,vx_mm_s,vy_mm_s,vz_mm_s,ax_mm_s2,ay_mm_s2,az_mm_s2,wx_rad_s,wy_rad_s,wz_rad_s,alphax_rad_s2,alphay_rad_s2,alphaz_rad_s2,speed_mm_s,acceleration_mm_s2",
    ...r.samples.map((p) =>
      [
        p.time,
        p.travel,
        p.rate,
        p.ramp,
        ...p.position,
        ...p.velocity,
        ...p.acceleration,
        ...p.omega,
        ...p.alpha,
        p.speed,
        p.accel,
      ]
        .map(fmt)
        .join(","),
    ),
    "",
  ].join("\r\n");
}
export function motionReport(r: MotionResult) {
  const s = r.stroke,
    fast = r.samples[r.peakSpeed],
    peak = r.samples[r.peakAccel];
  return [
    "ENGINEERING STUDIO  /  MOTION STUDY",
    motionLimit,
    "",
    "Driver    " + r.driver,
    "Travel    " + s.from + " to " + s.to + (r.rotary ? " deg" : " mm"),
    "Profile    " + s.profile + " over " + s.seconds + " s",
    s.profile === "Constant"
      ? "Constant rate within the stroke. Start and stop impulses excluded."
      : "Quintic with stationary endpoints.",
    "Tracked component    " + r.target,
    "Local point [mm]    " + s.point.join(", "),
    "Samples    " + r.samples.length,
    "",
    "WORLD FRAME",
    "Initial point [mm]    " + r.samples[0].position.map(fmt).join(", "),
    "Final point [mm]    " + r.samples.at(-1)!.position.map(fmt).join(", "),
    "Sampled peak speed    " +
      fmt(fast.speed) +
      " mm/s at " +
      fmt(fast.time) +
      " s",
    "Sampled peak acceleration    " +
      fmt(peak.accel) +
      " mm/s² at " +
      fmt(peak.time) +
      " s",
    "Integrated path length    " + fmt(r.distance) + " mm",
    "Rigid-body derivatives evaluated analytically at each sample. Path length uses trapezoidal integration of speed. Refine intervals to check peaks and distance.",
    "",
  ].join("\r\n");
}
