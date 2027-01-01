import { startKernel } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { solid } from "../src/model.ts";
import { initial } from "../src/analysis/study.ts";
import { compareFrequencies } from "../src/analysis/arm.ts";
import { makeCompound } from "replicad";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const { solve } = await import(
  process.env.STUDIO_RUNNER
    ? pathToFileURL(resolve(process.env.STUDIO_RUNNER)).href
    : "../desktop/analysis/runner.cjs"
);
await startKernel();
const block = solid("Box");
block.dims = { Width: 100, Depth: 10, Height: 5 };
const body = makeCompound([buildPart(block, [block], true)]);
const step = await body.blobSTEP().text();
body.delete();
const task = (a) => solve(step, a, () => {});
const mesh = await task({ mode: "mesh", size: 4 });
const fixed = [mesh.faces.findIndex((f) => f.center[0] < -49.99)],
  loaded = [mesh.faces.findIndex((f) => f.center[0] > 49.99)];
const config = { key: mesh.key, order: 2, size: 4, fixed, loaded };
function near(value, target, tolerance = 1e-6) {
  const diff = Math.abs(value - target) / Math.max(1, Math.abs(target));
  console.log(value, "target", target, "error", diff);
  assert.ok(diff < tolerance);
}
const heat = {
  ...config,
  mode: "thermal",
  conductivity: 200,
  film: 50,
  temperature: 20,
  ambient: 15,
  internal: 0,
  power: 5,
  cooled: [],
};
const bar = await task(heat);
near(bar.thermal.minimum, 20);
near(bar.thermal.maximum, 70);
near(bar.thermal.removed, 5);
near(bar.thermal.peak, 100000);
assert.equal(bar.temperatures.length, bar.nodes);
assert.equal(bar.flux.length, bar.faceIds.length);
console.log("PASS steady conduction");
const conv = await task({
  ...heat,
  order: 1,
  fixed: [],
  cooled: fixed,
  film: 1000,
});
near(conv.thermal.minimum, 115);
near(conv.thermal.maximum, 165);
near(conv.thermal.convected, 5);
console.log("PASS convection-only sink");
const source = await task({ ...heat, loaded: [], power: 0, internal: 5 });
near(source.thermal.maximum, 45);
near(source.thermal.removed, 5);
console.log("PASS volumetric heating");
await assert.rejects(task({ ...heat, fixed: [] }), /temperature|convection/);
await assert.rejects(task({ ...heat, cooled: fixed }), /separate/);
await assert.rejects(task({ ...heat, key: "stale" }), /Geometry changed/);
const spec = {
  ...config,
  young: 200000,
  poisson: 0,
  density: 7800,
  count: 3,
  force: [-100, 0, 0],
};
const modes = await compareFrequencies(
  {
    ...initial(block.id),
    ...config,
    material: "Custom",
    young: spec.young,
    poisson: spec.poisson,
    force: [0, 0, 0],
    loaded: [],
    physics: { mode: "modal", density: spec.density, count: spec.count },
  },
  task,
);
const inert = (10 * 5 ** 3) / 12;
const fundamental =
  ((1.875104068711961 / 100) ** 2 / (2 * Math.PI)) *
  Math.sqrt((spec.young * inert) / (spec.density * 1e-12 * 50));
const rows = modes.spectrum.comparison;
assert.deepEqual(
  rows.map((r) => r.size),
  [7.2, 5.4, 4],
);
for (const r of rows) {
  near(r.values[0], fundamental, 0.03);
  near(r.values[1], fundamental * 2, 0.04);
}
console.log("PASS cantilever frequency comparison", JSON.stringify(rows));
assert.ok(modes.vectors.every((v) => v.length === modes.vertices.length));
const heavy = await task({
  ...spec,
  mode: "modal",
  density: spec.density * 4,
  loaded: [],
});
near(modes.spectrum.values[0], 2 * heavy.spectrum.values[0]);
console.log("PASS cantilever bending frequencies, mass scaling");
const reference = spec.young * inert * (Math.PI / 200) ** 2;
const buck = await task({ ...spec, mode: "buckling" });
near(buck.spectrum.values[0] * 100, reference, 0.03);
near(buck.preload.reaction[0], 100);
const twice = await task({ ...spec, mode: "buckling", force: [-200, 0, 0] });
near(twice.spectrum.values[0] * 2, buck.spectrum.values[0]);
assert.ok(buck.spectrum.residuals.every((x) => x < 1e-5));
console.log("PASS clamped-free Euler column and reference load scaling");
