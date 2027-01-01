import { bounds } from "./inspect.ts";
import { buildPart } from "./modelling.ts";
import type { Item, Solid } from "./model.ts";
import { makeCylinder, measureVolume, type Shape3D } from "replicad";
import { validTopology } from "./kernel.ts";
import { original } from "./assembly.ts";
export type Clash = { a: string; b: string; volume: number; sweep: boolean };
export function collisions(items: Item[]) {
  const bodies = items.filter(
    (i): i is Solid => i.type === "Body" && i.visible,
  );
  const shapes: Shape3D[] = [];
  try {
    const entries = bodies.map((part) => {
      const solid = buildPart(part, items, true);
      shapes.push(solid);
      const box = bounds(solid);
      const source = original(part, items);
      let sweep: Shape3D | undefined;
      if (
        source.kind === "Propeller" &&
        part.rotation.slice(0, 2).every((n) => n % 180 === 0)
      ) {
        const [x, y] = part.position,
          h = box.size[2],
          z = box.min[2];
        const cylinder = makeCylinder(source.dims.Diameter / 2, h, [x, y, z]);
        const inner = makeCylinder(7, h + 2, [x, y, z - 1]);
        sweep = cylinder.cut(inner);
        shapes.push(sweep);
        cylinder.delete();
        inner.delete();
      }
      return {
        part,
        solid,
        box,
        sweep,
        disc: sweep ? bounds(sweep) : undefined,
      };
    });
    const list: Clash[] = [];
    const test = (
      a: (typeof entries)[number],
      b: (typeof entries)[number],
      dynamic: boolean,
    ) => {
      const s = dynamic && a.sweep ? a.sweep : a.solid,
        t = dynamic && b.sweep ? b.sweep : b.solid;
      const x = dynamic && a.disc ? a.disc : a.box,
        y = dynamic && b.disc ? b.disc : b.box;
      if (
        x.min.some(
          (v, i) =>
            Math.min(x.max[i], y.max[i]) - Math.max(v, y.min[i]) <= 1e-6,
        )
      )
        return false;
      try {
        const common = s.intersect(t);
        try {
          const volume = measureVolume(common);
          if (
            !validTopology(common) ||
            !Number.isFinite(volume) ||
            volume < -1e-7
          )
            throw Error("Invalid intersection.");
          if (volume > 1e-7) {
            list.push({ a: a.part.id, b: b.part.id, volume, sweep: dynamic });
            return true;
          }
        } finally {
          common.delete();
        }
      } catch {
        throw Error(
          "Could not verify " + a.part.name + " against " + b.part.name + ".",
        );
      }
      return false;
    };
    for (const [i, a] of entries.entries())
      for (const b of entries.slice(i + 1)) {
        if (!test(a, b, false) && (a.sweep || b.sweep)) test(a, b, true);
      }
    return list;
  } finally {
    shapes.forEach((s) => s.delete());
  }
}
