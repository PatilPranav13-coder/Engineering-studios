import { solid, project, type Solid } from "./model.ts";
import { makeJoint, solveJoints, resolveFrames, type Joint } from "./joints.ts";
import type { Vector } from "./dimensions.ts";

export function gearbox() {
  const p = project("Spur reducer"),
    d = p.document;
  d.parameters = [
    { name: "Pinion_teeth", formula: "20", unit: "" },
    { name: "Output_teeth", formula: "40", unit: "" },
    { name: "Gear_module", formula: "2 mm", unit: "mm" },
    {
      name: "Centre_distance",
      formula: "Gear_module * (Pinion_teeth + Output_teeth) / 2",
      unit: "mm",
    },
    { name: "Speed_ratio", formula: "-Pinion_teeth / Output_teeth", unit: "" },
    {
      name: "Mesh_phase",
      formula: "180 deg - 180 deg / Output_teeth",
      unit: "°",
    },
    {
      name: "Input_radius",
      formula: "Pinion_teeth * Gear_module / 2",
      unit: "mm",
    },
    {
      name: "Output_radius",
      formula: "Output_teeth * Gear_module / 2",
      unit: "mm",
    },
  ];
  const joints: Joint[] = [];
  const add = (
    name: string,
    kind: Solid["kind"],
    position: Vector,
    color: string,
    density: number,
    dims: Solid["dims"],
    group: string,
  ) => {
    const part = solid(kind, name, 0, color);
    part.position = position;
    part.density = density;
    Object.assign(part.dims, dims);
    part.component = group;
    d.items.push(part);
    return part;
  };
  const base = add(
    "Mounting base",
    "Rounded box",
    [10, 0, 0],
    "#50657e",
    2700,
    { Width: 150, Depth: 98, Height: 8, Radius: 3 },
    "Case",
  );
  d.bindings.push(
    { item: base.id, field: "Width", formula: "2 * Centre_distance + 30 mm" },
    {
      item: base.id,
      field: "Depth",
      formula:
        "Input_radius + Output_radius + abs(Input_radius - Output_radius) + 18 mm",
    },
  );
  let driver = "";
  for (let i = 0; i < 2; i++) {
    const x = i ? 30 : -30,
      group = i ? "Output" : "Input",
      teeth = i ? 40 : 20;
    const bearing = add(
      group + " bearing",
      "Ring",
      [x, 0, 8],
      "#b1bfd0",
      7850,
      { Diameter: 26, Bore: 10.2, Height: 8 },
      group,
    );
    joints.push({
      ...makeJoint(base, bearing, "Fixed"),
      formulas: { anchor0: i ? "Input_radius" : "-Output_radius" },
    });
    const shaft = add(
      group + " shaft",
      "Cylinder",
      [x, 0, 8],
      "#96aec6",
      7850,
      { Radius: 5, Height: 31 },
      group,
    );
    const j = makeJoint(bearing, shaft);
    j.min = -720;
    j.max = 720;
    if (i) {
      j.driver = driver;
      j.ratio = -0.5;
      j.formulas = { ratio: "Speed_ratio" };
      j.min = -3600;
      j.max = 3600;
    } else driver = shaft.id;
    joints.push(j);
    const wheel = add(
      i ? "Driven gear" : "Pinion",
      "Spur gear",
      [x, 0, 17],
      i ? "#358ada" : "#ea983c",
      7800,
      { Teeth: teeth, Thickness: 13 },
      group,
    );
    d.bindings.push(
      {
        item: wheel.id,
        field: "Teeth",
        formula: i ? "Output_teeth" : "Pinion_teeth",
      },
      { item: wheel.id, field: "Module", formula: "Gear_module" },
    );
    const mount = makeJoint(shaft, wheel, "Fixed");
    if (i) mount.formulas = { orientation2: "Mesh_phase" };
    joints.push(mount);
    const mark = add(
      group + " index",
      "Rounded box",
      [x + (i ? -24 : 11), 0, 30],
      i ? "#c7ecff" : "#fff0c7",
      1250,
      { Width: i ? 27 : 9, Depth: 2.8, Height: 0.65, Radius: 0.28 },
      group,
    );
    d.bindings.push({
      item: mark.id,
      field: "Width",
      formula: i ? "Output_radius - 13 mm" : "Input_radius - 11 mm",
    });
    joints.push({
      ...makeJoint(shaft, mark, "Fixed"),
      formulas: {
        anchor0: i ? "-(Output_radius / 2 + 4 mm)" : "Input_radius / 2 + 1 mm",
      },
    });
    const cap = add(
      group + " hub",
      "Prism",
      [x, 0, 39],
      "#c0d2e6",
      2700,
      { Radius: 6, Sides: 6, Height: 3 },
      group,
    );
    joints.push(makeJoint(shaft, cap, "Fixed"));
  }
  d.joints = resolveFrames(joints, d.parameters);
  d.items = solveJoints(d.items, d.joints);
  return p;
}
