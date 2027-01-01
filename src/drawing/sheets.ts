import type { DrawingView, PlaneView, XY } from "../projection.ts";
export type { XY, DrawingView, PlaneView };
export const papers = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
} as const;
export const templates = [
  "Four views",
  "Front",
  "Top",
  "Right",
  "Isometric",
  "Section",
  "Detail",
  "Auxiliary",
  "Exploded",
  "Parts list",
] as const;
export const tools = [
  "Select",
  "Linear",
  "Horizontal",
  "Vertical",
  "Angle",
  "Diameter",
  "Radius",
  "Centre line",
  "Note",
  "GD&T",
  "Finish",
] as const;
export type Tool = (typeof tools)[number];
export type Mark = {
  id: string;
  kind: Exclude<Tool, "Select">;
  view: string;
  points: XY[];
  text: string;
  tolerance: string;
  stamp: string;
};
export type Sheet = {
  id: string;
  title: string;
  number: string;
  author: string;
  rev: string;
  notes: string;
  paper: keyof typeof papers;
  template: (typeof templates)[number];
  source: string;
  scale: number;
  hidden: boolean;
  overall: boolean;
  centres: boolean;
  precision: number;
  axis: number;
  offset: number | null;
  detail: PlaneView;
  cx: number | null;
  cy: number | null;
  width: number;
  height: number;
  azimuth: number;
  elevation: number;
  spread: number;
  page: number;
  marks: Mark[];
};
export type Job = Pick<
  Sheet,
  | "source"
  | "template"
  | "axis"
  | "offset"
  | "azimuth"
  | "elevation"
  | "detail"
  | "spread"
>;
export type Row = {
  name: string;
  kind: string;
  group: string;
  qty: number;
  mass?: number;
  density?: number;
};
export type Views = {
  views: Record<string, DrawingView>;
  size: [number, number, number];
  count: number;
  area?: number;
  offset?: number;
};
export function job(s: Sheet): Job {
  const { source, template, axis, offset, azimuth, elevation, detail, spread } =
    s;
  return {
    source,
    template,
    axis: template === "Section" ? axis : 2,
    offset: template === "Section" ? offset : null,
    azimuth: template === "Auxiliary" ? azimuth : 0,
    elevation: template === "Auxiliary" ? elevation : 0,
    detail: template === "Detail" ? detail : "Top",
    spread: template === "Exploded" ? spread : 0,
  };
}
export const newSheet = (title: string, n = 1): Sheet => ({
  id: crypto.randomUUID(),
  title: title.replace(/[\u0000-\u001F]/g, " ").slice(0, 60),
  number: "ES-" + String(n).padStart(3, "0"),
  author: "",
  rev: "A",
  notes: "",
  paper: "A3",
  template: "Four views",
  source: "",
  scale: 0,
  hidden: true,
  overall: true,
  centres: true,
  precision: 2,
  axis: 2,
  offset: null,
  detail: "Top",
  cx: null,
  cy: null,
  width: 30,
  height: 30,
  azimuth: -45,
  elevation: 30,
  spread: 40,
  page: 0,
  marks: [],
});
export const required = (kind: Tool) =>
  kind === "Angle"
    ? 4
    : ["Linear", "Horizontal", "Vertical", "Diameter", "Radius"].includes(kind)
      ? 3
      : 2;
export function verifySheets(sheets?: Sheet[]) {
  if (sheets === undefined) return;
  const ids = new Set<string>();
  const id = (v: string) => {
    if (typeof v !== "string" || !/^[-a-f0-9]{36}$/.test(v) || ids.has(v))
      throw Error("Invalid or duplicate drawing identifier.");
    ids.add(v);
  };
  const text = (v: string, n = 80) =>
    typeof v === "string" && v.length <= n && !/[\u0000-\u001F]/.test(v);
  const num = (v: number, max = 1e6) =>
    Number.isFinite(v) && Math.abs(v) <= max;
  if (!Array.isArray(sheets) || sheets.length > 32)
    throw Error("Use up to 32 drawing sheets.");
  for (const s of sheets) {
    if (!s || typeof s !== "object") throw Error("Invalid drawing sheet.");
    id(s.id);
    if (
      !text(s.title, 60) ||
      !text(s.number, 22) ||
      !text(s.author, 32) ||
      !text(s.rev, 8) ||
      !text(s.notes, 180) ||
      !text(s.source, 36) ||
      typeof s.paper !== "string" ||
      !Object.hasOwn(papers, s.paper) ||
      !templates.includes(s.template) ||
      !["Front", "Top", "Right", "Isometric"].includes(s.detail) ||
      ![0, 1, 2].includes(s.axis) ||
      ![s.hidden, s.overall, s.centres].every((b) => typeof b === "boolean") ||
      ![0, 1, 2, 3, 4].includes(s.precision) ||
      !Number.isInteger(s.page) ||
      s.page < 0 ||
      s.page > 127 ||
      !num(s.scale, 1000) ||
      s.scale < 0 ||
      (s.scale > 0 && s.scale < 0.000001) ||
      !num(s.azimuth, 360) ||
      !num(s.elevation, 90) ||
      !num(s.spread, 200) ||
      s.spread < 0 ||
      ![s.cx, s.cy, s.offset].every((v) => v === null || num(v)) ||
      ![s.width, s.height].every((v) => num(v) && v >= 0.001) ||
      !Array.isArray(s.marks) ||
      s.marks.length > 256
    )
      throw Error("Invalid sheet settings, title block or annotation count.");
    for (const m of s.marks) {
      if (
        !m ||
        !tools.includes(m.kind) ||
        String(m.kind) === "Select" ||
        !text(m.text, 80) ||
        !text(m.view, 32) ||
        !text(m.tolerance, 24) ||
        !text(m.stamp) ||
        !Array.isArray(m.points) ||
        m.points.length !== required(m.kind) ||
        m.points.some(
          (p) =>
            !Array.isArray(p) || p.length !== 2 || !p.every((v) => num(v, 1e8)),
        )
      )
        throw Error("Invalid drawing annotation.");
      id(m.id);
    }
  }
}
export function viewStamp(view: DrawingView) {
  // A review tag for manually picked dimensions. The rendered data is always regenerated.
  let h = 2166136261;
  for (const line of view.visible)
    for (const p of line)
      for (const v of p) h = Math.imul(h ^ Math.round(v * 10000), 16777619);
  return view.visible.length + "-" + (h >>> 0);
}
