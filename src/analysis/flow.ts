import type { Study, Result, Vector } from "./study.ts";
export const fluids = {
  Air: {
    rho: 1.204,
    viscosity: 0.0000181,
    capacity: 1006,
    conductivity: 0.0257,
  },
  Water: { rho: 998, viscosity: 0.001002, capacity: 4182, conductivity: 0.598 },
};
export type Flow = {
  mode: "flow";
  fluid: keyof typeof fluids | "Custom";
  rho: number;
  viscosity: number;
  capacity: number;
  conductivity: number;
  drop: number;
  watts: number;
  inletTemp: number;
  heated: number[];
  iterations: number;
};
export const flowDefaults = (): Flow => ({
  mode: "flow",
  fluid: "Air",
  ...fluids.Air,
  drop: 0.05,
  watts: 0,
  inletTemp: 20,
  heated: [],
  iterations: 12,
});
export type FlowSummary = {
  dofs: number;
  rate: number;
  outRate: number;
  imbalance: number;
  reverse: number;
  mean: number;
  maximum: number;
  atPeak: Vector;
  minimumPressure: number;
  maximumPressure: number;
  reynolds: number;
  diameter: number;
  area: number;
  outArea: number;
  history: number[];
  transport?: {
    stabilised: boolean;
    minimum: number;
    maximum: number;
    atHot: Vector;
    outlet: number;
    advected: number;
    toInlet: number;
    imbalance: number;
    heatedArea: number;
  };
};
export function verifyFlow(s: Study, p: Flow) {
  const num = (x: number, min: number, max = 1e20) =>
    Number.isFinite(x) && x >= min && x <= max;
  if (
    !["Air", "Water", "Custom"].includes(p.fluid) ||
    !num(p.rho, 0.001, 1e5) ||
    !num(p.viscosity, 1e-8, 1e3) ||
    !num(p.capacity, 1, 1e7) ||
    !num(p.conductivity, 1e-5, 1e5) ||
    !num(p.drop, 1e-8, 1e7) ||
    !num(p.watts, 0, 1e7) ||
    !num(p.inletTemp, -273.14, 1e4) ||
    !num(p.iterations, 2, 30) ||
    !Number.isInteger(p.iterations) ||
    s.order !== 2 ||
    s.fixed.length > 1 ||
    s.loaded.length > 1 ||
    !Array.isArray(p.heated) ||
    p.heated.length > 600 ||
    new Set(p.heated).size !== p.heated.length ||
    p.heated.some(
      (i) =>
        !s.key ||
        !Number.isInteger(i) ||
        i < 0 ||
        i >= 600 ||
        s.fixed.includes(i) ||
        s.loaded.includes(i),
    )
  )
    throw Error("Invalid fluid properties, ports or wall conditions.");
  const q = s.last?.flow;
  if (!s.last) return;
  const vec = (a: Vector) =>
    Array.isArray(a) && a.length === 3 && a.every((v) => num(v, -1e20));
  if (
    !q ||
    ![
      q.rate,
      q.outRate,
      q.mean,
      q.maximum,
      q.area,
      q.outArea,
      q.diameter,
    ].every((v) => num(v, 0) && v > 0) ||
    !num(q.imbalance, 0, 1e-5) ||
    Math.abs(q.rate - q.outRate) > 1e-5 * q.rate ||
    !num(q.reverse, 0, 0.01) ||
    !num(q.reynolds, 0, 1500) ||
    !vec(q.atPeak) ||
    !num(q.minimumPressure, -1e20) ||
    !num(q.maximumPressure, q.minimumPressure) ||
    !Array.isArray(q.history) ||
    !q.history.length ||
    q.history.length > p.iterations ||
    !q.history.every((v) => num(v, 0)) ||
    q.history.at(-1)! > 1e-6 ||
    (q.transport !== undefined) !== p.watts > 0
  )
    throw Error("Invalid flow result or convergence history.");
  const t = q.transport;
  if (
    p.watts &&
    (!t ||
      typeof t.stabilised !== "boolean" ||
      !vec(t.atHot) ||
      !num(t.minimum, -273.15) ||
      !num(t.maximum, t.minimum) ||
      !num(t.outlet, -273.15) ||
      !num(t.imbalance, 0, 1e-6) ||
      !num(t.heatedArea, 0) ||
      !num(t.advected, 0) ||
      !num(t.toInlet, -1e20) ||
      Math.abs(p.watts - t.advected - t.toInlet) > 1e-6 * p.watts)
  )
    throw Error("Invalid transport result or energy balance.");
}
export const flowLimits =
  "Steady incompressible laminar flow through one connected fluid volume. Stationary no-slip walls and two planar pressure ports. Constant fluid properties. Wall heat enters the fluid directly. No turbulence, rotating blades, radiation or wall conduction.";
export function flowReport(project: string, part: string, s: Study, r: Result) {
  const f = s.physics,
    q = r.flow,
    t = q?.transport;
  if (f?.mode !== "flow" || !q || !s.last?.flow || r.key !== s.key)
    throw Error("Solve the current flow setup before exporting.");
  const fmt = (n: number) => Number(n.toPrecision(7)),
    xyz = (a: Vector) => a.map(fmt).join(", ");
  const boundary = (indices: number[]) =>
    indices.map((i) => "F" + (i + 1)).join(", ") || "None";
  return [
    "ENGINEERING STUDIO  /  STEADY LAMINAR FLOW",
    project + "  /  " + part + "  /  " + s.name,
    s.last.date,
    "",
    "MODEL AND INPUTS",
    flowLimits,
    "Fluid    " + f.fluid,
    "Density [kg/m³]    " + f.rho,
    "Dynamic viscosity [Pa s]    " + f.viscosity,
    "Inlet    " + boundary(s.fixed) + "    " + f.drop + " Pa gauge",
    "Outlet    " + boundary(s.loaded) + "    0 Pa gauge",
    "Pressure traction uses the velocity-gradient form. Residual port stresses can affect local static pressure.",
    "Inlet temperature [°C]    " + f.inletTemp,
    "Heat capacity [J/(kg K)]    " + f.capacity,
    "Conductivity [W/(m K)]    " + f.conductivity,
    "Wall input [W]    " + f.watts + " on " + boundary(f.heated),
    ...[...s.fixed, ...s.loaded, ...f.heated].map(
      (i) =>
        "F" +
        (i + 1) +
        "    " +
        r.faces[i].kind +
        "    centre [mm] " +
        xyz(r.faces[i].center) +
        "    CAD area [mm²] " +
        fmt(r.faces[i].area),
    ),
    "",
    "MESH AND SOLVER",
    "Gmsh / scikit-fem / SciPy sparse direct. Newton iteration, P2 velocity, P1 pressure.",
    "Target element size [mm]    " + s.size,
    "Tetrahedra    " +
      r.elements +
      "    vertices    " +
      r.nodes +
      "    free flow unknowns    " +
      q.dofs,
    "Minimum mesh quality    " + fmt(r.quality),
    "Volume [mm³]    CAD " + fmt(r.volume) + "    mesh " + fmt(r.meshVolume),
    "CAD face signature    " + r.key,
    "Iteration limit    " + f.iterations,
    "Relative residuals    " + q.history.map(fmt).join(", "),
    "",
    "FLOW RESULTS",
    "Port areas [mm²]    " + fmt(q.area) + " in    " + fmt(q.outArea) + " out",
    "Inlet hydraulic diameter [mm]    " + fmt(q.diameter),
    "Inlet Reynolds number    " + fmt(q.reynolds),
    "Flow [L/min]    " +
      fmt(q.rate * 60000) +
      " in    " +
      fmt(q.outRate * 60000) +
      " out",
    "Mass flow [kg/s]    " + fmt(q.rate * f.rho),
    "Flow imbalance fraction    " + fmt(q.imbalance),
    "Reverse fraction    " + fmt(q.reverse),
    "Mean normal inlet speed [m/s]    " + fmt(q.mean),
    "Peak nodal speed [m/s]    " +
      fmt(q.maximum) +
      "    at [mm] " +
      xyz(q.atPeak),
    "Gauge pressure [Pa]    " +
      fmt(q.minimumPressure) +
      " to " +
      fmt(q.maximumPressure),
    ...(t
      ? [
          "",
          "HEAT TRANSPORT",
          "P1 conservative advection and conduction with streamline stabilisation.",
          t.stabilised
            ? "Conservative edge diffusion applied. Refine the mesh to assess numerical smearing."
            : "No additional edge diffusion.",
          "Heated area [mm²]    " + fmt(t.heatedArea),
          "Bulk outlet [°C]    " + fmt(t.outlet),
          "Fluid range [°C]    " + fmt(t.minimum) + " to " + fmt(t.maximum),
          "Hottest node [mm]    " + xyz(t.atHot),
          "Advected rise [W]    " + fmt(t.advected),
          "Inlet heat loss [W]    " + fmt(t.toInlet),
          "Heat imbalance fraction    " + fmt(t.imbalance),
        ]
      : ["No wall heat applied. Temperature transport was disabled."]),
    "",
    "Review mesh convergence, port placement, laminar assumptions and measured performance before design use.",
    "",
  ].join("\r\n");
}
