import type { FrequencyRun } from "./frequencies.ts";
import { meshRun, refinementFactors, type MeshRun } from "./convergence.ts";
import {
  job,
  readyForSolve,
  recorded,
  verifyStudies,
  type Job,
  type Study,
  type Result,
  type Vector,
} from "./study.ts";
import type { SpeedBand } from "./rotor.ts";

export type ArmInputs = {
  material: string;
  young: number;
  poisson: number;
  density: number;
  force: Vector;
  rotor: SpeedBand;
};
export type ArmPair = {
  load: Study;
  vibration: Study;
  stress: Result;
  modes: Result;
};

export function armStudies(source: Study, inputs: ArmInputs) {
  if (source.physics) throw Error("Start from a static study.");
  const { material, young, poisson, density, force, rotor } = inputs;
  const load: Study = {
    ...source,
    name: /^Motor arm · [0-9.e+-]+ N$/i.test(source.name)
      ? "Motor arm · " + Number(Math.hypot(...force).toPrecision(6)) + " N"
      : source.name,
    material,
    young,
    poisson,
    force,
    order: 2,
    last: undefined,
  };
  if (!readyForSolve(load))
    throw Error("Choose a support, a load face and a nonzero motor force.");
  const vibration: Study = {
    ...load,
    probe: undefined,
    observation: undefined,
    id: crypto.randomUUID(),
    name: ("Vibration · " + load.name).slice(0, 60),
    armSource: load.id,
    loaded: [],
    force: [0, 0, 0],
    physics: { mode: "modal", count: 3, density },
    rotor,
  };
  verifyStudies([load, vibration]);
  return { load, vibration };
}

export type Calculate = (request: Job, label: string) => Promise<Result>;
export async function compareMeshes(s: Study, calculate: Calculate) {
  if (s.physics) throw Error("Select static analysis to compare meshes.");
  const rows: MeshRun[] = [];
  for (const multiplier of refinementFactors) {
    const size = s.size * multiplier;
    const result = await calculate(
      job({ ...s, size }),
      "Mesh " + (rows.length + 1) + "/3 · ",
    );
    if (result.key !== s.key)
      throw Error("Geometry changed. Regenerate the mesh and review faces.");
    if (s.probe?.some((x, i) => result.summary?.probe?.point[i] !== x))
      throw Error(
        "Probe location changed between meshes. Run the comparison again.",
      );
    rows.push(meshRun(result, size));
    if (multiplier === 1 && result.summary) {
      result.summary.comparison = rows;
      return result;
    }
  }
  throw Error("No static result to compare.");
}

export async function compareFrequencies(s: Study, calculate: Calculate) {
  if (s.physics?.mode !== "modal") throw Error("Choose a vibration study.");
  const rows: FrequencyRun[] = [];
  for (const multiplier of refinementFactors) {
    const size = s.size * multiplier;
    const result = await calculate(
      job({ ...s, size }),
      "Vibration " + (rows.length + 1) + "/3 · ",
    );
    if (result.key !== s.key || result.spectrum?.kind !== "modal")
      throw Error(
        "Vibration results do not match this part. Regenerate the mesh.",
      );
    const { spectrum } = result;
    rows.push({
      size,
      elements: result.elements,
      values: [...spectrum.values],
    });
    if (multiplier === 1) spectrum.comparison = rows;
    verifyStudies([{ ...s, size, last: recorded(result) }]);
    if (multiplier === 1) return result;
  }
  throw Error("No vibration result to compare.");
}

// Keep the editor unchanged until all six solves and both records validate.
export async function checkArm(
  source: Study,
  inputs: ArmInputs,
  calculate: Calculate,
): Promise<ArmPair> {
  const { load, vibration } = armStudies(source, inputs);
  const stress = await compareMeshes(load, calculate);
  const modes = await compareFrequencies(vibration, calculate);
  load.last = recorded(stress);
  vibration.last = recorded(modes);
  verifyStudies([load, vibration]);
  return { load, vibration, stress, modes };
}

export function partner(source: Study | undefined, all: Study[]) {
  if (!source || source.physics) return;
  const candidates = all.filter(
    (s) =>
      s.armSource === source.id &&
      s.part === source.part &&
      s.physics?.mode === "modal" &&
      s.rotor &&
      s.last?.spectrum,
  );
  if (candidates.length === 1) return candidates[0];
}

export function pairCurrent(pair: ArmPair | undefined, all: Study[]) {
  return pair &&
    [pair.load, pair.vibration].every((study) =>
      all.some((s) => s.id === study.id && s.last === study.last),
    )
    ? pair
    : undefined;
}
