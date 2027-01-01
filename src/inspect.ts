import {
  getOC,
  makePolygon,
  makeBox,
  measureArea,
  measureLength,
  measureVolume,
  measureShapeVolumeProperties,
  type Shape3D,
  type Edge,
  type Face,
} from "replicad";
import { check, validTopology, type Vector } from "./kernel.ts";
import { buildPart } from "./modelling.ts";
import type { Item, Solid } from "./model.ts";
import {
  axes,
  difference,
  type Patch,
  type InspectRequest,
  type PickRecord,
  type PickInfo,
  type SliceSpec,
} from "./metrology.ts";

type Disposable = { delete(): void };
function scope<T>(run: (keep: <V extends Disposable>(value: V) => V) => T) {
  const values: Disposable[] = [];
  try {
    return run((v) => {
      values.push(v);
      return v;
    });
  } finally {
    for (const val of values.reverse()) val.delete();
  }
}
const finite = (n: number) => {
  if (!Number.isFinite(n))
    throw Error("The kernel returned a non-finite measurement.");
  return n;
};
function xyz(v: { X(): number; Y(): number; Z(): number }): Vector {
  return [finite(v.X()), finite(v.Y()), finite(v.Z())];
}
export function bounds(shape: Shape3D) {
  return scope((keep) => {
    const oc = getOC(),
      bb = keep(new oc.Bnd_Box());
    oc.BRepBndLib.AddOptimal(shape.wrapped, bb, false, false);
    if (bb.IsVoid() || bb.IsOpen())
      throw Error("Unable to obtain finite bounds.");
    const min = xyz(keep(bb.CornerMin())),
      max = xyz(keep(bb.CornerMax()));
    return { min, max, size: difference(min, max) };
  });
}
export function physical(shape: Shape3D) {
  return scope((keep) => {
    const oc = getOC(),
      volume = check(shape),
      box = bounds(shape);
    const middle = keep(
      new oc.gp_Pnt(...(box.min.map((n, i) => n + box.size[i] / 2) as Vector)),
    );
    const props = keep(new oc.GProp_GProps(middle));
    oc.BRepGProp.VolumeProperties(shape.wrapped, props, false, false, false);
    const center = keep(props.CentreOfMass());
    const moments = axes.map((v) => {
      const axis = keep(new oc.gp_Ax1(center, keep(new oc.gp_Dir(...v))));
      return finite(props.MomentOfInertia(axis));
    }) as Vector;
    const faces = shape.faces,
      edges = shape.edges;
    faces.forEach(keep);
    edges.forEach(keep);
    return {
      volume,
      area: finite(measureArea(shape)),
      box,
      center: xyz(center),
      moments,
      faces: faces.length,
      edges: edges.length,
    };
  });
}
function edgeInfo(e: Edge): PickInfo {
  return scope((keep) => {
    const oc = getOC();
    const row: PickInfo = { kind: e.geomType, length: finite(e.length) };
    if (e.geomType === "CIRCLE") {
      const curve = keep(new oc.BRepAdaptor_Curve(e.wrapped));
      row.radius = finite(keep(curve.Circle()).Radius());
    }
    if (e.geomType === "LINE") row.direction = keep(e.tangentAt()).toTuple();
    return row;
  });
}
function faceInfo(f: Face, at: Vector): PickInfo {
  return scope((keep) => {
    const oc = getOC();
    const row: PickInfo = {
      kind: f.geomType === "CYLINDRE" ? "CYLINDER" : f.geomType,
      area: finite(measureArea(f)),
    };
    if (f.geomType === "CYLINDRE" || f.geomType === "SPHERE") {
      const adaptor = keep(new oc.BRepAdaptor_Surface(f.wrapped, true));
      const surface = keep(
        f.geomType === "CYLINDRE" ? adaptor.Cylinder() : adaptor.Sphere(),
      );
      row.radius = finite(surface.Radius());
    }
    try {
      const vec = keep(
          f.normalAt(f.geomType === "PLANE" ? undefined : at),
        ).toTuple(),
        norm = Math.hypot(...vec);
      if (norm > 1e-10 && Number.isFinite(norm))
        row.direction = vec.map((n) => n / norm) as Vector;
    } catch {
      /* Normals can be undefined at singularities. */
    }
    return row;
  });
}
export function picked(shape: Shape3D, pick: PickRecord): PickInfo {
  return scope((keep) => {
    if (pick.mode === "Vertex") return { kind: "VERTEX" };
    if (pick.mode === "Face") {
      const all = shape.faces;
      all.forEach(keep);
      const f = all[pick.number - 1];
      if (f) return faceInfo(f, pick.point);
    } else {
      const all = shape.edges;
      all.forEach(keep);
      const e = all[pick.number - 1];
      if (e) return edgeInfo(e);
    }
    throw Error(
      "Pick the geometry again. The topology reference is unavailable.",
    );
  });
}
function patch(shape: Shape3D): Patch {
  const opts = { tolerance: 0.045, angularTolerance: 0.18 };
  const { vertices, triangles } = shape.mesh(opts),
    { lines } = shape.meshEdges(opts);
  return { vertices, triangles, lines };
}
export function section(shape: Shape3D, { axis, offset, reverse }: SliceSpec) {
  return scope((keep) => {
    const { min, max, size } = bounds(shape);
    if (
      ![0, 1, 2].includes(axis) ||
      !Number.isFinite(offset) ||
      offset <= min[axis] + 1e-7 ||
      offset >= max[axis] - 1e-7
    )
      throw Error("Place the section plane inside the part bounds.");
    const gap = Math.max(1, Math.hypot(...size) * 0.01);
    const lo = min.map((n) => n - gap) as Vector,
      hi = max.map((n) => n + gap) as Vector;
    const point = (x: boolean, y: boolean): Vector => {
      const p: Vector = [0, 0, 0],
        u = (axis + 1) % 3,
        v = (axis + 2) % 3;
      p[axis] = offset;
      p[u] = (x ? hi : lo)[u];
      p[v] = (y ? hi : lo)[v];
      return p;
    };
    const plane = keep(
      makePolygon([
        point(false, false),
        point(true, false),
        point(true, true),
        point(false, true),
      ]),
    );
    const cross = keep(shape.intersect(plane));
    const area = finite(measureArea(cross));
    if (area <= 1e-10)
      throw Error("No material at this plane. Adjust the offset.");
    if (!validTopology(cross))
      throw Error("Section boundary is invalid. Move the plane slightly.");
    const perimeter = finite(measureLength(cross));
    (reverse ? lo : hi)[axis] = offset;
    const block = keep(makeBox(lo, hi)),
      result = keep(shape.intersect(block));
    const volume = check(result);
    const faces = cross.faces;
    faces.forEach(keep);
    return {
      area,
      perimeter,
      regions: faces.length,
      volume,
      cut: patch(result),
      cap: patch(cross),
    };
  });
}
export function clearance(a: Shape3D, b: Shape3D, preview = true) {
  return scope((keep) => {
    const oc = getOC();
    const tool = keep(new oc.BRepExtrema_DistShapeShape(a.wrapped, b.wrapped));
    if (!tool.IsDone() || !tool.NbSolution())
      throw Error("Distance calculation failed.");
    const separation = finite(tool.Value());
    const points = [
      xyz(keep(tool.PointOnShape1(1))),
      xyz(keep(tool.PointOnShape2(1))),
    ];
    let overlap: Patch | undefined;
    let volume = 0;
    if (separation <= 1e-6 || tool.InnerSolution()) {
      const common = keep(a.intersect(b));
      volume = finite(measureVolume(common));
      if (volume < -1e-9 || !validTopology(common))
        throw Error("Cannot verify the common volume.");
      if (volume > 1e-9 && preview) overlap = patch(common);
    }
    const status =
      volume > 1e-9 ? "Interference" : separation <= 1e-6 ? "Contact" : "Clear";
    return {
      distance: status === "Interference" ? 0 : separation,
      status,
      volume: Math.max(0, volume),
      points,
      overlap,
    };
  });
}
export function inspect(
  parts: Solid[],
  items: Item[],
  request: InspectRequest,
) {
  return scope((keep) => {
    const first = keep(buildPart(parts[0], items, true));
    const properties = physical(first);
    const feature = request.pick ? picked(first, request.pick) : undefined;
    const slice = request.section ? section(first, request.section) : undefined;
    const pair = parts[1]
      ? clearance(first, keep(buildPart(parts[1], items, true)))
      : undefined;
    return { properties, feature, slice, pair };
  });
}
export type Inspection = ReturnType<typeof inspect>;
