import type { Item, Solid } from "./model.ts";
import type { Vector } from "./dimensions.ts";

export type PickInfo = {
  kind: string;
  length?: number;
  area?: number;
  radius?: number;
  direction?: Vector;
};
export type PickRecord = {
  mode: "Face" | "Edge" | "Vertex";
  number: number;
  point: Vector;
};
export type SamplePoint = PickRecord & {
  name: string;
  id: string;
  info: PickInfo;
};
export type SliceSpec = { axis: number; offset: number; reverse: boolean };
export type InspectRequest = { pick?: PickRecord; section?: SliceSpec };
export type Patch = {
  vertices: number[];
  triangles: number[];
  lines: number[];
};
export type Overlay = {
  id: string;
  section?: { cut: Patch; cap: Patch };
  overlap?: Patch;
  points?: Vector[];
};
export const axisNames = ["X", "Y", "Z"];
export const axes: Vector[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
export function difference(a: Vector, b: Vector): Vector {
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}
export function comparePoints(a: SamplePoint, b: SamplePoint) {
  const delta = difference(a.point, b.point);
  const u = a.info.direction,
    v = b.info.direction;
  let angle: number | undefined;
  if (u && v && a.mode === b.mode) {
    const cosine =
      (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) /
      (Math.hypot(...u) * Math.hypot(...v));
    if (Number.isFinite(cosine))
      angle = (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
  }
  return {
    delta,
    distance: Math.hypot(...delta),
    angle,
    approximate: a.mode !== "Vertex" || b.mode !== "Vertex",
  };
}
export function checkDensity(value: number) {
  if (!Number.isFinite(value) || value <= 0 || value > 1e7)
    throw Error("Enter a positive density up to 10,000,000 kg/m³.");
  return value;
}
// Material follows a single workpiece through machining. Mixed inputs need an explicit assignment.
export function material(part: Solid, items: Item[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  let it: Item | undefined = part;
  const seen = new Set<string>();
  while (it?.type === "Body" && !seen.has(it.id)) {
    seen.add(it.id);
    if (it.density !== undefined)
      return { from: it, density: checkDensity(it.density) };
    const sources: Item[] = it.dependencies
      .map((id) => byId.get(id)!)
      .filter((v) => v?.type === "Body");
    if (sources.length !== 1 && it.kind !== "Subtract") break;
    it = sources[0];
  }
  return undefined;
}
export function massProperties(
  volume: number,
  moments: Vector,
  density: number,
) {
  const scale = checkDensity(density) * 1e-9;
  return {
    mass: volume * scale,
    inertia: moments.map((m) => m * scale) as Vector,
  };
}
