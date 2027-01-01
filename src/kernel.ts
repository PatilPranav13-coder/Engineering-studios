import { hardware } from "./components.ts";
import init, { type OpenCascadeInstance } from "replicad-opencascadejs";
import {
  setOC,
  makePolygon,
  basicFaceExtrusion,
  Vector as CadVector,
  makeCircle,
  assembleWire,
  makeFace,
  revolution,
  makeBox,
  makeCylinder,
  makeSphere,
  measureVolume,
  measureShapeVolumeProperties,
  measureArea,
  type Shape3D,
  type ShapeMesh,
  type ShapeEdgeMesh,
} from "replicad";

let oc: OpenCascadeInstance;
export async function startKernel(url?: string) {
  oc = await init(url ? { locateFile: () => url } : undefined);
  setOC(oc);
}
import {
  validateSize,
  type Dimensions,
  type Kind,
  type Vector,
} from "./dimensions.ts";
export * from "./dimensions.ts";
export type Display = ShapeMesh &
  ShapeEdgeMesh & {
    area: number;
    volume: number;
    center: Vector;
    points: number[];
    edgeNumbers: number[];
    faceNumbers: number[];
  };
export function validTopology(s: import("replicad").AnyShape) {
  const analyzer = new oc.BRepCheck_Analyzer(s.wrapped, true, false, false);
  try {
    return analyzer.IsValid();
  } finally {
    analyzer.delete();
  }
}
export function check(s: Shape3D) {
  const analyzer = new oc.BRepCheck_Analyzer(s.wrapped, true, false, false);
  try {
    const volume = measureVolume(s);
    if (!analyzer.IsValid() || !Number.isFinite(volume) || volume <= 1e-10)
      throw Error("OCCT found an invalid or empty solid.");
    return volume;
  } finally {
    analyzer.delete();
  }
}
export function body(kind: Kind, p: Dimensions): Shape3D {
  validateSize(kind, p);
  if (
    [
      "Spur gear",
      "Rounded box",
      "Frame plate",
      "Motor arm",
      "Motor",
      "Propeller",
    ].includes(kind)
  )
    return hardware(kind, p);
  const {
    Width: w,
    Depth: d,
    Height: h,
    Radius: r,
    Thickness: t,
    Bore: b,
    Mount: m,
    Diameter: a,
  } = p;
  if (kind === "Box") return makeBox([-w / 2, -d / 2, 0], [w / 2, d / 2, h]);
  if (kind === "Cylinder") return makeCylinder(r, h);
  if (kind === "Sphere") return makeSphere(r);
  if (kind === "Cone") return cone(r, h);
  if (kind === "Torus")
    return revolution(
      makeFace(assembleWire([makeCircle(p.Minor, [p.Major, 0, 0], [0, 1, 0])])),
    );
  if (kind === "Prism")
    return basicFaceExtrusion(
      makePolygon(
        Array.from({ length: p.Sides }, (_, i): Vector => [
          r * Math.cos((2 * Math.PI * i) / p.Sides),
          r * Math.sin((2 * Math.PI * i) / p.Sides),
          0,
        ]),
      ),
      new CadVector([0, 0, h]),
    );
  if (kind === "Flange") {
    let s = makeBox([-w / 2, -w / 2, 0], [w / 2, w / 2, t])
      .fillet(14, (f) => f.inDirection("Z"))
      .chamfer(1.2, (f) => f.inPlane("XY", t));
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const i = x * (w / 2 - 14),
          j = y * (w / 2 - 14);
        s = s
          .cut(makeCylinder(m / 2, t + 2, [i, j, -1]))
          .cut(makeCylinder(m * 0.83, 6, [i, j, t - 5]));
      }
    return s.cut(makeCylinder(b / 2, t + 2, [0, 0, -1]));
  }
  if (kind === "Housing") {
    const radius = a / 2;
    let s = makeCylinder(radius, h).chamfer(1.5, (f) => f.inPlane("XY", h));
    const groove = makeCylinder(radius + 1, 3, [0, 0, 5]).cut(
      makeCylinder(radius - 1.6, 5, [0, 0, 4]),
    );
    s = s.cut(groove).cut(makeCylinder(b / 2, h + 2, [0, 0, -1]));
    for (let n = 0; n < 8; n++) {
      const u = (n * Math.PI) / 4,
        i = (radius - 7) * Math.cos(u),
        j = (radius - 7) * Math.sin(u);
      s = s
        .cut(makeCylinder(3, h + 2, [i, j, -1]))
        .cut(makeCylinder(4.7, 7, [i, j, h - 6]));
    }
    return s;
  }
  return makeCylinder(a / 2, h)
    .cut(makeCylinder(b / 2, h + 2, [0, 0, -1]))
    .chamfer(kind === "Ring" ? 0.45 : 0.85, (f) => f.inPlane("XY", h));
}
export function cone(radius: number, height: number, top = 0) {
  const ps: Vector[] = [
    [0, 0, 0],
    [radius, 0, 0],
  ];
  if (top) ps.push([top, 0, height]);
  ps.push([0, 0, height]);
  return revolution(makePolygon(ps));
}
export function display(s: Shape3D): Display {
  const volume = check(s),
    area = measureArea(s);
  const opts = { tolerance: 0.045, angularTolerance: 0.18 };
  const mesh = s.mesh(opts),
    edges = s.meshEdges(opts);
  const indices = (list: import("replicad").AnyShape[]) =>
    new Map(
      list.map((shape, i) => {
        const id = shape.hashCode;
        shape.delete();
        return [id, i + 1];
      }),
    );
  const faces = indices(s.faces),
    lines = indices(s.edges);
  const faceNumbers = mesh.faceGroups.map((g) => faces.get(g.faceId) ?? 0),
    edgeNumbers = edges.edgeGroups.map((g) => lines.get(g.edgeId) ?? 0);
  // Use B-rep vertices, including periodic seam endpoints, for point measurements.
  const points = new Map<string, number[]>();
  const explorer = new oc.TopExp_Explorer(
    s.wrapped,
    oc.TopAbs_ShapeEnum.TopAbs_VERTEX,
  );
  try {
    while (explorer.More()) {
      const raw = explorer.Current(),
        v = oc.TopoDS.Vertex(raw),
        p = oc.BRep_Tool.Pnt(v);
      const xyz = [p.X(), p.Y(), p.Z()];
      points.set(xyz.join(), xyz);
      p.delete();
      v.delete();
      raw.delete();
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
  const props = measureShapeVolumeProperties(s),
    center = props.centerOfMass;
  props.delete();
  return {
    ...mesh,
    center,
    ...edges,
    faceNumbers,
    edgeNumbers,
    area,
    volume,
    points: [...points.values()].flat(),
  };
}
export function place(s: Shape3D, position: Vector, rotation: Vector) {
  let result = s.clone();
  for (const [i, angle] of rotation.entries())
    if (angle)
      result = result.rotate(angle, [0, 0, 0], (["X", "Y", "Z"] as const)[i]);
  return result.translate(position);
}
