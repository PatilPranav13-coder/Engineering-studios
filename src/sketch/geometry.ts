export type P = [number, number];
export const counts = {
  Point: 1,
  Line: 2,
  Polyline: 0,
  Rectangle: 2,
  Circle: 2,
  Arc: 3,
  Ellipse: 2,
  Spline: 0,
  Polygon: 2,
  Slot: 2,
  Text: 1,
};
export type Tool = keyof typeof counts;
export type Entity = {
  id: string;
  kind: Tool;
  points: P[];
  construction: boolean;
  radius?: number;
  width?: number;
  height?: number;
  angle?: number;
  sides?: number;
  text?: string;
  corner?: number;
  style?: "Fillet" | "Chamfer";
};
export type Edge =
  | { kind: "line" | "bezier" | "arc"; p: P[] }
  | { kind: "ellipse" | "circle"; c: P; rx: number; ry: number; angle: number };
export const add = ([x, y]: P, [a, b]: P): P => [x + a, y + b],
  sub = ([x, y]: P, [a, b]: P): P => [x - a, y - b],
  mul = ([x, y]: P, t: number): P => [x * t, y * t],
  dot = ([x, y]: P, [a, b]: P) => x * a + y * b,
  cross = ([x, y]: P, [a, b]: P) => x * b - y * a,
  dist = (a: P, b: P) => Math.hypot(...sub(a, b)),
  dir = (t: number): P => [Math.cos(t), Math.sin(t)],
  arg = ([x, y]: P) => Math.atan2(y, x),
  turn = ([x, y]: P, t: number): P =>
    add(mul(dir(t), x), mul(dir(t + Math.PI / 2), y)),
  rad = Math.PI / 180,
  tau = 2 * Math.PI,
  eps = 1e-6;
export const fresh = () => crypto.randomUUID();
export function create(kind: Tool, points: P[], construction = false): Entity {
  const [a, b] = points;
  const e: Entity = { kind, points, construction, id: fresh() };
  if (kind === "Rectangle" || kind === "Ellipse") {
    const [width, height] = sub(b, a);
    Object.assign(e, {
      points: [
        kind === "Rectangle" ? [Math.min(a[0], b[0]), Math.min(a[1], b[1])] : a,
      ],
      width: Math.abs(width),
      height: Math.abs(height),
      angle: 0,
      ...(kind === "Rectangle" ? { corner: 0, style: "Fillet" } : {}),
    });
  } else if (kind === "Circle" || kind === "Polygon") {
    Object.assign(e, {
      points: [a],
      radius: dist(a, b),
      ...(kind === "Polygon" ? { sides: 6, angle: arg(sub(b, a)) / rad } : {}),
    });
  } else if (kind === "Slot") e.radius = 4;
  else if (kind === "Text")
    Object.assign(e, { text: "Note", height: 4, angle: 0 });
  return e;
}
export function arcInfo([a, b, c]: P[]) {
  const u = sub(b, a),
    v = sub(c, a),
    det = 2 * cross(u, v);
  if (Math.abs(det) < 1e-10)
    throw Error("Use three distinct, non-collinear points.");
  const center = add(
    a,
    mul(
      [
        u[1] * dot(v, v) - v[1] * dot(u, u),
        v[0] * dot(u, u) - u[0] * dot(v, v),
      ],
      -1 / det,
    ),
  );
  const start = arg(sub(a, center)),
    end = arg(sub(c, center)),
    sweep = det > 0 ? (end - start + tau) % tau : -((start - end + tau) % tau);
  return { center, start, sweep, r: dist(a, center) };
}
export function validate(e: Entity) {
  const n = counts[e.kind],
    p = e.points;
  if (
    !Object.hasOwn(counts, e.kind) ||
    typeof e.construction !== "boolean" ||
    !Array.isArray(p) ||
    (n
      ? p.length !==
        (["Rectangle", "Circle", "Ellipse", "Polygon"].includes(e.kind) ? 1 : n)
      : p.length < 2) ||
    p.length > 512 ||
    p.some(
      (a, i) =>
        !Array.isArray(a) ||
        a.length !== 2 ||
        a.some((v) => !Number.isFinite(v) || Math.abs(v) > 100000) ||
        (i > 0 && dist(a, p[i - 1]) < eps),
    )
  )
    throw Error("Check the coordinates and separate adjacent points.");
  for (const k of [
    "radius",
    "height",
    "width",
    "sides",
    "corner",
    "angle",
  ] as const)
    if (
      e[k] !== undefined &&
      (!Number.isFinite(e[k]) || Math.abs(e[k]!) > 100000)
    )
      throw Error("Invalid sketch dimension.");
  if (
    (["Circle", "Slot", "Polygon"].includes(e.kind) && !(e.radius! > eps)) ||
    (["Rectangle", "Ellipse"].includes(e.kind) &&
      !(e.width! > eps && e.height! > eps)) ||
    (e.kind === "Text" &&
      (!(e.height! > eps) ||
        typeof e.text !== "string" ||
        !e.text.trim() ||
        e.text.length > 120))
  )
    throw Error("Supply positive dimensions and a nonempty label.");
  if (
    e.kind === "Polygon" &&
    !(Number.isInteger(e.sides) && e.sides! >= 3 && e.sides! <= 128)
  )
    throw Error("Choose 3 to 128 sides.");
  if (
    e.kind === "Rectangle" &&
    (!(e.corner! >= 0 && e.corner! * 2 < Math.min(e.width!, e.height!)) ||
      !["Fillet", "Chamfer"].includes(e.style!))
  )
    throw Error("Use a corner smaller than half the shorter side.");
  if (e.kind === "Arc" && !(arcInfo(p).r < 1e6))
    throw Error("Arc radius is too large.");
  return e;
}
const line = (a: P, b: P): Edge => ({ kind: "line", p: [a, b] }),
  arc = (a: P, b: P, c: P): Edge => ({ kind: "arc", p: [a, b, c] });
export function edges(e: Entity): Edge[] {
  const p = e.points,
    [a, b] = p,
    r = e.radius!,
    w = e.width!,
    h = e.height!,
    t = (e.angle ?? 0) * rad,
    local = (v: P) => add(a, turn(v, t));
  const chain = (ps: P[]) => ps.slice(1).map((q, i) => line(ps[i], q));
  switch (e.kind) {
    case "Point":
    case "Text":
      return [];
    case "Line":
    case "Polyline":
      return chain(p);
    case "Arc":
      return [arc(a, b, p[2])];
    case "Circle":
      return [{ kind: "circle", c: a, rx: r, ry: r, angle: 0 }];
    case "Ellipse":
      return [{ kind: "ellipse", c: a, rx: w, ry: h, angle: t }];
    case "Polygon": {
      const ps = Array.from({ length: e.sides! }, (_, i) =>
        local(mul(dir((tau * i) / e.sides!), r)),
      );
      return chain([...ps, ps[0]]);
    }
    case "Spline":
      return p.slice(1).map((q, i) => ({
        kind: "bezier",
        p: [
          p[i],
          add(p[i], mul(sub(q, p[i - 1] ?? p[i]), 1 / 6)),
          sub(q, mul(sub(p[i + 2] ?? q, p[i]), 1 / 6)),
          q,
        ],
      }));
    case "Slot": {
      const u = mul(sub(b, a), r / dist(a, b)),
        v: P = [-u[1], u[0]];
      return [
        line(sub(a, v), sub(b, v)),
        arc(sub(b, v), add(b, u), add(b, v)),
        line(add(b, v), add(a, v)),
        arc(add(a, v), sub(a, u), sub(a, v)),
      ];
    }
    case "Rectangle": {
      const s = e.corner!;
      if (!s)
        return chain(
          (
            [
              [0, 0],
              [w, 0],
              [w, h],
              [0, h],
              [0, 0],
            ] as P[]
          ).map(local),
        );
      const k = s * (1 - Math.SQRT1_2);
      const ps = [
        [s, 0],
        [w - s, 0],
        [w - k, k],
        [w, s],
        [w, h - s],
        [w - k, h - k],
        [w - s, h],
        [s, h],
        [k, h - k],
        [0, h - s],
        [0, s],
        [k, k],
      ] as P[];
      const qs = ps.map(local),
        out: Edge[] = [];
      for (let i = 0; i < 12; i += 3) {
        const next = qs[(i + 3) % 12];
        out.push(
          line(qs[i], qs[i + 1]),
          e.style === "Fillet"
            ? arc(qs[i + 1], qs[i + 2], next)
            : line(qs[i + 1], next),
        );
      }
      return out;
    }
  }
}
export function evaluate(e: Edge, t: number): P {
  if ("c" in e)
    return add(
      e.c,
      turn([e.rx * Math.cos(t * tau), e.ry * Math.sin(t * tau)], e.angle),
    );
  if (e.kind === "arc") {
    const a = arcInfo(e.p);
    return add(a.center, mul(dir(a.start + t * a.sweep), a.r));
  }
  let ps = e.p;
  while (ps.length > 1)
    ps = ps.slice(1).map((v, i) => add(mul(ps[i], 1 - t), mul(v, t)));
  return ps[0];
}
export const sampleEdge = (e: Edge) => {
  const n =
    e.kind === "line"
      ? 1
      : e.kind === "bezier"
        ? 32
        : e.kind === "arc"
          ? 48
          : 128;
  return Array.from({ length: n + 1 }, (_, i) => evaluate(e, i / n));
};
export function outline(e: Entity) {
  const es = edges(e);
  return es.length
    ? es.flatMap((s, i) => sampleEdge(s).slice(i ? 1 : 0))
    : e.points;
}
export function transform(
  e: Entity,
  op: "Move" | "Rotate" | "Scale" | "Mirror" | "Copy" | "Offset",
  value: number,
  dy = 0,
  origin: P = e.points[0],
): Entity {
  const mirror = op === "Mirror",
    scale = op === "Scale" ? value : 1,
    angle = op === "Rotate" ? value : 0;
  if (scale <= 0) throw Error("Use a positive scale.");
  const shift: P = op === "Move" || op === "Copy" ? [value, dy] : [0, 0];
  const map = (p: P) => {
    const v = sub(p, origin);
    return add(
      add(origin, shift),
      mirror ? [-v[0], v[1]] : turn(mul(v, scale), angle * rad),
    );
  };
  const result = {
    ...e,
    points: e.points.map(map),
    id: op === "Copy" ? fresh() : e.id,
  };
  if (e.angle !== undefined)
    result.angle = mirror ? 180 - e.angle : e.angle + angle;
  if (mirror && e.kind === "Rectangle")
    result.points = [
      map(add(e.points[0], turn([0, e.height!], e.angle! * rad))),
    ];
  for (const k of ["width", "height", "radius", "corner"] as const)
    if (result[k] !== undefined) result[k] = result[k]! * scale;
  if (op === "Offset") {
    result.id = fresh();
    if (e.kind === "Circle" || e.kind === "Slot")
      result.radius = e.radius! + value;
    else if (e.kind === "Polygon")
      result.radius = e.radius! + value / Math.cos(Math.PI / e.sides!);
    else if (e.kind === "Rectangle") {
      result.points = [
        add(e.points[0], turn([-value, -value], e.angle! * rad)),
      ];
      result.width = e.width! + value * 2;
      result.height = e.height! + value * 2;
      if (e.corner)
        result.corner = Math.max(
          0,
          e.corner + value * (e.style === "Fillet" ? 1 : 2 - Math.SQRT2),
        );
    } else if (e.kind === "Line") {
      const v = mul(
        dir(arg(sub(e.points[1], e.points[0])) + Math.PI / 2),
        value,
      );
      result.points = e.points.map((p) => add(p, v));
    } else throw Error("Offset a line, rectangle, polygon, slot or circle.");
  }
  return validate(result);
}
export const units = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export type Unit = keyof typeof units;
export function parse(s: string, unit: Unit | "scalar") {
  const m =
    /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(mm|cm|m|in|ft)?\s*$/i.exec(
      s,
    );
  if (!m || (unit === "scalar" && m[2]))
    throw Error("Enter a number with valid units.");
  const value =
    Number(m[1]) *
    (unit === "scalar" ? 1 : units[(m[2]?.toLowerCase() ?? unit) as Unit]);
  if (!Number.isFinite(value)) throw Error("Value is out of range.");
  return value;
}
export function plate() {
  const rect = create("Rectangle", [
    [-50, -30],
    [50, 30],
  ]);
  rect.corner = 6;
  return [
    rect,
    ...[-40, 40].flatMap((x) =>
      [-20, 20].map((y) =>
        create("Circle", [
          [x, y],
          [x + 4, y],
        ]),
      ),
    ),
    create(
      "Line",
      [
        [-56, 0],
        [56, 0],
      ],
      true,
    ),
    create(
      "Line",
      [
        [0, -36],
        [0, 36],
      ],
      true,
    ),
  ];
}
