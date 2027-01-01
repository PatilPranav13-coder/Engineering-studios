import {
  sizes,
  validateSize,
  type Kind,
  type Dimensions,
} from "./dimensions.ts";
import { checkDensity } from "./metrology.ts";
import type { Solid, Item } from "./model.ts";
import { isSurface } from "./math.ts";
export const operations = {
  Instance: {},
  Extrude: { Depth: 10 },
  Pad: { Depth: 5 },
  Pocket: { Depth: -5 },
  Revolve: { Angle: 360, Axis: 90, Offset: 0 },
  Groove: { Angle: 360, Axis: 90, Offset: 0 },
  Sweep: {},
  Loft: {},
  Union: {},
  Subtract: {},
  Intersect: {},
  Combine: {},
  Split: { Axis: 0, Offset: 0 },
  Fillet: { Edge: 1, Radius: 2 },
  Chamfer: { Edge: 1, Distance: 1 },
  Shell: { Face: 1, Thickness: 2 },
  "Offset face": { Face: 1, Offset: 2 },
  Draft: { Face: 1, Axis: 2, Offset: 0, Angle: 5 },
  Hole: { Face: 1, U: 0, V: 0, Diameter: 6, Depth: 10 },
  Counterbore: {
    Face: 1,
    U: 0,
    V: 0,
    Diameter: 6,
    Depth: 12,
    Recess: 10,
    Sink: 3,
  },
  Countersink: {
    Face: 1,
    U: 0,
    V: 0,
    Diameter: 6,
    Depth: 12,
    Recess: 12,
    Angle: 90,
  },
  Boss: { Face: 1, U: 0, V: 0, Diameter: 10, Height: 5 },
  Rib: {
    Face: 1,
    U: 0,
    V: 0,
    Length: 20,
    Height: 8,
    Thickness: 3,
    Rotation: 0,
  },
  Gusset: {
    Face: 1,
    U: 0,
    V: 0,
    Length: 15,
    Height: 12,
    Thickness: 3,
    Rotation: 0,
  },
  Thread: { Diameter: 12, Pitch: 1.5, Length: 15 },
  "Linear pattern": { Count: 3, StepX: 40, StepY: 0, StepZ: 0 },
  "Grid pattern": { Columns: 3, Rows: 2, StepX: 40, StepY: 35 },
  "Circular pattern": { Count: 6, Angle: 360, CenterX: 0, CenterY: 0 },
  Mirror: { Axis: 0, Offset: 0 },
};
export type Operation = keyof typeof operations;
export type BodyKind = Kind | Operation | "Imported";
export const isOperation = (k: BodyKind): k is Operation =>
  Object.hasOwn(operations, k);
export const initialDims = (k: BodyKind): Dimensions => ({
  ...(isOperation(k) ? operations[k] : k === "Imported" ? {} : sizes[k]),
});
export type Role = "Base" | "Tool" | "Profile" | "Path" | "Section" | "Source";
export function roles(k: Operation): Role[] {
  switch (k) {
    case "Extrude":
    case "Revolve":
      return ["Profile"];
    case "Pad":
    case "Pocket":
    case "Groove":
      return ["Base", "Profile"];
    case "Sweep":
      return ["Profile", "Path"];
    case "Loft":
      return ["Profile", "Section"];
    case "Union":
    case "Subtract":
    case "Intersect":
    case "Combine":
      return ["Base", "Tool"];
    case "Thread":
      return [];
    default:
      return ["Source"];
  }
}
export const accepts = (it: Item, role: Role) =>
  ["Base", "Tool", "Source"].includes(role)
    ? it.type === "Body"
    : it.type === "Sketch" ||
      (it.type === "Equation" && !isSurface(it.formula));
export const unitsFor = (k: BodyKind, p: string) =>
  [
    "Face",
    "Edge",
    "Blades",
    "Teeth",
    "Sides",
    "Rows",
    "Columns",
    "Count",
  ].includes(p) ||
  (p === "Axis" && k !== "Revolve" && k !== "Groove")
    ? ""
    : ["Angle", "Rotation", "Twist", "Axis"].includes(p)
      ? "°"
      : "mm";
export const axisIndex = (k: BodyKind, p: string) =>
  p === "Axis" && unitsFor(k, p) === "";
export function validateBody(k: BodyKind, d: Dimensions) {
  if (typeof k !== "string") throw Error("Invalid body type.");
  if (k === "Imported") {
    if (
      !d ||
      typeof d !== "object" ||
      Array.isArray(d) ||
      Object.keys(d).length
    )
      throw Error("Invalid imported dimensions.");
    return;
  }
  if (!isOperation(k)) return validateSize(k, d);
  const expected = Object.keys(operations[k]);
  if (
    !d ||
    typeof d !== "object" ||
    Array.isArray(d) ||
    Object.keys(d).length !== expected.length ||
    expected.some((p) => !Number.isFinite(d[p]) || Math.abs(d[p]) > 100000)
  )
    throw Error("Invalid " + k + " dimensions.");
  for (const name of expected) {
    const n = d[name];
    if (axisIndex(k, name)) {
      if (![0, 1, 2].includes(n)) throw Error("Choose the X, Y or Z axis.");
      continue;
    }
    if (
      [
        "U",
        "V",
        "Rotation",
        "Axis",
        "Offset",
        "StepX",
        "StepY",
        "StepZ",
        "CenterX",
        "CenterY",
      ].includes(name)
    )
      continue;
    if (["Count", "Rows", "Columns"].includes(name)) {
      if (!Number.isInteger(n) || n < 2 || n > 64)
        throw Error("Pattern counts must be integers from 2 to 64.");
      continue;
    }
    if (["Edge", "Face"].includes(name)) {
      if (!Number.isInteger(n) || n < 1)
        throw Error("Choose an existing " + name.toLowerCase() + ".");
      continue;
    }
    if (name === "Depth" && ["Extrude", "Pad", "Pocket"].includes(k)) {
      if (Math.abs(n) < 0.001) throw Error("Use a nonzero extrusion depth.");
      continue;
    }
    if (name === "Angle") {
      if (
        k === "Draft"
          ? Math.abs(n) < 0.01 || Math.abs(n) > 75
          : k === "Countersink"
            ? n < 10 || n > 170
            : n <= 0 || n > 360
      )
        throw Error("Invalid angle for " + k + ".");
      continue;
    }
    if (n < 0.001 || n > 10000)
      throw Error(name + " must be positive and at most 10,000 mm.");
  }
  if (
    d.Recess <= d.Diameter ||
    d.Sink >= d.Depth ||
    (k === "Countersink" &&
      (d.Recess - d.Diameter) / 2 / Math.tan((d.Angle * Math.PI) / 360) >=
        d.Depth)
  )
    throw Error(
      "The recess must be wider than the hole and shallower than its depth.",
    );
  if (
    k === "Thread" &&
    (d.Pitch > d.Diameter / 2 ||
      d.Length < d.Pitch * 2 ||
      d.Length / d.Pitch > 50)
  )
    throw Error(
      "Choose 2–50 thread turns with pitch at most half the diameter.",
    );
  if (k === "Offset face" && Math.abs(d.Offset) < 0.001)
    throw Error("Enter a nonzero face offset.");
  if (
    (k === "Linear pattern" && Math.hypot(d.StepX, d.StepY, d.StepZ) < 0.001) ||
    (k === "Grid pattern" && (!d.StepX || !d.StepY || d.Columns * d.Rows > 64))
  )
    throw Error("Use distinct pattern locations and at most 64 copies.");
}
// Persist references once. Build each requested root in topological order without expanding shared subgraphs.
export function validateGraph(items: Item[]) {
  const known = new Map<string, Item>(),
    costs = new Map<string, number>();
  for (const item of items) {
    if (known.has(item.id)) throw Error("Duplicate object ID.");
    if (item.type === "Body") {
      const k = item.kind,
        d = item.dims;
      validateBody(k, d);
      if (k === "Imported") {
        const data = item.imported;
        if (
          !data ||
          !["STEP", "STL", "OBJ"].includes(data.format) ||
          typeof data.brep !== "string" ||
          !/^\s*CASCADE Topology V[1-3],/.test(data.brep) ||
          data.brep.length > 16 * 1024 * 1024
        )
          throw Error("Missing or invalid imported solid.");
      } else if (item.imported !== undefined)
        throw Error("Unexpected imported data.");
      if (
        item.component !== undefined &&
        (typeof item.component !== "string" || item.component.length > 60)
      )
        throw Error("Use a component group name up to 60 characters.");
      if (item.density !== undefined) checkDensity(item.density);
      const inputs = isOperation(k) ? roles(k) : [];
      if (
        inputs.length !== item.dependencies.length ||
        new Set(item.dependencies).size !== inputs.length
      )
        throw Error(k + " needs " + inputs.length + " distinct inputs.");
      let cost = 0;
      for (const [i, id] of item.dependencies.entries()) {
        const parent = known.get(id);
        if (!parent || !accepts(parent, inputs[i]))
          throw Error(
            item.name +
              " requires its " +
              inputs[i].toLowerCase() +
              ". Keep the source before the feature or remove the feature first.",
          );
        cost += costs.get(id) ?? 1;
      }
      const instances =
        (cost || 1) *
        (d.Count ?? (d.Rows ? d.Rows * d.Columns : 1)) *
        (k === "Split" ? 2 : 1);
      if (instances > 512)
        throw Error(
          "This feature would exceed the 512-instance modelling limit.",
        );
      costs.set(item.id, instances);
    }
    known.set(item.id, item);
  }
}
export function sources(part: Solid, items: Item[]) {
  const required = new Set(part.dependencies);
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (required.has(it.id) && it.type === "Body")
      it.dependencies.forEach((id) => required.add(id));
  }
  return items.filter((i) => required.has(i.id));
}
export const meshKey = (part: Solid, items: Item[]): string => {
  const source =
    part.kind === "Instance"
      ? items.find((v) => v.id === part.dependencies[0])
      : undefined;
  if (
    source?.type === "Body" &&
    items.indexOf(source) <
      (items.indexOf(part) < 0 ? items.length : items.indexOf(part))
  )
    return meshKey(source, items);
  return JSON.stringify([
    part.kind,
    part.dims,
    part.imported?.brep,
    part.dependencies,
    sources(part, items).map((i) => [
      i.id,
      i.position,
      i.rotation,
      i.type === "Body"
        ? [i.kind, i.dims, i.dependencies, i.imported?.brep]
        : i.type === "Sketch"
          ? i.entities
          : i.formula,
    ]),
  ]);
};
