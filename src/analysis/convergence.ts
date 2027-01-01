import type { Result, Vector } from "./study.ts";
export const refinementFactors = [1.8, 1.35, 1] as const;
export const relativeChange = (x: number, y: number) =>
  x === y ? 0 : ratio(Math.abs(x - y), y);
export type MeshRun = {
  probe?: Vector;
  size: number;
  elements: number;
  stress: number;
  displacement: number;
  surface: number;
};
export function meshRun(r: Result, size: number): MeshRun {
  const q = r.summary;
  if (!q?.sampling || q.surfaceStress === undefined)
    throw Error("Recompute this static result for mesh comparison.");
  return {
    size,
    elements: r.elements,
    stress: q.stress,
    displacement: q.displacement,
    surface: q.surfaceStress,
    ...(q.probe && { probe: q.probe.offset }),
  };
}
export function convergence(rows: MeshRun[]) {
  if (
    !Array.isArray(rows) ||
    rows.length !== 3 ||
    !rows.every(
      (p, i) =>
        p &&
        Number.isInteger(p.elements) &&
        p.elements > 0 &&
        p.elements <= 22000 &&
        Number.isFinite(p.size) &&
        p.size > 0 &&
        (!i || rows[i - 1].size > p.size) &&
        [p.stress, p.displacement, p.surface].every(
          (n) => Number.isFinite(n) && n >= 0,
        ) &&
        p.surface <= p.stress,
    )
  )
    throw Error("Invalid mesh comparison.");
  const diff = relativeChange;
  const steps = rows.slice(1).map((p, i) => ({
    stress: diff(rows[i].stress, p.stress),
    surface: diff(rows[i].surface, p.surface),
    displacement: diff(rows[i].displacement, p.displacement),
    growth: p.elements / rows[i].elements,
  }));
  const distinct = steps.every((p) => p.growth >= 1.1);
  const checks = {
    displacement: assess(
      steps.map((p) => p.displacement),
      0.02,
      distinct,
    ),
    stress: assess(
      steps.map((p) => p.stress),
      0.05,
      distinct,
    ),
    surface: assess(
      steps.map((p) => p.surface),
      0.05,
      distinct,
    ),
  };
  const stressOK = checks.stress.ok && checks.surface.ok;
  const stable = stressOK && checks.displacement.ok;
  const warning = !distinct
    ? "Meshes too similar"
    : !stressOK
      ? "Peak stress unresolved"
      : !checks.displacement.ok
        ? "Displacement unresolved"
        : "";
  const message = !distinct
    ? "Inconclusive. The meshes are too similar. Reduce the target size or refine the loaded and fixed faces."
    : stable
      ? "Both changes are within the limits for displacement and stress. This does not establish accuracy."
      : !stressOK && !checks.displacement.ok
        ? "Stress and displacement changed too much. Refine the mesh and check how the part is held and loaded."
        : !stressOK
          ? "Displacement is within 2% on both steps. Peak stress still varies. Refine near the peak and check the supports."
          : "Stress is within 5% on both steps. Displacement still varies. Refine the mesh and review the supports.";
  return { steps, distinct, checks, stable, warning, message };
}

// Snap only floating-point roundoff at the two screening thresholds.
function ratio(change: number, finer: number) {
  const r = change / Math.abs(finer);
  for (const limit of [0.02, 0.05])
    if (Math.abs(r - limit) <= 4 * Number.EPSILON) return limit;
  return r;
}
function assess(changes: number[], limit: number, distinct: boolean) {
  const ok = distinct && changes.every((v) => v <= limit);
  const status =
    !distinct || !changes.every(Number.isFinite)
      ? "Inconclusive"
      : ok
        ? "Within " + limit * 100 + "%"
        : "Above " + limit * 100 + "%";
  return { ok, changes, limit, status };
}

// Each component is signed. A zero denominator has no meaningful percentage.
// Do not use an arbitrary small length to turn it into a passing result.
export function probeChange(rows: MeshRun[], axis: 0 | 1 | 2) {
  const { distinct } = convergence(rows);
  const values = rows.map((row) => row.probe?.[axis]);
  if (
    !values.every(
      (n): n is number => typeof n === "number" && Number.isFinite(n),
    )
  )
    throw Error("Missing probe component.");
  const absolute = values.slice(1).map((v, i) => Math.abs(values[i] - v));
  const relative = absolute.map((d, i) =>
    values[i + 1] === 0 ? undefined : ratio(d, values[i + 1]),
  );
  const reversed = values
    .slice(1)
    .some((v, i) => (v < 0 && values[i] > 0) || (v > 0 && values[i] < 0));
  const undefinedRatio = relative.some((v) => !Number.isFinite(v));
  const ok =
    distinct &&
    !reversed &&
    relative.every((v) => v !== undefined && v <= 0.02);
  const status = !distinct
    ? "Meshes too similar"
    : reversed
      ? "Direction changed"
      : undefinedRatio
        ? "No relative comparison"
        : ok
          ? "Within 2%"
          : "Above 2%";
  return { absolute, relative, ok, status };
}
export function percentChange(ratio: number | undefined) {
  if (ratio === undefined || !Number.isFinite(ratio)) return "n/a";
  const n = ratio * 100;
  if (n > 0 && n < 0.01) return "<0.01%";
  if (n > 999) return ">999%";
  const rounded = Number(n.toFixed(2));
  if ((rounded === 2 || rounded === 5) && n > rounded)
    return ">" + rounded + "%";
  return rounded + "%";
}
export function convergenceReport(rows: MeshRun[]) {
  const c = convergence(rows);
  const f = (n: number) => String(Number(n.toPrecision(6)));
  const pct = (n: number | undefined) =>
    n !== undefined && Number.isFinite(n * 100) ? f(n * 100) + "%" : "n/a";
  return [
    "",
    "MESH CONVERGENCE",
    "Target [mm]    Elements    Max displacement [mm]    Max stress [MPa]    Surface [MPa]",
    ...rows.map((p) =>
      [p.size, p.elements, p.displacement, p.stress, p.surface]
        .map(f)
        .join("    "),
    ),
    "Relative changes from the previous mesh, normalized by the finer result",
    ...c.steps.map((p, i) =>
      [
        i + 1 + " to " + (i + 2),
        "displacement " + pct(p.displacement),
        "stress " + pct(p.stress),
        "surface " + pct(p.surface),
      ].join("    "),
    ),
    "Screening thresholds per step    at least 10% more elements, at most 2% displacement change and 5% stress change",
    ...Object.entries(c.checks).map(
      ([key, check]) =>
        ({
          stress: "Global peak stress",
          surface: "Surface peak stress",
          displacement: "Maximum displacement",
        })[key] +
        "    " +
        check.status,
    ),
    c.message,
    ...(rows.some((row) => row.probe)
      ? [
          "",
          "PROBE MESH CHANGES",
          "Each signed component is checked separately from peak motion. Limit 2% per step. A zero finer component has no relative change estimate.",
          ...([0, 1, 2] as const).map((axis) => {
            const data = probeChange(rows, axis);
            return [
              "Probe " + "XYZ"[axis],
              data.status,
              ...data.absolute.map(
                (d, i) =>
                  i +
                  1 +
                  " to " +
                  (i + 2) +
                  "    " +
                  f(d) +
                  " mm    " +
                  pct(data.relative[i]),
              ),
            ].join("    ");
          }),
          "Near zero, compare the absolute changes in mm with the scale of the measurement.",
        ]
      : []),
  ];
}
