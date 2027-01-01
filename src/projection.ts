import {
  makeProjectedEdges,
  getOC,
  ProjectionCamera,
  type Edge,
  type Shape3D,
} from "replicad";
import type { Vector } from "./dimensions.ts";
export type PlaneView = "Front" | "Top" | "Right" | "Isometric";
export type XY = [number, number];
export type Circle = {
  center: XY;
  radius: number;
  index: number;
  closed: boolean;
};
export type DrawingView = {
  circles?: Circle[];
  triangles?: XY[][];
  visible: XY[][];
  hidden: XY[][];
  min: XY;
  max: XY;
};
const planes: Record<PlaneView, [Vector, Vector]> = {
  Front: [
    [0, -1, 0],
    [1, 0, 0],
  ],
  Top: [
    [0, 0, 1],
    [1, 0, 0],
  ],
  Right: [
    [1, 0, 0],
    [0, 1, 0],
  ],
  Isometric: [
    [1, -1, 1],
    [1, 1, 0],
  ],
};
// Sample the edges after exact hidden line removal. Keep the output in model millimetres.
function trace(edge: Edge, tolerance: number): XY[] {
  const sample = (t: number): XY => {
    const p = edge.pointAt(t);
    try {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y))
        throw Error("Non-finite projection.");
      return [p.x, p.y];
    } finally {
      p.delete();
    }
  };
  const a = sample(0),
    b = sample(1);
  if (edge.geomType === "LINE") return [a, b];
  const points = [a];
  const refine = (t: number, u: number, start: XY, end: XY, level: number) => {
    const step = u - t,
      mid = sample(t + step / 2);
    const err = (v: number, p: XY) =>
      Math.hypot(
        p[0] - start[0] - v * (end[0] - start[0]),
        p[1] - start[1] - v * (end[1] - start[1]),
      );
    if (
      Math.max(
        err(0.5, mid),
        err(0.25, sample(t + 0.25 * step)),
        err(0.75, sample(t + 0.75 * step)),
      ) <= tolerance
    ) {
      points.push(end);
      return;
    }
    if (level >= 15) throw Error("Curve needs too many subdivisions.");
    refine(t, t + step / 2, start, mid, level + 1);
    refine(t + step / 2, u, mid, end, level + 1);
  };
  refine(0, 1, a, b, 0);
  return points;
}
export function projectEdges(
  shape: Shape3D,
  view: PlaneView,
  showHidden = view !== "Isometric",
  tolerance = 0.025,
  custom?: [Vector, Vector],
): DrawingView {
  if (!Number.isFinite(tolerance) || tolerance <= 0)
    throw Error("Use a positive chord tolerance.");
  const camera = new ProjectionCamera([0, 0, 0], ...(custom ?? planes[view]));
  const min: XY = [Infinity, Infinity],
    max: XY = [-Infinity, -Infinity];
  try {
    const edges = makeProjectedEdges(shape, camera, showHidden);
    try {
      const visible = edges.visible.map((edge) => trace(edge, tolerance)),
        hidden = edges.hidden.map((edge) => trace(edge, tolerance));
      if (!visible.length)
        throw Error("There are no visible edges in this view.");
      for (const path of visible)
        for (const [x, y] of path) {
          min[0] = Math.min(x, min[0]);
          min[1] = Math.min(y, min[1]);
          max[0] = Math.max(x, max[0]);
          max[1] = Math.max(y, max[1]);
        }
      const circles: Circle[] = [];
      const oc = getOC();
      edges.visible.forEach((edge, index) => {
        if (edge.geomType !== "CIRCLE") return;
        const curve = new oc.BRepAdaptor_Curve(edge.wrapped);
        try {
          const circle = curve.Circle(),
            point = circle.Location();
          try {
            circles.push({
              index,
              center: [point.X(), point.Y()],
              radius: circle.Radius(),
              closed: edge.isClosed,
            });
          } finally {
            point.delete();
            circle.delete();
          }
        } finally {
          curve.delete();
        }
      });
      return { visible, hidden, min, max, circles };
    } finally {
      edges.visible.forEach((e) => e.delete());
      edges.hidden.forEach((e) => e.delete());
    }
  } finally {
    camera.delete();
  }
}
