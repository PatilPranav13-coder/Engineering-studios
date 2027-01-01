import { Vector3, Matrix4, Euler, Quaternion, Box3 } from "three";
import type { Curve, Solid, Sketch } from "../model.ts";
import type { Display, Vector } from "../kernel.ts";
import { rad, type P } from "./geometry.ts";
export const planes: Record<"XY" | "XZ" | "YZ", Vector> = {
  XY: [0, 0, 0],
  XZ: [90, 0, 0],
  YZ: [90, 0, 90],
};
const rotation = ([x, y, z]: Vector) =>
  new Quaternion().setFromEuler(new Euler(x * rad, y * rad, z * rad, "ZYX"));
export function faceFrame(body: Solid, mesh: Display, index: number) {
  const { start, count } = mesh.faceGroups[index];
  const ids = mesh.triangles.slice(start, start + count);
  const points = ids.map((i) => new Vector3().fromArray(mesh.vertices, 3 * i));
  const n = new Vector3();
  for (let i = 0; i < count; i += 3) {
    const d = points[i + 1]
      .clone()
      .sub(points[i])
      .cross(points[i + 2].clone().sub(points[i]));
    if (d.lengthSq() > n.lengthSq()) n.copy(d);
  }
  n.normalize();
  if (
    n.lengthSq() < 0.5 ||
    points.some((p) => Math.abs(p.clone().sub(points[0]).dot(n)) > 1e-5)
  )
    throw Error("Select a flat face for a sketch.");
  const x = new Vector3(...(Math.abs(n.x) < 0.95 ? [1, 0, 0] : [0, 1, 0]))
      .projectOnPlane(n)
      .normalize(),
    y = n.clone().cross(x);
  const local = points.map((p) => new Vector3(x.dot(p), y.dot(p), n.dot(p)));
  const mid = new Box3().setFromPoints(local).getCenter(new Vector3());
  const frame = new Matrix4().makeBasis(x, y, n),
    q = rotation(body.rotation);
  const position = mid
    .clone()
    .applyMatrix4(frame)
    .applyQuaternion(q)
    .add(new Vector3(...body.position))
    .toArray();
  const rot = new Euler().setFromQuaternion(
    q.multiply(new Quaternion().setFromRotationMatrix(frame)),
    "ZYX",
  );
  const boundary = new Map<string, P[]>();
  for (let i = 0; i < ids.length; i++) {
    const j = i % 3 === 2 ? i - 2 : i + 1;
    const key = [ids[i], ids[j]].sort().join("/");
    if (!boundary.delete(key))
      boundary.set(
        key,
        [i, j].map((k) => [local[k].x - mid.x, local[k].y - mid.y]),
      );
  }
  return {
    plane: "Face" as const,
    position,
    rotation: [rot.x / rad, rot.y / rad, rot.z / rad] as Vector,
    boundary: [...boundary.values()],
  };
}
export function projectCurve(c: Curve, s: Sketch) {
  const q = rotation(c.rotation),
    inv = rotation(s.rotation).invert(),
    delta = new Vector3(...c.position).sub(new Vector3(...s.position));
  return c.segments.map((path) => {
    const points: P[] = [];
    for (let i = 0; i < path.length; i += 3) {
      const p = new Vector3()
        .fromArray(path, i)
        .applyQuaternion(q)
        .add(delta)
        .applyQuaternion(inv);
      points.push([p.x, p.y]);
    }
    return points;
  });
}
