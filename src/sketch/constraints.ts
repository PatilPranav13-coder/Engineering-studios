import {
  add,
  sub,
  mul,
  dist,
  dir,
  dot,
  cross,
  arg,
  rad,
  arcInfo,
  plate,
  fresh,
  type Entity,
  type P,
} from "./geometry.ts";

export type Role = "point" | "line" | "circle" | "size";
export type Reference = { entity: string; index: number; role: Role };
export const relations = {
  Fixed: ["point"],
  Coincident: ["point", "point"],
  Horizontal: ["line"],
  Vertical: ["line"],
  Parallel: ["line", "line"],
  Perpendicular: ["line", "line"],
  Tangent: ["line|circle", "circle"],
  Equal: ["line|circle", "match"],
  Concentric: ["circle", "circle"],
  Symmetry: ["point", "point", "line"],
  Distance: ["point", "point"],
  "X distance": ["point", "point"],
  "Y distance": ["point", "point"],
  Angle: ["line", "line"],
  Radius: ["circle|size"],
  Diameter: ["circle|size"],
  Midpoint: ["point", "line"],
} as const;
export type Relation = keyof typeof relations;
export type Rule = {
  id: string;
  kind: Relation;
  refs: Reference[];
  value?: number;
  anchor?: P;
};
export type Geometry = Pick<import("../model.ts").Sketch, "entities" | "rules">;
export type Diagnosis = { dof: number; redundant: string[] };
export const dimension = (k: Relation) =>
  [
    "Distance",
    "X distance",
    "Y distance",
    "Angle",
    "Radius",
    "Diameter",
  ].includes(k);
export const ref = (e: Entity, role: Role = "point", index = 0): Reference => ({
  entity: e.id,
  role,
  index,
});
export const key = (r: Reference) => [r.entity, r.role, r.index].join("/");
export const same = (a: Reference, b: Reference) => key(a) === key(b);
export function accepts(k: Relation, i: number, first?: Reference) {
  const role = relations[k][i];
  return role === "match" ? (first?.role ?? "line") : role;
}
export function vertices(e: Entity): P[] {
  const [o] = e.points,
    t = (e.angle ?? 0) * rad;
  if (e.kind === "Rectangle" || e.kind === "Ellipse") {
    const u = mul(dir(t), e.width!),
      v = mul(dir(t + Math.PI / 2), e.height!);
    return e.kind === "Rectangle"
      ? [o, add(o, u), add(add(o, u), v), add(o, v)]
      : [o, add(o, u), add(o, v)];
  }
  if (e.kind === "Arc") return [...e.points, arcInfo(e.points).center];
  return e.points;
}
export function segments(e: Entity): [number, number][] {
  if (e.kind === "Rectangle")
    return [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ];
  if (e.kind === "Line" || e.kind === "Slot" || e.kind === "Polyline")
    return e.points.slice(1).map((_, i) => [i, i + 1]);
  return [];
}
export function round(e: Entity): Role | undefined {
  if (e.kind === "Circle" || e.kind === "Arc") return "circle";
  if (e.kind === "Slot" || e.kind === "Polygon") return "size";
}
export function references(e: Entity) {
  const out = vertices(e).map((_, i) => ref(e, "point", i));
  segments(e).forEach((_, i) => out.push(ref(e, "line", i)));
  const role = round(e);
  if (role) out.push(ref(e, role));
  return out;
}
export const refName = (e: Entity, n: number, r: Reference) => {
  const title = e.kind + " " + (n + 1),
    i = r.index;
  if (r.role === "line")
    return (
      title +
      (e.kind === "Rectangle"
        ? " · " + ["base", "right", "top", "left"][i]
        : e.kind === "Polyline"
          ? " · edge " + (i + 1)
          : e.kind === "Slot"
            ? " · axis"
            : "")
    );
  if (r.role !== "point") return title;
  const part =
    e.kind === "Rectangle"
      ? ["origin", "base end", "opposite", "top left"][i]
      : e.kind === "Ellipse"
        ? ["centre", "X tip", "Y tip"][i]
        : e.kind === "Arc"
          ? ["start", "through", "end", "centre"][i]
          : e.kind === "Circle" || e.kind === "Polygon"
            ? "centre"
            : e.points.length === 1
              ? ""
              : e.points.length === 2
                ? i
                  ? "end"
                  : "start"
                : "point " + (i + 1);
  return title + (part ? " · " + part : "");
};
export const lookup = (es: Entity[]) => new Map(es.map((e) => [e.id, e]));
type Index = ReturnType<typeof lookup>;
export const position = (es: Index, r: Reference) =>
  vertices(es.get(r.entity)!)[r.index];
export function ends(es: Index, r: Reference): [P, P] {
  const e = es.get(r.entity)!,
    ps = vertices(e),
    [a, b] = segments(e)[r.index];
  return [ps[a], ps[b]];
}
export function circle(es: Index, r: Reference) {
  const e = es.get(r.entity)!;
  if (e.kind === "Arc") return arcInfo(e.points);
  return { center: e.points[0], r: e.radius! };
}
const vec = (es: Index, r: Reference) => {
  const [a, b] = ends(es, r);
  return sub(b, a);
};
const unit = (p: P) => mul(p, 1 / Math.hypot(...p));
const degrees = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)) / rad;
export function measured(es: Index, k: Relation, [a, b]: Reference[]): number {
  if (k === "Angle") return degrees(arg(vec(es, b)) - arg(vec(es, a)));
  if (k === "Radius" || k === "Diameter")
    return circle(es, a).r * (k === "Radius" ? 1 : 2);
  const v = sub(position(es, b), position(es, a));
  return k === "X distance"
    ? v[0]
    : k === "Y distance"
      ? v[1]
      : Math.hypot(...v);
}
export function rule(
  es: Index,
  kind: Relation,
  refs: Reference[],
  value?: number,
): Rule {
  return {
    id: fresh(),
    kind,
    refs,
    ...(dimension(kind) ? { value: value ?? measured(es, kind, refs) } : {}),
    ...(kind === "Fixed" ? { anchor: [...position(es, refs[0])] as P } : {}),
  };
}
export function checkRules(g: Geometry, ids = new Set<unknown>()) {
  if (!Array.isArray(g.rules) || g.rules.length > 256)
    throw Error("Use up to 256 constraints per sketch.");
  const es = lookup(g.entities),
    valid = new Set(g.entities.flatMap(references).map(key));
  for (const r of g.rules) {
    if (
      typeof r.id !== "string" ||
      !/^[-a-f0-9]{36}$/.test(r.id) ||
      ids.has(r.id) ||
      typeof r.kind !== "string" ||
      !Object.hasOwn(relations, r.kind) ||
      !Array.isArray(r.refs) ||
      r.refs.length !== relations[r.kind].length
    )
      throw Error("Invalid constraint record.");
    ids.add(r.id);
    for (const [i, a] of r.refs.entries())
      if (
        !a ||
        !es.has(a.entity) ||
        !Number.isInteger(a.index) ||
        !valid.has(key(a)) ||
        !accepts(r.kind, i, r.refs[0]).split("|").includes(a.role)
      )
        throw Error("Missing or incompatible constraint reference.");
    if (new Set(r.refs.map(key)).size !== r.refs.length)
      throw Error("Select different references for " + r.kind + ".");
    if (
      r.kind === "Fixed"
        ? !Array.isArray(r.anchor) ||
          r.anchor.length !== 2 ||
          !r.anchor.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6)
        : r.anchor !== undefined
    )
      throw Error("Invalid anchor.");
    if (
      dimension(r.kind)
        ? !Number.isFinite(r.value) ||
          Math.abs(r.value!) > 1e6 ||
          (["Radius", "Diameter", "Distance"].includes(r.kind) &&
            r.value! <= 1e-6)
        : r.value !== undefined
    )
      throw Error(
        "Invalid driving dimension. Lengths and radii must be positive.",
      );
  }
}
// Independent checks protect saved files and reject numerical failures, including degenerate solutions.
export function residual(es: Index, r: Rule) {
  const {
    kind,
    refs: [a, b, c],
  } = r;
  if (dimension(kind)) {
    const delta = measured(es, kind, r.refs) - r.value!;
    return kind === "Angle"
      ? Math.abs(degrees(rad * delta) * rad)
      : Math.abs(delta);
  }
  switch (kind) {
    case "Fixed":
      return dist(position(es, a), r.anchor!);
    case "Coincident":
      return dist(position(es, a), position(es, b));
    case "Horizontal":
      return Math.abs(vec(es, a)[1]);
    case "Vertical":
      return Math.abs(vec(es, a)[0]);
    case "Parallel":
      return Math.abs(cross(unit(vec(es, a)), unit(vec(es, b))));
    case "Perpendicular":
      return Math.abs(dot(unit(vec(es, a)), unit(vec(es, b))));
    case "Equal":
      return Math.abs(
        a.role === "line"
          ? Math.hypot(...vec(es, a)) - Math.hypot(...vec(es, b))
          : circle(es, a).r - circle(es, b).r,
      );
    case "Concentric":
      return dist(circle(es, a).center, circle(es, b).center);
    case "Midpoint": {
      const [p, q] = ends(es, b);
      return dist(position(es, a), mul(add(p, q), 0.5));
    }
    case "Symmetry": {
      const p = position(es, a),
        q = position(es, b),
        v = unit(vec(es, c)),
        d = sub(p, ends(es, c)[0]);
      return dist(q, add(p, mul(sub(mul(v, dot(d, v)), d), 2)));
    }
    case "Tangent": {
      const y = circle(es, b);
      if (a.role === "line")
        return Math.abs(
          Math.abs(cross(unit(vec(es, a)), sub(y.center, ends(es, a)[0]))) -
            y.r,
        );
      const x = circle(es, a),
        d = dist(x.center, y.center);
      if (d < 1e-7) return Infinity;
      return Math.min(
        Math.abs(d - x.r - y.r),
        Math.abs(d - Math.abs(x.r - y.r)),
      );
    }
    default:
      throw Error("Unknown constraint.");
  }
}
export function verifyRules(g: Geometry, ids?: Set<unknown>) {
  checkRules(g, ids);
  const es = lookup(g.entities);
  for (const [i, r] of g.rules.entries())
    if (!(residual(es, r) <= 1e-6))
      throw Error(
        "Constraint " +
          (i + 1) +
          " (" +
          r.kind +
          ") disagrees with the geometry.",
      );
}
export const freeCount = (e: Entity) =>
  e.kind === "Rectangle" || e.kind === "Ellipse"
    ? 4
    : 2 * e.points.length + Number(!!round(e) && e.kind !== "Arc");
export function cloneGeometry(g: Geometry): Geometry {
  const ids = new Map(g.entities.map((e) => [e.id, fresh()]));
  return {
    entities: g.entities.map((e) => ({ ...e, id: ids.get(e.id)! })),
    rules: g.rules.map((r) => ({
      ...r,
      id: fresh(),
      refs: r.refs.map((p) => ({ ...p, entity: ids.get(p.entity)! })),
    })),
  };
}
export function drivenPlate(): Geometry {
  const entities = plate().slice(0, 5),
    es = lookup(entities),
    [base, ...holes] = entities;
  const p = (i: number) => ref(base, "point", i);
  const rules = [
    rule(es, "Fixed", [p(0)]),
    rule(es, "Distance", [p(0), p(1)]),
    rule(es, "Distance", [p(0), p(3)]),
  ];
  holes.forEach((h, i) => {
    const corner = p([0, 3, 1, 2][i]);
    for (const kind of ["X distance", "Y distance"] as const)
      rules.push(rule(es, kind, [corner, ref(h)]));
    rules.push(
      i
        ? rule(es, "Equal", [ref(holes[0], "circle"), ref(h, "circle")])
        : rule(es, "Diameter", [ref(h, "circle")]),
    );
  });
  return { entities, rules };
}
