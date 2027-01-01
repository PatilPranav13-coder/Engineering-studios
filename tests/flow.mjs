import { startKernel } from "../src/kernel.ts";
import { cutFlow } from "../src/analysis/slice.ts";
import { solid } from "../src/model.ts";
import { buildPart } from "../src/modelling.ts";
import { makeCompound } from "replicad";
import { writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { solve } = await import(
  process.env.STUDIO_RUNNER
    ? pathToFileURL(resolve(process.env.STUDIO_RUNNER)).href
    : "../desktop/analysis/runner.cjs"
);
await mkdir(".artifacts", { recursive: true });
await startKernel();
const box = solid("Box");
box.dims = { Width: 40, Depth: 6, Height: 6 };
const model = makeCompound([buildPart(box, [box], true)]);
const step = await model.blobSTEP().text();
model.delete();
const task = (a) => solve(step, a, console.log);
const mesh = await task({ mode: "mesh", size: 2.4 });
const select = (axis, n) => [
  mesh.faces.findIndex((f) => Math.abs(f.center[axis] - n) < 1e-5),
];
const settings = {
  mode: "flow",
  order: 2,
  key: mesh.key,
  fixed: select(0, -20),
  loaded: select(0, 20),
  heated: select(2, 0),
  iterations: 18,
  size: 2.4,
  watts: 0.004,
  inletTemp: 20,
  fluid: "Air",
  rho: 1.204,
  viscosity: 0.0000181,
  capacity: 1006,
  conductivity: 0.0257,
  drop: 0.05,
};
const odds = Array.from({ length: 100 }, (_, i) => 2 * i + 1);
const correction =
  1 -
  (192 / Math.PI ** 5) *
    odds.reduce((s, n) => s + Math.tanh((n * Math.PI) / 2) / n ** 5, 0);
const expected =
  ((settings.drop * 0.006 ** 2) / (12 * settings.viscosity * 0.04)) *
  correction;
for (const size of [1.8, 1.4]) {
  const r = await task({ ...settings, size });
  console.log("RESULT", size, r.elements, r.flow, "reference mean", expected);
  await writeFile(".artifacts/flow-" + size + ".json", JSON.stringify(r));
  assert.ok(Math.abs(r.flow.mean / expected - 1) < 0.05);
  const mid = cutFlow(r, 0, 0.5, 50);
  console.log(
    "centre",
    mid.data.Speed[1300],
    "reference",
    expected * 2.096,
    "peak relative diff",
    r.flow.maximum / (expected * 2.096) - 1,
  );
  assert.ok(Math.abs(mid.data.Speed[1300] / expected - 2.096) < 0.1);
  assert.ok(r.flow.imbalance < 1e-5 && r.flow.transport.imbalance < 1e-6);
  assert.ok(Math.abs(r.flow.transport.outlet - 21.023) < 0.03);
  assert.ok(Math.abs(r.flow.maximum / (expected * 2.096) - 1) < 0.02);
  assert.equal(r.cells.length, 10 * r.elements);
}
console.log("PASS duct benchmark");
