import type { Solid, Item } from "./model.ts";
import type { Display, Vector } from "./kernel.ts";
import { meshKey } from "./operations.ts";
import { material } from "./metrology.ts";
import { Euler, Vector3 } from "three";

export function original(s: Solid, items: Item[]) {
  const seen = new Set<string>();
  while (s.kind === "Instance") {
    const next = items.find((i) => i.id === s.dependencies[0]);
    if (next?.type !== "Body" || seen.has(next.id))
      throw Error("Invalid instance link.");
    seen.add(next.id);
    s = next;
  }
  return s;
}
export function rotors(items: Item[]) {
  const result: {
    part: Solid;
    radius: number;
    twist: number;
    level: boolean;
  }[] = [];
  for (const it of items) {
    if (it.type !== "Body" || !it.visible) continue;
    const src = original(it, items);
    if (src.kind !== "Propeller") continue;
    result.push({
      part: it,
      radius: src.dims.Diameter / 2,
      twist: src.dims.Twist,
      level: it.rotation.slice(0, 2).every((v) => v % 180 === 0),
    });
  }
  return result;
}
export function rotorSpacing(items: Item[]) {
  const list = rotors(items),
    pairs: { a: Solid; b: Solid; gap: number }[] = [];
  for (const [i, r] of list.entries())
    for (const q of list.slice(i + 1)) {
      if (!r.level || !q.level) continue;
      const [x, y] = r.part.position,
        [u, v] = q.part.position;
      pairs.push({
        a: r.part,
        b: q.part,
        gap: Math.hypot(x - u, y - v) - r.radius - q.radius,
      });
    }
  return { list, pairs: pairs.sort((a, b) => a.gap - b.gap) };
}
export function summary(items: Item[], meshes: Map<string, Display>) {
  const rows: { item: Solid; mass?: number; center?: Vector }[] = [];
  const sum = new Vector3();
  let mass = 0,
    missing = 0;
  const angle = Math.PI / 180;
  for (const it of items) {
    if (it.type !== "Body" || !it.visible) continue;
    const mesh = meshes.get(meshKey(it, items)),
      stock = material(it, items);
    if (!mesh || !stock) {
      missing++;
      rows.push({ item: it });
      continue;
    }
    const [x, y, z] = it.rotation;
    const center = new Vector3(...mesh.center)
      .applyEuler(new Euler(x * angle, y * angle, z * angle, "ZYX"))
      .add(new Vector3(...it.position));
    const grams = mesh.volume * stock.density * 1e-6;
    sum.addScaledVector(center, grams);
    mass += grams;
    rows.push({ item: it, mass: grams, center: center.toArray() });
  }
  return {
    rows,
    missing,
    mass,
    center: mass && !missing ? sum.divideScalar(mass).toArray() : undefined,
  };
}
export type ReviewOverlay = {
  expand: number;
  discs: boolean;
  centroid?: Vector;
  clashes: string[];
};
