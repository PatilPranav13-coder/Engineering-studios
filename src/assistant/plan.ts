import { sizes, type Kind, type Vector } from "../dimensions.ts";
import { templates, type Base, starter, feature } from "./catalog.ts";
import {
  curve,
  commit,
  changed,
  read,
  snapshot,
  tab,
  type Item,
  type Project,
  type Solid,
} from "../model.ts";
import { newSheet, type Sheet } from "../drawing/sheets.ts";
import { evaluate, propagate } from "../parameters.ts";
import { defaultsFor } from "../math.ts";
import { rotorSpacing } from "../assembly.ts";
import { stages } from "../history.ts";
export const actions = [
  ...Object.keys(sizes),
  "Instance",
  "Union",
  "Subtract",
  "Intersect",
  "Fillet",
  "Chamfer",
  "Hole",
  "Linear pattern",
  "Circular pattern",
  "Grid pattern",
] as const;
export const sheets = [
  "Four views",
  "Front",
  "Right",
  "Top",
  "Isometric",
  "Parts list",
  "Section",
  "Exploded",
];
export type Part = {
  name: string;
  kind: string;
  dims?: Record<string, number>;
  position?: Vector;
  rotation?: Vector;
  color?: string;
  component?: string;
  density?: number;
  sources?: string[];
};
export type Change = { target: string; field: string; value: number | string };
export type Plan = {
  base: Base;
  name?: string;
  seats?: number;
  range?: number;
  gross?: number;
  add?: Part[];
  change?: Change[];
  drawing?: string;
  equation?: { expression: string; min: number; max: number };
  scan?: boolean;
  clearance?: number;
  payload?: number;
  motorThrust?: number;
  armForce?: number;
  armHeat?: number;
  armModes?: number;
  armCompression?: number;
};
export type Proposal = {
  model: Project;
  changes: string[];
  notes: string[];
  ids: string[];
};
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function keys(v: unknown, list: string[]) {
  if (!record(v) || Object.keys(v).some((k) => !list.includes(k)))
    throw Error("Unexpected design fields. Rephrase the request.");
}
const numeric = (v: unknown, limit = 1e5) =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit;
const label = (v: unknown) =>
  typeof v === "string" &&
  v.trim().length > 0 &&
  v.length <= 100 &&
  !/[\x00-\x1f]/.test(v);
const vector = (v: number[]) =>
  Array.isArray(v) && v.length === 3 && v.every((x) => numeric(x));
const colour = (s: unknown) =>
  typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
export function validatePlan(p: Plan) {
  keys(p, [
    "base",
    "name",
    "add",
    "change",
    "drawing",
    "scan",
    "clearance",
    "equation",
    "armForce",
    "armHeat",
    "armModes",
    "armCompression",
    "payload",
    "motorThrust",
    "seats",
    "range",
    "gross",
  ]);
  if (
    !templates.includes(p.base) ||
    (p.name !== undefined && !label(p.name)) ||
    (p.drawing !== undefined && !sheets.includes(p.drawing)) ||
    (p.scan !== undefined && typeof p.scan !== "boolean")
  )
    throw Error("Unsupported design or drawing request.");
  for (const k of [
    "seats",
    "range",
    "gross",
    "clearance",
    "armForce",
    "armHeat",
    "armModes",
    "armCompression",
    "payload",
    "motorThrust",
  ] as const)
    if (p[k] !== undefined && !numeric(p[k])) throw Error("Invalid " + k);
  if (p.clearance !== undefined && (p.clearance < 0 || p.clearance > 1000))
    throw Error("Provide a non-negative clearance up to 1,000 mm.");
  if (
    p.armModes !== undefined &&
    (!Number.isInteger(p.armModes) || p.armModes < 1 || p.armModes > 8)
  )
    throw Error("Choose one to eight vibration modes.");
  if (
    (p.armHeat !== undefined && p.armHeat <= 0) ||
    (p.armCompression !== undefined && p.armCompression <= 0)
  )
    throw Error("Supply a positive heat input or compressive reference load.");
  if (p.armForce === 0) throw Error("Specify a nonzero force.");
  if (
    (p.add !== undefined && (!Array.isArray(p.add) || p.add.length > 40)) ||
    (p.change !== undefined &&
      (!Array.isArray(p.change) || p.change.length > 80))
  )
    throw Error("Use up to 40 new parts and 80 changes per step.");
  for (const a of p.add ?? []) {
    keys(a, [
      "name",
      "kind",
      "dims",
      "position",
      "rotation",
      "color",
      "component",
      "density",
      "sources",
    ]);
    if (
      !actions.includes(a.kind) ||
      !label(a.name) ||
      (a.component !== undefined && !label(a.component)) ||
      (a.color !== undefined && !colour(a.color)) ||
      (a.density !== undefined && !numeric(a.density, 1e7)) ||
      (a.position !== undefined && !vector(a.position)) ||
      (a.rotation !== undefined && !vector(a.rotation))
    )
      throw Error("Invalid part name, type, appearance or position.");
    if (
      a.sources !== undefined &&
      (!Array.isArray(a.sources) ||
        a.sources.length > 2 ||
        !a.sources.every(label))
    )
      throw Error("Invalid feature inputs.");
    if (
      a.dims !== undefined &&
      (!record(a.dims) ||
        Object.entries(a.dims).some(
          ([k, v]) => !/^[A-Z][a-zA-Z0-9]*$/.test(k) || !numeric(v),
        ))
    )
      throw Error("Invalid part dimensions.");
  }
  for (const c of p.change ?? []) {
    keys(c, ["target", "field", "value"]);
    if (
      !label(c.target) ||
      !label(c.field) ||
      !(numeric(c.value) || (c.field === "color" && colour(c.value)))
    )
      throw Error("Invalid edit. Use a numeric dimension or a hex colour.");
  }
  if (p.equation !== undefined) {
    keys(p.equation, ["expression", "min", "max"]);
    if (
      typeof p.equation.expression !== "string" ||
      p.equation.expression.length > 240 ||
      !numeric(p.equation.min) ||
      !numeric(p.equation.max) ||
      p.equation.min >= p.equation.max
    )
      throw Error("Invalid equation range.");
  }
  return p;
}
function find(items: Item[], name: string, selection?: string) {
  const candidates = items.filter((i) =>
    name === "$selected"
      ? i.id === selection
      : i.name.toLowerCase() === name.toLowerCase(),
  );
  if (candidates.length !== 1 || candidates[0].type !== "Body")
    throw Error("Choose one unambiguous solid for " + name + ".");
  return candidates[0];
}
function dim(k: string, part: Solid) {
  const field = Object.keys(part.dims).find(
    (x) => x.toLowerCase() === k.toLowerCase(),
  );
  if (!field) throw Error(part.name + " has no " + k + " dimension.");
  return field;
}
function val(p: Project, name: string) {
  return evaluate(p.document.parameters).get(name.toLowerCase())?.value;
}
function parameter(p: Project, key: string, n: number, changes: string[]) {
  const d = p.document,
    prop = d.parameters.find((i) => i.name.toLowerCase() === key.toLowerCase());
  if (!prop) throw Error("No parameter named " + key);
  if (/[A-Za-z_]/.test(prop.formula.replace(/\b(mm|cm|in|deg|rad|m)\b/gi, "")))
    throw Error(
      prop.name + " is derived. Edit its driving parameter in Parameters.",
    );
  const next = n + (prop.unit ? " " + prop.unit : "");
  changes.push(prop.name + "   " + prop.formula + " → " + next);
  prop.formula = next;
}
export async function propose(
  plan: Plan,
  current: Project,
  selected: string | undefined,
  solve: Parameters<typeof propagate>[2],
  fit: Parameters<typeof propagate>[3],
): Promise<Proposal> {
  validatePlan(plan);
  const { base } = plan;
  let p = starter(
    base,
    {
      seats: plan.seats ?? 40,
      range: plan.range ?? 300,
      gross: plan.gross ?? 12000,
    },
    current,
  );
  const d = p.document,
    items = d.items,
    changes: string[] = [],
    notes: string[] = [],
    ids: string[] = [];
  if (d.rollback && (plan.add?.length || plan.equation))
    throw Error("Roll forward before adding features.");
  if (base !== "Current" && base !== "Empty")
    changes.push("Start from " + base + " · " + items.length + " features");
  if (base !== "Current" && plan.name) p.name = plan.name;
  for (const a of plan.add ?? []) {
    const deps = (a.sources ?? []).map((n) => find(items, n, selected));
    if (Object.hasOwn(sizes, a.kind) && deps.length)
      throw Error("Primitives cannot have source bodies.");
    const newName = a.name;
    const it = feature(
      items,
      a.kind as Solid["kind"],
      newName,
      {},
      a.position ?? [0, 0, 0],
      deps,
      a.color,
    );
    if (a.rotation) it.rotation = a.rotation;
    if (a.component) it.component = a.component;
    if (a.density !== undefined) it.density = a.density;
    for (const [key, value] of Object.entries(a.dims ?? {}))
      it.dims[dim(key, it)] = value;
    const defaults = Object.keys(it.dims).filter(
      (k) => !Object.hasOwn(a.dims ?? {}, k),
    );
    if (defaults.length)
      notes.push(
        newName +
          " defaults · " +
          defaults.map((k) => k + " " + it.dims[k]).join(", "),
      );
    changes.push(
      "Add " +
        newName +
        " · " +
        a.kind +
        "  " +
        Object.entries(it.dims)
          .map(([k, v]) => k + " " + v)
          .join(", ") +
        " at (" +
        it.position.join(", ") +
        ")",
    );
    ids.push(it.id);
  }
  if (plan.equation) {
    const { expression, min, max } = plan.equation;
    const surface = /^\s*z\s*=/i.test(expression);
    const f = {
      ...defaultsFor(surface ? "Surface" : "Cartesian"),
      min,
      max,
      expression: surface
        ? expression.replace(/^\s*z\s*=\s*/i, "")
        : expression,
      ...(surface ? { low: min, high: max } : {}),
    };
    const c = curve(f);
    items.push(c);
    ids.push(c.id);
    changes.push("Plot " + expression + " · " + min + " to " + max);
  }
  for (const edit of plan.change ?? []) {
    const { target, field, value } = edit;
    if (target === "$parameter") {
      parameter(p, field, Number(value), changes);
      continue;
    }
    const it = find(items, target, selected);
    if (field === "color") {
      it.color = String(value);
      changes.push(it.name + " · colour " + value);
    } else {
      const key = /^(position|rotation)[012]$/.test(field)
        ? field
        : dim(field, it);
      const binding = d.bindings.find(
        (b) => b.item === it.id && b.field === key,
      );
      if (binding)
        throw Error(
          it.name +
            " · " +
            key +
            " is driven by " +
            binding.formula +
            ". Edit the parameter instead.",
        );
      if (!Object.hasOwn(it.dims, key)) {
        if (d.joints?.some((j) => j.child === it.id))
          throw Error("This part is positioned by a joint. Edit it in Motion.");
        it[key.startsWith("position") ? "position" : "rotation"][
          Number(key.at(-1))
        ] = Number(value);
      } else it.dims[key] = Number(value);
      changes.push(it.name + " · " + key + " → " + value);
    }
    it.modified = new Date().toISOString();
    ids.push(it.id);
  }
  if (plan.payload !== undefined || plan.motorThrust !== undefined) {
    if (
      rotorSpacing(items).list.length !== 4 ||
      val(p, "Wheelbase") === undefined
    )
      throw Error("Payload and thrust estimates require a quadcopter.");
    for (const [key, n] of [
      ["Payload_g", plan.payload],
      ["Motor_thrust_N", plan.motorThrust],
    ] as const) {
      if (n === undefined) continue;
      if (n < 0 || (key === "Motor_thrust_N" && n === 0))
        throw Error("Use a non-negative payload and positive thrust.");
      if (d.parameters.some((v) => v.name === key))
        parameter(p, key, n, changes);
      else {
        d.parameters.push({ name: key, formula: String(n), unit: "" });
        changes.push("Set " + key + " to " + n);
      }
    }
  }
  if (plan.clearance !== undefined) {
    const diameter = val(p, "Prop_Diameter"),
      span = val(p, "Wheelbase");
    if (!diameter || !span || rotorSpacing(items).list.length !== 4)
      throw Error("Clearance sizing needs the Kestrel quadcopter parameters.");
    const target = Math.max(
      span,
      Math.ceil(Math.SQRT2 * (diameter + plan.clearance) * 100) / 100,
    );
    if (target !== span) parameter(p, "Wheelbase", target, changes);
    notes.push(
      "Sizing uses diagonal wheelbase ÷ √2 minus propeller diameter. Target gap ≥ " +
        plan.clearance +
        " mm. Check pack and frame interference separately.",
    );
  }
  if (plan.drawing) {
    const list = (d.sheets ??= []);
    if (list.length >= 32) throw Error("The project already has 32 sheets.");
    list.push({
      ...newSheet(p.name, list.length + 1),
      template: plan.drawing as Sheet["template"],
    });
    changes.push("Add " + plan.drawing + " sheet · press D after applying");
  }
  if (!items.length)
    throw Error("Describe a solid or assembly to create first.");
  if (base === "City bus") {
    const energy = val(p, "Energy_kWh")!;
    notes.push(
      (plan.seats ?? 40) +
        " seat envelopes · " +
        (plan.range ?? 300) +
        " km target · " +
        (plan.gross ?? 12000) +
        " kg gross target. Assumed 1.2 kWh/km, 85% usable and 210 Wh/L give " +
        energy.toFixed(1) +
        " kWh nominal. No verified range or mass budget. Check actual duty cycle, axle loads, battery clearance and access.",
    );
    const pack = items.find(
      (i): i is Solid => i.name === "Battery volume allowance",
    );
    if (pack && pack.dims.Height > 730)
      notes.push(
        "Battery volume exceeds the floor clearance. Revise the packaging assumptions.",
      );
  }
  if (base === "Inline four")
    notes.push(
      "Swept volume = π × bore² × stroke for four cylinders. Bore " +
        val(p, "Cylinder_bore")!.toFixed(3) +
        " mm. Simplified pistons and block only. Define crank geometry, clearance and materials separately.",
    );
  if (val(p, "Speed_ratio") !== undefined)
    notes.push(
      "Signed speed ratio " +
        val(p, "Speed_ratio")?.toFixed(4) +
        ". Confirm torque, module, tolerances and lubrication.",
    );
  if (
    base === "Bracket" &&
    (val(p, "Wall")! >= Math.min(val(p, "Height")!, val(p, "Depth")! / 2) ||
      val(p, "Hole_size")! >=
        Math.min(val(p, "Width")! / 2, val(p, "Depth")! / 2))
  )
    throw Error("Bracket dimensions leave no room for walls or holes.");
  if (base === "Tube" && val(p, "Inside")! >= val(p, "Outside")!)
    throw Error("The bore must be smaller than the outer diameter.");
  if (
    !changes.length &&
    !plan.scan &&
    plan.clearance === undefined &&
    plan.armForce === undefined &&
    plan.armHeat === undefined &&
    plan.armModes === undefined &&
    plan.armCompression === undefined
  )
    throw Error(
      "No supported changes found. Specify a dimension and value or choose a starter.",
    );
  const built = await propagate(items, d, solve, fit);
  const model = commit(
    tab(current),
    changed(p, { document: changed(d, { items: built }) }),
    ids,
  ).doc;
  const fresh = read(snapshot(model));
  const spacing = rotorSpacing(
    stages(fresh.document.items, fresh.document).active,
  );
  if (spacing.pairs.length) {
    const gap = spacing.pairs[0].gap;
    notes.push(
      "Minimum nominal rotor gap " +
        gap.toFixed(2) +
        " mm." +
        (gap <= 0
          ? " Sweeps overlap. Increase wheelbase or reduce propeller diameter."
          : ""),
    );
    if (plan.clearance !== undefined && gap < plan.clearance - 1e-5)
      throw Error(
        "The requested gap was not achieved. Check the joint positions.",
      );
    notes.push(
      "Geometry only. Confirm thrust, battery, payload, fasteners and tolerances. No flight prediction.",
    );
  }
  if ((base !== "Current" && base !== "Empty") || plan.add?.length)
    notes.push(
      "Unspecified features use starter dimensions. Inspect the feature list before applying.",
    );
  return { model: fresh, changes, notes, ids };
}
