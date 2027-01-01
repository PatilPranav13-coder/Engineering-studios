import * as ort from "onnxruntime-web/wasm";
import moduleURL from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
ort.env.wasm.wasmPaths = { mjs: new URL(moduleURL, self.location.href).href };
import wasmURL from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import { encoder, rank, type Entry } from "./semantic.ts";
async function asset(path: string) {
  const response = await fetch(path);
  if (!response.ok)
    throw Error(
      "Language model file is missing. Reinstall the complete build.",
    );
  return response;
}
async function load() {
  const [wasm, model, tokens, data] = await Promise.all([
    asset(wasmURL),
    asset("/assistant/encoder.onnx"),
    asset("/assistant/vocab.txt"),
    asset("/assistant/index.json"),
  ]);
  const infer = await encoder(
    ort,
    new Uint8Array(await wasm.arrayBuffer()),
    new Uint8Array(await model.arrayBuffer()),
    await tokens.text(),
  );
  const index: Entry[] = await data.json();
  return async (q: string) => rank(await infer(q), index).slice(0, 4);
}
let ready: ReturnType<typeof load> | undefined;
self.onmessage = async ({ data }) => {
  try {
    const predict = await (ready ??= load());
    const matches = [];
    for (const q of data) matches.push(await predict(q));
    self.postMessage({ matches });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
