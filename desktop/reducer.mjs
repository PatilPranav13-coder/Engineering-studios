import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { makeCompound, importSTEP, isShape3D } from "replicad";
import { gearbox } from "../src/gearbox.ts";
import { snapshot, read } from "../src/model.ts";
import { startKernel, check } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";

const path = "examples/Spur reducer";
const p = gearbox();
await writeFile(path + ".estudio", snapshot(p));
const model = read(await readFile(path + ".estudio", "utf8"));
assert.deepEqual(model, p);
const { items } = model.document;
await startKernel();
const compound = makeCompound(
  items.map((part) => buildPart(part, items, true)),
);
const volume = check(compound);
const data = await compound.blobSTEP().text();
await writeFile(path + ".step", data);
const reimport = await importSTEP(new Blob([data]));
assert.ok(isShape3D(reimport));
assert.equal(reimport.solids.length, items.length);
const delta = Math.abs(check(reimport) - volume);
console.log(
  "Reducer STEP bytes, solids, volume and delta",
  data.length,
  reimport.solids.length,
  volume,
  delta,
);
assert.ok(delta < volume * 1e-6);
