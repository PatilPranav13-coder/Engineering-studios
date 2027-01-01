import {
  basicFaceExtrusion,
  castAndDelete,
  deserializeShape,
  genericSweep,
  getOC,
  isShape3D,
  loft,
  makeCompound,
  makeCylinder,
  makeFace,
  makeHelix,
  makePolygon,
  revolution,
  Vector as V,
  Wire,
  type Shape3D,
  type Face,
} from "replicad";
import {
  body,
  check,
  cone,
  place,
  validTopology,
  type Dimensions,
  type Vector,
} from "./kernel.ts";
import type { Item, Curve, Sketch, Solid } from "./model.ts";
import {
  isOperation,
  sources,
  validateGraph,
  type Operation,
} from "./operations.ts";
import { profile } from "./sketch/profile.ts";
import { buildWire } from "./wire.ts";

const axes: Vector[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const origin: Vector = [0, 0, 0],
  rad = Math.PI / 180;
type Section = Sketch | Curve;
const count = (s: Shape3D) => {
  const parts = s.solids;
  parts.forEach((p) => p.delete());
  return parts.length;
};
function compound(shapes: Shape3D[]) {
  const s = makeCompound(shapes);
  if (!isShape3D(s)) throw Error("Cannot assemble the solid group.");
  return s;
}
function transform<T extends Wire | Face>(s: T, input: Section): T {
  let result = s;
  for (const [i, angle] of input.rotation.entries())
    if (angle) result = result.rotate(angle, origin, axes[i]) as T;
  return result.translate(input.position) as T;
}
function section(input: Section) {
  if (input.type === "Equation") {
    const { wire, report } = buildWire(input.formula);
    if (!wire.isClosed || report.area === undefined)
      throw Error("Choose a closed planar equation.");
    return makeFace(wire);
  }
  const { wires, loops, report } = profile(input);
  try {
    if (report.open || report.area === undefined || !loops.length)
      throw Error(
        "Use one closed outer profile with optional non-overlapping holes. Mark guide lines as construction.",
      );
    const [outer, ...holes] = loops.sort((a, b) => b.area - a.area);
    const inner = holes.map((h) => {
      const w = h.sign === outer.sign ? h.w.flipOrientation() : h.w.clone();
      return w instanceof Wire ? w : new Wire(w);
    });
    try {
      const face = makeFace(outer.w, inner);
      if (!validTopology(face)) throw Error("Invalid profile face.");
      return face;
    } finally {
      inner.forEach((w) => w.delete());
    }
  } finally {
    wires.forEach((w) => w.delete());
  }
}
function oneWire(input: Section, closed: boolean) {
  const wires =
    input.type === "Equation"
      ? [buildWire(input.formula).wire]
      : profile(input).wires;
  if (wires.length !== 1 || (closed && !wires[0].isClosed)) {
    wires.forEach((w) => w.delete());
    throw Error(
      "Choose a single " +
        (closed ? "closed section" : "continuous path") +
        ".",
    );
  }
  return transform(wires[0], input);
}
function tool(input: Section, k: Operation, d: Dimensions) {
  const face = section(input);
  // Equation coordinates already include their selected sketch plane.
  const plane = input.type === "Equation" ? input.formula.plane : "XY";
  const local = ([x, y, z]: Vector): Vector =>
    plane === "XZ" ? [x, -z, y] : plane === "YZ" ? [z, x, y] : [x, y, z];
  try {
    if (k === "Revolve" || k === "Groove") {
      const u = Math.cos(d.Axis * rad),
        v = Math.sin(d.Axis * rad);
      const axis = local([u, v, 0]),
        center = local([-v * d.Offset, u * d.Offset, 0]);
      const result = revolution(face, center, axis, d.Angle);
      check(result);
      return place(result, input.position, input.rotation);
    }
    const result = basicFaceExtrusion(face, new V(local([0, 0, d.Depth])));
    check(result);
    return place(result, input.position, input.rotation);
  } finally {
    face.delete();
  }
}
function combine(
  a: Shape3D,
  b: Shape3D,
  action: "join" | "cut" | "common" | "pad",
) {
  const before = check(a);
  check(b);
  const result =
    action === "join" || action === "pad"
      ? a.fuse(b)
      : action === "cut"
        ? a.cut(b)
        : a.intersect(b);
  const after = check(result),
    eps = Math.max(1e-9, before * 1e-10);
  if (action === "cut" && before - after <= eps)
    throw Error(
      "The cutter removes no material. Check its position, direction and depth.",
    );
  if (action === "pad" && (after - before <= eps || count(result) > count(a)))
    throw Error("The additive feature must touch the source and add material.");
  if (action === "join" && count(result) >= count(a) + count(b))
    throw Error("The solids are disconnected. Use Combine for a group.");
  return result;
}
function split(a: Shape3D, d: Dimensions) {
  const [min, max] = a.boundingBox.bounds,
    i = d.Axis;
  if (d.Offset <= min[i] || d.Offset >= max[i])
    throw Error("Position the splitting plane inside the solid.");
  const oc = getOC(),
    splitter = new oc.BRepAlgoAPI_Splitter(),
    left = new oc.NCollection_List_TopoDS_Shape(),
    tools = new oc.NCollection_List_TopoDS_Shape();
  const span = 2 * Math.max(1, ...min.map(Math.abs), ...max.map(Math.abs));
  const plane = makePolygon(
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => {
      const pt: Vector = [0, 0, 0];
      pt[i] = d.Offset;
      pt[(i + 1) % 3] = u * span;
      pt[(i + 2) % 3] = v * span;
      return pt;
    }),
  );
  try {
    left.Append(a.wrapped);
    tools.Append(plane.wrapped);
    splitter.SetArguments(left);
    splitter.SetTools(tools);
    splitter.Build();
    if (!splitter.IsDone()) throw Error("Split did not complete.");
    const result = castAndDelete(splitter.Shape());
    if (
      !isShape3D(result) ||
      count(result) <= count(a) ||
      Math.abs(check(result) - check(a)) > check(a) * 1e-6
    )
      throw Error("Split did not produce separate solids of conserved volume.");
    return result;
  } finally {
    plane.delete();
    splitter.delete();
    tools.delete();
    left.delete();
  }
}
function taper(a: Shape3D, f: Face, d: Dimensions) {
  const oc = getOC(),
    maker = new oc.BRepOffsetAPI_DraftAngle(a.wrapped);
  const axis = axes[d.Axis],
    dir = new oc.gp_Dir(...axis),
    center = new oc.gp_Pnt(
      axis[0] * d.Offset,
      axis[1] * d.Offset,
      axis[2] * d.Offset,
    ),
    neutral = new oc.gp_Pln(center, dir);
  try {
    maker.Add(f.wrapped, dir, d.Angle * rad, neutral);
    if (!maker.AddDone())
      throw Error("Choose a side face along the pull direction.");
    maker.Build();
    if (!maker.IsDone())
      throw Error(
        "Draft failed. Reduce the angle or change the neutral plane.",
      );
    const result = castAndDelete(maker.Shape());
    if (!isShape3D(result)) throw Error("Draft failed to make a solid.");
    return result;
  } finally {
    maker.delete();
    neutral.delete();
    center.delete();
    dir.delete();
  }
}
function faceFeature(a: Shape3D, k: Operation, d: Dimensions) {
  const faces = a.faces,
    f = faces[d.Face - 1];
  if (!f)
    throw Error("Face " + d.Face + " is unavailable on the current body.");
  if (k === "Shell")
    return a.shell(d.Thickness, (filter) => filter.inList([f]));
  if (k === "Draft") return taper(a, f, d);
  if (f.geomType !== "PLANE") throw Error("Pick a planar face.");
  const n = f.normalAt(),
    x = Math.abs(n.x) > 0.95 ? new V([0, 1, 0]) : new V([1, 0, 0]);
  const u = x.sub(n.multiply(n.dot(x))).normalized(),
    v = n.cross(u);
  if (k === "Offset face")
    return combine(
      a,
      basicFaceExtrusion(f, n.multiply(d.Offset)),
      d.Offset > 0 ? "pad" : "cut",
    );
  const center = f.center.add(u.multiply(d.U)).add(v.multiply(d.V));
  const along = n.multiply(-1);
  if (k === "Boss")
    return combine(a, makeCylinder(d.Diameter / 2, d.Height, center, n), "pad");
  if (k === "Rib" || k === "Gusset") {
    const along = u
      .multiply(Math.cos(d.Rotation * rad))
      .add(v.multiply(Math.sin(d.Rotation * rad)));
    const side = n.cross(along),
      p = center.sub(side.multiply(d.Thickness / 2));
    const start = k === "Rib" ? p.sub(along.multiply(d.Length / 2)) : p,
      end = start.add(along.multiply(d.Length)),
      top = n.multiply(d.Height);
    const face = makePolygon(
      k === "Rib"
        ? [start, end, end.add(top), start.add(top)]
        : [start, end, start.add(top)],
    );
    return combine(
      a,
      basicFaceExtrusion(face, side.multiply(d.Thickness)),
      "pad",
    );
  }
  const hole = makeCylinder(d.Diameter / 2, d.Depth, center, along);
  if (k === "Hole") return combine(a, hole, "cut");
  const depth =
    k === "Counterbore"
      ? d.Sink
      : (d.Recess - d.Diameter) / 2 / Math.tan((d.Angle * rad) / 2);
  let recess: Shape3D;
  if (k === "Counterbore")
    recess = makeCylinder(d.Recess / 2, depth, center, along);
  else {
    const frustum = cone(d.Recess / 2, depth, d.Diameter / 2);
    const z = new V([0, 0, 1]),
      rotation = z.cross(along),
      theta = Math.acos(Math.max(-1, Math.min(1, along.z))) / rad;
    recess = (
      theta < 1e-8
        ? frustum
        : frustum.rotate(theta, origin, rotation.Length < 1e-9 ? "X" : rotation)
    ).translate(center);
  }
  const cutter = hole.fuse(recess);
  return combine(a, cutter, "cut");
}
function thread(d: Dimensions) {
  const r = d.Diameter / 2,
    p = d.Pitch,
    length = d.Length,
    z = 0.34 * p,
    root = r - 0.56 * p;
  const path = makeHelix(p, length - 2 * z, root, [0, 0, z]);
  const section = makePolygon([
    [root - 0.1 * p, 0, 0],
    [r, 0, z],
    [root - 0.1 * p, 0, z * 2],
  ]).outerWire();
  const ridge = genericSweep(section, path, { frenet: true });
  return combine(makeCylinder(root, length), ridge, "pad");
}
function pattern(a: Shape3D, k: Operation, d: Dimensions) {
  if (k === "Mirror")
    return a.mirror(axes[d.Axis], new V(axes[d.Axis]).multiply(d.Offset));
  const parts: Shape3D[] = [];
  if (k === "Grid pattern") {
    for (let i = 0; i < d.Columns; i++)
      for (let j = 0; j < d.Rows; j++)
        parts.push(a.clone().translate([i * d.StepX, j * d.StepY, 0]));
  } else
    for (let i = 0; i < d.Count; i++) {
      parts.push(
        k === "Linear pattern"
          ? a.clone().translate([i * d.StepX, i * d.StepY, i * d.StepZ])
          : a
              .clone()
              .rotate(
                (i * d.Angle) / (d.Angle === 360 ? d.Count : d.Count - 1),
                [d.CenterX, d.CenterY, 0],
                "Z",
              ),
      );
    }
  return compound(parts);
}
function operate(
  k: Operation,
  d: Dimensions,
  inputs: Item[],
  placed: Map<string, Shape3D>,
) {
  const part = (i: number) => placed.get(inputs[i].id)!.clone();
  const sketch = (i: number) => inputs[i] as Section;
  if (k === "Thread") return thread(d);
  if (k === "Extrude" || k === "Revolve") return tool(sketch(0), k, d);
  if (k === "Loft" || k === "Sweep") {
    const first = oneWire(sketch(0), true),
      second = oneWire(sketch(1), k === "Loft");
    try {
      return k === "Loft"
        ? loft([first, second], { ruled: true })
        : genericSweep(first, second, { forceProfileSpineOthogonality: true });
    } finally {
      first.delete();
      second.delete();
    }
  }
  const a = part(0);
  switch (k) {
    case "Pad":
    case "Pocket":
    case "Groove":
      return combine(a, tool(sketch(1), k, d), k === "Pad" ? "pad" : "cut");
    case "Union":
    case "Subtract":
    case "Intersect":
      return combine(
        a,
        part(1),
        k === "Union" ? "join" : k === "Subtract" ? "cut" : "common",
      );
    case "Split":
      return split(a, d);
    case "Combine":
      return compound([a, part(1)]);
    case "Fillet":
    case "Chamfer": {
      const edge = a.edges[d.Edge - 1];
      if (!edge)
        throw Error("Edge " + d.Edge + " is unavailable on the current body.");
      return k === "Fillet"
        ? a.fillet(d.Radius, (f) => f.inList([edge]))
        : a.chamfer(d.Distance, (f) => f.inList([edge]));
    }
    case "Linear pattern":
    case "Circular pattern":
    case "Grid pattern":
    case "Mirror":
      return pattern(a, k, d);
    default:
      return faceFeature(a, k, d);
  }
}
export function buildPart(part: Solid, items: Item[], world = false) {
  const list = [...sources(part, items), part];
  validateGraph(list);
  const locals = new Map<string, Shape3D>(),
    needed = new Set(
      list
        .filter((v) => v.type === "Body" && v.kind === "Instance")
        .map((v) => v.dependencies[0]),
    );
  const placed = new Map<string, Shape3D>(),
    index = new Map(list.map((i) => [i.id, i]));
  try {
    for (const it of list) {
      if (it.type !== "Body") continue;
      try {
        const raw =
          it.kind === "Instance"
            ? locals.get(it.dependencies[0])!.clone()
            : it.kind === "Imported"
              ? deserializeShape(it.imported!.brep)
              : isOperation(it.kind)
                ? operate(
                    it.kind,
                    it.dims,
                    it.dependencies.map((id) => index.get(id)!),
                    placed,
                  )
                : body(it.kind, it.dims);
        if (!isShape3D(raw)) {
          raw.delete();
          throw Error("Expected a closed imported body.");
        }
        check(raw);
        if (!count(raw)) throw Error("Result contains no solids.");
        if (it.id === part.id && !world) return raw;
        if (needed.has(it.id)) locals.set(it.id, raw.clone());
        const result = place(raw, it.position, it.rotation);
        raw.delete();
        check(result);
        if (it.id === part.id) return result;
        placed.set(it.id, result);
      } catch (e) {
        throw Error(
          it.name +
            " — " +
            (e instanceof Error
              ? e.message
              : "Open CASCADE could not construct this feature. Check references and dimensions."),
        );
      }
    }
    throw Error("Missing solid.");
  } finally {
    placed.forEach((shape) => shape.delete());
    locals.forEach((shape) => shape.delete());
  }
}
