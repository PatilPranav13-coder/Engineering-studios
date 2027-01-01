import { brush, type Brush, fmt } from "./ink.ts";
import {
  papers,
  verifySheets,
  type Sheet,
  type Views,
  type Row,
  type XY,
} from "./sheets.ts";
import {
  paper,
  frame,
  linear,
  crop,
  drawMark,
  inFrame,
  type Frame,
} from "./geometry.ts";

const scales = [
  1000, 500, 200, 100, 50, 20, 10, 5, 4, 2.5, 2, 1.5, 1, 0.5, 0.4, 0.25, 0.2,
  0.1, 0.05, 0.04, 0.025, 0.02, 0.01, 0.005, 0.002, 0.001, 0.0005, 0.0002,
  0.0001, 0.00005, 0.00001, 0.000001,
];
export const ratio = (k: number) =>
  k >= 1 ? fmt(k) + ":1" : "1:" + Number((1 / k).toFixed(5));
function hatch(b: Brush, points: XY[]) {
  const d = points.map(([x, y]) => x + y);
  for (let k = Math.ceil(Math.min(...d) / 3) * 3; k < Math.max(...d); k += 3) {
    const slice: XY[] = [];
    points.forEach(([x, y], i) => {
      const j = (i + 1) % 3;
      if (d[i] <= k === d[j] <= k) return;
      const t = (k - d[i]) / (d[j] - d[i]);
      slice.push([x + (points[j][0] - x) * t, y + (points[j][1] - y) * t]);
    });
    b.path(slice, "Hatch");
  }
}
function titleBlock(
  b: Brush,
  s: Sheet,
  w: number,
  h: number,
  scale: number,
  index: number,
  total: number,
) {
  const y = h - 39,
    x = w - 178;
  b.rect(7, 7, w - 14, h - 14);
  b.line(7, y, w - 7, y, "Frame");
  b.line(x, y, x, h - 7, "Frame");
  b.line(x, y + 13, w - 7, y + 13);
  b.line(x, y + 23, w - 7, y + 23);
  const label = (xx: number, yy: number, text: string) =>
    b.text(xx, yy, text, 2.45, "start", "Dimension");
  const fit = (
    xx: number,
    yy: number,
    text: string,
    width: number,
    size: number,
  ) =>
    b.text(
      xx,
      yy,
      text,
      Math.min(size, width / Math.max(1, text.length * 0.67)),
      "start",
    );
  label(11, y + 6, "GENERAL NOTES");
  const count = Math.floor((x - 16) / 2.18);
  let rest = s.notes;
  for (let n = 0; n < 4 && rest; n++) {
    const split =
      rest.length <= count
        ? rest.length
        : Math.max(rest.lastIndexOf(" ", count), 0) || count;
    fit(11, y + 12 + n * 5.1, rest.slice(0, split), x - 16, 3.1);
    rest = rest.slice(split).trimStart();
  }
  label(
    x + 4,
    y + 4,
    "ENGINEERING STUDIO   /   " +
      (s.template === "Four views" ? "THIRD ANGLE" : s.template.toUpperCase()),
  );
  fit(x + 4, y + 10.4, s.title || "Untitled", 162, 4.6);
  for (const [a, c, l, v] of [
    [0, 70, "DRAWING NO.", s.number],
    [70, 144, "DRAWN BY", s.author],
    [144, 171, "REV", s.rev],
  ] as const) {
    if (a) b.line(x + a, y + 13, x + a, y + 23);
    label(x + a + 4, y + 16.5, l);
    fit(x + a + 4, y + 21.5, v, c - a - 7, 3.4);
  }
  b.text(
    x + 4,
    y + 29,
    "SCALE   " + (scale ? ratio(scale) : "NTS"),
    3,
    "start",
  );
  b.text(x + 67, y + 29, "mm    /    " + s.paper, 3, "start");
  b.text(w - 11, y + 29, "SHEET   " + (index + 1) + " / " + total, 3, "end");
}
export function perPage(s: Sheet) {
  return Math.floor((papers[s.paper][1] - 87) / 8);
}
function table(b: Brush, s: Sheet, rows: Row[], w: number, h: number) {
  const n = perPage(s),
    page = rows.slice(s.page * n, (s.page + 1) * n);
  if (!page.length)
    throw Error(
      rows.length
        ? "Select an existing parts page."
        : "No visible solid parts to list.",
    );
  const x = [13, 30, w - 149, w - 95, w - 54, w - 36, w - 13],
    end = 33 + 8 * page.length;
  const masses = rows.every((r) => r.mass !== undefined);
  b.text(13, 18, "PARTS LIST", 5, "start");
  b.text(
    w - 13,
    18,
    rows.reduce((n, r) => n + r.qty, 0) +
      " COMPONENTS     /     " +
      (masses
        ? rows.reduce((n, r) => n + r.mass!, 0).toFixed(2) + " g"
        : "MASS INCOMPLETE"),
    3.6,
    "end",
    "Dimension",
  );
  b.rect(13, 25, w - 26, end - 25);
  for (const u of x.slice(1, -1)) b.line(u, 25, u, end);
  for (let i = 0; i <= page.length; i++) {
    const r = page[i - 1],
      y = 25 + i * 8;
    if (i) b.line(13, y, w - 13, y);
    const list = i
      ? [
          String(s.page * n + i),
          r.name + (r.group ? "  /  " + r.group : ""),
          r.kind,
          r.density?.toString() ?? "—",
          String(r.qty),
          r.mass?.toFixed(2) ?? "—",
        ]
      : ["NO.", "COMPONENT", "FEATURE", "kg/m³", "QTY", "TOTAL g"];
    list.forEach((v, j) =>
      b.text(
        x[j] + 2.5,
        y + 5.4,
        v,
        Math.min(3.1, (x[j + 1] - x[j] - 5) / Math.max(1, v.length * 0.65)),
        "start",
        i ? "Label" : "Dimension",
      ),
    );
  }
  b.text(
    w - 13,
    h - 44,
    "LIST PAGE   " + (s.page + 1) + " / " + Math.ceil(rows.length / n),
    3,
    "end",
  );
}
function caption(s: Sheet, f: Frame, data: Views) {
  if (f.name === "Section")
    return (
      "SECTION    " +
      "XYZ"[s.axis] +
      " = " +
      fmt(data.offset!) +
      " mm    /    " +
      data.area!.toFixed(s.precision) +
      " mm²"
    );
  if (f.name === "Detail")
    return (
      "DETAIL    /    " +
      s.detail.toUpperCase() +
      "    /    " +
      s.width +
      " × " +
      s.height +
      " mm"
    );
  if (f.name === "Auxiliary")
    return "AUXILIARY    /    AZ " + s.azimuth + "°    EL " + s.elevation + "°";
  return f.name.toUpperCase();
}
export function layout(
  s: Sheet,
  data: Views,
  rows: Row[] = [],
  index = 0,
  total = 1,
) {
  verifySheets([s]);
  const [width, height] = papers[s.paper],
    b = brush(),
    issues: string[] = [],
    frames: Frame[] = [];
  let scale = 0;
  if (s.template === "Parts list") table(b, s, rows, width, height);
  else {
    const four = s.template === "Four views";
    const names = four ? ["Top", "Isometric", "Front", "Right"] : [s.template];
    const cw = (width - 16) / (four ? 2 : 1),
      available = height - 49;
    const entries = names.map((name) => {
      const raw = data.views[name];
      if (!raw) throw Error("Missing " + name + " projection.");
      const view =
        name === "Detail" ? crop(raw, s.cx, s.cy, s.width, s.height) : raw;
      return {
        name,
        view,
        fit: (cw - 36) / (view.max[0] - view.min[0]),
        rise: view.max[1] - view.min[1],
      };
    });
    const upper = Math.max(...entries.slice(0, 2).map((e) => e.rise)),
      lower = four ? Math.max(...entries.slice(2).map((e) => e.rise)) : 0;
    const max = Math.min(
      (available - (four ? 74 : 37)) / (upper + lower),
      ...entries.map((e) => e.fit),
    );
    scale = s.scale || scales.find((k) => k <= max + 1e-10) || max;
    if (!(scale > 0) || scale > max + 1e-8)
      throw Error("Scale exceeds sheet. Choose Auto or reduce the scale.");
    entries.forEach(({ name, view }, i) => {
      const x = 8 + (i % 2) * cw,
        split = four ? (available + scale * (upper - lower)) / 2 : available,
        ch = i >= 2 ? available - split : split,
        y = i >= 2 ? 8 + split : 8;
      const f = frame(
        name,
        view,
        [x, y, cw, ch],
        [x + cw / 2 - 2, y + ch / 2 - 2],
        scale,
      );
      frames.push(f);
      const p = (q: XY) => paper(f, q);
      for (const t of view.triangles ?? []) hatch(b, t.map(p));
      if (s.hidden)
        for (const path of view.hidden) b.path(path.map(p), "Hidden");
      for (const path of view.visible) b.path(path.map(p));
      if (s.centres)
        for (const c of view.circles ?? []) {
          const r = c.radius * scale;
          if (!c.closed || r < 1.25) continue;
          const [u, v] = p(c.center),
            d = r + 1.6;
          b.line(u - d, v, u + d, v, "Center");
          b.line(u, v - d, u, v + d, "Center");
        }
      const [left, bottom] = p(view.min),
        [right, top] = p(view.max);
      if (name === "Detail")
        b.rect(left, top, right - left, bottom - top, "Center");
      const dims = (
        { Top: [0, 1], Front: [0, 2], Right: [1, 2] } as Record<
          string,
          number[]
        >
      )[name];
      if (s.overall && dims) {
        if (!four || name === "Top")
          linear(
            b,
            [left, top],
            [right, top],
            [left, top - 9],
            data.size[dims[0]].toFixed(s.precision),
            "Horizontal",
          );
        if (!four || name !== "Right")
          linear(
            b,
            [right, bottom],
            [right, top],
            [right + 9, top],
            data.size[dims[1]].toFixed(s.precision),
            "Vertical",
          );
      }
      b.text(
        x + cw / 2,
        y + ch - 4,
        caption(s, f, data),
        3.15,
        "middle",
        "Dimension",
      );
    });
  }
  for (const m of s.marks) {
    const f = frames.find((f) => f.name === m.view);
    if (!f || m.stamp !== f.stamp) {
      issues.push(
        m.kind +
          " · " +
          m.view +
          " changed. Remove and re-place this annotation.",
      );
      continue;
    }
    if (m.points.some((q) => !inFrame(f, paper(f, q)))) {
      issues.push(
        m.kind + " outside " + m.view + ". Move or remove this annotation.",
      );
      continue;
    }
    try {
      const first = b.ink.length;
      drawMark(b, m, f, s.precision);
      const overflow = b.ink.slice(first).some((stroke) => {
        if ("points" in stroke)
          return stroke.points.some((point) => !inFrame(f, point));
        const [x, y] = stroke.at,
          a = (stroke.rotate * Math.PI) / 180;
        const w = stroke.size * 0.62 * stroke.value.length;
        const left =
          stroke.anchor === "start"
            ? 0
            : stroke.anchor === "middle"
              ? -w / 2
              : -w;
        return [left, left + w].some((u) =>
          [-stroke.size, stroke.size * 0.2].some(
            (v) =>
              !inFrame(f, [
                x + Math.cos(a) * u - Math.sin(a) * v,
                y + Math.sin(a) * u + Math.cos(a) * v,
              ]),
          ),
        );
      });
      if (overflow)
        issues.push(
          m.kind +
            " extends past " +
            m.view +
            ". Move the label or shorten the text.",
        );
    } catch (e) {
      issues.push(String(e));
    }
  }
  titleBlock(b, s, width, height, scale, index, total);
  return { width, height, ink: b.ink, frames, scale, issues };
}
