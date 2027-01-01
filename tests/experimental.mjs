// Rectangular beam, Tables 1, 5 and 6 of https://doi.org/10.18280/mmep.110310
import { startKernel } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { solid, project, snapshot, read } from "../src/model.ts";
import { initial, settings, job, recorded } from "../src/analysis/study.ts";
import { makeCompound } from "replicad";
import { solve } from "../desktop/analysis/runner.cjs";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
await startKernel();
const beam = solid("Box", "Steel beam");
beam.dims = { Width: 500, Depth: 50, Height: 4 };
beam.density = 7850;
const model = project("Steel cantilever · comparison", [beam]);
model.document.studies = [];
const body = makeCompound([buildPart(beam, [beam], true)]);
const step = await body.blobSTEP().text();
body.delete();
const measured = [15.12, 89.53, 153.2],
  reference = [13.141, 82.309, 162.06];
for (const size of [16, 10]) {
  const s = {
    ...initial(beam.id),
    size,
    material: "Steel",
    young: 200000,
    poisson: 0.3,
    name: "Modes · " + size + " mm",
    physics: settings("modal", "Steel"),
  };
  const mesh = await solve(step, job(s, false), () => {});
  s.key = mesh.key;
  s.fixed = [mesh.faces.findIndex((f) => f.center[0] < -249.99)];
  const result = await solve(step, job(s), console.log);
  s.last = recorded(result);
  model.document.studies.push(s);
  console.log(
    size,
    result.elements,
    result.spectrum.values.map((value, i) => ({
      value,
      measured: measured[i],
      experimentalDiffPct: 100 * (value / measured[i] - 1),
      otherFEADiffPct: 100 * (value / reference[i] - 1),
    })),
  );
  assert.ok(result.spectrum.residuals.every((e) => e < 1e-5));
}
read(snapshot(model));
await writeFile(".artifacts/Steel cantilever.estudio", snapshot(model));
