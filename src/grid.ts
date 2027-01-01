import { parse, coordinate } from "./expression.ts";
import {
  oriented,
  probe,
  separated,
  type Probe,
  type Formula,
} from "./math.ts";
import type { Vector } from "./dimensions.ts";
function domain(f: Formula) {
  const n = f.samples;
  return {
    n,
    x: (i: number) => f.min + ((f.max - f.min) * i) / (n - 1),
    y: (j: number) => f.low! + ((f.high! - f.low!) * j) / (n - 1),
  };
}
// Marching squares. Share roots across adjacent cells and stop at branch vertices.
export function contours(f: Formula) {
  const { n, x, y } = domain(f);
  const sides = f.expression.split("=");
  if (sides.length > 2)
    throw Error("Use one equality or a function equal to zero.");
  const left = parse(sides[0], "x", "y", f.symbols),
    right = parse(sides[1] ?? "0", "x", "y", f.symbols);
  function at(u: number, v: number) {
    const guards: number[] = [];
    const z = left(u, guards, v) - right(u, guards, v);
    return { u, v, z, guards, valid: Number.isFinite(z) };
  }
  type Node = ReturnType<typeof at>;
  const nodes = Array.from({ length: n * n }, (_, i) =>
    at(x(i % n), y(Math.floor(i / n))),
  );
  const points: Vector[] = [],
    byKey = new Map<string, number>(),
    adj = new Map<number, Set<number>>();
  function root(i: number, j: number) {
    let a = nodes[i],
      b = nodes[j];
    if (
      a.z < 0 === b.z < 0 ||
      !a.valid ||
      !b.valid ||
      a.guards.some((v, k) => v * b.guards[k] <= 0)
    )
      return -1;
    const key =
      a.z === 0
        ? String(i)
        : b.z === 0
          ? String(j)
          : Math.min(i, j) + "," + Math.max(i, j);
    if (byKey.has(key)) return byKey.get(key)!;
    const scale = Math.max(Math.abs(a.z), Math.abs(b.z));
    for (let r = 0; r < 38 && a.z !== 0 && b.z !== 0; r++) {
      const m = at((a.u + b.u) / 2, (a.v + b.v) / 2);
      if (!m.valid) return -1;
      if (m.z < 0 === a.z < 0) a = m;
      else b = m;
    }
    const p = Math.abs(a.z) < Math.abs(b.z) ? a : b;
    if (Math.abs(p.z) > scale * 1e-7) return -1;
    const point = oriented(f, p.u, p.v);
    if (!point.every((v) => Math.abs(v) <= 1e6)) return -1;
    const id = points.push(point) - 1;
    if (id > 16384)
      throw Error("Too many contour crossings. Narrow the domain.");
    byKey.set(key, id);
    adj.set(id, new Set());
    return id;
  }
  function link(a: number, b: number) {
    if (a === b || a < 0 || b < 0) return;
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  }
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i,
        corners = [a, a + 1, a + n + 1, a + n];
      if (!corners.every((k) => nodes[k].valid)) continue;
      const center = at(x(i + 0.5), y(j + 0.5));
      if (
        !center.valid ||
        corners.some((k) =>
          nodes[k].guards.some((v, l) => v * center.guards[l] <= 0),
        )
      )
        continue;
      const ids = corners
        .map((k, l) => root(k, corners[(l + 1) % 4]))
        .filter((h) => h >= 0);
      if (ids.length === 2) link(ids[0], ids[1]);
      if (ids.length === 4) {
        if (center.z < 0 === nodes[a].z < 0) {
          link(ids[0], ids[1]);
          link(ids[2], ids[3]);
        } else {
          link(ids[0], ids[3]);
          link(ids[1], ids[2]);
        }
      }
    }
  const paths: number[][] = [];
  const terminals = new Set(
    [...adj.keys()].filter((i) => adj.get(i)!.size !== 2),
  );
  function trace(i: number) {
    const v = [...points[i]];
    while (adj.get(i)!.size) {
      const next = adj.get(i)!.values().next().value!;
      adj.get(i)!.delete(next);
      adj.get(next)!.delete(i);
      v.push(...points[next]);
      i = next;
      if (terminals.has(i)) break;
    }
    if (v.length >= 6) paths.push(v);
  }
  for (const i of terminals) while (adj.get(i)!.size) trace(i);
  for (const [i, edges] of adj) if (edges.size) trace(i);
  if (!paths.length)
    throw Error(
      "No contour found. Check the domain or increase the grid resolution.",
    );
  return paths;
}

export function surface(f: Formula) {
  const { n, x, y } = domain(f);
  const plain = f.kind === "Surface";
  const fx = plain ? null : coordinate(f.expression, "x", true, f.symbols),
    fy = plain ? null : coordinate(f.second!, "y", true, f.symbols);
  const fz = plain
    ? parse(f.expression.replace(/^\s*z\s*=/i, ""), "x", "y", f.symbols)
    : coordinate(f.third!, "z", true, f.symbols);
  function at(i: number, j: number) {
    const u = x(i),
      v = y(j),
      g: number[] = [];
    return probe(
      oriented(f, fx ? fx(u, g, v) : u, fy ? fy(u, g, v) : v, fz(u, g, v)),
      g,
    );
  }
  const points = Array.from({ length: n * n }, (_, k) =>
    at(k % n, Math.floor(k / n)),
  );
  const triangles: number[] = [];
  function triangle(a: Probe, b: Probe, c: Probe, mid: Probe) {
    if (separated(a, mid) || separated(b, mid) || separated(c, mid)) return;
    const [i, j, k] = a.v.map((v, n) => b.v[n] - v),
      [l, m, o] = a.v.map((v, n) => c.v[n] - v);
    if (Math.hypot(j * o - k * m, k * l - i * o, i * m - j * l) < 1e-14) return;
    triangles.push(...a.v, ...b.v, ...c.v);
  }
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i,
        a = points[k],
        b = points[k + 1],
        c = points[k + n + 1],
        d = points[k + n],
        mid = at(i + 0.5, j + 0.5);
      if (
        separated(a, mid) ||
        separated(b, mid) ||
        separated(c, mid) ||
        separated(d, mid)
      )
        continue;
      if (
        mid.v.some(
          (v, m) =>
            Math.abs(v) >
            4 * Math.max(1, ...[a, b, c, d].map((p) => Math.abs(p.v[m]))),
        )
      )
        continue;
      triangle(a, b, c, mid);
      triangle(a, c, d, mid);
    }
  if (!triangles.length)
    throw Error("The surface has no valid triangles in this domain.");
  return [triangles];
}
