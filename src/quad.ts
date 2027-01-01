import { makeJoint, solveJoints } from "./joints.ts";
import { project, solid, type Solid } from "./model.ts";
import type { Kind, Dimensions, Vector } from "./dimensions.ts";
import { amount, evaluate, type Unit } from "./parameters.ts";
import { unitsFor, validateGraph } from "./operations.ts";
// Nominal layout and illustrative effective densities. No flight performance is inferred.
export function quadcopter(wheelbase = 250, diameter = 140, bladeCount = 2) {
  const doc = project("Kestrel · X4"),
    d = doc.document;
  d.joints = [];
  const variable = (name: string, formula: string, unit: Unit = "mm") =>
    d.parameters.push({ name, formula, unit });
  variable("Wheelbase", wheelbase + " mm");
  variable("Prop_Diameter", diameter + " mm");
  variable("Blade_Count", String(bladeCount), "");
  variable("Pitch_Angle", "22 deg", "°");
  variable("Arm_Width", "14 mm");
  variable("Arm_Thickness", "5 mm");
  variable("Motor_Height", "18 mm");
  variable("Pack_Length", "78 mm");
  variable("Pack_Height", "23 mm");
  variable("Mount_PCD", "16 mm");
  variable("Root", "20 mm * sqrt(2) - 10 mm");
  variable("Hub_XY", "Wheelbase / (2 * sqrt(2))");
  variable("Top_Z", "3 mm + Arm_Thickness");
  variable("Rotor_Z", "Top_Z + Motor_Height + 4 mm");
  const values = evaluate(d.parameters);
  let component = "Frame";
  const graphite = "#47556c",
    dark = "#253348",
    metal = "#a6bccf",
    orange = "#ff9637",
    blue = "#218ade",
    light = "#d7e1e8";
  const add = (
    kind: Kind,
    name: string,
    position: Vector,
    color: string,
    density: number,
    dims: Dimensions = {},
    angle = 0,
  ) => {
    const it = solid(kind, name, 0, color);
    it.density = density;
    it.component = component;
    Object.assign(it.dims, dims);
    it.position = position;
    it.rotation[2] = angle;
    d.items.push(it);
    return it;
  };
  const instance = (
    src: Solid,
    name: string,
    position: Vector,
    angle = 0,
    color = src.color,
  ) => {
    const it = solid("Instance", name, 0, color);
    it.dependencies = [src.id];
    it.component = component;
    it.position = position;
    it.rotation[2] = angle;
    d.items.push(it);
    return it;
  };
  const link = (it: Solid, expr: Record<string, string>) => {
    for (const [field, formula] of Object.entries(expr)) {
      const value = amount(
        formula,
        field.startsWith("position") ? "mm" : unitsFor(it.kind, field),
        values,
      );
      if (field.startsWith("position"))
        it.position[Number(field.slice(-1))] = value;
      else it.dims[field] = value;
      d.bindings.push({ item: it.id, field, formula });
    }
    return it;
  };
  const bottom = add("Frame plate", "Lower deck", [0, 0, 0], graphite, 1550);
  link(instance(bottom, "Upper deck", [0, 0, 8], 0, dark), {
    position2: "Top_Z",
  });
  let arm: Solid | undefined,
    motor: Solid | undefined,
    nut: Solid | undefined,
    pin: Solid | undefined,
    bolt: Solid | undefined;
  const props: Solid[] = [];
  for (const [index, label] of [
    "Rear right",
    "Rear left",
    "Front left",
    "Front right",
  ].entries()) {
    component = label;
    const angle = index * 90 + 45,
      x = [0, 3].includes(index) ? "" : "-",
      y = index < 2 ? "" : "-";
    const hub = { position0: x + "Hub_XY", position1: y + "Hub_XY" };
    const base = {
      position0: x + "Root / sqrt(2)",
      position1: y + "Root / sqrt(2)",
    };
    const boom = arm
      ? instance(arm, label + " arm", [0, 0, 3], angle)
      : link(
          add(
            "Motor arm",
            label + " arm",
            [0, 0, 3],
            graphite,
            1550,
            {},
            angle,
          ),
          {
            Length: "Wheelbase / 2 - Root",
            Width: "Arm_Width",
            Thickness: "Arm_Thickness",
            BoltCircle: "Mount_PCD",
          },
        );
    link(boom, base);
    arm ??= boom;
    const can = motor
      ? instance(motor, label + " motor", [0, 0, 0], angle)
      : link(add("Motor", label + " motor", [0, 0, 0], dark, 3350, {}, angle), {
          Height: "Motor_Height",
          BoltCircle: "Mount_PCD",
        });
    link(can, { ...hub, position2: "Top_Z" });
    motor ??= can;
    const side = index % 2,
      spin = side ? "CCW" : "CW",
      title = label + " rotor · " + spin,
      clocking = [18, 72, 42, 157][index];
    const rotor = props[side]
      ? instance(props[side], title, [0, 0, 0], clocking)
      : link(
          add(
            "Propeller",
            title,
            [0, 0, 0],
            side ? blue : "#48b5c5",
            1200,
            {},
            clocking,
          ),
          {
            Diameter: "Prop_Diameter",
            Blades: "Blade_Count",
            Twist: side ? "-Pitch_Angle" : "Pitch_Angle",
          },
        );
    props[side] ??= rotor;
    link(rotor, { ...hub, position2: "Rotor_Z" });
    const cap = nut
      ? instance(nut, label + " cap", [0, 0, 0], angle)
      : add(
          "Prism",
          label + " cap",
          [0, 0, 0],
          orange,
          2700,
          { Sides: 6, Height: 3, Radius: 4.3 },
          angle,
        );
    nut ??= cap;
    link(cap, { ...hub, position2: "Rotor_Z + 3 mm" });
    const bearing = makeJoint(can, rotor);
    bearing.fromTop = true;
    bearing.anchor = [0, 0, 4];
    bearing.min = -720;
    bearing.max = 720;
    if (index > 0) {
      bearing.driver = props[0].id;
      bearing.ratio = side ? -1 : 1;
    }
    d.joints.push(bearing, makeJoint(rotor, cap, "Fixed"));
    const xy: Vector = [x ? -20 : 20, y ? -20 : 20, 0];
    const shank = pin
      ? instance(pin, label + " pin", [...xy])
      : link(
          add("Cylinder", label + " pin", [...xy], metal, 7800, {
            Radius: 1.5,
            Height: 11,
          }),
          { Height: "Top_Z + 3 mm" },
        );
    pin ??= shank;
    const head = bolt
      ? instance(bolt, label + " bolt", [...xy], angle)
      : add(
          "Prism",
          label + " bolt",
          [...xy],
          orange,
          7800,
          { Sides: 6, Radius: 2.7, Height: 2 },
          angle,
        );
    bolt ??= head;
    link(head, { position2: "Top_Z + 3 mm" });
  }
  component = "Electronics";
  link(
    add("Rounded box", "Controller envelope", [0, 0, 0], "#158777", 1700, {
      Width: 34,
      Depth: 62,
      Height: 2,
      Radius: 0.6,
    }),
    { position2: "Top_Z + 3 mm" },
  );
  link(
    add("Rounded box", "Battery pack", [0, 0, 0], light, 1850, {
      Width: 34,
      Radius: 3.5,
    }),
    { Height: "Pack_Height", Depth: "Pack_Length", position2: "Top_Z + 5 mm" },
  );
  const band = link(
    add("Rounded box", "Front strap", [0, -21, 0], orange, 1100, {
      Width: 37,
      Depth: 8,
      Height: 1.6,
      Radius: 0.6,
    }),
    { position2: "Top_Z + 5 mm + Pack_Height" },
  );
  link(instance(band, "Rear strap", [0, 21, 0]), {
    position2: "Top_Z + 5 mm + Pack_Height",
  });
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      link(
        add(
          "Box",
          "Strap return " + (x < 0 ? "L" : "R") + (y < 0 ? "F" : "R"),
          [x * 17.75, y * 21, 0],
          orange,
          1100,
          { Width: 1.5, Depth: 8 },
        ),
        { Height: "Pack_Height", position2: "Top_Z + 5 mm" },
      );
  link(
    add("Rounded box", "Charge indicator", [0, 0, 0], dark, 1200, {
      Width: 12,
      Depth: 16,
      Height: 1,
      Radius: 0.45,
    }),
    { position2: "Top_Z + 5 mm + Pack_Height" },
  );
  for (let n = 0; n < 3; n++)
    link(
      add(
        "Box",
        "Status strip " + (n + 1),
        [0, 4 * n - 4, 0],
        "#37d399",
        1300,
        { Width: 7, Depth: 2, Height: 0.3 },
      ),
      { position2: "Top_Z + 6 mm + Pack_Height" },
    );
  component = "Camera";
  add("Rounded box", "Camera body", [0, -25, -20], graphite, 1700, {
    Width: 24,
    Depth: 22,
    Height: 20,
    Radius: 3,
  });
  add("Cylinder", "Lens barrel", [0, -36, -10], dark, 1600, {
    Radius: 8,
    Height: 8,
  }).rotation[0] = 90;
  add("Cylinder", "Lens glass", [0, -44, -10], blue, 2300, {
    Radius: 6,
    Height: 1,
  }).rotation[0] = 90;
  component = "Landing gear";
  for (const x of [-1, 1]) {
    const tag = x < 0 ? "Left" : "Right";
    add("Rounded box", tag + " skid", [x * 24, 0, -30], graphite, 1150, {
      Width: 6,
      Depth: 86,
      Height: 5,
      Radius: 2,
    });
    for (const y of [-1, 1])
      add(
        "Cylinder",
        tag + (y < 0 ? " front" : " rear") + " leg",
        [x * 24, y * 26, -25],
        metal,
        1500,
        { Radius: 2.4, Height: 25 },
      );
  }
  d.items = solveJoints(d.items, d.joints);
  validateGraph(d.items);
  return doc;
}
