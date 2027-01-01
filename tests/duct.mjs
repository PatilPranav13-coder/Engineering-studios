import { startKernel } from "../src/kernel.ts";
import { read, snapshot } from "../src/model.ts";
import { buildPart } from "../src/modelling.ts";
import { makeCompound } from "replicad";
import { solve } from "../desktop/analysis/runner.cjs";
import { initial, job, recorded, report } from "../src/analysis/study.ts";
import { flowDefaults } from "../src/analysis/flow.ts";
import { coolingDuct } from "../src/assistant/catalog.ts";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
await startKernel();
const p = read(snapshot(coolingDuct())),
  d = p.document;
const duct = d.items.find((it) => it.name === "Air passage");
const body = makeCompound([buildPart(duct, d.items, true)]);
const step = await body.blobSTEP().text();
body.delete();
const s = {
  ...initial(duct.id),
  name: "Pin channel · airflow",
  size: Number(process.argv[2] ?? 2.5),
  physics: { ...flowDefaults(), watts: 0.002, drop: 0.012, iterations: 14 },
};
const mesh = await solve(step, job(s, false), console.log);
console.log(mesh.elements, mesh.faces);
const face = (axis, n) => [
  mesh.faces.findIndex(
    (f) => f.kind === "Plane" && Math.abs(f.center[axis] - n) < 1e-5,
  ),
];
s.fixed = face(0, -20);
s.loaded = face(0, 20);
s.physics.heated = face(2, 0);
s.key = mesh.key;
d.studies = [s];
read(snapshot(p));
await writeFile(".artifacts/Controller cooling duct.estudio", snapshot(p));
const result = await solve(step, job(s), console.log);
console.log(result.flow);
assert.ok(
  result.flow.imbalance < 1e-5 && result.flow.transport.imbalance < 1e-6,
);
s.last = recorded(result);
read(snapshot(p));
await writeFile(".artifacts/duct-results.json", JSON.stringify(result));
await writeFile(".artifacts/Controller cooling solved.estudio", snapshot(p));
await writeFile(
  ".artifacts/Controller flow.txt",
  report(p.name, duct.name, s, result),
);
