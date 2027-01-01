import { Euler, Quaternion, Vector3 } from "three";
import { amount, evaluate, type Parameter } from "./parameters.ts";
import type { Solid, Item } from "./model.ts";
import type { Vector } from "./dimensions.ts";

export type JointKind = "Fixed" | "Revolute" | "Slider";
export type Joint = {
  parent: string;
  child: string;
  kind: JointKind;
  axis: number;
  anchor: Vector;
  pivot: Vector;
  orientation: Vector;
  min: number;
  max: number;
  travel: number;
  driver?: string;
  ratio: number;
  fromTop?: boolean;
  formulas?: Record<string, string>;
};
export function resolveFrames(
  joints: Joint[] | undefined,
  parameters: Parameter[],
) {
  if (joints === undefined) return undefined;
  if (!Array.isArray(joints)) throw Error("Invalid joint list.");
  const values = evaluate(parameters);
  let changed = false;
  const fresh = joints.map((j) => {
    if (j?.formulas === undefined) return j;
    if (
      !j.formulas ||
      typeof j.formulas !== "object" ||
      Array.isArray(j.formulas)
    )
      throw Error("Invalid joint formulas.");
    let next = j;
    for (const [field, formula] of Object.entries(j.formulas)) {
      const match = /^(anchor|orientation|pivot)([012])$/.exec(field);
      if (field === "ratio" && j.driver) {
        const value = amount(formula, "", values);
        if (value !== j.ratio) next = { ...next, ratio: value };
      } else if (match) {
        const key = match[1] as "anchor" | "orientation" | "pivot",
          axis = +match[2];
        const value = amount(
          formula,
          key === "orientation" ? "°" : "mm",
          values,
        );
        if (!triple(next[key])) throw Error("Invalid frame.");
        if (next[key][axis] !== value) {
          const row: Vector = [...next[key]];
          row[axis] = value;
          next = { ...next, [key]: row };
        }
      } else throw Error("Unknown joint formula target.");
    }
    if (next !== j) changed = true;
    return next;
  });
  return changed ? fresh : joints;
}
const rad = Math.PI / 180;
const quat = ([x, y, z]: Vector) =>
  new Quaternion().setFromEuler(new Euler(x * rad, y * rad, z * rad, "ZYX"));
const vector = (p: Vector) => new Vector3(...p);
const angles = (q: Quaternion): Vector => {
  // Use the full precision of the matrix close to a gimbal singularity.
  const { x, y, z, w } = q.normalize();
  const m11 = 1 - 2 * (y * y + z * z),
    m21 = 2 * (x * y + w * z),
    m31 = 2 * (x * z - w * y);
  const c = Math.hypot(m11, m21);
  return [
    c > 1e-10
      ? Math.atan2(2 * (y * z + w * x), 1 - 2 * (x * x + y * y)) / rad
      : 0,
    Math.atan2(-m31, c) / rad,
    (c > 1e-10
      ? Math.atan2(m21, m11)
      : Math.atan2(2 * (w * z - x * y), 1 - 2 * (x * x + z * z))) / rad,
  ].map((v) => (v === 0 ? 0 : v)) as Vector;
};
export function makeJoint(
  parent: Solid,
  child: Solid,
  kind: JointKind = "Revolute",
  align = false,
): Joint {
  const inverse = quat(parent.rotation).invert();
  return {
    parent: parent.id,
    child: child.id,
    kind,
    axis: 2,
    anchor: align
      ? [0, 0, 0]
      : vector(child.position)
          .sub(vector(parent.position))
          .applyQuaternion(inverse)
          .toArray(),
    pivot: [0, 0, 0],
    orientation: align
      ? [0, 0, 0]
      : angles(inverse.multiply(quat(child.rotation))),
    min: kind === "Slider" ? -25 : 0,
    max: kind === "Slider" ? 25 : 360,
    travel: 0,
    ratio: 1,
  };
}
function valid(n: number) {
  return Number.isFinite(n) && Math.abs(n) <= 100000;
}
function triple(v: Vector) {
  return Array.isArray(v) && v.length === 3 && v.every(valid);
}
export function jointTravel(joints: Joint[]) {
  const values = new Map<string, number>(),
    map = new Map(joints.map((j) => [j.child, j])),
    seen = new Set<string>();
  function read(j: Joint): number {
    if (values.has(j.child)) return values.get(j.child)!;
    if (seen.has(j.child)) throw Error("Circular motion link.");
    seen.add(j.child);
    let u = j.travel;
    if (j.driver !== undefined) {
      const source = map.get(j.driver);
      if (!source || source.kind !== j.kind || j.kind === "Fixed")
        throw Error("Link two moving joints of the same type.");
      u = read(source) * j.ratio;
    }
    if (!valid(u) || u < j.min - 1e-8 || u > j.max + 1e-8)
      throw Error(
        "Travel exceeds a joint limit. Check linked joint ratios and limits.",
      );
    values.set(j.child, u);
    return u;
  }
  joints.forEach(read);
  return values;
}
export function solveJoints(items: Item[], joints: Joint[] = []): Item[] {
  if (!Array.isArray(joints) || joints.length > 128)
    throw Error("Invalid joint list.");
  if (!joints.length) return items;
  const bodies = new Map(
    items.filter((it): it is Solid => it.type === "Body").map((s) => [s.id, s]),
  );
  const byChild = new Map<string, Joint>();
  for (const j of joints) {
    if (!j || !bodies.has(j.parent) || !bodies.has(j.child))
      throw Error("Missing component. Detach its joint first.");
    if (byChild.has(j.child))
      throw Error("Only one parent joint per component.");
    if (
      !["Fixed", "Revolute", "Slider"].includes(j.kind) ||
      ![0, 1, 2].includes(j.axis) ||
      !triple(j.anchor) ||
      !triple(j.pivot) ||
      !triple(j.orientation) ||
      ![j.min, j.max, j.travel, j.ratio].every(valid) ||
      j.min >= j.max ||
      j.ratio === 0 ||
      (j.driver !== undefined && j.travel !== 0) ||
      (j.kind === "Fixed" && j.travel !== 0) ||
      (j.fromTop !== undefined && typeof j.fromTop !== "boolean")
    )
      throw Error("Invalid joint frame, limits or ratio.");
    byChild.set(j.child, j);
  }
  const values = jointTravel(joints);
  const solved = new Map<string, Solid>(),
    visiting = new Set<string>();
  function place(child: Solid): Solid {
    const id = child.id,
      j = byChild.get(id);
    if (!j) return child;
    if (solved.has(id)) return solved.get(id)!;
    if (visiting.has(id))
      throw Error("Circular assembly. A part cannot be its own ancestor.");
    visiting.add(id);
    const parent = place(bodies.get(j.parent)!);
    const axis = new Vector3().setComponent(j.axis, 1),
      u = values.get(id)!;
    const anchor = vector(j.anchor),
      parentQ = quat(parent.rotation);
    if (j.fromTop) {
      let src = parent;
      for (let i = 0; src.kind === "Instance" && i < items.length; i++) {
        const next = bodies.get(src.dependencies[0]);
        if (!next) throw Error("Missing linked source.");
        src = next;
      }
      if (!valid(src.dims.Height))
        throw Error("Parent needs a Height dimension.");
      anchor.z += src.dims.Height;
    }
    if (j.kind === "Slider") anchor.addScaledVector(axis, u);
    const origin = anchor.applyQuaternion(parentQ).add(vector(parent.position));
    const rotation = parentQ.clone();
    if (j.kind === "Revolute")
      rotation.multiply(new Quaternion().setFromAxisAngle(axis, u * rad));
    rotation.multiply(quat(j.orientation)).normalize();
    const position = origin
      .sub(vector(j.pivot).applyQuaternion(rotation))
      .toArray();
    if (!triple(position))
      throw Error("Joint moves " + child.name + " outside the workspace.");
    // Preserve exact formula results and equivalent Euler representations.
    const samePosition = position.every(
      (n, i) => Math.abs(n - child.position[i]) < 1e-9,
    );
    const sameAngle =
      1 - Math.abs(quat(child.rotation).dot(rotation)) < 1e-15 &&
      vector([1, 0, 0])
        .applyQuaternion(rotation)
        .distanceTo(vector([1, 0, 0]).applyQuaternion(quat(child.rotation))) <
        1e-10 &&
      vector([0, 1, 0])
        .applyQuaternion(rotation)
        .distanceTo(vector([0, 1, 0]).applyQuaternion(quat(child.rotation))) <
        1e-10;
    const result =
      samePosition && sameAngle
        ? child
        : {
            ...child,
            position: samePosition ? child.position : position,
            rotation: sameAngle ? child.rotation : angles(rotation),
          };
    solved.set(id, result);
    return result;
  }
  bodies.forEach(place);
  if ([...solved].every(([id, p]) => p === bodies.get(id))) return items;
  return items.map((i) => solved.get(i.id) ?? i);
}

export function jointTree(joints: Joint[]) {
  const sequence: { joint: Joint; depth: number }[] = [];
  const children = new Set(joints.map((j) => j.child));
  function add(joint: Joint, depth: number) {
    sequence.push({ joint, depth });
    for (const j of joints) if (j.parent === joint.child) add(j, depth + 1);
  }
  for (const j of joints) if (!children.has(j.parent)) add(j, 0);
  return sequence;
}
export function duplicateJoints(
  joints: Joint[],
  copies: Map<string, { id: string }>,
) {
  const subset = joints.filter(
    (j) => copies.has(j.child) && copies.has(j.parent),
  );
  const values = jointTravel(joints);
  return subset.map((j) => {
    const copy: Joint = {
      ...j,
      child: copies.get(j.child)!.id,
      parent: copies.get(j.parent)!.id,
    };
    if (j.driver) {
      if (subset.some((other) => other.child === j.driver))
        copy.driver = copies.get(j.driver)!.id;
      else {
        delete copy.driver;
        copy.formulas = { ...j.formulas };
        delete copy.formulas.ratio;
        copy.ratio = 1;
        copy.travel = values.get(j.child)!;
      }
    }
    return copy;
  });
}

export function drive(joints: Joint[], child: string, travel: number) {
  const joint = joints.find((j) => j.child === child);
  if (!joint || joint.driver || joint.kind === "Fixed")
    throw Error("Choose an independent moving joint.");
  return joints.map((j) => (j === joint ? { ...j, travel } : j));
}
