import { readFile, writeFile, mkdir } from "node:fs/promises";
import * as ort from "onnxruntime-web";
import { encoder, prompts, rank } from "../src/assistant/semantic.ts";
const dir = new URL("../public/assistant/", import.meta.url);
await mkdir(dir, { recursive: true });
const wasm = await readFile(
  new URL(
    "../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
    import.meta.url,
  ),
);
const infer = await encoder(
  ort,
  wasm,
  await readFile(new URL("encoder.onnx", dir)),
  await readFile(new URL("vocab.txt", dir), "utf8"),
);
const index = [];
for (const [name, phrases] of Object.entries(prompts))
  for (const phrase of phrases)
    index.push({
      name,
      vector: (await infer(phrase)).map((n) => +n.toFixed(6)),
    });
await writeFile(new URL("index.json", dir), JSON.stringify(index));
for (const q of [
  "a quadrotor to carry a small camera",
  "design a drone with 280 mm wheelbase",
  "I want a plate with four bolt holes",
  "show me a red sphere",
  "tell me the time",
  "build a cylinder with a 25 mm radius and a height of 90 mm",
  "make a satellite",
]) {
  console.log(q, rank(await infer(q), index).slice(0, 2));
}
