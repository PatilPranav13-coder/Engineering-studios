import { crossings, type SpeedBand } from "./rotor.ts";
import {
  percentChange,
  relativeChange,
  refinementFactors,
} from "./convergence.ts";

export type FrequencyRun = {
  size: number;
  elements: number;
  values: number[];
};

export function frequencyReview(rows: FrequencyRun[], band?: SpeedBand) {
  const count = rows?.[2]?.values?.length;
  if (
    !Array.isArray(rows) ||
    rows.length !== 3 ||
    !count ||
    count > 8 ||
    !rows.every(
      (r, i) =>
        r &&
        Number.isFinite(r.size) &&
        r.size > 0 &&
        r.size === rows[2].size * refinementFactors[i] &&
        Number.isInteger(r.elements) &&
        r.elements > 0 &&
        r.elements <= 22000 &&
        Array.isArray(r.values) &&
        r.values.length === count &&
        r.values.every(
          (v, j) => Number.isFinite(v) && v > 0 && (!j || v >= r.values[j - 1]),
        ),
    )
  )
    throw Error("Invalid vibration mesh comparison.");

  const distinct = rows
    .slice(1)
    .every((r, i) => r.elements / rows[i].elements >= 1.1);
  const checks = rows[2].values.map((_, i) => {
    const changes = rows
      .slice(1)
      .map((r, j) => relativeChange(rows[j].values[i], r.values[i]));
    const ok = distinct && changes.every((d) => d <= 0.02);
    return {
      changes,
      ok,
      status: !distinct ? "Inconclusive" : ok ? "Within 2%" : "Above 2%",
    };
  });

  // Sort order can change between shaft and blade-pass crossings. Match
  // on frequency rank and excitation order, never on sorted array index.
  const sweeps = band ? rows.map((row) => crossings(row.values, band)) : [];
  const edges = (sweeps[2] ?? []).flatMap(({ mode, order }) => {
    const speeds = sweeps.map(
      (sweep) => sweep.find((c) => c.mode === mode && c.order === order)!.rpm,
    );
    const side = (rpm: number) =>
      rpm < band!.low ? -1 : rpm > band!.high ? 1 : 0;
    return speeds.every((n) => side(n) === side(speeds[2]))
      ? []
      : [{ mode, order, speeds }];
  });
  const warning = !distinct
    ? "Meshes too similar for vibration"
    : checks.some((c) => !c.ok)
      ? "Frequency changes exceed 2%"
      : "";
  return { distinct, checks, edges, warning };
}

export const frequencyNote =
  "Compared by frequency rank. Nearby modes can swap shapes. Inspect the shapes before interpreting a crossing.";
export const crossingWarning =
  "A crossing moves across a speed limit as the mesh changes. Refine the mesh and review the speed range.";
export function frequencyReport(rows: FrequencyRun[], band?: SpeedBand) {
  const { checks, edges, warning } = frequencyReview(rows, band);
  const format = (n: number) => String(Number(n.toPrecision(8)));
  return [
    "",
    "VIBRATION MESH CHANGES",
    "Target [mm]    Elements    Frequencies in ascending order [Hz]",
    ...rows.map((r) =>
      [r.size, r.elements, ...r.values].map(format).join("    "),
    ),
    "Each step needs at least 10% more elements and at most 2% change relative to the finer frequency.",
    ...checks.map((c, i) =>
      [
        "Mode " + (i + 1),
        c.status,
        "1 to 2    " + percentChange(c.changes[0]),
        "2 to 3    " + percentChange(c.changes[1]),
      ].join("    "),
    ),
    ...(warning ? [warning + ". Refine the mesh and check the supports."] : []),
    frequencyNote,
    ...(edges.length
      ? [
          crossingWarning,
          ...edges.map(
            (e) =>
              "Mode " +
              e.mode +
              "    order " +
              e.order +
              "    crossing speeds by mesh [rpm]    " +
              e.speeds.map(format).join("    "),
          ),
        ]
      : []),
  ];
}
