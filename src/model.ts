import { type Study, verifyStudies } from "./analysis/study.ts";
import { type Sheet, verifySheets } from "./drawing/sheets.ts";
import { solveJoints, resolveFrames, type Joint } from "./joints.ts";
import { validateHistory, migrateItems } from "./history.ts";
import {
  type Parameter,
  type Binding,
  verifyParameters,
} from "./parameters.ts";
import { type Dimensions, type Vector } from "./dimensions.ts";
import { type Rule, verifyRules } from "./sketch/constraints.ts";
import { initialDims, validateGraph, type BodyKind } from "./operations.ts";
import type { WireData } from "./wire.ts";
import {
  validate as validateEntity,
  type Entity,
  type P,
} from "./sketch/geometry.ts";
import { isSurface, sample, title, validate, type Formula } from "./math.ts";
export const palette = [
  "#a6b5cb",
  "#347feb",
  "#476175",
  "#61bec4",
  "#efaa4d",
  "#c588eb",
  "#df655c",
];
export function meta(name: string) {
  const time = new Date().toISOString();
  return {
    id: crypto.randomUUID() as string,
    name,
    created: time,
    modified: time,
    dependencies: [] as string[],
    status: "valid" as const,
  };
}
const common = (name: string, color: string, z = 0) => ({
  ...meta(name),
  color,
  visible: true,
  ...({} as { hiddenByFeature?: boolean }),
  position: [0, 0, z] as Vector,
  rotation: [0, 0, 0] as Vector,
});
export type Solid = ReturnType<typeof common> & {
  type: "Body";
  kind: BodyKind;
  dims: Dimensions;
  density?: number;
  component?: string;
  imported?: { format: "STEP" | "STL" | "OBJ"; brep: string };
};
export function solid(
  kind: BodyKind,
  name: string = kind,
  z = 0,
  color = palette[0],
): Solid {
  return {
    ...common(name, color, z),
    type: "Body",
    kind,
    dims: initialDims(kind),
  };
}
export function curve(formula: Formula) {
  return {
    ...common(title(formula), "#fbad46"),
    history: [] as Formula[],
    cad: null as WireData | null,
    type: "Equation" as const,
    formula,
    segments: sample(formula),
  };
}
export type Curve = ReturnType<typeof curve>;
export function revise(original: Curve, next: Curve): Curve {
  return changed(original, {
    formula: next.formula,
    segments: next.segments,
    history: [original.formula, ...original.history].slice(0, 12),
    visible: true,
    name: original.name === title(original.formula) ? next.name : original.name,
    cad: null,
  });
}
export function sketch(name = "Sketch") {
  return {
    ...common(name, "#4bc9dc"),
    type: "Sketch" as const,
    plane: "XY" as "XY" | "XZ" | "YZ" | "Face",
    boundary: [] as P[][],
    entities: [] as Entity[],
    rules: [] as Rule[],
  };
}
export type Sketch = ReturnType<typeof sketch>;
export type Item = Solid | Curve | Sketch;
export function validateSketch(
  it: Sketch,
  items: Item[],
  ids = new Set<unknown>(),
) {
  if (
    !["XY", "XZ", "YZ", "Face"].includes(it.plane) ||
    !Array.isArray(it.entities) ||
    !it.entities.length ||
    it.entities.length > 512 ||
    !Array.isArray(it.boundary) ||
    it.boundary.length > 20000 ||
    it.boundary.some(
      (ps) =>
        !Array.isArray(ps) ||
        ps.length !== 2 ||
        ps.some(
          (p) =>
            !Array.isArray(p) ||
            p.length !== 2 ||
            p.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6),
        ),
    )
  )
    throw Error("Invalid sketch plane, geometry or face boundary.");
  if (
    it.dependencies.length > 1 ||
    it.dependencies.some(
      (id) =>
        !items.some(
          (i) => i.id === id && i.type === "Equation" && !isSurface(i.formula),
        ),
    )
  )
    throw Error("Remove the linked equation from the sketch first.");
  let count = 0;
  for (const e of it.entities) {
    if (
      typeof e.id !== "string" ||
      !/^[-a-f0-9]{36}$/.test(e.id) ||
      ids.has(e.id)
    )
      throw Error("Invalid sketch identifier.");
    ids.add(e.id);
    validateEntity(e);
    count += e.points.length;
    if (count > 4096) throw Error("Limit the sketch to 4,096 control points.");
  }
  verifyRules(it, ids);
}
const controls = () => ({
  parameters: [] as Parameter[],
  bindings: [] as Binding[],
  suppressed: [] as string[],
  rollback: null as string | null,
});
export function project(name = "Untitled", items: Item[] = []) {
  return {
    ...meta(name),
    type: "Project" as const,
    version: 12,
    unit: "mm" as const,
    document: {
      ...meta("Model"),
      type: "Document" as const,
      ...controls(),
      ...({} as { joints?: Joint[]; sheets?: Sheet[]; studies?: Study[] }),
      items,
    },
  };
}
export type Project = ReturnType<typeof project>;
export function example() {
  return project("Bearing flange", [
    solid("Flange", "Mounting plate"),
    solid("Housing", "Bearing housing", 14, "#95a6be"),
    solid("Ring", "Seal ring", 14, palette[1]),
    solid("Sleeve", "Inner sleeve", 14, "#c6d2de"),
  ]);
}
export function changed<T extends ReturnType<typeof meta>>(
  entity: T,
  delta: Partial<T>,
): T {
  return { ...entity, ...delta, modified: new Date().toISOString() };
}
export function replace(p: Project, items: Item[]) {
  return changed(p, { document: changed(p.document, { items }) });
}
export function snapshot(p: Project) {
  const raw = JSON.stringify(p);
  if (new TextEncoder().encode(raw).length > 16 * 1024 * 1024)
    throw Error("Project exceeds 16 MiB.");
  return raw;
}
export function read(raw: string): Project {
  if (raw.length > 16 * 1024 * 1024) throw Error("Project too large.");
  const p: Project = JSON.parse(raw);
  const ids = new Set();
  function verify(m: ReturnType<typeof meta>, linked = false) {
    if (
      !m ||
      typeof m.name !== "string" ||
      !m.name.trim() ||
      m.name.length > 180 ||
      typeof m.id !== "string" ||
      !/^[-a-f0-9]{36}$/.test(m.id) ||
      ids.has(m.id) ||
      !Array.isArray(m.dependencies) ||
      (!linked && m.dependencies.length > 0) ||
      m.status !== "valid" ||
      ![m.created, m.modified].every(
        (t) => typeof t === "string" && Number.isFinite(Date.parse(t)),
      )
    )
      throw Error("Invalid metadata, duplicate ID or unsupported dependency.");
    ids.add(m.id);
  }
  verify(p);
  verify(p.document);
  const items = p.document.items;
  if (
    p.type !== "Project" ||
    p.document.type !== "Document" ||
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(p.version) ||
    p.unit !== "mm" ||
    !Array.isArray(items) ||
    items.length > 128
  )
    throw Error("Unsupported project version, units or entity count.");
  for (const it of items) {
    verify(it, it.type === "Sketch" || (it.type === "Body" && p.version >= 5));
    if (
      typeof it.color !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(it.color) ||
      typeof it.visible !== "boolean" ||
      ![it.position, it.rotation].every(
        (v) =>
          Array.isArray(v) &&
          v.length === 3 &&
          v.every((n) => Number.isFinite(n) && Math.abs(n) <= 100000),
      )
    )
      throw Error("Invalid appearance or transform.");
    if (it.type === "Sketch" && p.version >= 3) {
      if (p.version === 3) it.rules = [];
      validateSketch(it, items, ids);
    } else if (it.type === "Body") continue;
    else if (it.type === "Equation") {
      if (p.version === 1) {
        it.history = [];
        it.cad = null;
      }
      if (!Array.isArray(it.history) || it.history.length > 12)
        throw Error("Invalid equation history.");
      it.history.forEach(validate);
      if (it.cad !== null && (!it.cad || typeof it.cad !== "object"))
        throw Error("Invalid CAD record.");
      const expected = sample(it.formula);
      if (
        !Array.isArray(it.segments) ||
        it.segments.length !== expected.length ||
        expected.some(
          (seg, k) =>
            !Array.isArray(it.segments[k]) ||
            seg.length !== it.segments[k].length ||
            seg.some(
              (v, i) =>
                !Number.isFinite(it.segments[k][i]) ||
                Math.abs(it.segments[k][i] - v) >
                  1e-10 * Math.max(1, Math.abs(v)),
            ),
        )
      )
        throw Error("Stored curve disagrees with its definition.");
    } else throw Error("Unknown project entity.");
  }
  validateGraph(items);
  if (p.version < 6)
    Object.assign(p.document, controls(), { items: migrateItems(items) });
  validateHistory(p.document);
  verifyParameters(p.document);
  if (p.version < 8 && p.document.joints !== undefined)
    throw Error("Unsupported joint record.");
  if (
    resolveFrames(p.document.joints, p.document.parameters) !==
    p.document.joints
  )
    throw Error("Joint formulas disagree with the stored frame.");
  if (solveJoints(p.document.items, p.document.joints) !== p.document.items)
    throw Error("Saved placement disagrees with its joint.");
  if (p.version < 9 && p.document.sheets !== undefined)
    throw Error("Unsupported sheet record.");
  verifySheets(p.document.sheets);
  if (p.version < 10 && p.document.studies !== undefined)
    throw Error("Unsupported study record.");
  verifyStudies(p.document.studies);
  if (
    p.version < 11 &&
    p.document.studies?.some((s) => s.physics !== undefined)
  )
    throw Error("Unsupported study type for this project version.");
  if (
    p.version < 12 &&
    p.document.studies?.some((s) => s.physics?.mode === "flow")
  )
    throw Error("Unsupported flow study in legacy project.");
  p.version = 12;
  return p;
}
export type Tab = {
  doc: Project;
  key?: string;
  recoveryId: string;
  saved?: Project;
  past: Project[];
  future: Project[];
  ids: string[];
};
export function tab(doc: Project, key?: string): Tab {
  return {
    doc,
    key,
    recoveryId: crypto.randomUUID(),
    saved: doc,
    past: [],
    future: [],
    ids: [],
  };
}
export function commit(t: Tab, doc: Project, ids = t.ids): Tab {
  if (doc.document.items.length > 128)
    throw Error("This version supports up to 128 objects.");
  validateGraph(doc.document.items);
  validateHistory(doc.document);
  verifySheets(doc.document.sheets);
  verifyStudies(doc.document.studies);
  const joints = resolveFrames(doc.document.joints, doc.document.parameters);
  if (joints !== doc.document.joints)
    doc = changed(doc, { document: changed(doc.document, { joints }) });
  const posed = solveJoints(doc.document.items, doc.document.joints);
  if (posed !== doc.document.items) doc = replace(doc, posed);
  verifyParameters(doc.document);
  for (const it of doc.document.items)
    if (it.type === "Sketch") validateSketch(it, doc.document.items);
  return { ...t, past: [...t.past.slice(-39), t.doc], future: [], doc, ids };
}
export function travel(t: Tab, redo = false): Tab {
  const source = redo ? t.future : t.past,
    doc = source.at(-1);
  if (!doc) return t;
  return {
    ...t,
    doc,
    ids: t.ids.filter((id) => doc.document.items.some((it) => it.id === id)),
    ...(redo
      ? { future: source.slice(0, -1), past: [...t.past, t.doc] }
      : { past: source.slice(0, -1), future: [...t.future, t.doc] }),
  };
}
