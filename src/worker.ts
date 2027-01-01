import { collisions } from "./scan.ts";
import { exportMesh, type MeshFormat } from "./exchange.ts";
import { inspect } from "./inspect.ts";
import type { InspectRequest } from "./metrology.ts";
import { buildWire, exportWire } from "./wire.ts";
import { sketchResult } from "./sketch/profile.ts";
import { buildPart } from "./modelling.ts";
import type { Sketch, Curve, Solid, Item } from "./model.ts";
import wasm from "replicad-opencascadejs/wasm?url";
import { display, startKernel, check } from "./kernel.ts";
import { makeCompound } from "replicad";

const ready = startKernel(wasm);
self.onmessage = async ({
  data,
}: {
  data: {
    id: number;
    parts: Solid[];
    items: Item[];
    step: boolean;
    curve?: Curve;
    sketch?: Sketch;
    inspect?: InspectRequest;
    format?: MeshFormat;
    scan?: boolean;
  };
}) => {
  const { id, parts, step } = data;
  try {
    await ready;
    if (data.scan) {
      self.postMessage({ id, value: collisions(data.items) });
      return;
    }
    if (data.format) {
      self.postMessage({
        id,
        value: await exportMesh(parts, data.items, data.format),
      });
      return;
    }
    if (data.inspect) {
      self.postMessage({ id, value: inspect(parts, data.items, data.inspect) });
      return;
    }
    if (data.sketch) {
      self.postMessage({ id, value: await sketchResult(data.sketch, step) });
      return;
    }
    if (data.curve) {
      const { formula, position, rotation } = data.curve;
      if (step)
        self.postMessage({
          id,
          value: await exportWire(formula, position, rotation),
        });
      else {
        const { wire, report } = buildWire(formula);
        wire.delete();
        self.postMessage({ id, value: report });
      }
      return;
    }
    if (step) {
      if (!parts.length) throw Error("Show at least one solid to export.");
      const solids = parts.map((p) => {
        const s = buildPart(p, data.items, true);
        check(s);
        return s;
      });
      const model = makeCompound(solids);
      try {
        self.postMessage({ id, value: await model.blobSTEP().text() });
      } finally {
        model.delete();
      }
    } else {
      const p = parts[0],
        s = buildPart(p, data.items);
      try {
        self.postMessage({ id, value: display(s) });
      } finally {
        s.delete();
      }
    }
  } catch (err) {
    self.postMessage({
      id,
      error:
        err instanceof Error
          ? err.message
          : "Open CASCADE could not build this geometry.",
    });
  }
};
