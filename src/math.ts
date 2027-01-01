import { parse, coordinate } from "./expression.ts";
import type { Vector } from "./dimensions.ts";
import { contours, surface } from "./grid.ts";
export const kinds = [
  "Cartesian",
  "Implicit",
  "Parametric 2D",
  "Parametric 3D",
  "Polar",
  "Surface",
  "Parametric surface",
] as const;
export type Mode = (typeof kinds)[number];
export const scales = { mm: 1, cm: 10, m: 1000, in: 25.4 };
export type Formula = {
  symbols?: Record<string, number>;
  kind?: Mode;
  expression: string;
  second?: string;
  third?: string;
  min: number;
  max: number;
  samples: number;
  low?: number;
  high?: number;
  unit?: keyof typeof scales;
  tolerance?: number;
  width?: number;
  plane?: "XY" | "XZ" | "YZ";
};
export const isSurface = (f: Formula) =>
  f.kind === "Surface" || f.kind === "Parametric surface";
export const isSpatial = (f: Formula) =>
  isSurface(f) || f.kind === "Parametric 3D";
export const usesGrid = (f: Formula) => isSurface(f) || f.kind === "Implicit";
export const unitScale = (f: Formula) => scales[f.unit ?? "mm"];
export function defaultsFor(kind: Mode): Formula {
  const t = { min: 0, max: 2 * Math.PI, samples: 161 };
  const square = { min: -6, max: 6, low: -6, high: 6, samples: 65 };
  const circle = { expression: "10*cos(t)", second: "10*sin(t)" };
  switch (kind) {
    case "Cartesian":
      return { expression: "y = x^2", min: -5, max: 5, samples: 201 };
    case "Parametric 2D":
      return { kind, ...t, ...circle };
    case "Parametric 3D":
      return {
        kind,
        ...t,
        ...circle,
        third: "t",
        max: 6 * Math.PI,
        samples: 401,
      };
    case "Polar":
      return { kind, ...t, expression: "3 + 2*cos(theta)" };
    case "Implicit":
      return { kind, ...square, expression: "x^2 + y^2 = 25" };
    case "Surface":
      return { kind, ...square, expression: "sin(sqrt(x^2+y^2))", samples: 41 };
    case "Parametric surface":
      return {
        kind,
        ...t,
        low: 0,
        high: 2 * Math.PI,
        samples: 41,
        expression: "(8+2*cos(v))*cos(u)",
        second: "(8+2*cos(v))*sin(u)",
        third: "2*sin(v)",
      };
  }
}
export function title(f: Formula) {
  const mode = f.kind ?? "Cartesian";
  if (!mode.startsWith("Parametric")) return f.expression;
  return [f.expression, f.second, f.third]
    .filter(Boolean)
    .join(" , ")
    .slice(0, 150);
}
export function validate(f: Formula) {
  if (!f || typeof f !== "object" || !kinds.includes(f.kind ?? "Cartesian"))
    throw Error("Unknown equation type.");
  if (
    f.symbols !== undefined &&
    (!f.symbols ||
      typeof f.symbols !== "object" ||
      Array.isArray(f.symbols) ||
      Object.keys(f.symbols).length > 128 ||
      Object.values(f.symbols).some((v) => !Number.isFinite(v)))
  )
    throw Error("Invalid equation parameters.");
  if (
    !Object.hasOwn(scales, f.unit ?? "mm") ||
    !["XY", "XZ", "YZ"].includes(f.plane ?? "XY")
  )
    throw Error("Unknown units or plane.");
  if (
    f.width !== undefined &&
    (!Number.isFinite(f.width) || f.width < 1 || f.width > 6)
  )
    throw Error("Line width must be 1–6 pixels.");
  if (
    f.tolerance !== undefined &&
    (!Number.isFinite(f.tolerance) || f.tolerance < 0.0001 || f.tolerance > 10)
  )
    throw Error("Use a tolerance of 0.0001–10 mm.");
  for (const v of [f.expression, f.second ?? "", f.third ?? ""])
    if (typeof v !== "string" || v.length > 160)
      throw Error("Use up to 160 characters per expression.");
  const range = (a: number, b: number) =>
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    a >= -100000 &&
    b <= 100000 &&
    b - a >= 1e-6;
  if (!range(f.min, f.max) || (usesGrid(f) && !range(f.low!, f.high!)))
    throw Error("Use increasing bounds within ±100,000.");
  const cap = usesGrid(f) ? (isSurface(f) ? 101 : 181) : 4096;
  if (!Number.isInteger(f.samples) || f.samples < 8 || f.samples > cap)
    throw Error("Use 8–" + cap + " whole samples.");
}
export function oriented(f: Formula, x: number, y: number, z = 0): Vector {
  const k = unitScale(f);
  if (!isSpatial(f) && f.plane === "XZ") return [k * x, 0, k * y];
  if (!isSpatial(f) && f.plane === "YZ") return [0, k * x, k * y];
  return [k * x, k * y, k * z];
}
export type Probe = { v: Vector; guards: number[]; valid: boolean };
export function probe(v: Vector, guards: number[]): Probe {
  return {
    v,
    guards,
    valid: v.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6),
  };
}
export const separated = (a: Probe, b: Probe) =>
  !a.valid ||
  !b.valid ||
  a.guards.length !== b.guards.length ||
  a.guards.some((v, i) => v * b.guards[i] <= 0);
export function evaluator(f: Formula) {
  validate(f);
  const kind = f.kind ?? "Cartesian";
  if (kind === "Cartesian") {
    const fn = parse(
      f.expression.replace(/^\s*y\s*=/i, ""),
      "x",
      undefined,
      f.symbols,
    );
    return (x: number) => {
      const g: number[] = [];
      return probe(oriented(f, x, fn(x, g)), g);
    };
  }
  if (kind === "Polar") {
    const fn = parse(
      f.expression.replace(/^\s*r(?:\(theta\))?\s*=/i, ""),
      "theta",
      undefined,
      f.symbols,
    );
    return (t: number) => {
      const g: number[] = [],
        r = fn(t, g);
      return probe(oriented(f, r * Math.cos(t), r * Math.sin(t)), g);
    };
  }
  if (usesGrid(f)) throw Error("This equation needs two variables.");
  const fx = coordinate(f.expression, "x", false, f.symbols),
    fy = coordinate(f.second!, "y", false, f.symbols),
    fz =
      kind === "Parametric 3D"
        ? coordinate(f.third!, "z", false, f.symbols)
        : () => 0;
  return (t: number) => {
    const g: number[] = [];
    return probe(oriented(f, fx(t, g), fy(t, g), fz(t, g)), g);
  };
}
export function closed(a: number[]) {
  return (
    a.length >= 12 &&
    Math.hypot(a[0] - a.at(-3)!, a[1] - a.at(-2)!, a[2] - a.at(-1)!) < 1e-7
  );
}
export function sample(f: Formula): number[][] {
  validate(f);
  if (f.kind === "Implicit") return contours(f);
  if (isSurface(f)) return surface(f);
  const at = evaluator(f);
  const segments: number[][] = [];
  let current: number[] = [],
    total = 0;
  function finish() {
    if (current.length >= 6) segments.push(current);
    current = [];
  }
  function append(pt: Probe) {
    if (!pt.valid) return;
    if (++total > 16384)
      throw Error(
        "Refinement exceeded 16,384 points. Reduce the range or increase tolerance.",
      );
    current.push(...pt.v);
  }
  function connect(x: number, a: Probe, y: number, b: Probe, depth = 0) {
    if (separated(a, b)) {
      finish();
      append(b);
      return;
    }
    const mid = (x + y) / 2,
      m = at(mid);
    if (separated(a, m) || separated(m, b)) {
      finish();
      append(b);
      return;
    }
    const deviation = m.v.map((v, i) => Math.abs(v - (a.v[i] + b.v[i]) / 2));
    const bent = deviation.some(
      (d, i) => d > 0.2 * (1 + Math.abs(a.v[i]) + Math.abs(b.v[i])),
    );
    const refine =
      f.tolerance !== undefined && Math.hypot(...deviation) > f.tolerance;
    if (depth < 9 && (refine || bent || (depth === 0 && a.guards.length > 0))) {
      const start = current.length,
        original = current;
      connect(x, a, mid, m, depth + 1);
      connect(mid, m, y, b, depth + 1);
      if (!f.tolerance && current === original && current.length === start + 6)
        current.splice(start, 3);
      return;
    }
    if (bent) finish();
    else if (refine)
      throw Error(
        "Tolerance unmet. Increase the sample count or loosen tolerance.",
      );
    append(b);
  }
  let x = f.min,
    a = at(x);
  append(a);
  for (let i = 1; i < f.samples; i++) {
    const y =
      i === f.samples - 1
        ? f.max
        : f.min + ((f.max - f.min) * i) / (f.samples - 1);
    const b = at(y);
    connect(x, a, y, b);
    x = y;
    a = b;
  }
  finish();
  if (!segments.length)
    throw Error("No continuous points in range. Check the domain and samples.");
  return segments;
}
