import wasm from "replicad-opencascadejs/wasm?url";
import { startKernel } from "./kernel.ts";
import { importGeometry, type GeometryFile } from "./exchange.ts";
self.onmessage = async ({ data }: { data: GeometryFile }) => {
  try {
    await startKernel(wasm);
    self.postMessage({ items: await importGeometry(data) });
  } catch (e) {
    self.postMessage({
      error: e instanceof Error ? e.message : "Cannot read this model.",
    });
  }
};
