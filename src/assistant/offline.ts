import type { Project, Solid } from "../model.ts";
import { sizes, type Kind, type Vector } from "../dimensions.ts";
import { templates, type Base } from "./catalog.ts";
import { type Plan, type Part, sheets } from "./plan.ts";
export type Match = { name: string; score: number };
export type Request = { plan: Plan; notes: string[]; intent: string };
const values = String.raw`(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(millimeters?|millimetres?|mm|centimeters?|centimetres?|cm|inches|inch|in\b|"|metres?|meters?|m\b|degrees?|deg|°)?`;
const convert = (n: string, u?: string) =>
  Number(n) *
  (!u
    ? 1
    : /^(cm|centi)/.test(u)
      ? 10
      : /^(m$|mete|metre)/.test(u)
        ? 1000
        : /^(in|")/.test(u)
          ? 25.4
          : 1);
const aliases: Record<string, string> = {
  Width: "width|wide",
  Depth: "depth|deep",
  Length: "length|long",
  Height: "height|high|tall",
  Diameter: "outer diameter|outside diameter|diameter|dia",
  Radius: "radius|fillet",
  Mount: "mount|mounting holes?|bolt holes?|holes?|hole diameter",
  Bore: "bore|inner diameter|inside diameter",
  Thickness: "thickness|thick",
  Spacing: "hole spacing|spacing|apart",
  BoltCircle: "bolt circle|pcd",
  Twist: "twist|pitch",
  Teeth: "teeth|tooth",
  Module: "module",
  Blades: "blades?|bladed",
  Sides: "sides?|sided",
  Prop_Diameter:
    "propeller diameter|prop diameter|rotor diameter|props?|propellers?|rotors?",
  Blade_Count: "blade count|blades?|bladed",
  Pitch_Angle: "pitch angle|pitch",
  Wheelbase: "wheelbase|wheel base|motor spacing|diagonal|frame size",
  Arm_Width: "arm width|wide arms?",
  Arm_Thickness: "arm thickness|thick arms?",
  Mount_PCD: "mount pcd|mounting pcd",
  Motor_Height: "motor height|tall motors?",
  Pack_Length: "battery length|pack length",
  Pack_Height: "battery height|pack height",
  Pinion_teeth: "pinion teeth|pinion|input teeth",
  Output_teeth: "output teeth|output gear|driven teeth|output",
  Gear_module: "gear module|module",
  Wall: "wall|thickness|thick",
  Hole_size: "holes?|hole size|hole diameter",
  Tube_length: "length|long|height",
  Outside: "outside diameter|outer diameter|od",
  Inside: "inside diameter|inner diameter|id|bore",
  Cylinder_bore: "cylinder bore",
};
const colours: Record<string, string> = {
  red: "#de584c",
  orange: "#fa9837",
  blue: "#3289d8",
  green: "#3daf87",
  yellow: "#f1cb56",
  black: "#333c4a",
  white: "#e4ebf2",
  grey: "#93a3b8",
  gray: "#93a3b8",
  purple: "#9476d5",
  teal: "#32b9ac",
};
function readValue(text: string, name: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return;
  const alias = aliases[name] ?? name.toLowerCase().replaceAll("_", " ");
  const prefix = "\\b(?:" + alias + ")\\b";
  const after = new RegExp(
    prefix + "(?:\\s+(?:of|to|is|at))?\\s*[:=]?\\s*" + values,
    "i",
  ).exec(text);
  const before = new RegExp(values + "\\s*(?:-|in\\s+)?" + prefix, "i").exec(
    text,
  );
  const match = after ?? before;
  return match ? convert(match[1], match[2]) : undefined;
}
function dims(text: string, keys: string[]) {
  const obj: Record<string, number> = {};
  for (const key of keys) {
    const v = readValue(text, key);
    if (v !== undefined) obj[key] = v;
  }
  if (
    keys.includes("Radius") &&
    !keys.includes("Diameter") &&
    obj.Radius === undefined
  ) {
    const dia = readValue(text, "Diameter");
    if (dia !== undefined) obj.Radius = dia / 2;
  }
  const triplet =
    /(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m\b|inch(?:es)?|in\b|")?/.exec(
      text,
    );
  if (triplet && keys.includes("Width") && keys.includes("Depth")) {
    obj.Width = convert(triplet[1], triplet[4]);
    obj.Depth = convert(triplet[2], triplet[4]);
    obj[keys.includes("Thickness") ? "Thickness" : "Height"] = convert(
      triplet[3],
      triplet[4],
    );
  }
  return obj;
}
const drivers: Partial<Record<Base, string[]>> = {
  Quadcopter: [
    "Wheelbase",
    "Prop_Diameter",
    "Blade_Count",
    "Pitch_Angle",
    "Arm_Width",
    "Arm_Thickness",
    "Motor_Height",
    "Mount_PCD",
    "Pack_Length",
    "Pack_Height",
  ],
  Gearbox: ["Pinion_teeth", "Output_teeth", "Gear_module"],
  Tube: ["Outside", "Inside", "Tube_length"],
  Bracket: ["Width", "Height", "Depth", "Wall", "Hole_size"],
  "Inline four": ["Stroke", "Displacement_cc"],
  "City bus": ["Seat_pitch", "Cabin_width", "Wheel_radius"],
};
export function clauses(prompt: string) {
  const list = prompt
    .trim()
    .split(
      /\s*(?:;|\n|\band then\b|\bthen\b|\band (?=add\b|create\b|plot\b|draw\b|check\b|generate\b))\s*/i,
    )
    .filter(Boolean);
  if (!list.length || list.length > 10)
    throw Error(
      "Enter one to ten design instructions separated by semicolons.",
    );
  return list;
}
function objectName(q: string, top: Match) {
  if (
    /\b(motor arm|drone arm|boom)\b/.test(q) &&
    !/\b(quad ?copter|drone with)\b/.test(q)
  )
    return "Motor arm";
  if (/\b(gearbox|reducer|gear train)\b/.test(q)) return "Gearbox";
  if (/\b(drone|quad ?copter|fpv|quadrotor|uav)\b/.test(q)) return "Quadcopter";
  if (/\b(plate|deck)\b/.test(q) && /\b(mounting|frame|holes?|bolt)\b/.test(q))
    return "Frame plate";
  if (/\b(bracket|l-support)\b/.test(q)) return "Bracket";
  if (/\b(pipe|tube|hollow cylinder)\b/.test(q)) return "Tube";
  if (/\b(rounded box|rounded block)\b/.test(q)) return "Rounded box";
  if (/\b(gear|pinion)\b/.test(q)) return "Spur gear";
  if (/\b(bus|coach)\b/.test(q)) return "City bus";
  if (/\b(engine|inline four)\b/.test(q) && /\b(four|4|inline)\b/.test(q))
    return "Inline four";
  if (/\b(block|cuboid|cube|box|plate)\b/.test(q)) return "Box";
  if (/\b(bearing flange|flange assembly)\b/.test(q)) return "Flange assembly";
  for (const kind of Object.keys(sizes))
    if (new RegExp("\\b" + kind.toLowerCase() + "s?\\b").test(q)) return kind;
  return top.score >= 0.49 ? top.name : "";
}
function coords(q: string): Vector | undefined {
  const m =
    /(?:\bat|\bposition|\bmove to)\s*\(?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/.exec(
      q,
    );
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function setting(
  plan: Plan,
  obj: Record<string, number>,
  target = "$parameter",
) {
  for (const [field, value] of Object.entries(obj))
    (plan.change ??= []).push({ target, field, value });
}
function driverValues(q: string, keys: string[]) {
  const a = dims(q, keys);
  if (keys.includes("Wheelbase")) {
    const wheel =
      /\b(\d+(?:\.\d+)?)\s*(mm|cm|inch(?:es)?|in\b|")\s+(?:fpv\s+)?(?:drone|quadcopter|quad)\b/.exec(
        q,
      );
    if (wheel) {
      if (wheel[2].startsWith("in") || wheel[2] === '"')
        a.Prop_Diameter ??= convert(wheel[1], wheel[2]);
      else a.Wheelbase ??= convert(wheel[1], wheel[2]);
    }
  }
  if (keys.includes("Displacement_cc")) {
    const m = /(\d+(?:\.\d+)?)\s*(litres?|liters?|l\b|cc\b)/.exec(q);
    if (m) a.Displacement_cc = Number(m[1]) * (m[2] === "cc" ? 1 : 1000);
  }
  if (keys.includes("Output_teeth")) {
    const ratio = /(\d+(?:\.\d+)?)\s*:\s*1\b/.exec(q);
    if (ratio) a.Output_teeth = Number(ratio[1]) * (a.Pinion_teeth ?? 20);
  }
  return a;
}
export function interpret(
  prompt: string,
  predictions: Match[][],
  current: Project,
  selected: string | undefined,
  edit: boolean,
): Request {
  const list = clauses(prompt);
  const plan: Plan = { base: edit ? "Current" : "Empty" },
    notes: string[] = [],
    intents: string[] = [];
  const selectedPart = current.document.items.find(
    (i): i is Solid => i.id === selected && i.type === "Body",
  );
  for (const [i, line] of list.entries()) {
    const q = line
      .toLowerCase()
      .replace(/(\d)-(?=inch|mm|cm|seat|litre|liter)/g, "$1 ")
      .replaceAll("_", " ")
      .replace(/(\d)-blade/g, "$1 blade")
      .replace(/(\d)-tooth/g, "$1 tooth");
    const top = predictions[i][0];
    const payload =
      /\b(\d+(?:\.\d+)?)\s*(kg|g|grams?)\s*(?:extra\s+)?payload\b|\bpayload(?:\s+(?:of|to))?\s*(\d+(?:\.\d+)?)\s*(kg|g|grams?)\b/.exec(
        q,
      );
    const thrust =
      /\b(\d+(?:\.\d+)?)\s*(n|gf|kgf)\s*(?:of\s+)?(?:static\s+)?thrust(?:\s+per motor)?\b|\bthrust per motor(?:\s+(?:of|to))?\s*(\d+(?:\.\d+)?)\s*(n|gf|kgf)\b/.exec(
        q,
      );
    if (payload)
      plan.payload =
        Number(payload[1] ?? payload[3]) *
        ((payload[2] ?? payload[4]) === "kg" ? 1000 : 1);
    if (thrust) {
      const u = thrust[2] ?? thrust[4];
      plan.motorThrust =
        Number(thrust[1] ?? thrust[3]) *
        (u === "kgf" ? 9.80665 : u === "gf" ? 0.00980665 : 1);
    }
    if (
      (payload || thrust) &&
      !/\b(drone|quadcopter|quadrotor|uav)\b/.test(q) &&
      !/\b(check|review|optimise|optimize)\b/.test(q)
    ) {
      intents.push("Load estimate");
      continue;
    }
    const drawing =
      (top.name === "Drawing" && top.score > 0.67) ||
      /\b(drawings?|technical sheet|bill of materials|parts list|bom|blueprint|orthographic)\b/.test(
        q,
      );
    const review =
      (top.name === "Review" && top.score > 0.67) ||
      /\b(check|review|inspect|analyse interference|find clashes|critique)\b/.test(
        q,
      );
    const optimise =
      /\b(optimi[sz]e|improve|fix|ensure|allow|maintain)\b/.test(q) &&
      /\b(rotor|prop|clearance|gap|drone|collision|overlap)/.test(q);
    if (drawing) {
      plan.drawing = /parts list|bom\b|bill of materials/.test(q)
        ? "Parts list"
        : (sheets.find((s) => q.includes(s.toLowerCase())) ?? "Four views");
      intents.push(plan.drawing + " sheet");
    }
    if (review || optimise) {
      plan.scan = true;
      intents.push("Review");
    }
    if (optimise) {
      plan.clearance = readValue(q, "clearance") ?? readValue(q, "gap") ?? 10;
      notes.push(
        "Wheelbase sizing requested · " +
          plan.clearance +
          " mm nominal rotor clearance.",
      );
    }
    if (
      /\b(thermal|cooling|heat transfer|modal|vibration|natural frequencies|buckling|compression study)\b/.test(
        q,
      )
    ) {
      if (/\b(thermal|cooling|heat transfer)\b/.test(q)) {
        const w = /(-?\d+(?:\.\d+)?)\s*(?:w\b|watts?)/.exec(q);
        if (!w)
          throw Error("Supply the total motor heat entering the arm in watts.");
        plan.armHeat = Number(w[1]);
        intents.push("Arm cooling");
      }
      if (/\b(modal|vibration|natural frequencies)\b/.test(q)) {
        const count =
          /\b(\d+)\s*(?:(?:vibration|natural)\s+)?(?:modes?|frequencies)/.exec(
            q,
          );
        plan.armModes = Number(count?.[1] ?? 3);
        intents.push("Arm vibration");
      }
      if (/\b(buckling|compression study)\b/.test(q)) {
        const n = /(-?\d+(?:\.\d+)?)\s*(?:n\b|newtons?)/.exec(q);
        if (!n) throw Error("Supply the reference compression load in N.");
        plan.armCompression = Number(n[1]);
        intents.push("Arm buckling");
      }
      if (!/\b(drone|quadcopter|quadrotor)\b/.test(q) || edit) continue;
    } else if (
      /\b(study|static load|fea|stress test|load test|simulat\w*)\b/.test(q)
    ) {
      const force = /(-?\d+(?:\.\d+)?)\s*(?:n\b|newtons?)/.exec(q);
      if (!force)
        throw Error(
          "Supply a total force in N for the Kestrel motor arm study.",
        );
      plan.armForce = Number(force[1]);
      intents.push("Motor arm study");
      if (!/\b(drone|quadcopter|quadrotor)\b/.test(q) || edit) continue;
    }
    const eq =
      /\b([yz]\s*=.+?)(?:\s+(?:from|for)\s+(-?[\d.]+)\s*(?:to|\.\.)\s*(-?[\d.]+))?$/.exec(
        q,
      );
    if (eq) {
      if (plan.equation) throw Error("Plot one equation per request.");
      plan.equation = {
        expression: eq[1],
        min: Number(eq[2] ?? -10),
        max: Number(eq[3] ?? 10),
      };
      intents.push("Equation");
      continue;
    }
    if (
      (drawing || review || optimise) &&
      !/\b(build|create|design|make|add)\b.*\b(drone|gearbox|box|bracket|plate|quadcopter|cylinder|tube|motor|gear|bus|engine)\b/.test(
        q,
      )
    )
      continue;
    const colour =
      q.match(/#[a-f0-9]{6}\b/)?.[0] ??
      Object.entries(colours).find(([name]) =>
        new RegExp("\\b" + name + "\\b").test(q),
      )?.[1];
    const kind = objectName(q, top);
    const wantsEdit =
      (edit || plan.base !== "Empty") &&
      !/^(please )?(add|insert|place|create|build|design)\b/.test(q);
    if (wantsEdit) {
      const keys = edit
        ? current.document.parameters.map((p) => p.name)
        : (drivers[plan.base] ?? []);
      const updates = driverValues(q, keys);
      if (Object.keys(updates).length) {
        setting(plan, updates);
        intents.push("Parameters");
        continue;
      }
      if (!edit)
        throw Error(
          "Use the parameter name in the follow-up, or review the preview and edit the selected part.",
        );
      const named = current.document.items
        .filter(
          (it): it is Solid =>
            it.type === "Body" &&
            it.name.length > 2 &&
            q.includes(it.name.toLowerCase()),
        )
        .sort((a, b) => b.name.length - a.name.length)[0];
      const part = named ?? selectedPart;
      if (!part)
        throw Error(
          "Select a part first or specify an existing project parameter.",
        );
      const target = named?.name ?? "$selected";
      const settings = dims(q, Object.keys(part.dims)),
        point = coords(q);
      if (point) point.forEach((n, k) => (settings["position" + k] = n));
      const motion =
        /\b(move|translate|rotate)(?: the)?(?: selected)?(?: part)?(?: by)?\s+(-?[\d.]+)\s*(?:mm|degrees?|deg|°)?\s*(?:along|around|on|about|in)?\s*([xyz])\b/.exec(
          q,
        );
      if (motion) {
        const key = motion[1] === "rotate" ? "rotation" : "position",
          j = "xyz".indexOf(motion[3]);
        settings[key + j] = part[key][j] + Number(motion[2]);
      }
      if (!Object.keys(settings).length && !colour)
        throw Error(
          "Specify a dimension such as width 60 mm, a colour, or a position such as move to (10, 0, 5).",
        );
      setting(plan, settings, target);
      if (colour)
        (plan.change ??= []).push({ target, field: "color", value: colour });
      intents.push("Edit " + part.name);
      continue;
    }
    if (!kind)
      throw Error(
        "I could not identify a supported part. Try a quadcopter, gear, bracket, tube or a basic solid. Use a local generative model for other assemblies.",
      );
    if (templates.includes(kind as Base)) {
      if (plan.base !== "Empty" || plan.add?.length)
        throw Error(
          "Start an assembly in a new design. Use Add for individual components.",
        );
      plan.base = kind as Base;
      const keys = drivers[plan.base] ?? [];
      const update = driverValues(q, keys);
      setting(plan, update);
      if (kind === "City bus") {
        const seats =
          /(\d+)\s*(?:seats?|passengers?|seater)/.exec(q) ??
          /seating capacity (?:of )?(\d+)/.exec(q);
        const range = /(\d+(?:\.\d+)?)\s*km/.exec(q);
        const mass = /(\d+(?:\.\d+)?)\s*(tonnes?|tons?|kg)/.exec(q);
        plan.seats = Number(seats?.[1] ?? 40);
        plan.range = Number(range?.[1] ?? 300);
        plan.gross = mass
          ? Number(mass[1]) * (mass[2] === "kg" ? 1 : 1000)
          : 12000;
      }
      const missing = keys.filter((k) => !Object.hasOwn(update, k));
      if (missing.length)
        notes.push("Starter values retained · " + missing.join(", "));
      if (colour)
        notes.push(
          "Assembly colours retained. To recolour a part, select it and use Edit.",
        );
    } else if (Object.hasOwn(sizes, kind)) {
      const keys = Object.keys(sizes[kind as Kind]);
      const fields = dims(q, keys);
      const cube = /(\d+(?:\.\d+)?)\s*(mm|cm|inches|in)?\s*cube/.exec(q);
      if (cube)
        fields.Width = fields.Depth = fields.Height = convert(cube[1], cube[2]);
      const first = coords(q),
        name =
          kind +
          " " +
          (1 +
            (plan.add ?? []).filter((p) => p.kind === kind).length +
            (edit
              ? current.document.items.filter(
                  (it) => it.type === "Body" && it.kind === kind,
                ).length
              : 0));
      const part: Part = {
        name,
        kind,
        dims: fields,
        position: first,
        color: colour,
      };
      (plan.add ??= []).push(part);
      if (!first && (edit || plan.add.length > 1))
        notes.push(
          name +
            " is placed at the origin. Specify at (x, y, z) to reposition it.",
        );
      if (!plan.name && !edit) plan.name = kind + " concept";
    } else
      throw Error(
        "Please describe the part, its dimensions and the operation.",
      );
    intents.push(kind);
    if (top.name === kind && top.score < 0.6)
      notes.push("Check the suggested part type before applying.");
  }
  if (!edit && plan.base === "Empty" && !plan.add?.length && !plan.equation) {
    throw Error("Choose Edit project to work on the open model.");
  }
  return { plan, notes, intent: intents.join(" · ") };
}
