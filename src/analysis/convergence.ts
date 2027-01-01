import type { Result, Vector } from "./study.ts";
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
  const diff = (x: number, y: number) =>
    x === y ? 0 : Math.abs(x - y) / Math.max(Math.abs(y), 1e-30);
  const steps = rows
    .slice(1)
    .map((p, i) => ({
      stress: diff(rows[i].stress, p.stress),
      surface: diff(rows[i].surface, p.surface),
      displacement: diff(rows[i].displacement, p.displacement),
      growth: p.elements / rows[i].elements,
    }));
  const distinct = steps.every((p) => p.growth >= 1.1);
  const stable =
    distinct &&
    steps.every(
      (p) => Math.max(p.stress, p.surface) <= 0.05 && p.displacement <= 0.02,
    );
  const message = !distinct
    ? "Inconclusive. The meshes are too similar. Reduce the target size or refine the loaded and fixed faces."
    : stable
      ? "Within the selected tolerances on two successive mesh changes. This does not establish accuracy."
      : "Mesh sensitivity detected. Do not rely on these peaks yet. Refine locally and review supports and sharp corners.";
  return { steps, stable, message };
}
export function convergenceReport(rows: MeshRun[]) {
  const c = convergence(rows);
  const f = (n: number) => String(Number(n.toPrecision(6)));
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
        "displacement " + f(p.displacement * 100) + "%",
        "stress " + f(p.stress * 100) + "%",
        "surface " + f(p.surface * 100) + "%",
      ].join("    "),
    ),
    "Screening thresholds per step    at least 10% more elements, at most 2% displacement change and 5% stress change",
    c.message,
  ];
}
