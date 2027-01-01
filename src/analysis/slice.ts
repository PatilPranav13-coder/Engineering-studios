import type { Result, Vector } from "./study.ts";
export type FluidField = "Speed" | "Pressure" | "Temperature";
export const unit = { Speed: "m/s", Pressure: "Pa", Temperature: "°C" };
const pairs = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
  [2, 3],
];
export function cutFlow(
  r: Result,
  axis: number,
  fraction: number,
  resolution = 340,
) {
  const { vertices: v, cells, velocity, pressure, fluidTemp } = r;
  if (!cells || !velocity || !pressure)
    throw Error("Solve before cutting the flow field.");
  const x = axis === 0 ? 1 : 0,
    y = axis === 2 ? 1 : 2;
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((n) => -n);
  v.forEach((n, i) => {
    const a = i % 3;
    lo[a] = Math.min(lo[a], n);
    hi[a] = Math.max(hi[a], n);
  });
  const length = hi[x] - lo[x],
    height = hi[y] - lo[y],
    step = Math.max(length, height) / resolution;
  const at = lo[axis] + fraction * (hi[axis] - lo[axis]);
  const w = 1 + Math.max(8, Math.round(length / step)),
    h = 1 + Math.max(8, Math.round(height / step));
  const dx = length / (w - 1),
    dy = height / (h - 1);
  const n = w * h;
  const data = {
    Speed: new Float64Array(n).fill(NaN),
    Temperature: new Float64Array(n).fill(NaN),
    Pressure: new Float64Array(n).fill(NaN),
  };
  const vectors = [
    new Float64Array(n),
    new Float64Array(n),
    new Float64Array(n),
  ];
  const point = (i: number, j: number) => {
    const q: Vector = [at, at, at];
    q[x] = lo[x] + i * dx;
    q[y] = hi[y] - j * dy;
    return q;
  };
  // Map each cut point to tetrahedral coordinates and use all ten P2 nodes for velocity.
  for (let start = 0; start < cells.length; start += 10) {
    const ids = cells.slice(start, start + 10);
    const component = (k: number) => ids.slice(0, 4).map((id) => v[3 * id + k]);
    const z = component(axis);
    if (Math.min(...z) > at + 1e-9 || Math.max(...z) < at - 1e-9) continue;
    const u = component(x),
      p = component(y);
    const i0 = Math.max(0, Math.floor((Math.min(...u) - lo[x]) / dx)),
      i1 = Math.min(w - 1, Math.ceil((Math.max(...u) - lo[x]) / dx));
    const j0 = Math.max(0, Math.floor((hi[y] - Math.max(...p)) / dy)),
      j1 = Math.min(h - 1, Math.ceil((hi[y] - Math.min(...p)) / dy));
    const [a, b, c] = [1, 2, 3].map((i) => [
      u[i] - u[0],
      p[i] - p[0],
      z[i] - z[0],
    ]);
    const cross = (s: number[], t: number[]) => [
      s[1] * t[2] - s[2] * t[1],
      s[2] * t[0] - s[0] * t[2],
      s[0] * t[1] - s[1] * t[0],
    ];
    const dot = (s: number[], t: number[]) =>
      s[0] * t[0] + s[1] * t[1] + s[2] * t[2];
    const rows = [cross(b, c), cross(c, a), cross(a, b)],
      det = dot(a, rows[0]);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const offset = i + j * w;
        if (Number.isFinite(data.Speed[offset])) continue;
        const d = [lo[x] + i * dx - u[0], hi[y] - j * dy - p[0], at - z[0]];
        const l = rows.map((row) => dot(d, row) / det);
        l.unshift(1 - l[0] - l[1] - l[2]);
        if (l.some((v) => v < -1e-8 || v > 1 + 1e-8)) continue;
        const linear = (arr: number[]) =>
          l.reduce((sum, t, k) => sum + t * arr[ids[k]], 0);
        data.Pressure[offset] = linear(pressure);
        if (fluidTemp) data.Temperature[offset] = linear(fluidTemp);
        const weights = l.map((t) => t * (2 * t - 1));
        for (const [j, k] of pairs) weights.push(4 * l[j] * l[k]);
        for (let j = 0; j < 3; j++)
          vectors[j][offset] = weights.reduce(
            (sum, t, k) => sum + t * velocity[3 * ids[k] + j],
            0,
          );
        data.Speed[offset] = Math.hypot(
          vectors[0][offset],
          vectors[1][offset],
          vectors[2][offset],
        );
      }
  }
  return {
    at,
    axis,
    x,
    y,
    length,
    height,
    w,
    h,
    data,
    vectors,
    point,
    hasHeat: !!fluidTemp,
  };
}
export type Cut = ReturnType<typeof cutFlow>;
export function exportCut(c: Cut) {
  const rows = [
    "X_mm,Y_mm,Z_mm,U_m_s,V_m_s,W_m_s,Speed_m_s,Gauge_Pa" +
      (c.hasHeat ? ",Temperature_C" : ""),
  ];
  const stride = Math.max(1, Math.ceil(Math.sqrt((c.h * c.w) / 35000)));
  for (let j = 0; j < c.h; j += stride)
    for (let i = 0; i < c.w; i += stride) {
      const k = i + c.w * j;
      if (!Number.isFinite(c.data.Speed[k])) continue;
      rows.push(
        [
          ...c.point(i, j),
          ...c.vectors.map((a) => a[k]),
          c.data.Speed[k],
          c.data.Pressure[k],
          ...(c.hasHeat ? [c.data.Temperature[k]] : []),
        ]
          .map((v) => Number(v.toPrecision(8)))
          .join(","),
      );
    }
  if (rows.length === 1) throw Error("No sampled fluid on this section.");
  return rows.join("\r\n") + "\r\n";
}
