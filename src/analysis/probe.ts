import type { Study, Summary, Vector } from "./study.ts";

// A measured series belongs to a specific recorded run. Keep it separate
// from solver inputs and never silently compare it with a later solution.
export type Observation = {
  run: string;
  point: Vector;
  axis: 0 | 1 | 2;
  readings: number[];
  note: string;
};
export type Sample = { point: Vector; offset: Vector };

const bounded = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e9;
const vector = (v: Vector | undefined): v is Vector =>
  Array.isArray(v) && v.length === 3 && v.every(bounded);
const same = (v: Vector | undefined, w: Vector) =>
  vector(v) && v.every((n, i) => n === w[i]);

export function verifyProbe(s: Study) {
  if (s.probe !== undefined && (s.physics || !vector(s.probe)))
    throw Error("Invalid static displacement probe.");
  const a = s.observation;
  if (
    a !== undefined &&
    (!a ||
      s.physics ||
      !vector(a.point) ||
      typeof a.run !== "string" ||
      a.run.length > 40 ||
      !Number.isFinite(Date.parse(a.run)) ||
      ![0, 1, 2].includes(a.axis) ||
      !Array.isArray(a.readings) ||
      !a.readings.length ||
      a.readings.length > 3 ||
      !a.readings.every(bounded) ||
      typeof a.note !== "string" ||
      a.note.length > 160 ||
      /[\u0000-\u001f]/.test(a.note))
  )
    throw Error("Invalid displacement readings.");
  const q = s.last?.summary;
  if (!q) return;
  const sample = q.probe;
  if (
    s.probe === undefined
      ? sample !== undefined
      : !sample || !same(sample.point, s.probe) || !vector(sample.offset)
  )
    throw Error("Probe result does not match the study location.");
  if (a && a.run === s.last!.date && (!sample || !same(a.point, sample.point)))
    throw Error("Readings do not match this probe.");
  if (q.comparison !== undefined) {
    if (
      !Array.isArray(q.comparison) ||
      q.comparison.some(
        (row) =>
          !row || (sample ? !vector(row.probe) : row.probe !== undefined),
      ) ||
      (sample && !same(q.comparison[2]?.probe, sample.offset))
    )
      throw Error("Probe result does not match the mesh comparison.");
  }
}

export function comparison(a: Observation, q: Summary, date: string) {
  if (!q.probe || a.run !== date || !same(a.point, q.probe.point)) return;
  const mean = a.readings.reduce((sum, v) => sum + v, 0) / a.readings.length;
  const predicted = q.probe.offset[a.axis];
  return { mean, predicted, difference: mean - predicted };
}

export function probeReport(s: Study, q: Summary) {
  if (!q.probe || !s.last) return [];
  const f = (v: number) => String(Number(v.toPrecision(8)));
  const triple = (v: Vector) => v.map(f).join(", ");
  const lines = [
    "",
    "DISPLACEMENT PROBE",
    "Part-local point XYZ [mm]    " + q.probe.point.join(", "),
    "Signed displacement XYZ [mm]    " + triple(q.probe.offset),
    "Evaluated at the same undeformed coordinates using the element displacement field.",
  ];
  if (q.comparison)
    for (const row of q.comparison) {
      lines.push(
        "Mesh " + f(row.size) + " mm    XYZ [mm]    " + triple(row.probe!),
      );
    }
  const a = s.observation;
  if (a) {
    const c = comparison(a, q, s.last.date);
    if (c)
      lines.push(
        "User-entered readings along local " +
          "XYZ"[a.axis] +
          " [mm]    " +
          a.readings.join(", "),
        ...(a.note ? ["Specimen and setup    " + a.note] : []),
        "Mean measured [mm]    " + f(c.mean),
        "Measured minus predicted [mm]    " + f(c.difference),
        "This comparison at one point does not verify peak stress or structural safety.",
      );
    else
      lines.push(
        "Readings from an earlier run excluded. Review the test conditions before comparing.",
      );
  }
  return lines;
}

// Recover the undeformed point on a clicked surface triangle, even when the
// displayed coordinates include an exaggerated deformation.
export function surfacePoint(
  vertices: number[],
  triangles: number[],
  screen: Float64Array,
  i: number,
  x: number,
  y: number,
): Vector | undefined {
  const a = 3 * triangles[3 * i],
    b = 3 * triangles[3 * i + 1],
    c = 3 * triangles[3 * i + 2];
  const dx = x - screen[a],
    dy = y - screen[a + 1],
    ex = screen[b] - screen[a],
    ey = screen[b + 1] - screen[a + 1],
    fx = screen[c] - screen[a],
    fy = screen[c + 1] - screen[a + 1],
    det = ex * fy - ey * fx;
  if (!Number.isFinite(det) || det === 0) return;
  const u = (dx * fy - dy * fx) / det,
    v = (dy * ex - dx * ey) / det;
  if (u < 0 || v < 0 || u + v > 1) return;
  return [0, 1, 2].map(
    (k) =>
      vertices[a + k] +
      u * (vertices[b + k] - vertices[a + k]) +
      v * (vertices[c + k] - vertices[a + k]),
  ) as Vector;
}
