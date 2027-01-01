import type { GeometryFile, MeshFormat } from "./exchange.ts";
import type { Inspection } from "./inspect.ts";
import type { InspectRequest } from "./metrology.ts";
import type { Display } from "./kernel.ts";
import type { Report } from "./sketch/profile.ts";
import type { Sketch, Curve } from "./model.ts";
import type { WireData } from "./wire.ts";
import type { Solid, Item } from "./model.ts";
import { meshKey, validateGraph, sources } from "./operations.ts";
const worker = new Worker(new URL("./worker.ts", import.meta.url), {
  type: "module",
});
let seq = 0;
const pending = new Map<
  number,
  { resolve: (v: unknown) => void; reject: (e: Error) => void }
>();
worker.onmessage = ({ data: { id, error, value } }) => {
  const job = pending.get(id);
  pending.delete(id);
  if (error) job?.reject(Error(error));
  else job?.resolve(value);
};
let failure: Error | undefined;
worker.onerror = (e) => {
  failure = Error(
    e.message || "The OCCT worker failed. Restart the application.",
  );
  for (const job of pending.values()) job.reject(failure);
  pending.clear();
};
function call<T>(
  parts: Solid[],
  step = false,
  curve?: Curve,
  sketch?: Sketch,
  items: Item[] = [],
  inspect?: InspectRequest,
  format?: MeshFormat,
  scan = false,
) {
  return new Promise<T>((resolve, reject) => {
    if (failure) return reject(failure);
    const id = ++seq;
    pending.set(id, { resolve: (v) => resolve(v as T), reject });
    worker.postMessage({
      id,
      parts,
      step,
      curve,
      sketch,
      items,
      inspect,
      format,
      scan,
    });
  });
}
export const scanParts = (items: Item[]) =>
  call<import("./scan.ts").Clash[]>(
    [],
    false,
    undefined,
    undefined,
    items,
    undefined,
    undefined,
    true,
  );
export const meshFile = (parts: Solid[], items: Item[], format: MeshFormat) =>
  call<Uint8Array>(
    parts,
    false,
    undefined,
    undefined,
    items,
    undefined,
    format,
  );
// Isolate external file parsers from the modelling kernel, including timeout and cleanup.
export function importParts(file: GeometryFile) {
  return new Promise<Solid[]>((resolve, reject) => {
    const parser = new Worker(new URL("./import.worker.ts", import.meta.url), {
      type: "module",
    });
    const timeout = setTimeout(
      () => finish("Import took over 90 seconds. Try a smaller model."),
      90000,
    );
    function finish(error?: string, items?: Solid[]) {
      clearTimeout(timeout);
      parser.terminate();
      if (error || !items) reject(Error(error || "No geometry found."));
      else resolve(items);
    }
    parser.onerror = (e) => {
      e.preventDefault();
      finish("The geometry reader could not finish. Check the model file.");
    };
    parser.onmessage = ({ data }) => finish(data.error, data.items);
    parser.postMessage(file);
  });
}
export const inspectParts = (
  parts: Solid[],
  items: Item[],
  request: InspectRequest,
) => call<Inspection>(parts, false, undefined, undefined, items, request);
export const checkSketch = (s: Sketch) => call<Report>([], false, undefined, s);
export const sketchFile = (s: Sketch) => call<string>([], true, undefined, s);
export const fitWire = (curve: Curve) => call<WireData>([], false, curve);
export const wireFile = (curve: Curve) => call<string>([], true, curve);
export const stepFile = (parts: Solid[], items: Item[]) =>
  call<string>(parts, true, undefined, undefined, items);
const cache = new Map<string, Promise<Display>>();
export const keyOf = meshKey;
export async function rebuild(items: Item[], force = false) {
  if (force) cache.clear();
  validateGraph(items);
  return Promise.all(
    items
      .filter((it): it is Solid => it.type === "Body")
      .map((p) =>
        getDisplay(p, items).catch((e) => {
          throw Error(p.name + " · " + e.message);
        }),
      ),
  );
}
export function getDisplay(p: Solid, items: Item[] = [p]) {
  const key = keyOf(p, items);
  if (!cache.has(key)) {
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(
      key,
      call<Display>([p], false, undefined, undefined, sources(p, items)).catch(
        (e) => {
          cache.delete(key);
          throw e;
        },
      ),
    );
  }
  return cache.get(key)!;
}
