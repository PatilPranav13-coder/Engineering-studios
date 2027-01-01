// Re-run the study created through the packaged assistant with the release solver.
import { startKernel } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { read, snapshot } from "../src/model.ts";
import { recorded, report } from "../src/analysis/study.ts";
import { makeCompound } from "replicad";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const input = process.argv[2] ?? ".artifacts/assistant-study.estudio";
const { solve } = await import(
  process.env.STUDIO_RUNNER
    ? pathToFileURL(resolve(process.env.STUDIO_RUNNER)).href
    : "../desktop/analysis/runner.cjs"
);
await startKernel();
const model = read(await readFile(input, "utf8"));
const { items, studies } = model.document;
const s = studies.at(-1);
const arm = items.find((i) => i.id === s.part);
assert.equal(arm.kind, "Motor arm");
assert.deepEqual(s.force, [0, 0, 12]);
const shape = makeCompound([
  buildPart({ ...arm, position: [0, 0, 0], rotation: [0, 0, 0] }, items, true),
]);
try {
  const step = await shape.blobSTEP().text();
  const { key, fixed, loaded, size, order, young, poisson, force } = s;
  const result = await solve(
    step,
    { mode: "static", key, fixed, loaded, size, order, young, poisson, force },
    console.log,
  );
  assert.equal(result.key, key);
  assert.ok(result.summary.residual < 1e-5);
  assert.ok(Math.abs(result.summary.reaction[2] + 12) < 1e-5);
  assert.ok(result.summary.displacement > 0);
  s.last = recorded(result);
  const data = snapshot(model);
  read(data);
  await writeFile(".artifacts/Kestrel 185.estudio", data);
  await writeFile(
    ".artifacts/Kestrel 185 arm.txt",
    report(model.name, arm.name, s, result),
  );
  console.log("PASS assistant arm load", result.summary);
} finally {
  shape.delete();
}
