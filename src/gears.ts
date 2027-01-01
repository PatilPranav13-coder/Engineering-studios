import {
  makeLine,
  makeThreePointArc,
  makeBezierCurve,
  makeCircle,
  assembleWire,
  makeFace,
  basicFaceExtrusion,
  Vector as V,
  type Edge,
} from "replicad";
import type { Dimensions, Vector } from "./dimensions.ts";

const point = (r: number, a: number): Vector => [
  r * Math.cos(a),
  r * Math.sin(a),
  0,
];
// Interpolate equally spaced involute samples with a single degree-seven Bezier per flank.
// This avoids a many-knot B-spline and excessive face tessellation in OCCT.
export function bezierControls(samples: Vector[]): Vector[] {
  const coefficients = [1, 7, 21, 35, 35, 21, 7, 1];
  const rows = samples.map((p, i) => {
    const u = i / 7;
    return [
      ...coefficients.map((n, k) => n * u ** k * (1 - u) ** (7 - k)),
      ...p,
    ];
  });
  for (let k = 0; k < 8; k++) {
    const divisor = rows[k][k];
    for (let c = k; c < 11; c++) rows[k][c] /= divisor;
    for (let i = 0; i < 8; i++) {
      if (i === k) continue;
      const v = rows[i][k];
      for (let c = k; c < 11; c++) rows[i][c] -= v * rows[k][c];
    }
  }
  return rows.map((row) => row.slice(8) as Vector);
}
// 20 degree, full-depth external spur teeth. Backlash reduces tooth thickness at pitch.
export function gearProfile(d: Dimensions) {
  const { Teeth: n, Module: m, Backlash: b } = d;
  const pitch = (n * m) / 2,
    base = pitch * Math.cos(Math.PI / 9),
    root = pitch - 1.25 * m,
    tip = pitch + m,
    step = (2 * Math.PI) / n;
  const roll = (r: number) => Math.sqrt(Math.max(0, (r / base) ** 2 - 1));
  const inv = (t: number) => t - Math.atan(t);
  const a = Math.max(0.001, roll(root)),
    end = roll(tip),
    half = step / 4 - b / (2 * pitch) + inv(roll(pitch));
  function flank(side: number, angle: number) {
    return Array.from({ length: 8 }, (_, i) => {
      const t = a + ((end - a) * i) / 7;
      return point(base * Math.hypot(1, t), angle + side * (half - inv(t)));
    });
  }
  return { pitch, root, tip, base, step, half: half - inv(a), flank };
}
export function gear(d: Dimensions) {
  const { root, base, tip, step, half, flank } = gearProfile(d);
  const edges: Edge[] = [];
  for (let i = 0; i < d.Teeth; i++) {
    const angle = i * step,
      left = flank(-1, angle),
      right = flank(1, angle).reverse();
    const start = point(root, angle - half),
      stop = point(root, angle + half);
    if (root < base) edges.push(makeLine(start, left[0]));
    edges.push(
      makeBezierCurve(bezierControls(left)),
      makeThreePointArc(left.at(-1)!, point(tip, angle), right[0]),
      makeBezierCurve(bezierControls(right)),
    );
    if (root < base) edges.push(makeLine(right.at(-1)!, stop));
    edges.push(
      makeThreePointArc(
        stop,
        point(root, angle + step / 2),
        point(root, angle + step - half),
      ),
    );
  }
  const outside = assembleWire(edges),
    bore = assembleWire([makeCircle(d.Bore / 2, [0, 0, 0], [0, 0, -1])]);
  const face = makeFace(outside, [bore]);
  try {
    return basicFaceExtrusion(face, new V([0, 0, d.Thickness]));
  } finally {
    face.delete();
    outside.delete();
    bore.delete();
    edges.forEach((e) => e.delete());
  }
}
