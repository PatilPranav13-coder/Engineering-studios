import type { Geometry } from "./constraints.ts";
import type { Solved } from "./solve.ts";
import type { Entity } from "./geometry.ts";
// Serialize requests. A failed WASM instance or stalled solve is isolated from geometry and file I/O.
let worker: Worker | undefined;
let queue: Promise<void> = Promise.resolve();
function request(geometry: Geometry, before?: Entity[]) {
  return new Promise<Solved>((resolve, reject) => {
    const w = (worker ??= new Worker(
      new URL("./constraint.worker.ts", import.meta.url),
      { type: "module" },
    ));
    function reset(message: string) {
      clearTimeout(timer);
      w.terminate();
      worker = undefined;
      reject(Error(message));
    }
    const timer = setTimeout(
      () => reset("Solver timed out. Try fewer constraints."),
      12000,
    );
    w.onerror = (e) => reset(e.message || "Unable to load the sketch solver.");
    w.onmessage = ({ data }) => {
      clearTimeout(timer);
      if (data.error) reject(Error(data.error));
      else resolve(data.result);
    };
    w.postMessage({ geometry, before });
  });
}
export function resolveSketch(
  { entities, rules }: Geometry,
  before?: Entity[],
) {
  const result = queue.then(() => request({ entities, rules }, before));
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
