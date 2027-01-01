import type * as Runtime from "onnxruntime-web";
type Library = typeof Runtime;
export type Entry = { name: string; vector: number[] };
export const prompts: Record<string, string[]> = {
  Quadcopter: [
    "design a four rotor quadcopter drone",
    "a flying UAV with propellers and a battery",
    "make me a quad copter aerial camera platform",
    "build an unmanned four motor aircraft",
    "racing FPV drone with a 250 mm wheelbase",
  ],
  Gearbox: [
    "a speed reducer gearbox",
    "design meshing gears with a reduction ratio",
    "a small transmission with two spur gears on shafts",
  ],
  "Flange assembly": [
    "bearing flange assembly with a seal and sleeve",
    "design a bearing housing assembly",
  ],
  "City bus": [
    "electric city bus with seats and batteries",
    "make a passenger transit coach",
  ],
  "Inline four": [
    "four cylinder engine with two litres displacement",
    "inline four motor cylinders and pistons",
  ],
  Box: [
    "rectangular block",
    "cuboid box or cube",
    "make a solid rectangular plate",
  ],
  Cylinder: [
    "round cylinder",
    "create a solid cylindrical shaft",
    "straight circular rod",
  ],
  Sphere: ["sphere or ball", "a round solid globe"],
  Cone: ["cone", "tapered circular cone"],
  Torus: ["torus", "round doughnut shaped solid"],
  Prism: ["hexagonal prism", "a polygonal prism"],
  "Rounded box": ["box with rounded corners", "rounded enclosure block"],
  "Frame plate": [
    "motor mounting plate with four bolt holes",
    "frame plate with holes in the corners",
    "mounting deck for a quadcopter",
  ],
  "Motor arm": [
    "drone frame arm with a circular motor pad",
    "drone boom that holds a motor",
  ],
  Motor: ["an electric motor with a shaft", "brushless drive motor"],
  Propeller: ["a rotor propeller", "three blade prop"],
  "Spur gear": ["one toothed gear wheel", "a pinion or spur gear"],
  Flange: ["flange mounting base", "a flanged base with a central bore"],
  Housing: ["bearing housing", "housing with bore"],
  Ring: ["seal ring", "circular washer with a hole"],
  Sleeve: ["a hollow sleeve", "bushing"],
  Tube: ["make a tube or hollow cylinder", "a length of pipe with a bore"],
  Bracket: [
    "right angle L bracket with screw holes",
    "a shelf support angle bracket",
  ],
  Drawing: [
    "make technical drawings for this model",
    "create an orthographic drawing sheet",
    "generate a bill of materials",
  ],
  Review: [
    "check this design for clashes",
    "review the assembly for problems and suggest improvements",
    "inspect interference and rotor clearance",
  ],
  Optimise: [
    "adjust the wheelbase to improve rotor clearance",
    "optimize the drone layout to prevent propeller interference",
  ],
  Study: [
    "set up a static analysis on the motor arm",
    "configure a finite element simulation for the drone",
  ],
  Edit: [
    "make the selected part wider",
    "change its height to a new value",
    "move the selected body up",
    "increase the diameter of the rotor",
    "modify the current wheelbase",
  ],
};
export function pieces(text: string, vocab: Map<string, number>) {
  const result = [vocab.get("[CLS]")!];
  for (const token of text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .match(/[\p{L}\p{N}]+|[^\p{L}\p{N}\s]/gu) ?? []) {
    let start = 0;
    const ids: number[] = [];
    while (start < token.length) {
      let end = Math.min(start + 100, token.length),
        id: number | undefined;
      while (start < end) {
        id = vocab.get((start ? "##" : "") + token.slice(start, end));
        if (id !== undefined) break;
        end--;
      }
      if (id === undefined) {
        ids.splice(0, ids.length, vocab.get("[UNK]")!);
        break;
      }
      ids.push(id);
      start = end;
    }
    result.push(...ids);
    if (result.length >= 127) break;
  }
  return [...result.slice(0, 127), vocab.get("[SEP]")!];
}
export async function encoder(
  ort: Library,
  wasm: Uint8Array,
  onnx: Uint8Array,
  tokens: string,
) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = wasm;
  const session = await ort.InferenceSession.create(onnx, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  const vocab = new Map(tokens.split(/\r?\n/).map((v, i) => [v, i]));
  return async (text: string) => {
    const ids = pieces(text, vocab);
    const tensor = (data: number[]) =>
      new ort.Tensor("int64", BigInt64Array.from(data, BigInt), [
        1,
        ids.length,
      ]);
    const feeds: Record<string, Runtime.Tensor> = {};
    for (const key of session.inputNames)
      feeds[key] = tensor(
        key === "input_ids"
          ? ids
          : ids.map(() => (key === "attention_mask" ? 1 : 0)),
      );
    const out = await session.run(feeds),
      states = out[session.outputNames[0]];
    const size = states.dims.at(-1)!;
    if (size !== 384) throw Error("Unexpected language model shape.");
    const v = new Array<number>(size).fill(0);
    for (let i = 0; i < states.data.length; i++)
      v[i % size] += Number(states.data[i]);
    const length = Math.hypot(...v);
    if (!length || !Number.isFinite(length))
      throw Error("Language model returned an invalid vector.");
    return v.map((x) => x / length);
  };
}
export function rank(query: number[], index: Entry[]) {
  const scores = new Map<string, number>();
  for (const { name, vector } of index) {
    const score = vector.reduce((sum, v, i) => sum + query[i] * v, 0);
    scores.set(name, Math.max(score, scores.get(name) ?? -1));
  }
  return Array.from(scores, ([name, score]) => ({ name, score })).sort(
    (a, b) => b.score - a.score,
  );
}
