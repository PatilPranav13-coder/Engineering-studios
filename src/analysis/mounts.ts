import type { Face, Result, Vector } from "./study.ts";

function difference(a: Vector, b: Vector): Vector {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function midpoint(a: Vector, b: Vector): Vector {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}
function dot(a: Vector, b: Vector) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
const distance = (a: Vector, b: Vector) => Math.hypot(...difference(a, b));

export type Mount = {
  holes: number[];
  origin: Vector;
  diameter: number;
  span: number;
  axis: Vector;
  end?: number;
};

// Rectangles have two equal diagonals with a shared midpoint. Work in part
// coordinates, including on arms that are tilted or rotated in the STEP file.
export function boltPattern(faces: Face[]): Mount | undefined {
  const holes = faces.flatMap((face, i) =>
    face.bore ? [{ ...face.bore, p: face.center, i }] : [],
  );
  // A dense perforation grid is ambiguous. Keep manual picking available.
  if (holes.length < 4 || holes.length > 48) return;
  const tol = 1e-4; // mm
  type Hole = (typeof holes)[number];
  const samePlane = (a: Hole, b: Hole) =>
    Math.abs(a.diameter - b.diameter) < tol &&
    Math.abs(a.length - b.length) < tol &&
    Math.abs(dot(a.axis, b.axis)) > 1 - 1e-8 &&
    Math.abs(dot(a.axis, difference(b.p, a.p))) < tol;
  const diagonals = [];
  for (const a of holes)
    for (const b of holes) {
      if (a.i >= b.i || !samePlane(a, b)) continue;
      diagonals.push({
        a,
        b,
        origin: midpoint(a.p, b.p),
        span: distance(a.p, b.p),
      });
    }
  let match: Mount | undefined;
  for (const { a, b, origin, span } of diagonals)
    for (const other of diagonals) {
      const { a: c, b: d } = other;
      if (
        a.i >= c.i ||
        b.i === c.i ||
        b.i === d.i ||
        Math.abs(span - other.span) > tol ||
        distance(origin, other.origin) > tol ||
        !samePlane(a, c) ||
        !samePlane(a, d)
      )
        continue;
      const width = distance(a.p, c.p),
        height = distance(a.p, d.p);
      if (
        Math.min(width, height) <= a.diameter ||
        Math.max(width, height) > 2 * Math.min(width, height)
      )
        continue;
      if (match) return; // do not guess between several plausible mounts
      match = {
        holes: [a.i, b.i, c.i, d.i].sort((x, y) => x - y),
        origin,
        span,
        diameter: a.diameter,
        axis: a.axis,
      };
    }
  return match;
}

export function suggestMount({
  faces,
  vertices,
}: Pick<Result, "faces" | "vertices">): Mount | undefined {
  const pattern = boltPattern(faces);
  if (!pattern) return;
  // Offer only a unique flat end far from the pattern, facing away from
  // its centre, perpendicular to the bolt plane, with no mesh beyond it.
  const ends = faces.flatMap(({ normal, center }, i) => {
    if (!normal || Math.abs(dot(normal, pattern.axis)) > 1e-5) return [];
    const offset = difference(center, pattern.origin);
    const length = Math.hypot(...offset);
    if (length < 1.5 * pattern.span || dot(normal, offset) < 0.99 * length)
      return [];
    return [i];
  });
  if (ends.length === 1 && vertices.length) {
    const end = faces[ends[0]],
      n = end.normal!;
    const limit = dot(n, end.center) + 1e-4;
    for (let i = 0; i < vertices.length; i += 3)
      if (
        n[0] * vertices[i] + n[1] * vertices[i + 1] + n[2] * vertices[i + 2] >
        limit
      )
        return pattern;
    pattern.end = ends[0];
  }
  return pattern;
}
