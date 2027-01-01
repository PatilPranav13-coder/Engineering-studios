import type { Result } from "./study.ts";

// Orthographic projection preserves barycentric coordinates. Interpolate the
// six independent components of the *tensor*, before taking either invariant.
// Interpolating equivalent values would hide the neutral axis in bending.
export function surfaceValue(
  r: Result,
  i: number,
  u: number,
  v: number,
  strain = false,
) {
  const a = r.surfaceTensors;
  if (!a) return strain ? r.strain![i] : r.mises![i];
  const k = 18 * i,
    w = 1 - u - v;
  const xx = w * a[k] + u * a[k + 6] + v * a[k + 12],
    yy = w * a[k + 1] + u * a[k + 7] + v * a[k + 13],
    zz = w * a[k + 2] + u * a[k + 8] + v * a[k + 14];
  const xy = w * a[k + 3] + u * a[k + 9] + v * a[k + 15],
    yz = w * a[k + 4] + u * a[k + 10] + v * a[k + 16],
    zx = w * a[k + 5] + u * a[k + 11] + v * a[k + 17];
  const mean = (xx + yy + zz) / 3;
  const x = xx - mean,
    y = yy - mean,
    z = zz - mean;
  const norm = x * x + y * y + z * z + 2 * (xy * xy + yz * yz + zx * zx);
  if (!strain) return 2 * r.shearModulus! * Math.sqrt(1.5 * norm);
  // Extreme eigenvalues of a symmetric 3x3 matrix via the deviator invariants.
  const p = Math.sqrt(norm / 6);
  if (p === 0) return Math.abs(mean);
  const det =
    x * y * z + 2 * xy * yz * zx - x * yz * yz - y * zx * zx - z * xy * xy;
  const angle = Math.acos(Math.max(-1, Math.min(1, det / (2 * p * p * p)))) / 3;
  return Math.max(
    Math.abs(mean + 2 * p * Math.cos(angle)),
    Math.abs(mean + 2 * p * Math.cos(angle + (2 * Math.PI) / 3)),
  );
}

export function surfaceCsv(r: Result) {
  if (!r.summary?.sampling || !r.mises || !r.strain)
    throw Error("Recompute the static study first.");
  const rows = [
    "face,triangle,vertex,x_mm,y_mm,z_mm,von_Mises_MPa,max_abs_principal_microstrain",
  ];
  for (let i = 0; i < r.faceIds.length; i++)
    for (let j = 0; j < 3; j++) {
      const n = r.triangles[i * 3 + j];
      const value = (strain: boolean) =>
        surfaceValue(r, i, j === 1 ? 1 : 0, j === 2 ? 1 : 0, strain);
      rows.push(
        [
          r.faceIds[i] + 1,
          i + 1,
          n + 1,
          ...r.vertices.slice(3 * n, 3 * n + 3),
          value(false),
          value(true) * 1e6,
        ]
          .map((x) => Number(x.toPrecision(10)))
          .join(","),
      );
    }
  return rows.join("\r\n") + "\r\n";
}
