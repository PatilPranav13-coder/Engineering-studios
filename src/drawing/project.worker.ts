import wasm from "replicad-opencascadejs/wasm?url";
import { startKernel } from "../kernel.ts";
import { generateDrawing } from "./generate.ts";
self.onmessage = async ({ data }) => {
  try {
    await startKernel(wasm);
    self.postMessage({
      result: generateDrawing(data.items, data.job, (progress) =>
        self.postMessage({ progress }),
      ),
    });
  } catch (e) {
    self.postMessage({
      error:
        e instanceof Error
          ? e.message
          : "Open CASCADE could not create this projection.",
    });
  }
};
