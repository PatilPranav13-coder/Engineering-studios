import { startKernel } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { solid, read } from "../src/model.ts";
import { solve } from "../desktop/analysis/runner.cjs";
import { makeCompound } from "replicad";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
await mkdir(".artifacts", { recursive: true });
await startKernel();
async function geometry(s, items = [s]) {
  const shape = makeCompound([
    buildPart({ ...s, position: [0, 0, 0], rotation: [0, 0, 0] }, items, true),
  ]);
  try {
    return await shape.blobSTEP().text();
  } finally {
    shape.delete();
  }
}
const block = solid("Box");
block.dims = { Width: 100, Depth: 10, Height: 5 };
const step = await geometry(block);
const task = (source, a) => solve(source, a, console.log);
const preview = await task(step, { mode: "mesh", size: 4 });
const fixed = preview.faces.findIndex((f) => f.center[0] < -49.99),
  loaded = preview.faces.findIndex((f) => f.center[0] > 49.99);
const settings = {
  mode: "static",
  key: preview.key,
  fixed: [fixed],
  loaded: [loaded],
  size: 4,
  young: 200000,
  poisson: 0,
  order: 2,
  force: [100, 0, 0],
};
const axial = await task(step, settings);
const near = (v, expected, tol = 1e-7) =>
  assert.ok(
    Math.abs(v - expected) <= Math.abs(expected) * tol,
    v + " vs " + expected,
  );
near(axial.summary.displacement, 0.001);
near(axial.summary.stress, 2);
near(axial.summary.strain, 1e-5);
near(axial.summary.energy, 0.05);
near(axial.summary.reaction[0], -100);
assert.equal(axial.offsets.length, axial.vertices.length);
assert.equal(axial.mises.length, axial.faceIds.length);
console.log("PASS axial", axial.summary);
const compare = [];
for (const size of [5, 3]) {
  const bend = await task(step, {
    ...settings,
    size,
    force: [0, 0, -10],
    poisson: 0.3,
  });
  const expected = (10 * 100 ** 3) / (3 * 200000 * ((10 * 5 ** 3) / 12));
  near(bend.summary.meanLoaded, expected, 0.04);
  near(bend.summary.reaction[2], 10);
  compare.push({
    size,
    expected,
    deflection: bend.summary.meanLoaded,
    dofs: bend.summary.dofs,
  });
}
console.log("PASS bending", compare);
const items = read(await readFile("examples/Kestrel X4.estudio", "utf8"))
  .document.items;
const arm = items.find((i) => i.kind === "Motor arm");
const armStep = await geometry(arm, items);
const mesh = await task(armStep, { mode: "mesh", size: 4 });
console.log(
  mesh.elements,
  mesh.faces.map((f, i) => [
    i,
    f.kind,
    ...f.center.map((n) => +n.toFixed(2)),
    +f.area.toFixed(2),
  ]),
);
const root = mesh.faces.findIndex((f) => Math.abs(f.center[0]) < 1e-5);
const mounts = mesh.faces
  .map((f, i) =>
    f.kind === "Cylinder" &&
    Math.abs(
      Math.hypot(f.center[0] - arm.dims.Length, f.center[1]) -
        arm.dims.BoltCircle / 2,
    ) < 0.01
      ? i
      : -1,
  )
  .filter((i) => i >= 0);
assert.ok(root !== -1);
assert.equal(mounts.length, 4);
const spec = {
  ...settings,
  key: mesh.key,
  fixed: [root],
  loaded: mounts,
  force: [0, 0, 10],
  young: 69000,
  poisson: 0.33,
};
const result = await task(armStep, spec);
near(result.summary.reaction[2], -10);
console.log("PASS arm", result.summary);
await writeFile(
  ".artifacts/arm-study.json",
  JSON.stringify({ spec, part: arm.id, result, compare }),
);
await assert.rejects(
  task(step, { ...settings, key: "stale" }),
  /Geometry changed/,
);
await assert.rejects(
  task(step, { ...settings, loaded: [fixed] }),
  /both fixed/,
);
const control = new AbortController();
const job = solve(step, settings, () => control.abort(), control.signal);
await assert.rejects(job, /cancel/i);
console.log("PASS stale selections, load conflict, cancellation");
