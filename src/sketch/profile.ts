import {
  makeLine,
  makeCircle,
  makeEllipse,
  makeThreePointArc,
  makeBezierCurve,
  assembleWire,
  makeFace,
  measureArea,
  makeCompound,
  Wire,
} from "replicad";
import { validTopology, type Vector } from "../kernel.ts";
import type { Sketch } from "../model.ts";
import {
  edges,
  evaluate,
  sampleEdge,
  dist,
  cross,
  dir,
  type P,
  type Edge,
} from "./geometry.ts";
export type Report = {
  closed: number;
  open: number;
  length: number;
  area?: number;
};
const xyz = ([x, y]: P): Vector => [x, y, 0];
function build(s: Edge) {
  if ("c" in s) {
    const { c, rx, ry, angle } = s;
    return rx === ry
      ? makeCircle(rx, xyz(c))
      : makeEllipse(
          Math.max(rx, ry),
          Math.min(rx, ry),
          xyz(c),
          [0, 0, 1],
          xyz(dir(angle + (rx < ry ? Math.PI / 2 : 0))),
        );
  }
  const [a, b, c] = s.p.map(xyz);
  return s.kind === "line"
    ? makeLine(a, b)
    : s.kind === "arc"
      ? makeThreePointArc(a, b, c)
      : makeBezierCurve(s.p.map(xyz));
}
const reverse = (e: Edge): Edge =>
  "p" in e ? { ...e, p: [...e.p].reverse() } : e;
function chains(s: Sketch) {
  const remaining = s.entities.filter((e) => !e.construction).flatMap(edges);
  if (!remaining.length) throw Error("Add a non-construction curve first.");
  if (remaining.length > 2048)
    throw Error("Limit the CAD profile to 2,048 edges.");
  const result: Edge[][] = [];
  while (remaining.length) {
    const path = [remaining.pop()!];
    for (let side = 0; side < 2; side++) {
      while (dist(evaluate(path[0], 0), evaluate(path.at(-1)!, 1)) > 1e-7) {
        const q = side ? evaluate(path[0], 0) : evaluate(path.at(-1)!, 1);
        const i = remaining.findIndex(
          (e) =>
            "p" in e &&
            (dist(q, e.p[0]) <= 1e-7 || dist(q, e.p.at(-1)!) <= 1e-7),
        );
        if (i < 0) break;
        const [e] = remaining.splice(i, 1);
        const next = dist(evaluate(e, side), q) < 1e-7 ? e : reverse(e);
        if (side) path.unshift(next);
        else path.push(next);
      }
    }
    result.push(path);
  }
  return result;
}
export function profile(s: Sketch) {
  const wires: Wire[] = [],
    loops: { w: Wire; area: number; sign: number }[] = [];
  const report: Report = { closed: 0, open: 0, length: 0 };
  try {
    for (const path of chains(s)) {
      const parts = path.map(build);
      const wire = assembleWire(parts);
      wires.push(wire);
      parts.forEach((p) => p.delete());
      if (
        !validTopology(wire) ||
        wire.edges.length !== path.length ||
        !Number.isFinite(wire.length) ||
        wire.length < 1e-7
      )
        throw Error("Invalid or incomplete profile wire.");
      report.length += wire.length;
      if (!wire.isClosed) {
        report.open++;
        continue;
      }
      report.closed++;
      const f = makeFace(wire);
      try {
        const area = measureArea(f);
        if (!validTopology(f) || !(area > 1e-10))
          throw Error("Check for a self-intersecting or degenerate loop.");
        const ps = path.flatMap(sampleEdge);
        const sign = Math.sign(
          ps.reduce((sum, p, i) => sum + cross(p, ps[(i + 1) % ps.length]), 0),
        );
        loops.push({ w: wire, area, sign });
      } finally {
        f.delete();
      }
    }
    if (loops.length === 1) report.area = loops[0].area;
    if (loops.length > 1) {
      const [outer, ...holes] = loops.sort((a, b) => b.area - a.area);
      const inner = holes.map((h) => {
        const wire =
          h.sign === outer.sign ? h.w.flipOrientation() : h.w.clone();
        return wire instanceof Wire ? wire : new Wire(wire);
      });
      const f = makeFace(outer.w, inner);
      try {
        const area = measureArea(f),
          expected = holes.reduce((sum, h) => sum - h.area, outer.area);
        if (
          area > 0 &&
          Math.abs(area - expected) < 1e-6 * area &&
          validTopology(f)
        )
          report.area = area;
      } finally {
        f.delete();
        inner.forEach((w) => w.delete());
      }
    }
    return { wires, report, loops };
  } catch (err) {
    wires.forEach((w) => w.delete());
    throw err;
  }
}
export async function sketchResult(s: Sketch, step: boolean) {
  const { wires, report } = profile(s);
  if (!step) {
    wires.forEach((w) => w.delete());
    return report;
  }
  let shape = makeCompound(wires);
  for (const [i, angle] of s.rotation.entries())
    if (angle)
      shape = shape.rotate(angle, [0, 0, 0], (["X", "Y", "Z"] as const)[i]);
  shape = shape.translate(s.position);
  try {
    if (!validTopology(shape)) throw Error("Invalid placed sketch.");
    return await shape.blobSTEP().text();
  } finally {
    shape.delete();
  }
}
