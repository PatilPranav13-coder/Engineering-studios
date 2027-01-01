import {
  add,
  create,
  dist,
  dot,
  mul,
  sub,
  validate,
  eps,
  type P,
  type Entity,
} from "./geometry.ts";
// Trim two connected segments to the tangent points, keeping the two far endpoints fixed.
export function corner(
  first: Entity,
  second: Entity,
  style: "Fillet" | "Chamfer",
  size: number,
) {
  if (
    first.kind !== "Line" ||
    second.kind !== "Line" ||
    first.id === second.id ||
    first.construction !== second.construction
  )
    throw Error("Choose two different lines of the same type.");
  if (!(size > eps)) throw Error("Enter a positive corner size.");
  const i = first.points.findIndex((p) =>
    second.points.some((q) => dist(p, q) < 1e-7),
  );
  if (i < 0) throw Error("Choose lines with a shared endpoint.");
  const origin = first.points[i],
    j = second.points.findIndex((q) => dist(q, origin) < 1e-7);
  const a = first.points[1 - i],
    b = second.points[1 - j];
  const u = mul(sub(a, origin), 1 / dist(a, origin)),
    v = mul(sub(b, origin), 1 / dist(b, origin));
  const half = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2;
  if (half < eps || Math.PI / 2 - half < eps)
    throw Error("The corner needs two non-collinear lines.");
  const offset = style === "Fillet" ? size / Math.tan(half) : size;
  if (offset + eps >= Math.min(dist(a, origin), dist(b, origin)))
    throw Error("This corner is too large for the selected lines.");
  const p = add(origin, mul(u, offset)),
    q = add(origin, mul(v, offset));
  const mid = add(
    origin,
    mul(add(u, v), (size * (1 / Math.sin(half) - 1)) / (2 * Math.cos(half))),
  );
  const bridge =
    style === "Fillet"
      ? create("Arc", [p, mid, q], first.construction)
      : create("Line", [p, q], first.construction);
  const trim = (e: Entity, index: number, point: P) =>
    validate({
      ...e,
      points: e.points.map((a, k) => (index === k ? point : a)),
    });
  return [trim(first, i, p), trim(second, j, q), validate(bridge)];
}
