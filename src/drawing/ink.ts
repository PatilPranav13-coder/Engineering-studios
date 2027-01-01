import type { XY } from "./sheets.ts";
export const pens = {
  Visible: ["#1c3349", 0.3],
  Hidden: ["#8193a4", 0.16, "1.8 1"],
  Frame: ["#193249", 0.4],
  Fine: ["#698493", 0.19],
  Label: ["#162d43", 0.3],
  Dimension: ["#09648b", 0.21],
  Center: ["#3381a5", 0.16, "5 1 1 1"],
  Hatch: ["#638096", 0.16],
  Annotation: ["#0d5d83", 0.26],
} as const;
export type Pen = keyof typeof pens;
export type Ink = (
  | { points: XY[] }
  | {
      at: XY;
      value: string;
      size: number;
      rotate: number;
      anchor: "middle" | "start" | "end";
    }
) & { pen: Pen; mark?: string };
export function brush() {
  const ink: Ink[] = [];
  const path = (points: XY[], pen: Pen = "Visible") => {
    if (points.length > 1) ink.push({ points, pen });
  };
  const line = (
    x: number,
    y: number,
    x1: number,
    y1: number,
    pen: Pen = "Fine",
  ) =>
    path(
      [
        [x, y],
        [x1, y1],
      ],
      pen,
    );
  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    pen: Pen = "Frame",
  ) =>
    path(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
        [x, y],
      ],
      pen,
    );
  const text = (
    x: number,
    y: number,
    value: string,
    size = 3,
    anchor: "middle" | "start" | "end" = "middle",
    pen: Pen = "Label",
    rotate = 0,
  ) => {
    if (value) ink.push({ at: [x, y], value, size, anchor, rotate, pen });
  };
  return { ink, path, line, rect, text };
}
export type Brush = ReturnType<typeof brush>;
export type Drawing = { width: number; height: number; ink: Ink[] };
export const fmt = (n: number) => {
  if (!Number.isFinite(n)) throw Error("Non-finite drawing coordinate.");
  return Number(n.toFixed(5));
};
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
export function svg({ width, height, ink }: Drawing, focus = "") {
  const list = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>`,
  ];
  let prev = "",
    paths: string[] = [];
  const flush = () => {
    if (paths.length) list.push(prev + paths.join("") + '"/>');
    paths = [];
    prev = "";
  };
  for (const p of ink) {
    const [tone, w, dash] = pens[p.pen],
      color = focus && focus === p.mark ? "#dc5317" : tone;
    const id = p.mark ? ' data-mark="' + escape(p.mark) + '"' : "";
    if ("points" in p) {
      const prefix = `<path${id} stroke="${color}" fill="none" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray="' + dash + '"' : ""} d="`;
      if (prev !== prefix || paths.length >= 250) flush();
      prev = prefix;
      paths.push(
        "M" + p.points.map(([x, y]) => fmt(x) + " " + fmt(y)).join("L"),
      );
    } else {
      flush();
      const x = fmt(p.at[0]),
        y = fmt(p.at[1]);
      list.push(
        `<text${id} x="${x}" y="${y}" transform="rotate(${fmt(p.rotate)} ${x} ${y})" font-size="${p.size}" text-anchor="${p.anchor}" fill="${color}">${escape(p.value)}</text>`,
      );
    }
  }
  flush();
  return [...list, "</svg>"].join("\n");
}
export function dxf({ height, width, ink }: Drawing) {
  const codes: (string | number)[] = [];
  const add = (...parts: (string | number)[]) => {
    codes.push(...parts);
  };
  const coord = ([x, y]: XY) => [fmt(x), fmt(height - y)];
  add(
    0,
    "SECTION",
    2,
    "HEADER",
    9,
    "$ACADVER",
    1,
    "AC1015",
    9,
    "$INSUNITS",
    70,
    4,
    9,
    "$MEASUREMENT",
    70,
    1,
    9,
    "$EXTMIN",
    10,
    0,
    20,
    0,
    30,
    0,
    9,
    "$EXTMAX",
    10,
    width,
    20,
    height,
    30,
    0,
    0,
    "ENDSEC",
  );
  let record = 32;
  const table = (name: string, id: string, n: number) =>
    add(0, "TABLE", 2, name, 5, id, 330, "0", 100, "AcDbSymbolTable", 70, n);
  add(0, "SECTION", 2, "TABLES");
  table("LTYPE", "10", 3);
  const types = { CONTINUOUS: [], HIDDEN: [1.8, -1], CENTER: [5, -1, 1, -1] };
  for (const [name, pattern] of Object.entries(types)) {
    add(
      0,
      "LTYPE",
      5,
      (record++).toString(16).toUpperCase(),
      330,
      "10",
      100,
      "AcDbSymbolTableRecord",
      100,
      "AcDbLinetypeTableRecord",
      2,
      name,
      70,
      0,
      3,
      name,
      72,
      65,
      73,
      pattern.length,
      40,
      fmt(pattern.reduce((a, b) => a + Math.abs(b), 0)),
    );
    for (const n of pattern) add(49, n, 74, 0);
  }
  add(0, "ENDTAB");
  table("LAYER", "11", Object.keys(pens).length + 1);
  for (const key of ["0", ...Object.keys(pens)])
    add(
      0,
      "LAYER",
      5,
      (record++).toString(16).toUpperCase(),
      330,
      "11",
      100,
      "AcDbSymbolTableRecord",
      100,
      "AcDbLayerTableRecord",
      2,
      key,
      70,
      0,
      62,
      7,
      6,
      key === "Hidden" || key === "Center" ? key.toUpperCase() : "CONTINUOUS",
    );
  add(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  let h = 256;
  for (const p of ink) {
    const header = [
      5,
      (h++).toString(16).toUpperCase(),
      100,
      "AcDbEntity",
      8,
      p.pen,
    ];
    if ("points" in p) {
      add(
        0,
        "LWPOLYLINE",
        ...header,
        100,
        "AcDbPolyline",
        90,
        p.points.length,
        70,
        0,
      );
      for (const pt of p.points) {
        const [x, y] = coord(pt);
        add(10, x, 20, y);
      }
    } else {
      const [x, y] = coord(p.at),
        value = p.value
          .replace(/[\u0000-\u001F]/g, " ")
          .replace(
            /[\\%\u007f-\uffff]/g,
            (c) =>
              "\\U+" +
              c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0"),
          );
      add(
        0,
        "TEXT",
        ...header,
        100,
        "AcDbText",
        10,
        x,
        20,
        y,
        30,
        0,
        40,
        fmt(p.size * 0.72),
        1,
        value,
        50,
        fmt(-p.rotate),
        72,
        p.anchor === "middle" ? 1 : p.anchor === "end" ? 2 : 0,
        11,
        x,
        21,
        y,
        31,
        0,
        100,
        "AcDbText",
        73,
        0,
      );
    }
  }
  add(0, "ENDSEC", 0, "EOF");
  return codes.join("\r\n") + "\r\n";
}
