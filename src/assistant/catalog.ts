import {
  solid,
  project,
  type Item,
  type Project,
  type Solid,
} from "../model.ts";
import type { Vector } from "../dimensions.ts";
import { quadcopter } from "../quad.ts";
import { gearbox } from "../gearbox.ts";
import { example } from "../model.ts";
import { amount, evaluate, type Unit } from "../parameters.ts";

export const templates = [
  "Empty",
  "Quadcopter",
  "Gearbox",
  "Flange assembly",
  "Inline four",
  "City bus",
  "Bracket",
  "Tube",
  "Cooling duct",
  "Current",
] as const;
export type Base = (typeof templates)[number];
export function feature(
  items: Item[],
  kind: Solid["kind"],
  name: string,
  dims: Record<string, number>,
  position: Vector = [0, 0, 0],
  sources: Item[] = [],
  color = "#8ca8c6",
) {
  const it = solid(kind, name, 0, color);
  Object.assign(it.dims, dims);
  it.position = position;
  it.dependencies = sources.map((s) => s.id);
  if (kind !== "Instance")
    for (const s of sources) {
      s.visible = false;
      s.hiddenByFeature = true;
    }
  items.push(it);
  return it;
}
function parts(name: string) {
  const p = project(name),
    d = p.document;
  const parameter = (name: string, value: number | string, unit: Unit = "mm") =>
    d.parameters.push({
      name,
      unit,
      formula:
        typeof value === "string"
          ? value
          : String(value) + (unit ? " " + unit : ""),
    });
  const add = (
    kind: Solid["kind"],
    name: string,
    dims: Record<string, string>,
    pos: [string, string, string],
    sources: Solid[] = [],
    color?: string,
  ) => {
    const it = feature(d.items, kind, name, {}, [0, 0, 0], sources, color),
      values = evaluate(d.parameters);
    for (const [field, formula] of Object.entries(dims)) {
      it.dims[field] = amount(formula, "mm", values);
      d.bindings.push({ item: it.id, field, formula });
    }
    pos.forEach((formula, i) => {
      it.position[i] = amount(formula, "mm", values);
      d.bindings.push({ item: it.id, field: "position" + i, formula });
    });
    return it;
  };
  return { p, add, parameter };
}
const origin: [string, string, string] = ["0", "0", "0"];
export function coolingDuct() {
  const { p, add, parameter } = parts("Kestrel · Controller cooling duct");
  parameter("Length", 40);
  parameter("Width", 14);
  parameter("Height", 5);
  parameter("Pin_diameter", 3);
  parameter("Pin_offset", 0);
  parameter("Wall", 1.5);
  const fluid = add(
    "Box",
    "Channel envelope",
    { Width: "Length", Depth: "Width", Height: "Height" },
    origin,
  );
  const hole = add(
    "Cylinder",
    "Pin exclusion",
    { Radius: "Pin_diameter / 2", Height: "Height + 2 mm" },
    ["0", "Pin_offset", "-1 mm"],
  );
  const passage = add(
    "Subtract",
    "Air passage",
    {},
    origin,
    [fluid, hole],
    "#57b6dc",
  );
  passage.component = "Fluid domain";
  const cap = { Width: "Length", Depth: "Width + 2 * Wall", Height: "Wall" };
  for (const [name, z] of [
    ["Heated base", "-Wall"],
    ["Lid", "Height"],
  ]) {
    const face = add(
      "Box",
      name,
      cap,
      ["0", "0", z],
      [],
      name === "Lid" ? "#8da0ba" : "#db8f45",
    );
    face.component = "Housing";
    if (name === "Lid") face.visible = false;
  }
  for (const sign of [-1, 1])
    add(
      "Box",
      sign === 1 ? "Left rail" : "Right rail",
      { Width: "Length", Depth: "Wall", Height: "Height" },
      ["0", sign + " * (Width + Wall) / 2", "0"],
      [],
      "#778da8",
    ).component = "Housing";
  add(
    "Cylinder",
    "Support pin",
    { Radius: "Pin_diameter / 2", Height: "Height" },
    ["0", "Pin_offset", "0"],
    [],
    "#f3a952",
  ).component = "Housing";
  return p;
}
function tube() {
  const { p, add, parameter } = parts("Hollow tube");
  parameter("Outside", 40);
  parameter("Inside", 30);
  parameter("Tube_length", 80);
  const a = add(
    "Cylinder",
    "Outer cylinder",
    { Radius: "Outside / 2", Height: "Tube_length" },
    origin,
  );
  const b = add(
    "Cylinder",
    "Bore cutter",
    { Radius: "Inside / 2", Height: "Tube_length + 2 mm" },
    ["0", "0", "-1 mm"],
  );
  add("Subtract", "Tube", {}, origin, [a, b]);
  return p;
}
function bracket() {
  const { p, add, parameter } = parts("Angle bracket");
  parameter("Width", 60);
  parameter("Depth", 48);
  parameter("Height", 55);
  parameter("Wall", 5);
  parameter("Hole_size", 6);
  const foot = add(
    "Box",
    "Foot",
    { Width: "Width", Depth: "Depth", Height: "Wall" },
    origin,
  );
  const wall = add(
    "Box",
    "Upright",
    { Width: "Width", Depth: "Wall", Height: "Height" },
    ["0", "(Wall - Depth) / 2", "0"],
  );
  let body = add("Union", "Angle", {}, origin, [foot, wall]);
  for (const x of ["-Width / 4", "Width / 4"]) {
    const drill = add(
      "Cylinder",
      "Drill " + (x.startsWith("-") ? "left" : "right"),
      { Radius: "Hole_size / 2", Height: "Wall + 2 mm" },
      [x, "Depth / 6", "-1 mm"],
    );
    body = add(
      "Subtract",
      x.startsWith("-") ? "Drilled angle" : "Bracket",
      {},
      origin,
      [body, drill],
      "#5798be",
    );
  }
  return p;
}
function engine() {
  const { p, add, parameter } = parts("Inline four · packaging model");
  parameter("Displacement_cc", 2000, "");
  parameter("Stroke", 86);
  parameter(
    "Cylinder_bore",
    "sqrt(Displacement_cc * 1000 / (pi * (Stroke / 1 mm))) * 1 mm",
  );
  parameter("Pitch", "Cylinder_bore + 12 mm");
  let block = add(
    "Box",
    "Block blank",
    { Width: "Pitch * 4", Depth: "Pitch + 20 mm", Height: "Stroke + 48 mm" },
    origin,
  );
  for (let i = 0; i < 4; i++) {
    const x = i - 1.5 + " * Pitch";
    const cutter = add(
      "Cylinder",
      "Bore " + (i + 1),
      { Radius: "Cylinder_bore / 2", Height: "Stroke + 50 mm" },
      [x, "0", "-1 mm"],
    );
    block = add(
      "Subtract",
      i === 3 ? "Cylinder block" : "Cut " + (i + 1),
      {},
      origin,
      [block, cutter],
      "#567897",
    );
    add(
      "Cylinder",
      "Piston " + (i + 1),
      { Radius: "Cylinder_bore / 2 - 0.1 mm", Height: "32 mm" },
      [x, "0", i === 0 || i === 3 ? "Stroke + 6 mm" : "6 mm"],
      [],
      "#f2ad4e",
    ).component = "Pistons";
  }
  return p;
}
function bus(seats: number, range: number, gross: number) {
  if (
    !Number.isInteger(seats) ||
    seats < 4 ||
    seats > 52 ||
    range < 1 ||
    range > 2000 ||
    gross < 1000 ||
    gross > 50000
  )
    throw Error(
      "Bus layout supports 4–52 seats, 1–2,000 km and 1,000–50,000 kg gross target.",
    );
  const { p, parameter, add } = parts("City bus · packaging model");
  parameter("Seat_pitch", 760);
  parameter("Cabin_width", 2480);
  parameter("Target_range_km", range, "");
  parameter("Gross_target_kg", gross, "");
  parameter("Consumption_kWh_km", 1.2, "");
  parameter("Usable_fraction", 0.85, "");
  parameter(
    "Energy_kWh",
    "Target_range_km * Consumption_kWh_km / Usable_fraction",
    "",
  );
  parameter("Wheel_radius", 465);
  const rows = Math.ceil(seats / 4);
  // Divide the floor into two panels so long coaches stay inside the per-feature dimension limit.
  parameter("Body_length", Math.max(6000, rows * 760 + 3550));
  for (const side of [-1, 1]) {
    const x = side + " * Body_length / 4";
    add(
      "Box",
      "Floor " + (side === 1 ? "front" : "rear"),
      { Width: "Body_length / 2", Depth: "Cabin_width", Height: "130 mm" },
      [x, "0", "980 mm"],
      [],
      "#507491",
    ).component = "Chassis";
    add(
      "Box",
      "Roof " + (side === 1 ? "front" : "rear"),
      { Width: "Body_length / 2", Depth: "Cabin_width", Height: "85 mm" },
      [x, "0", "3150 mm"],
      [],
      "#d6e6f4",
    ).component = "Roof";
    for (const axle of [-1, 1]) {
      const wheel = add(
        "Cylinder",
        "Wheel " +
          (axle === 1 ? "front " : "rear ") +
          (side === 1 ? "left" : "right"),
        { Radius: "Wheel_radius", Height: "280 mm" },
        [
          axle + " * Body_length * 0.31",
          side === 1 ? "Cabin_width / 2" : "280 mm - Cabin_width / 2",
          "Wheel_radius",
        ],
        [],
        "#314258",
      );
      wheel.rotation[0] = 90;
      wheel.component = "Axles";
      const post = add(
        "Box",
        "Cabin pillar " + axle + " " + side,
        { Width: "100 mm", Depth: "80 mm", Height: "2040 mm" },
        [
          axle + " * (Body_length / 2 - 50 mm)",
          side + " * (Cabin_width / 2 - 40 mm)",
          "1110 mm",
        ],
      );
      post.component = "Frame";
    }
  }
  const battery = add(
    "Box",
    "Battery volume allowance",
    {
      Width: "Body_length * 0.41",
      Depth: "1800 mm",
      Height:
        "Energy_kWh * 1000000000 mm / (210 * (Body_length / 1 mm) * 0.41 * 1800)",
    },
    ["0", "0", "250 mm"],
    [],
    "#37aba4",
  );
  battery.component = "Energy storage";
  for (let i = 0; i < seats; i++) {
    const x = "(" + (Math.floor(i / 4) - (rows - 1) / 2) + ") * Seat_pitch",
      y = [-915, -455, 455, 915][i % 4] + " mm";
    add(
      "Box",
      "Seat " + (i + 1),
      { Width: "440 mm", Depth: "425 mm", Height: "460 mm" },
      [x, y, "1110 mm"],
      [],
      "#2684c9",
    ).component = "Seat envelopes";
  }
  return p;
}
export function starter(
  base: Base,
  args: Record<string, number>,
  doc: Project,
) {
  switch (base) {
    case "Current":
      return structuredClone(doc);
    case "Quadcopter":
      return quadcopter();
    case "Gearbox":
      return gearbox();
    case "Flange assembly":
      return example();
    case "Cooling duct":
      return coolingDuct();
    case "Tube":
      return tube();
    case "Bracket":
      return bracket();
    case "Inline four":
      return engine();
    case "City bus":
      return bus(args.seats ?? 40, args.range ?? 300, args.gross ?? 12000);
    case "Empty":
      return project("Concept");
  }
}
