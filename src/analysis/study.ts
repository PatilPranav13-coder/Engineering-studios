import {
  type Flow,
  type FlowSummary,
  flowDefaults,
  flowLimits,
  flowReport,
  verifyFlow,
} from "./flow.ts";
import {
  frequencyReport,
  frequencyReview,
  type FrequencyRun,
} from "./frequencies.ts";
import { convergence, convergenceReport, type MeshRun } from "./convergence.ts";
import {
  probeReport,
  verifyProbe,
  type Observation,
  type Sample,
} from "./probe.ts";
import { checkSpeedBand, rotorReport, type SpeedBand } from "./rotor.ts";
import type { Vector } from "../dimensions.ts";
export type { Vector };
export type Input = {
  probe?: Vector;
  size: number;
  refine?: number[];
  fixed: number[];
  loaded: number[];
  force: Vector;
  young: number;
  poisson: number;
  key: string;
  order: 1 | 2;
};
export type Heat = {
  mode: "thermal";
  conductivity: number;
  temperature: number;
  power: number;
  internal: number;
  film: number;
  ambient: number;
  cooled: number[];
};
export type Dynamics = {
  mode: "modal" | "buckling";
  count: number;
  density: number;
};
export type StudyType = "static" | "flow" | Heat["mode"] | Dynamics["mode"];
export type Job = Input &
  ({ mode: "mesh" | "static" } | Heat | Dynamics | Flow);
type ThermalResult = {
  dofs: number;
  minimum: number;
  maximum: number;
  hot: Vector;
  cold: Vector;
  peak: number;
  atFlux: Vector;
  loadArea: number;
  filmArea: number;
  removed: number;
  convected: number;
  imbalance: number;
  residual: number;
};
type Spectrum = {
  comparison?: FrequencyRun[];
  kind: Dynamics["mode"];
  dofs: number;
  values: number[];
  locations: Vector[];
  residuals: number[];
};
type Outcomes = {
  flow?: FlowSummary;
  summary?: Summary;
  thermal?: ThermalResult;
  spectrum?: Spectrum;
  preload?: { reaction: Vector; area: number; residual: number };
};
export type Face = {
  kind: string;
  center: Vector;
  area: number;
  normal?: Vector;
  bore?: { diameter: number; length: number; axis: Vector };
};
export type Summary = {
  probe?: Sample;
  dofs: number;
  loadArea: number;
  displacement: number;
  atDeflection: Vector;
  stress: number;
  strain: number;
  atStress: Vector;
  comparison?: MeshRun[];
  sampling?: "corners" | "constant";
  atStrain?: Vector;
  surfaceStress?: number;
  atSurfaceStress?: Vector;
  surfaceFace?: number;
  reaction: Vector;
  residual: number;
  energy: number;
  meanLoaded: number;
};
export type MeshInfo = {
  nodes: number;
  elements: number;
  volume: number;
  meshVolume: number;
  quality: number;
};
export type Study = Input & {
  observation?: Observation;
  id: string;
  part: string;
  name: string;
  material: string;
  physics?: Heat | Dynamics | Flow;
  rotor?: SpeedBand;
  armSource?: string;
  last?: MeshInfo & Outcomes & { date: string };
};
export type Result = MeshInfo &
  Outcomes & {
    vertices: number[];
    triangles: number[];
    faces: Face[];
    faceIds: number[];
    key: string;
    temperatures?: number[];
    flux?: number[];
    velocity?: number[];
    cells?: number[];
    pressure?: number[];
    fluidTemp?: number[];
    vectors?: number[][];
    offsets?: number[];
    mises?: number[];
    surfaceTensors?: number[];
    shearModulus?: number;
    strain?: number[];
  };
export type Field =
  "Displacement" | "Stress" | "Strain" | "Temperature" | "Flux" | "Mode";
export type Boundary = "Fix" | "Load" | "Inspect" | "Convection" | "Probe";
export const studies = {
  static: "Static structural",
  thermal: "Steady thermal",
  modal: "Modal vibration",
  buckling: "Linear buckling",
  flow: "Laminar flow",
};
export const materials: Record<string, [number, number]> = {
  Aluminium: [205, 2700],
  Steel: [50, 7850],
  ABS: [0.18, 1050],
  Titanium: [22, 4500],
};
export function settings(mode: StudyType, material: string): Study["physics"] {
  if (mode === "flow") return flowDefaults();
  const [conductivity, density] = materials[material] ?? materials.Aluminium;
  if (mode === "thermal")
    return {
      mode,
      conductivity,
      temperature: 25,
      power: 0,
      internal: 0,
      film: 15,
      ambient: 20,
      cooled: [],
    };
  if (mode === "static") return undefined;
  return { mode, density, count: 3 };
}
export function readyForSolve(s: Study) {
  const p = s.physics;
  if (!s.key) return false;
  if (p?.mode === "flow")
    return (
      s.fixed.length === 1 &&
      s.loaded.length === 1 &&
      (!p.watts || !!p.heated.length)
    );
  if (p?.mode === "thermal")
    return (
      !!(s.fixed.length || (p.cooled.length && p.film > 0)) &&
      (!p.cooled.length || p.film > 0) &&
      (!p.power || !!s.loaded.length)
    );
  return (
    !!s.fixed.length &&
    (p?.mode === "modal" ||
      (!!s.loaded.length && Math.hypot(...s.force) > 1e-10))
  );
}
export function job(s: Study, solve = true): Job {
  const { key, size, fixed, loaded, order, force, young, poisson } = s;
  const options: Flow | Heat | Dynamics | { mode: "static" | "mesh" } = solve
    ? (s.physics ?? { mode: "static" })
    : { mode: "mesh" };
  return {
    ...options,
    key,
    size,
    fixed,
    loaded,
    order,
    force,
    young,
    poisson,
    ...(s.refine?.length && { refine: s.refine }),
    ...(options.mode === "static" && s.probe && { probe: s.probe }),
  };
}
export const presets: Record<string, [number, number]> = {
  Aluminium: [69000, 0.33],
  Steel: [200000, 0.3],
  ABS: [2100, 0.35],
  Titanium: [110000, 0.34],
};
export const initial = (part: string, n = 1): Study => ({
  id: crypto.randomUUID(),
  name: "Static " + n,
  part,
  material: "Aluminium",
  size: 4,
  young: 69000,
  poisson: 0.33,
  order: 2,
  fixed: [],
  loaded: [],
  force: [0, 0, -10],
  key: "",
});
export function verifyStudies(list?: Study[]) {
  if (list === undefined) return;
  const ids = new Set<string>();
  const uuid = (s: string) =>
    typeof s === "string" && /^[-a-f0-9]{36}$/.test(s);
  const num = (v: number, lo = -1e30, hi = 1e30) =>
    Number.isFinite(v) && v >= lo && v <= hi;
  const vec = (a: number[], max = 1e30) =>
    Array.isArray(a) && a.length === 3 && a.every((n) => num(n, -max, max));
  const indices = (a: number[]) =>
    Array.isArray(a) &&
    a.length <= 600 &&
    a.every((i) => Number.isInteger(i) && i >= 0 && i < 600) &&
    a.length === new Set(a).size;
  if (!Array.isArray(list) || list.length > 24)
    throw Error("Use up to 24 studies.");
  for (const s of list) {
    if (
      !s ||
      !uuid(s.id) ||
      ids.has(s.id) ||
      !uuid(s.part) ||
      typeof s.name !== "string" ||
      !s.name.trim() ||
      s.name.length > 60 ||
      /[\u0000-\u001f]/.test(s.name) ||
      typeof s.material !== "string" ||
      !(s.material === "Custom" || Object.hasOwn(presets, s.material)) ||
      typeof s.key !== "string" ||
      (s.key !== "" && !/^[a-f0-9]{64}$/.test(s.key)) ||
      !num(s.size, 0.0001, 1e6) ||
      !num(s.young, 0.001, 1e9) ||
      !num(s.poisson, -0.95, 0.49) ||
      ![1, 2].includes(s.order) ||
      !vec(s.force, 1e9) ||
      (s.refine !== undefined &&
        (!indices(s.refine) ||
          s.refine.length > 24 ||
          (!s.key && s.refine.length > 0))) ||
      !indices(s.fixed) ||
      !indices(s.loaded) ||
      s.fixed.some((i) => s.loaded.includes(i)) ||
      (!s.key && (s.fixed.length || s.loaded.length))
    )
      throw Error("Invalid structural study, material or face selection.");
    ids.add(s.id);
    verifyProbe(s);
    const p = s.physics;
    if (
      s.armSource !== undefined &&
      (p?.mode !== "modal" || !uuid(s.armSource) || s.armSource === s.id)
    )
      throw Error("Invalid source for arm vibration.");
    if (s.rotor !== undefined) {
      if (p?.mode !== "modal")
        throw Error("Speed sweep requires modal analysis.");
      checkSpeedBand(s.rotor);
    }
    if (p !== undefined) {
      if (p?.mode === "flow") verifyFlow(s, p);
      else if (p?.mode === "thermal") {
        if (
          !indices(p.cooled) ||
          p.cooled.some(
            (i) => !s.key || s.fixed.includes(i) || s.loaded.includes(i),
          ) ||
          !num(p.conductivity, 0.00001, 1e6) ||
          !num(p.film, 0, 1e7) ||
          !num(p.temperature, -273.15, 1e5) ||
          !num(p.ambient, -273.15, 1e5) ||
          !num(p.power, -1e9, 1e9) ||
          !num(p.internal, -1e9, 1e9)
        )
          throw Error("Invalid thermal properties or faces.");
      } else if (
        !p ||
        !["modal", "buckling"].includes(p.mode) ||
        !num(p.density, 0.01, 1e6) ||
        !Number.isInteger(p.count) ||
        p.count < 1 ||
        p.count > 8 ||
        (p.mode === "modal" && s.loaded.length)
      )
        throw Error("Invalid mode settings.");
    }
    if (s.last !== undefined) {
      const r = s.last,
        q = r?.summary;
      const h = r?.thermal,
        m = r?.spectrum,
        b = r?.preload;
      if (
        !r ||
        !readyForSolve(s) ||
        typeof r.date !== "string" ||
        r.date.length > 30 ||
        !Number.isFinite(Date.parse(r.date)) ||
        ![
          r.nodes,
          r.elements,
          r.flow?.dofs ?? h?.dofs ?? m?.dofs ?? q?.dofs,
        ].every(
          (n) =>
            typeof n === "number" &&
            Number.isInteger(n) &&
            n > 0 &&
            n <= 100000,
        ) ||
        ![r.volume, r.meshVolume, r.quality].every((v) => num(v, 0)) ||
        (r.flow !== undefined) !== (p?.mode === "flow") ||
        (q !== undefined) !== !p ||
        (h !== undefined) !== (p?.mode === "thermal") ||
        (m !== undefined) !== (p?.mode === "modal" || p?.mode === "buckling") ||
        (b !== undefined) !== (p?.mode === "buckling")
      )
        throw Error("Invalid recorded analysis.");
      if (p?.mode === "thermal") {
        if (
          !h ||
          !num(h.minimum, -273.150001) ||
          !num(h.maximum, h.minimum) ||
          !vec(h.hot) ||
          !vec(h.cold) ||
          !vec(h.atFlux) ||
          ![h.loadArea, h.filmArea, h.peak].every((v) => num(v, 0)) ||
          ![h.removed, h.convected, h.imbalance].every((v) => num(v)) ||
          !num(h.residual, 0, 1e-6)
        )
          throw Error("Invalid thermal results.");
        continue;
      }
      if (p?.mode === "flow") continue;
      if (p) {
        if (
          !m ||
          m.kind !== p.mode ||
          ![m.values, m.locations, m.residuals].every(
            (a) => Array.isArray(a) && a.length === p.count,
          ) ||
          !m.values.every(
            (v, i) => num(v, 0) && v > 0 && (!i || v >= m.values[i - 1]),
          ) ||
          !m.locations.every((v) => vec(v)) ||
          !m.residuals.every((v) => num(v, 0, 1e-5)) ||
          (p.mode === "buckling" &&
            (!b ||
              !num(b.area, 0) ||
              !vec(b.reaction) ||
              !num(b.residual, 0, 1e-5)))
        )
          throw Error("Invalid mode results.");
        if (m.comparison !== undefined) {
          frequencyReview(m.comparison);
          const final = m.comparison[2];
          if (
            p.mode !== "modal" ||
            final.size !== s.size ||
            final.elements !== r.elements ||
            final.values.length !== m.values.length ||
            final.values.some((v, i) => v !== m.values[i])
          )
            throw Error(
              "Vibration mesh comparison disagrees with the stored result.",
            );
        }
        continue;
      }
      if (
        !q ||
        ![
          q.loadArea,
          q.displacement,
          q.stress,
          q.strain,
          q.energy,
          q.residual,
          q.meanLoaded,
        ].every((v) => num(v, 0)) ||
        !vec(q.reaction) ||
        !vec(q.atStress) ||
        (q.sampling !== undefined &&
          (q.sampling !== (s.order === 2 ? "corners" : "constant") ||
            !vec(q.atStrain!) ||
            !vec(q.atSurfaceStress!) ||
            !num(q.surfaceStress!, 0, q.stress) ||
            !Number.isInteger(q.surfaceFace) ||
            !num(q.surfaceFace!, 0, 599))) ||
        !vec(q.atDeflection)
      )
        throw Error("Invalid recorded analysis.");
      if (q.comparison !== undefined) {
        convergence(q.comparison);
        const fine = q.comparison[2];
        if (
          !q.sampling ||
          fine.size !== s.size ||
          fine.displacement !== q.displacement ||
          fine.stress !== q.stress ||
          fine.surface !== q.surfaceStress ||
          fine.elements !== r.elements
        )
          throw Error("Mesh comparison disagrees with the stored result.");
      }
    }
  }
}
export function recorded(r: Result): Study["last"] {
  if (!r.summary && !r.thermal && !r.spectrum && !r.flow) return;
  const {
    nodes,
    elements,
    volume,
    meshVolume,
    quality,
    summary,
    thermal,
    spectrum,
    preload,
  } = r;
  return {
    date: new Date().toISOString(),
    nodes,
    elements,
    volume,
    meshVolume,
    quality,
    ...(r.flow
      ? { flow: r.flow }
      : summary
        ? { summary }
        : thermal
          ? { thermal }
          : { spectrum, ...(preload && { preload }) }),
  };
}
export const fmt = (n: number, digits = 5) =>
  String(Number(n.toPrecision(digits)));
export const xyz = (v: number[]) =>
  v.map((n) => fmt(Math.abs(n) < 1e-11 ? 0 : n)).join(", ");
export const faceList = (a: number[]) =>
  a.map((i) => "F" + (i + 1)).join(", ") || "None";
export function diagnostics(r: Result) {
  const q = r.summary,
    notes: string[] = [];
  if (Math.abs(r.meshVolume / r.volume - 1) > 0.02)
    notes.push("Mesh volume differs from CAD by over 2%. Refine and compare.");
  if (r.quality < 0.1)
    notes.push("Low element quality. Check the mesh and refine.");
  if (q?.sampling === "constant")
    notes.push(
      "Linear elements give constant stress in each tetrahedron. Use quadratic elements and refine thin sections for bending.",
    );
  if (q?.sampling === "corners")
    notes.push(
      "Unaveraged element peaks can be mesh-sensitive at constraints, edges and corners. Compare a finer mesh.",
    );
  if (q && q.strain > 0.01)
    notes.push("Strain exceeds 1%. Check the small-strain assumption.");
  if (r.spectrum?.kind === "buckling" && r.spectrum.values[0] <= 1)
    notes.push(
      "The first linear buckling factor is at or below the applied reference load.",
    );
  return notes;
}
export function lastLabel(last: NonNullable<Study["last"]>) {
  if (last.flow)
    return (
      fmt(last.flow.rate * 60000) + " L/min · Re " + fmt(last.flow.reynolds)
    );
  if (last.thermal)
    return (
      fmt(last.thermal.minimum) + " – " + fmt(last.thermal.maximum) + " °C"
    );
  if (last.spectrum)
    return (
      "First mode · " +
      fmt(last.spectrum.values[0]) +
      (last.spectrum.kind === "modal" ? " Hz" : "×")
    );
  return (
    fmt(last.summary!.displacement) +
    " mm · " +
    fmt(last.summary!.stress) +
    (last.summary!.sampling
      ? " MPa"
      : " MPa · legacy centre samples, solve again")
  );
}
export function assumptions(mode: StudyType) {
  if (mode === "flow") return flowLimits;
  if (mode === "thermal")
    return "Steady conduction in a homogeneous solid. Unassigned faces are insulated. Constant properties, uniform surface power, internal heat and convection. No radiation or transient effects.";
  if (mode === "modal")
    return "Fixed support, linear elasticity and consistent mass. Isolated part without damping, prestress or attached masses. Normalised shapes show relative motion only.";
  if (mode === "buckling")
    return "Linear bifurcation under proportional dead loading. Perfect geometry and elastic response. Imperfections, yield and post-buckling are excluded. Factors are not safety margins.";
  return "One solid, small strains, linear elasticity. No gravity or contact. Review mesh convergence and local stress peaks before drawing conclusions.";
}
function physicsReport(project: string, part: string, s: Study, r: Result) {
  if (s.physics?.mode === "flow") return flowReport(project, part, s, r);
  const p = s.physics!,
    h = r.thermal,
    m = r.spectrum;
  const lines = [
    "ENGINEERING STUDIO  /  " + studies[p.mode].toUpperCase(),
    project + "  /  " + part + "  /  " + s.name,
    s.last!.date,
    "",
    "MODEL AND INPUTS",
    "One connected solid, part-local axes in mm. " + s.material,
  ];
  const ids = [...s.fixed, ...s.loaded];
  const results: string[] = [];
  if (p.mode === "thermal" && h) {
    ids.push(...p.cooled);
    lines.push(
      "Conductivity [W/(m K)]    " + p.conductivity,
      "Prescribed temperature [°C]    " +
        p.temperature +
        " on " +
        faceList(s.fixed),
      "Total surface input [W]    " +
        p.power +
        " on " +
        faceList(s.loaded) +
        " over " +
        fmt(h.loadArea) +
        " mm²",
      "Total internal heat [W]    " + p.internal,
      "Convection [W/(m² K)]    " +
        p.film +
        " to " +
        p.ambient +
        " °C on " +
        faceList(p.cooled) +
        " over " +
        fmt(h.filmArea) +
        " mm²",
    );
    results.push(
      "Temperature range at interpolation nodes [°C]    " +
        fmt(h.minimum) +
        " to " +
        fmt(h.maximum),
      "Cold point [mm]    " + xyz(h.cold),
      "Hot point [mm]    " + xyz(h.hot),
      "Peak heat flux magnitude at element centres [W/m²]    " +
        fmt(h.peak) +
        " at " +
        xyz(h.atFlux) +
        " mm",
      "Heat removed at prescribed temperature [W]    " + fmt(h.removed),
      "Heat removed by convection [W]    " + fmt(h.convected),
      "Net heat imbalance [W]    " + fmt(h.imbalance),
      "Scaled free residual    " + fmt(h.residual),
    );
  } else if (p.mode !== "thermal" && m?.kind === p.mode) {
    lines.push(
      "E [MPa]    " + s.young + "    Poisson ratio    " + s.poisson,
      "Fixed faces    " + faceList(s.fixed),
    );
    if (p.mode === "modal")
      lines.push(
        "Density [kg/m³]    " + p.density,
        "Half-size refinement faces    " + faceList(s.refine ?? []),
      );
    else
      lines.push(
        "Reference load [N]    " +
          xyz(s.force) +
          " distributed over " +
          faceList(s.loaded),
        "Loaded area [mm²]    " + fmt(r.preload!.area),
        "Reaction [N]    " + xyz(r.preload!.reaction),
        "Static relative residual    " + fmt(r.preload!.residual),
      );
    results.push(
      "Shapes are normalised by peak nodal magnitude. Locations are in part-local mm.",
    );
    m.values.forEach((n, i) =>
      results.push(
        "Mode " +
          (i + 1) +
          "    " +
          fmt(n, 7) +
          (p.mode === "modal"
            ? " Hz"
            : " × reference load    " +
              fmt(n * Math.hypot(...s.force)) +
              " N") +
          "    relative residual " +
          fmt(m.residuals[i]) +
          "    peak at " +
          xyz(m.locations[i]),
      ),
    );
  } else throw Error("Result and study type disagree.");
  for (const i of ids)
    lines.push(
      "F" +
        (i + 1) +
        "  " +
        r.faces[i].kind +
        "  centre [mm] " +
        xyz(r.faces[i].center) +
        "  area [mm²] " +
        fmt(r.faces[i].area),
    );
  if (m?.kind === "modal")
    results.push(
      ...(m.comparison
        ? frequencyReport(m.comparison, s.rotor)
        : ["Vibration mesh changes were not checked."]),
    );
  if (s.rotor && m) results.push(...rotorReport(m.values, s.rotor));
  lines.push(
    "",
    "MESH AND SOLVER",
    "Gmsh 4.13.1 / scikit-fem 11.0.0 / SciPy 1.15.3 " +
      (h ? "sparse direct" : "ARPACK symmetric eigensolver"),
    "Order " + s.order + " tetrahedra, target " + s.size + " mm",
    r.nodes +
      " vertices, " +
      r.elements +
      " elements, " +
      (h ?? m)!.dofs +
      " degrees of freedom",
    "Volume [mm³]    CAD " + fmt(r.volume) + "    mesh " + fmt(r.meshVolume),
    "Minimum quality    " + fmt(r.quality),
    "CAD face signature    " + r.key,
    "",
    "RESULTS",
    ...results,
    "",
    "REVIEW",
    ...diagnostics(r),
    assumptions(p.mode),
    "Review material data, restraints and mesh convergence. Validate against measurements before using these predictions.",
    "",
  );
  return lines.join("\r\n");
}
export function report(project: string, part: string, s: Study, r: Result) {
  if (s.physics && s.key === r.key && s.last)
    return physicsReport(project, part, s, r);
  const q = r.summary;
  if (!q || s.key !== r.key || !s.last) throw Error("Solve before exporting.");
  const lines = [
    "ENGINEERING STUDIO  /  LINEAR STATIC STUDY",
    project + "  /  " + part + "  /  " + s.name,
    s.last.date,
    "",
    "MODEL AND INPUTS",
    "Local axes, mm, N, MPa. One connected solid. Small strain, homogeneous isotropic elasticity.",
    s.material + "   E = " + s.young + " MPa   Poisson ratio = " + s.poisson,
    "Total distributed force [N]    " + xyz(s.force),
    "Fixed faces    " + faceList(s.fixed),
    "Loaded faces    " + faceList(s.loaded),
    "Integrated load area [mm²]    " + fmt(q.loadArea),
    "Half-size refinement faces    " + faceList(s.refine ?? []),
    "Uniform vector traction over all selected faces. All displacement components fixed on supports.",
    ...[...s.fixed, ...s.loaded].map(
      (i) =>
        "F" +
        (i + 1) +
        "  " +
        r.faces[i].kind +
        "   centroid [mm] " +
        xyz(r.faces[i].center) +
        "   area [mm²] " +
        fmt(r.faces[i].area),
    ),
    "",
    "MESH AND SOLVER",
    "Gmsh 4.13.1 / scikit-fem 11.0.0 / SciPy 1.15.3 sparse direct",
    "Straight-sided tetrahedra, displacement order " +
      s.order +
      ", target size " +
      s.size +
      " mm",
    r.nodes +
      " vertices, " +
      r.elements +
      " elements, " +
      q.dofs +
      " degrees of freedom",
    "Volume [mm³]    CAD " + fmt(r.volume) + "    mesh " + fmt(r.meshVolume),
    "Minimum signed inverse condition number    " + fmt(r.quality),
    "CAD face signature    " + s.key,
    "",
    "RESULTS",
    "Peak displacement at interpolation nodes [mm]    " +
      fmt(q.displacement) +
      "   at " +
      xyz(q.atDeflection),
    "Force-weighted mean displacement along load [mm]    " + fmt(q.meanLoaded),
    q.sampling === "corners"
      ? "Unaveraged element corners. Adjacent elements can have different stresses at the same vertex."
      : q.sampling === "constant"
        ? "Constant stress per linear tetrahedron. Locations are representative centres."
        : "Legacy element-centre samples. Recompute before use.",
    "Peak von Mises stress [MPa]    " +
      fmt(q.stress) +
      "   at " +
      xyz(q.atStress),
    ...(q.sampling
      ? [
          "Peak surface von Mises [MPa]    " +
            fmt(q.surfaceStress!) +
            "   at " +
            xyz(q.atSurfaceStress!) +
            "   F" +
            (q.surfaceFace! + 1),
        ]
      : []),
    "Peak absolute principal strain [µε]    " +
      fmt(q.strain * 1e6) +
      (q.atStrain ? "   at " + xyz(q.atStrain) : ""),
    "Reaction [N]    " + xyz(q.reaction),
    "Strain energy [N mm]    " + fmt(q.energy),
    "Relative free residual    " + fmt(q.residual),
    ...probeReport(s, q),
    ...(q.comparison
      ? convergenceReport(q.comparison)
      : ["Mesh convergence was not checked."]),
    "",
    "REVIEW",
    ...diagnostics(r),
    "Check the assigned material, restraints, load areas and mesh convergence.",
    "Peak stresses can be singular near constraints or corners. No contacts, yielding, fatigue, gravity or dynamics.",
    "This analysis cannot certify structural safety or flight readiness.",
  ];
  return lines.join("\r\n") + "\r\n";
}
