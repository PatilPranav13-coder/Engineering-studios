import { suggestMount } from "../src/analysis/mounts.ts";
import { surfaceValue } from "../src/analysis/surface.ts";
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
const probe = [25, 0, 5];
const axial = await task(step, { ...settings, probe });
const near = (v, expected, tol = 1e-7) =>
  assert.ok(
    Math.abs(v - expected) <= Math.abs(expected) * tol,
    v + " vs " + expected,
  );
near(axial.summary.displacement, 0.001);
assert.deepEqual(axial.summary.probe.point, probe);
near(axial.summary.probe.offset[0], 0.00075);
assert.ok(Math.hypot(...axial.summary.probe.offset.slice(1)) < 1e-10);
await assert.rejects(
  task(step, { ...settings, probe: [25, 0, 5.1] }),
  /Probe outside/,
);
near(axial.summary.stress, 2);
near(axial.summary.strain, 1e-5);
near(axial.summary.energy, 0.05);
near(axial.summary.reaction[0], -100);
assert.equal(axial.offsets.length, axial.vertices.length);
assert.equal(axial.mises.length, axial.faceIds.length);
assert.equal(axial.surfaceTensors.length, 18 * axial.faceIds.length);
near(axial.summary.surfaceStress, 2);
near(surfaceValue(axial, 1, 0.2, 0.3), 2);
near(surfaceValue(axial, 1, 0.2, 0.3, true), 1e-5);
const linear = await task(step, { ...settings, order: 1, probe: [0, 0, 2.5] });
near(linear.summary.probe.offset[0], 0.0005);
assert.equal(linear.summary.sampling, "constant");
assert.equal(linear.surfaceTensors, undefined);
near(surfaceValue(linear, 0, 0.2, 0.3), 2);
const local = await task(step, { ...settings, mode: "mesh", refine: [fixed] });
const count = (mesh, f) => mesh.faceIds.filter((v) => v === f).length;
assert.ok(count(local, fixed) > count(preview, fixed) * 1.4);
assert.equal(count(local, loaded), count(preview, loaded));
assert.equal(local.key, preview.key);
console.log("PASS axial and local refinement", axial.summary);
const compare = [];
for (const size of [5, 3]) {
  const bend = await task(step, {
    ...settings,
    size,
    force: [0, 0, -10],
    probe,
    poisson: 0.3,
  });
  const expected = (10 * 100 ** 3) / (3 * 200000 * ((10 * 5 ** 3) / 12));
  near(bend.summary.meanLoaded, expected, 0.04);
  near(
    bend.summary.probe.offset[2],
    -expected * ((0.75 ** 2 * (3 - 0.75)) / 2),
    0.04,
  );
  near(bend.summary.reaction[2], 10);
  assert.equal(bend.summary.sampling, "corners");
  near(Math.max(...bend.mises), bend.summary.surfaceStress);
  // Compare outer fibres to Mc/I away from end constraints and the load patch.
  const errors = [];
  for (let i = 0; i < bend.faceIds.length; i++) {
    const tri = bend.triangles
      .slice(3 * i, 3 * i + 3)
      .map((k) => bend.vertices.slice(3 * k, 3 * k + 3));
    for (const strain of [false, true]) {
      const peak = Math.max(
        ...[
          [0, 0],
          [1, 0],
          [0, 1],
        ].map(([u, v]) => surfaceValue(bend, i, u, v, strain)),
      );
      near(peak, (strain ? bend.strain : bend.mises)[i], 1e-6);
    }
    const x = tri.reduce((sum, p) => sum + p[0] / 3, 0);
    if (
      x < -35 ||
      x > 25 ||
      ![0, 5].some((z) => tri.every((p) => Math.abs(p[2] - z) < 1e-7))
    )
      continue;
    const stress = surfaceValue(bend, i, 1 / 3, 1 / 3);
    errors.push(Math.abs(stress / (0.24 * (50 - x)) - 1));
  }
  assert.ok(errors.length > 40 && Math.max(...errors) < 0.05);
  const mae = errors.reduce((a, b) => a + b, 0) / errors.length;
  assert.ok(mae < 0.01);
  if (size === 5) {
    const clean = await task(step, {
      ...settings,
      size,
      poisson: 0,
      force: [0, 0, -10],
    });
    near(clean.summary.surfaceStress, 24, 0.035);
  }
  console.log(
    "Surface benchmark",
    size,
    errors.length,
    mae,
    bend.summary.surfaceStress,
  );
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
assert.equal(suggestMount(preview), undefined);
const pattern = suggestMount(mesh);
assert.equal(pattern.end, root);
assert.deepEqual(pattern.holes, mounts);
near(pattern.span, arm.dims.BoltCircle);
near(pattern.diameter, 3.2);
const fromFile = await task(
  await readFile("docs/pilot/Participant/Rear right arm.step", "utf8"),
  { mode: "mesh", size: 4 },
);
assert.equal(fromFile.faces.filter((f) => f.bore).length, 6);
assert.equal(
  fromFile.faces.filter((f) => f.bore && Math.abs(f.bore.diameter - 3.2) < 1e-5)
    .length,
  5,
);
const proposed = suggestMount(fromFile);
assert.equal(proposed.holes.length, 4);
assert.ok(proposed.holes.every((i) => fromFile.faces[i].center[0] > 90));
assert.ok(Math.abs(fromFile.faces[proposed.end].center[0]) < 1e-6);
console.log(
  "PASS CAD bore pattern, excluding the same-size root hole, shaft and outer fillets",
  proposed,
);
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
