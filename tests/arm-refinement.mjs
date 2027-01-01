import { readFile, writeFile } from "node:fs/promises";
import { startKernel } from "../src/kernel.ts";
import { read } from "../src/model.ts";
import { buildPart } from "../src/modelling.ts";
import { solve } from "../desktop/analysis/runner.cjs";
import assert from "node:assert/strict";
import { makeCompound } from "replicad";
await startKernel();
const doc = read(await readFile("examples/Kestrel arm study.estudio", "utf8"));
const {
  items,
  studies: [study],
} = doc.document;
const arm = items.find((q) => q.id === study.part);
const shape = makeCompound([
  buildPart({ ...arm, position: [0, 0, 0], rotation: [0, 0, 0] }, items, true),
]);
const step = await shape.blobSTEP().text();
shape.delete();
const runs = [];
for (const size of [6, 4, 3]) {
  const { elements, meshVolume, volume, summary } = await solve(step, {
    ...study,
    size,
    mode: "static",
  });
  const { dofs, displacement, stress, meanLoaded, reaction, residual } =
    summary;
  assert.ok(Math.abs(reaction[2] + 10) < 1e-5);
  const row = {
    size,
    elements,
    dofs,
    displacement,
    stress,
    meanLoaded,
    volumeError: 100 * (meshVolume / volume - 1),
    residual,
  };
  console.log(row);
  runs.push(row);
}
assert.ok(runs[2].elements > runs[0].elements);
const result = await solve(step, {
  ...study,
  size: 4,
  mode: "static",
  force: [0, 0, 5],
});
assert.ok(
  Math.abs(2 * result.summary.displacement - runs[1].displacement) < 1e-7,
);
console.log("PASS force scaling");
await writeFile(".artifacts/refinement.json", JSON.stringify(runs, null, 2));
