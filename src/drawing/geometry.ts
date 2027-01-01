import type { XY, DrawingView, Tool, Mark } from "./sheets.ts";
import type { Brush, Pen } from "./ink.ts";
import { viewStamp } from "./sheets.ts";
export type Frame = {
  name: string;
  view: DrawingView;
  center: XY;
  origin: XY;
  scale: number;
  stamp: string;
  box: [number, number, number, number];
};
export const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
export const dist = (a: XY, b: XY) => Math.hypot(...sub(a, b));
export const mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const paper = (f: Frame, [x, y]: XY): XY => [
  f.center[0] + (x - f.origin[0]) * f.scale,
  f.center[1] - (y - f.origin[1]) * f.scale,
];
export const model = (f: Frame, [x, y]: XY): XY => [
  f.origin[0] + (x - f.center[0]) / f.scale,
  f.origin[1] - (y - f.center[1]) / f.scale,
];
export function inFrame(f: Frame, p: XY) {
  const [x, y, w, h] = f.box;
  return p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + h;
}
export function frame(
  name: string,
  view: DrawingView,
  box: Frame["box"],
  center: XY,
  scale: number,
): Frame {
  return {
    name,
    view,
    box,
    center,
    origin: mid(view.min, view.max),
    stamp: viewStamp(view),
    scale,
  };
}
function clipped(line: XY[], min: XY, max: XY) {
  const segments: XY[][] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      d = sub(b, a);
    let low = 0,
      high = 1;
    for (let k = 0; k < 2; k++) {
      if (!d[k]) {
        if (a[k] < min[k] || a[k] > max[k]) low = 2;
        continue;
      }
      const t = (min[k] - a[k]) / d[k],
        u = (max[k] - a[k]) / d[k];
      low = Math.max(low, Math.min(t, u));
      high = Math.min(high, Math.max(t, u));
    }
    if (low >= high) continue;
    const at = (t: number): XY => [a[0] + d[0] * t, a[1] + d[1] * t];
    const p = at(low),
      q = at(high),
      last = segments.at(-1);
    if (last && dist(last.at(-1)!, p) < 1e-8) last.push(q);
    else segments.push([p, q]);
  }
  return segments;
}
export function crop(
  view: DrawingView,
  cx: number | null,
  cy: number | null,
  w: number,
  h: number,
): DrawingView {
  const [x, y] = mid(view.min, view.max),
    u = cx ?? x,
    v = cy ?? y;
  const min: XY = [u - w / 2, v - h / 2],
    max: XY = [u + w / 2, v + h / 2];
  const visible: XY[][] = [],
    circles: NonNullable<DrawingView["circles"]> = [];
  view.visible.forEach((path, i) => {
    const circle = view.circles?.find((c) => c.index === i);
    for (const line of clipped(path, min, max)) {
      if (circle)
        circles.push({
          ...circle,
          index: visible.length,
          closed: circle.closed && dist(line[0], line.at(-1)!) < 1e-6,
        });
      visible.push(line);
    }
  });
  if (!visible.length)
    throw Error("No visible edges in this detail. Move or enlarge the crop.");
  return {
    min,
    max,
    visible,
    circles,
    hidden: view.hidden.flatMap((path) => clipped(path, min, max)),
  };
}
const along = ([x, y]: XY, a: number, l: number): XY => [
  x + l * Math.cos(a),
  y + l * Math.sin(a),
];
function arrow(b: Brush, start: XY, a: number, pen: Pen = "Dimension") {
  b.path(
    [along(start, a - 0.18, 2.9), start, along(start, a + 0.18, 2.9)],
    pen,
  );
}
export function linear(
  b: Brush,
  a: XY,
  c: XY,
  label: XY,
  value: string,
  kind: Tool,
) {
  const t =
    kind === "Horizontal"
      ? 0
      : kind === "Vertical"
        ? Math.PI / 2
        : Math.atan2(c[1] - a[1], c[0] - a[0]);
  const n = t + Math.PI / 2;
  const offset = (p: XY) =>
    (label[0] - p[0]) * Math.cos(n) + (label[1] - p[1]) * Math.sin(n);
  const ends = [a, c].map((p) => {
    const d = offset(p),
      sign = d >= 0 ? 1 : -1;
    if (Math.abs(d) > 1.5)
      b.path([along(p, n, sign), along(p, n, d + sign * 1.2)], "Fine");
    return along(p, n, d);
  });
  const [p, q] = ends,
    span = dist(p, q);
  const angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
  const small = span < value.length * 1.85 + 7;
  b.path(
    [along(p, angle, small ? -4 : 0), along(q, angle, small ? 5 : 0)],
    "Dimension",
  );
  arrow(b, p, angle + (small ? Math.PI : 0));
  arrow(b, q, angle + (small ? 0 : Math.PI));
  const read =
    angle > Math.PI / 2 - 0.0001
      ? angle - Math.PI
      : angle < -Math.PI / 2
        ? angle + Math.PI
        : angle;
  const at = along(
    small ? along(q, angle, value.length * 0.9 + 3) : mid(p, q),
    read - Math.PI / 2,
    1.5,
  );
  b.text(...at, value, 3.15, "middle", "Dimension", (read * 180) / Math.PI);
}
const heading = (a: XY, b: XY) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const sweep = (a: XY, v: XY, b: XY) => {
  const d = heading(v, b) - heading(v, a);
  return Math.atan2(Math.sin(d), Math.cos(d));
};
export function measure(kind: Tool, p: XY[]) {
  const [a, b, c] = p;
  const v =
    kind === "Horizontal"
      ? Math.abs(b[0] - a[0])
      : kind === "Vertical"
        ? Math.abs(b[1] - a[1])
        : kind === "Angle"
          ? (Math.abs(sweep(a, b, c)) * 180) / Math.PI
          : dist(a, b) * (kind === "Diameter" ? 2 : 1);
  if (
    !Number.isFinite(v) ||
    v < 1e-7 ||
    (kind === "Angle" && (dist(a, b) < 1e-7 || dist(b, c) < 1e-7))
  )
    throw Error("Pick distinct points for this dimension.");
  return v;
}
export function drawMark(b: Brush, m: Mark, f: Frame, precision: number) {
  const before = b.ink.length;
  const points = m.points.map((p) => paper(f, p)),
    [a, v, c] = points,
    last = points.at(-1)!;
  const kind = m.kind;
  const value = () =>
    measure(kind, m.points).toFixed(precision) +
    (kind === "Angle" ? "°" : "") +
    (m.tolerance ? " " + m.tolerance : "");
  if (["Horizontal", "Vertical", "Linear"].includes(kind))
    linear(b, a, v, c, value(), kind);
  else if (kind === "Centre line") b.path([a, v], "Center");
  else if (kind === "Angle") {
    const start = heading(v, a),
      arc = sweep(a, v, c),
      r = Math.max(4, dist(last, v));
    for (const end of [a, c])
      b.path([v, along(v, heading(v, end), r + 2)], "Fine");
    const path = Array.from({ length: 49 }, (_, i) =>
      along(v, start + (arc * i) / 48, r),
    );
    b.path(path, "Dimension");
    arrow(b, path[0], heading(path[0], path[1]));
    arrow(b, path[48], heading(path[48], path[47]));
    b.text(
      ...along(v, start + arc / 2, r + 4),
      value(),
      3.15,
      "middle",
      "Dimension",
    );
  } else {
    const radial = kind === "Radius" || kind === "Diameter",
      first = radial ? v : a;
    const sign = last[0] > first[0] ? 1 : -1;
    const elbow = along(last, 0, -sign * 3);
    b.path([first, elbow, last], "Annotation");
    arrow(b, first, heading(first, elbow), "Annotation");
    const [x, y] = last;
    if (kind === "GD&T") {
      const fields = m.text.split("|").map((s) => s.trim());
      const widths = fields.map((s) => Math.max(7, s.length * 2.15 + 3));
      let left = sign > 0 ? x : x - widths.reduce((sum, n) => sum + n, 0);
      fields.forEach((s, i) => {
        const w = widths[i];
        b.rect(left, y - 3.5, w, 7, "Annotation");
        if (i === 0 && s === "Position") {
          const u = left + w / 2;
          b.path(
            Array.from({ length: 41 }, (_, j) =>
              along([u, y], (Math.PI * j) / 20, 1.8),
            ),
            "Annotation",
          );
          b.line(u - 2.7, y, u + 2.7, y, "Annotation");
          b.line(u, y - 2.7, u, y + 2.7, "Annotation");
        } else if (i === 0 && s === "Flatness") {
          const u = left + w / 2;
          b.path(
            [
              [u - 3, y + 1.5],
              [u - 1.5, y - 1.5],
              [u + 3, y - 1.5],
              [u + 1.5, y + 1.5],
              [u - 3, y + 1.5],
            ],
            "Annotation",
          );
        } else if (i === 0 && s === "Perpendicular") {
          const u = left + w / 2;
          b.line(u - 2.5, y + 1.7, u + 2.5, y + 1.7, "Annotation");
          b.line(u, y + 1.7, u, y - 2, "Annotation");
        } else b.text(left + w / 2, y + 1.1, s, 3, "middle", "Annotation");
        left += w;
      });
    } else if (kind === "Finish") {
      b.path(
        [
          [x - 2, y - 3],
          [x, y],
          [x + 4, y - 7],
          [x + Math.max(15, m.text.length * 2 + 6), y - 7],
        ],
        "Annotation",
      );
      b.text(x + 5, y - 3, m.text, 3, "start", "Annotation");
    } else {
      const label = radial ? (kind === "Radius" ? "R" : "Ø") + value() : m.text;
      b.text(
        x + sign,
        y + 1,
        label,
        3.15,
        sign > 0 ? "start" : "end",
        "Annotation",
      );
    }
  }
  for (let i = before; i < b.ink.length; i++) b.ink[i].mark = m.id;
}
export function snap(f: Frame, at: XY, tolerance: number, circular = false) {
  let best = tolerance;
  let point: XY | undefined, center: XY | undefined;
  const q = model(f, at);
  const consider = (p: XY, c?: XY) => {
    const d = dist(q, p) * f.scale;
    if (d < best) {
      best = d;
      point = p;
      center = c;
    }
  };
  if (circular) {
    for (const circle of f.view.circles ?? []) {
      const line = f.view.visible[circle.index];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i],
          v = sub(b, a),
          u = sub(q, a);
        const t = Math.max(
          0,
          Math.min(
            1,
            (v[0] * u[0] + v[1] * u[1]) / (v[0] ** 2 + v[1] ** 2 || 1),
          ),
        );
        const p: XY = [a[0] + t * v[0], a[1] + t * v[1]];
        consider(
          along(circle.center, heading(circle.center, p), circle.radius),
          circle.center,
        );
      }
    }
  } else {
    for (const path of f.view.visible) {
      consider(path[0]);
      consider(path.at(-1)!);
      if (path.length === 2) consider(mid(path[0], path[1]));
    }
    for (const circle of f.view.circles ?? []) consider(circle.center);
  }
  return { point, center };
}
