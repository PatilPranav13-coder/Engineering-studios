import { make_gcs_wrapper } from "@salusoft89/planegcs";
import wasm from "@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm?url";
import { propose } from "./proposal.ts";
const ready = make_gcs_wrapper(wasm);
self.onmessage = async ({ data }) => {
  try {
    const result = propose(await ready, data.geometry, data.before);
    self.postMessage({ result });
  } catch (e) {
    self.postMessage({
      error: e instanceof Error ? e.message : "The geometric solver failed.",
    });
  }
};
