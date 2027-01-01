import { makeCompound, type Shape3D } from "replicad";
import { bounds, section } from "../inspect.ts";
import { buildPart } from "../modelling.ts";
import { projectEdges } from "../projection.ts";
import type { Job, DrawingView, PlaneView, Views, XY } from "./sheets.ts";
import type { Item, Solid } from "../model.ts";
import type { Vector } from "../dimensions.ts";
function cutView(shape: Shape3D, axis: number, offset: number) {
  const { cap, area } = section(shape, { axis, offset, reverse: false });
  const [x, y] = [
    [1, 2],
    [0, 2],
    [0, 1],
  ][axis];
  const p = (index: number, v = cap.vertices): XY => [
    v[index + x],
    v[index + y],
  ];
  const visible: XY[][] = [],
    triangles: XY[][] = [];
  const min: XY = [Infinity, Infinity],
    max: XY = [-Infinity, -Infinity];
  for (let i = 0; i < cap.lines.length; i += 6)
    visible.push([p(i, cap.lines), p(i + 3, cap.lines)]);
  for (let i = 0; i < cap.triangles.length; i += 3)
    triangles.push([0, 1, 2].map((k) => p(cap.triangles[i + k] * 3)));
  for (const edge of visible)
    for (const q of edge)
      for (let i = 0; i < 2; i++) {
        min[i] = Math.min(min[i], q[i]);
        max[i] = Math.max(max[i], q[i]);
      }
  if (!visible.length || !triangles.length)
    throw Error("No section geometry. Adjust the cutting plane.");
  return { view: { min, max, visible, hidden: [], triangles }, area };
}
export function generateDrawing(
  items: Item[],
  job: Job,
  progress: (s: string) => void = () => {},
): Views {
  const bodies = items.filter(
    (it): it is Solid =>
      it.type === "Body" && (job.source ? it.id === job.source : it.visible),
  );
  if (!bodies.length)
    throw Error(
      job.source
        ? "Missing or suppressed part. Choose a new source."
        : "Show at least one solid to make a drawing.",
    );
  const shapes = bodies.map((part) => {
    const e = job.template === "Exploded" ? job.spread : 0;
    const [x, y, z] = part.position;
    return buildPart(
      e
        ? {
            ...part,
            position: [x * (1 + e / 300), y * (1 + e / 300), z * (1 + e / 45)],
          }
        : part,
      items,
      true,
    );
  });
  const shape = (
    shapes.length === 1 ? shapes[0] : makeCompound(shapes)
  ) as Shape3D;
  try {
    const { min, max, size } = bounds(shape);
    const out: Views = { views: {}, size, count: bodies.length };
    if (job.template === "Parts list") return out;
    const names =
      job.template === "Four views"
        ? ["Front", "Top", "Right", "Isometric"]
        : [job.template];
    for (const name of names) {
      progress("Projecting " + name.toLowerCase() + " view");
      if (name === "Section") {
        const { axis } = job;
        const offset = job.offset ?? (min[axis] + max[axis]) / 2;
        const { view, area } = cutView(shape, axis, offset);
        out.views[name] = view;
        out.area = area;
        out.offset = offset;
      } else if (name === "Auxiliary") {
        const a = (job.azimuth * Math.PI) / 180,
          b = (job.elevation * Math.PI) / 180;
        const dir: Vector = [
          Math.cos(a) * Math.cos(b),
          Math.sin(a) * Math.cos(b),
          Math.sin(b),
        ];
        out.views[name] = projectEdges(shape, "Front", true, 0.025, [
          dir,
          [-Math.sin(a), Math.cos(a), 0],
        ]);
      } else {
        const plane =
          name === "Detail"
            ? job.detail
            : name === "Exploded"
              ? "Isometric"
              : (name as PlaneView);
        out.views[name] = projectEdges(shape, plane, plane !== "Isometric");
      }
    }
    return out;
  } finally {
    shape.delete();
  }
}
