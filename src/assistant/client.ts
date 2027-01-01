import { interpret, clauses, type Match, type Request } from "./offline.ts";
import { validatePlan, propose, type Proposal } from "./plan.ts";
import {
  type Project,
  type Item,
  type Solid,
  read,
  snapshot,
} from "../model.ts";
import { sizes } from "../dimensions.ts";
import { fitWire, rebuild, keyOf, stepFile, scanParts } from "../service.ts";
import { resolveSketch } from "../sketch/client.ts";
import {
  initial,
  settings,
  studies as labels,
  job,
  type StudyType,
} from "../analysis/study.ts";
import { stages } from "../history.ts";
import { evaluate } from "../parameters.ts";
import { summary, rotorSpacing } from "../assembly.ts";

function classify(lines: string[], signal: AbortSignal) {
  return new Promise<Match[][]>((resolve, reject) => {
    const worker = new Worker(new URL("./infer.worker.ts", import.meta.url), {
      type: "module",
    });
    const abort = () => finish("Stopped.");
    const timer = setTimeout(() => finish("Local inference timed out."), 90000);
    function finish(error?: string, matches?: Match[][]) {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      if (error || !matches) reject(Error(error || "Missing predictions."));
      else resolve(matches);
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = (e) =>
      finish(e.message || "Cannot start the local model.");
    worker.onmessage = ({ data }) => finish(data.error, data.matches);
    worker.postMessage(lines);
  });
}
function context(project: Project, selected?: string, edit = false) {
  const d = project.document;
  const starters = {
    Quadcopter:
      "Wheelbase Prop_Diameter Blade_Count Pitch_Angle Arm_Width Arm_Thickness Motor_Height Pack_Length Pack_Height Mount_PCD",
    Gearbox: "Pinion_teeth Output_teeth Gear_module",
    Tube: "Outside Inside Tube_length",
    Bracket: "Width Height Depth Wall Hole_size",
    "Inline four": "Stroke Displacement_cc",
    "City bus": "Seat_pitch Cabin_width Wheel_radius",
  };
  return JSON.stringify({
    sizes,
    ...(edit
      ? {
          parameters: d.parameters.slice(0, 80),
          parts: d.items
            .filter((i): i is Solid => i.type === "Body")
            .sort(
              (a, b) => Number(b.id === selected) - Number(a.id === selected),
            )
            .slice(0, 80)
            .map(({ id, name, kind, dims, position, rotation }) => ({
              selected: id === selected,
              name,
              kind,
              dims,
              position,
              rotation,
            })),
        }
      : { starters }),
  });
}
type Progress = (msg: string) => void;
async function motorStudy(
  result: Proposal,
  active: Item[],
  selected: string | undefined,
  kind: StudyType,
  value: number,
  signal: AbortSignal,
  status: Progress,
) {
  const arms = active.filter(
    (i): i is Solid => i.type === "Body" && i.kind === "Motor arm" && i.visible,
  );
  const arm = arms.find((i) => i.id === selected) ?? arms[0];
  if (!arm) throw Error("Include a motor arm first.");
  const step = await stepFile(
    [{ ...arm, position: [0, 0, 0], rotation: [0, 0, 0] }],
    active,
  );
  signal.throwIfAborted();
  const studies = (result.model.document.studies ??= []);
  const s = initial(arm.id, studies.length + 1);
  s.physics = settings(kind, s.material);
  s.size = kind === "buckling" || kind === "modal" ? 6 : 4;
  s.name = labels[kind] + " " + (studies.length + 1);
  if (kind === "static") s.force = [0, 0, value];
  if (kind === "buckling") s.force = [-value, 0, 0];
  const cancel = () => void window.desktop.cancelStudy();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const mesh = await window.desktop.study(step, job(s, false), status);
    signal.throwIfAborted();
    mesh.faces.forEach((f, i) => {
      if (f.kind === "Plane" && Math.abs(f.center[0]) < 1e-5) s.fixed.push(i);
      if (
        f.kind === "Cylinder" &&
        Math.abs(
          Math.hypot(f.center[0] - arm.dims.Length, f.center[1]) -
            arm.dims.BoltCircle / 2,
        ) < 0.01
      )
        s.loaded.push(i);
    });
    if (s.fixed.length !== 1 || s.loaded.length !== 4)
      throw Error(
        "Could not identify the arm root and four mounting bores. Configure faces manually in Analysis.",
      );
    if (s.physics?.mode === "thermal") {
      s.physics.power = value;
      s.physics.cooled = mesh.faces.flatMap((_, i) =>
        s.fixed.includes(i) || s.loaded.includes(i) ? [] : [i],
      );
    } else if (s.physics?.mode === "modal") {
      s.loaded = [];
      s.physics.count = value;
    }
    s.key = mesh.key;
    studies.push(s);
    result.changes.push(
      "Prepare " +
        s.name +
        " · " +
        arm.name +
        " · " +
        mesh.elements +
        " elements",
    );
    result.notes.push(
      (kind === "thermal"
        ? value +
          " W across four bore walls. Root at 25 °C, other faces cooled at 15 W/m²K to 20 °C. Conductivity 205 W/mK."
        : "Root fixed. " +
          (kind === "modal"
            ? value + " modes, density 2700 kg/m³, without attached masses."
            : value +
              " N along local " +
              (kind === "buckling" ? "−X" : "+Z") +
              " distributed on four bore walls.") +
          " E 69 GPa, ν 0.33.") +
        " Aluminium, " +
        s.size +
        " mm quadratic mesh. Review and solve in Analysis (F6).",
    );
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
export type Draft = Awaited<ReturnType<typeof build>>;
export async function build(
  project: Project,
  selected: string | undefined,
  edit: boolean,
  prompt: string,
  model: string,
  image: string | undefined,
  scan: boolean,
  drawing: boolean,
  signal: AbortSignal,
  status: Progress,
) {
  let request: Request;
  if (model) {
    status("Waiting for " + model);
    const cancel = () => void window.desktop.aiCancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const plan = validatePlan(
        await window.desktop.aiGenerate({
          model,
          prompt,
          edit,
          context: context(project, selected, edit),
          image,
        }),
      );
      if ((plan.base === "Current") !== edit)
        throw Error(
          "The model returned the wrong project mode. Please try again.",
        );
      request = {
        plan,
        intent: model,
        notes: [
          "Generated dimensions and materials are estimates. Verify every value.",
        ],
      };
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  } else {
    status("Reading instructions on this device");
    const parts = clauses(prompt);
    request = interpret(
      prompt,
      await classify(parts, signal),
      project,
      selected,
      edit,
    );
  }
  signal.throwIfAborted();
  const { plan, intent } = request;
  if (scan) plan.scan = true;
  if (drawing) plan.drawing ??= "Four views";
  status("Checking dimensions and constraints");
  const result = await propose(plan, project, selected, resolveSketch, fitWire);
  signal.throwIfAborted();
  const d = result.model.document,
    active = stages(d.items, d).active;
  const parts = active.filter((i): i is Solid => i.type === "Body");
  status("Rebuilding " + active.length + " features");
  const geometry = await rebuild(active);
  signal.throwIfAborted();
  const meshes = new Map(parts.map((p, i) => [keyOf(p, active), geometry[i]]));
  const report = summary(active, meshes);
  const issues: string[] = [],
    clashes: string[] = [];
  if (rotorSpacing(active).list.length === 4 && report.center) {
    const params = evaluate(d.parameters);
    const payload = params.get("payload_g")?.value ?? 0,
      thrust = params.get("motor_thrust_n")?.value;
    if (payload < 0 || (thrust !== undefined && thrust <= 0))
      throw Error("Check payload and motor thrust values.");
    const mass = report.mass + payload,
      each = (mass * 0.00980665) / 4;
    result.notes.push(
      "Estimated model centre of mass [" +
        report.center.map((x) => x.toFixed(1)).join(", ") +
        "] mm. With " +
        payload +
        " g extra payload, " +
        mass.toFixed(1) +
        " g requires " +
        each.toFixed(2) +
        " N per motor for equal static lift. Assumes centred load, level rotors and illustrative densities.",
    );
    if (thrust !== undefined)
      result.notes.push(
        "At " +
          thrust.toFixed(2) +
          " N per motor, nominal thrust / weight is " +
          (thrust / each).toFixed(2) +
          "." +
          (thrust <= each
            ? " Insufficient static lift margin."
            : " Verify actual motor, propeller and battery performance together."),
      );
  }
  if (plan.scan) {
    status("Checking visible solids and propeller sweeps");
    const collisions = await scanParts(active);
    signal.throwIfAborted();
    const label = (id: string) => parts.find((it) => it.id === id)?.name ?? id;
    for (const c of collisions) {
      issues.push(
        label(c.a) +
          " × " +
          label(c.b) +
          " · " +
          (c.sweep ? "sweep" : "solid") +
          " " +
          c.volume.toFixed(2) +
          " mm³",
      );
      clashes.push(c.a, c.b);
    }
    result.notes.unshift(
      issues.length
        ? issues.length + " potential conflicts. Inspect in Assembly."
        : "No interference detected in the visible geometry at this pose.",
    );
  }
  for (const [kind, value] of [
    ["thermal", plan.armHeat],
    ["modal", plan.armModes],
    ["buckling", plan.armCompression],
    ["static", plan.armForce],
  ] as const) {
    if (value === undefined) continue;
    signal.throwIfAborted();
    status("Preparing " + labels[kind]);
    await motorStudy(result, active, selected, kind, value, signal, status);
    read(snapshot(result.model));
  }
  result.notes.push(...request.notes);
  return {
    ...result,
    active,
    meshes,
    intent,
    issues,
    clashes,
    count: report.rows.length,
    mass: report.center ? report.mass : undefined,
  };
}
