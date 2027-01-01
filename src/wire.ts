import {
  makeCircle,
  makeLine,
  makeBezierCurve,
  assembleWire,
  makeFace,
  measureArea,
  type Wire,
  type Edge,
} from "replicad";
import { validTopology, type Vector } from "./kernel.ts";
import {
  sample,
  closed,
  evaluator,
  unitScale,
  separated,
  isSurface,
  isSpatial,
  type Formula,
} from "./math.ts";

export type WireData = {
  method: "Circle" | "Cubic Bézier" | "Polyline";
  edges: number;
  closed: boolean;
  length: number;
  area?: number;
  error?: number;
};
function distance(a: Vector, b: Vector) {
  return Math.hypot(...a.map((v, i) => v - b[i]));
}
function point(path: number[], i: number) {
  return path.slice(i, i + 3) as Vector;
}
// Only syntactically proven full, origin-centred circles use the analytic path.
function circleRadius(f: Formula, path: number[]) {
  if (!closed(path)) return;
  const a = f.expression
    .toLowerCase()
    .replace(/\s+/g, "")
    .replaceAll("²", "^2")
    .replace(/^x\(t\)=/, "");
  const b = f.second
    ?.toLowerCase()
    .replace(/\s+/g, "")
    .replace(/^y\(t\)=/, "");
  if (f.kind === "Implicit") {
    const m = /^x\^2\+y\^2=(\d+(?:\.\d+)?)$/.exec(a);
    if (m) {
      const r = Math.sqrt(+m[1]);
      if (r <= Math.min(-f.min, f.max, -f.low!, f.high!))
        return r * unitScale(f);
    }
  }
  if (Math.abs(f.max - f.min - 2 * Math.PI) > 1e-12) return;
  if (f.kind === "Polar" && /^(\d+(?:\.\d+)?)$/.test(a))
    return +a * unitScale(f);
  const match = /^(\d+(?:\.\d+)?)\*cos\(t\)$/.exec(a);
  if (f.kind === "Parametric 2D" && match && b === match[1] + "*sin(t)")
    return +match[1] * unitScale(f);
}

function fitted(f: Formula) {
  const at = evaluator(f),
    tolerance = f.tolerance ?? 0.01;
  const edges: Edge[] = [];
  let error = 0;
  function piece(start: number, end: number, depth: number) {
    if (edges.length >= 256 || depth > 12)
      throw Error(
        "Curve fit exceeds limits. Shorten the domain or loosen tolerance.",
      );
    // Interpolate the endpoints and the two trisection points in parameter space.
    const value = (u: number) => at(start + (end - start) * u);
    const s = value(0),
      e = at(end),
      b = value(1 / 3),
      c = value(2 / 3);
    if ([b, c, e].some((pt) => separated(s, pt)))
      throw Error("The equation crosses an invalid domain.");
    const p = s.v,
      q = e.v;
    const l = p.map(
      (v, i) => (18 * b.v[i] - 9 * c.v[i] - 5 * v + 2 * q[i]) / 6,
    ) as Vector;
    const r = q.map(
      (v, i) => (18 * c.v[i] - 9 * b.v[i] - 5 * v + 2 * p[i]) / 6,
    ) as Vector;
    const candidate = makeBezierCurve([p, l, r, q]);
    let peak = 0;
    try {
      // Include two non-uniform probes to reduce aliasing of periodic inputs.
      for (let i = 1; i <= 17; i++) {
        const u =
            i === 16 ? Math.SQRT2 / 5 : i === 17 ? 1 - Math.SQRT2 / 5 : i / 16,
          source = value(u);
        if (separated(s, source))
          throw Error("A discontinuity prevents fitting this curve.");
        peak = Math.max(
          peak,
          distance(source.v, candidate.pointAt(u).toTuple()),
        );
      }
      if (Number.isFinite(peak) && peak <= tolerance && distance(p, q) > 1e-7) {
        edges.push(candidate);
        error = Math.max(error, peak);
        return;
      }
    } finally {
      if (edges.at(-1) !== candidate) candidate.delete();
    }
    const middle = (start + end) / 2;
    piece(start, middle, depth + 1);
    piece(middle, end, depth + 1);
  }
  const divisions = Math.max(4, Math.ceil((f.samples - 1) / 48));
  const t = (i: number) =>
    i === divisions ? f.max : f.min + ((f.max - f.min) * i) / divisions;
  for (let i = 0; i < divisions; i++) piece(t(i), t(i + 1), 0);
  return { edges, error };
}
export function buildWire(f: Formula): { wire: Wire; report: WireData } {
  if (isSurface(f))
    throw Error("A surface mesh cannot be converted to a wire.");
  const paths = sample(f);
  if (paths.length !== 1)
    throw Error("Choose one continuous curve with no gaps.");
  const path = paths[0],
    radius = circleRadius(f, path);
  let method: WireData["method"], edges: Edge[], error: number | undefined;
  if (radius !== undefined && radius > 1e-6) {
    method = "Circle";
    edges = [
      makeCircle(
        radius,
        [0, 0, 0],
        f.plane === "XZ"
          ? [0, -1, 0]
          : f.plane === "YZ"
            ? [1, 0, 0]
            : [0, 0, 1],
      ),
    ];
  } else if (f.kind === "Implicit") {
    method = "Polyline";
    if (path.length > 3 * 513)
      throw Error("Choose a coarser contour grid for CAD conversion.");
    edges = [];
    for (let i = 3; i < path.length; i += 3) {
      const a = point(path, i - 3),
        b = point(path, i);
      if (distance(a, b) <= 1e-7)
        throw Error("Contour contains a degenerate edge. Adjust the grid.");
      edges.push(makeLine(a, b));
    }
  } else {
    method = "Cubic Bézier";
    const at = evaluator(f);
    if (
      !at(f.min).valid ||
      !at(f.max).valid ||
      distance(at(f.min).v, point(path, 0)) > 1e-7 ||
      distance(at(f.max).v, point(path, path.length - 3)) > 1e-7
    )
      throw Error("Trim the interval to a continuous, valid domain.");
    const result = fitted(f);
    edges = result.edges;
    error = result.error;
  }
  const wire = assembleWire(edges);
  if (
    wire.edges.length !== edges.length ||
    !validTopology(wire) ||
    wire.isClosed !== closed(path) ||
    !Number.isFinite(wire.length) ||
    wire.length < 1e-6
  )
    throw Error("Open CASCADE could not validate the complete wire.");
  const report: WireData = {
    method,
    edges: edges.length,
    closed: wire.isClosed,
    length: wire.length,
  };
  if (error !== undefined) report.error = error;
  if (wire.isClosed && !isSpatial(f)) {
    const face = makeFace(wire);
    try {
      if (!validTopology(face))
        throw Error("This closed curve does not bound a valid planar face.");
      report.area = measureArea(face);
      if (!Number.isFinite(report.area) || report.area <= 1e-10)
        throw Error("Degenerate profile area.");
    } finally {
      face.delete();
    }
  }
  return { wire, report };
}
export async function exportWire(
  f: Formula,
  position: Vector,
  rotation: Vector,
) {
  const { wire } = buildWire(f);
  let placed = wire;
  for (const [i, angle] of rotation.entries())
    if (angle)
      placed = placed.rotate(angle, [0, 0, 0], (["X", "Y", "Z"] as const)[i]);
  placed = placed.translate(position);
  try {
    if (!validTopology(placed)) throw Error("Invalid wire placement.");
    return await placed.blobSTEP().text();
  } finally {
    placed.delete();
  }
}
