import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { makeCompound, importSTEP, isShape3D, measureVolume } from "replicad";
import { quadcopter } from "../src/quad.ts";
import { snapshot, read } from "../src/model.ts";
import { startKernel, check } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
const name = "examples/Kestrel X4";
const doc = quadcopter();
await writeFile(name + ".estudio", snapshot(doc));
const items = read(await readFile(name + ".estudio", "utf8")).document.items;
await startKernel();
const bodies = items.map((it) => buildPart(it, items, true));
const model = makeCompound(bodies);
const volume = check(model);
const data = await model.blobSTEP().text();
await writeFile(name + ".step", data);
const roundtrip = await importSTEP(new Blob([data]));
assert.ok(isShape3D(roundtrip));
assert.equal(roundtrip.solids.length, 47);
const delta = Math.abs(check(roundtrip) - volume);
console.log(
  "STEP size, bodies, volume, difference",
  data.length,
  roundtrip.solids.length,
  volume,
  delta,
);
assert.ok(delta < 1e-5 * volume);
