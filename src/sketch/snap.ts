import {
  add,
  sub,
  mul,
  dir,
  arg,
  dist,
  cross,
  dot,
  edges,
  evaluate,
  create,
  sampleEdge,
  arcInfo,
  eps,
  validate,
  type Entity,
  type P,
  type Edge,
} from "./geometry.ts";
type Segment = { a: P; b: P; round?: never };
type Round = { c: P; r: number; round: true; arc?: ReturnType<typeof arcInfo> };
type Primitive = Segment | Round;
export type Target = { p: P; label: string };
const normal = ([x, y]: P): P => [-y, x];
function primitives(e: Edge): Primitive[] {
  if (e.kind === "circle" && "c" in e)
    return [{ c: e.c, r: e.rx, round: true }];
  if (e.kind === "arc") {
    const arc = arcInfo(e.p);
    return [{ c: arc.center, r: arc.r, round: true, arc }];
  }
  const ps = sampleEdge(e);
  return ps.slice(1).map((b, i) => ({ a: ps[i], b }));
}
function contains(g: Primitive, p: P) {
  if (!g.round) return dot(sub(p, g.a), sub(p, g.b)) <= eps;
  if (!g.arc) return true;
  const { start, sweep } = g.arc,
    t = Math.PI * 2;
  const angle = ((arg(sub(p, g.c)) - start) * Math.sign(sweep) + t) % t;
  return angle <= Math.abs(sweep) + 1e-8 || t - angle < 1e-8;
}
function intersect(a: Primitive, b: Primitive, extend = false): P[] {
  if (a.round && !b.round) return intersect(b, a);
  let pts: P[] = [];
  if (!a.round) {
    const v = sub(a.b, a.a);
    if (!b.round) {
      const w = sub(b.b, b.a),
        d = cross(v, w);
      if (Math.abs(d) > 1e-12)
        pts = [add(a.a, mul(v, cross(sub(b.a, a.a), w) / d))];
    } else {
      const m = add(a.a, mul(v, dot(sub(b.c, a.a), v) / dot(v, v))),
        s = b.r ** 2 - dist(b.c, m) ** 2;
      if (s >= -1e-10)
        pts = [-1, 1].map((k) =>
          add(m, mul(v, k * Math.sqrt(Math.max(0, s) / dot(v, v)))),
        );
    }
  } else if (b.round) {
    const d = dist(a.c, b.c);
    if (d < eps) return [];
    const v = mul(sub(b.c, a.c), 1 / d),
      x = (a.r * a.r - b.r * b.r + d * d) / (2 * d),
      s = a.r * a.r - x * x;
    if (s >= -1e-10)
      pts = [-1, 1].map((k) =>
        add(add(a.c, mul(v, x)), mul(normal(v), k * Math.sqrt(Math.max(0, s)))),
      );
  }
  return pts.filter((p) => (extend || contains(a, p)) && contains(b, p));
}
export function targets(items: Entity[], guides: P[][] = []) {
  const points: Target[] = [],
    shapes: Primitive[] = [];
  const put = (p: P, label: string) => points.push({ p, label });
  for (const e of items) {
    if (e.kind === "Point" || e.kind === "Text") put(e.points[0], "Point");
    if (["Slot", "Polygon"].includes(e.kind))
      e.points.forEach((p) => put(p, "Centre"));
    for (const s of edges(e)) {
      if ("c" in s) {
        put(s.c, "Centre");
        for (const t of [0, 0.25, 0.5, 0.75]) put(evaluate(s, t), "Quadrant");
      } else {
        put(s.p[0], "Endpoint");
        put(s.p.at(-1)!, "Endpoint");
        put(evaluate(s, 0.5), "Midpoint");
        if (s.kind === "arc") put(arcInfo(s.p).center, "Centre");
      }
      shapes.push(...primitives(s));
    }
  }
  for (const ps of guides)
    for (let i = 0; i < ps.length; i++) {
      put(ps[i], "Reference");
      if (i && dist(ps[i - 1], ps[i]) > eps)
        shapes.push({ a: ps[i - 1], b: ps[i] });
    }
  return { points, shapes };
}
export function snap(
  cursor: P,
  { points, shapes }: ReturnType<typeof targets>,
  tol: number,
  grid: number,
  from?: P,
): Target {
  let best: Target | undefined,
    limit = tol;
  const offer = (p: P, label: string) => {
    const d = dist(cursor, p);
    if (d < limit) {
      best = { p, label };
      limit = d;
    }
  };
  for (const q of points) offer(q.p, q.label);
  const near = shapes.filter((s) =>
    s.round
      ? Math.abs(dist(cursor, s.c) - s.r) < tol
      : cursor.every(
          (v, i) =>
            v >= Math.min(s.a[i], s.b[i]) - tol &&
            v <= Math.max(s.a[i], s.b[i]) + tol,
        ),
  );
  for (const [i, a] of near.entries()) {
    if (a.round && from && dist(a.c, from) > a.r) {
      const d = Math.acos(a.r / dist(a.c, from));
      for (const sign of [-1, 1]) {
        const p = add(a.c, mul(dir(arg(sub(from, a.c)) + sign * d), a.r));
        if (contains(a, p)) offer(p, "Tangent");
      }
    }
    for (let j = 0; j < i && i < 256; j++)
      for (const p of intersect(a, near[j])) offer(p, "Intersection");
  }
  if (best) return best;
  const origin = from ?? [0, 0],
    p: P = [...cursor];
  let label = "";
  for (const i of [0, 1]) {
    if (Math.abs(cursor[i] - origin[i]) < tol) {
      p[i] = origin[i];
      label = i ? "Horizontal" : "Vertical";
    } else if (Math.abs(cursor[i]) < tol) {
      p[i] = 0;
      label = i ? "X axis" : "Y axis";
    } else if (
      grid > 0 &&
      Math.abs(cursor[i] - Math.round(cursor[i] / grid) * grid) < tol
    ) {
      p[i] = Math.round(cursor[i] / grid) * grid;
      label ||= "Grid";
    }
  }
  return { p, label };
}
// Pick the portion to trim, or the endpoint to extend. Split projects onto the line.
export function cut(
  line: Entity,
  items: Entity[],
  where: P,
  op: "Trim" | "Extend" | "Split",
) {
  if (line.kind !== "Line") throw Error("Choose a straight line.");
  const [a, b] = line.points,
    v = sub(b, a),
    param = (p: P) => dot(sub(p, a), v) / dot(v, v),
    at = (t: number) => add(a, mul(v, t)),
    u = param(where);
  const ts = items
    .filter((e) => e !== line)
    .flatMap((e) => edges(e).flatMap(primitives))
    .flatMap((s) => intersect({ a, b }, s, true))
    .map(param)
    .sort((x, y) => x - y);
  const section = (x: number, y: number) =>
    validate(create("Line", [at(x), at(y)], line.construction));
  if (op === "Split") {
    if (u <= 0 || u >= 1) throw Error("Pick inside the line.");
    return [section(0, u), section(u, 1)];
  }
  if (op === "Extend") {
    const t =
      u < 0.5 ? ts.findLast((t) => t < -eps) : ts.find((t) => t > 1 + eps);
    if (t === undefined) throw Error("No boundary beyond this endpoint.");
    return [u < 0.5 ? section(t, 1) : section(0, t)];
  }
  const inside = ts.filter((t) => t > eps && t < 1 - eps);
  if (!inside.length) throw Error("No crossing to trim against.");
  const lo = inside.findLast((t) => t < u),
    hi = inside.find((t) => t >= u);
  return [...(lo ? [section(0, lo)] : []), ...(hi ? [section(hi, 1)] : [])];
}
