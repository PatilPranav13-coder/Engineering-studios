import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { importSTEP, isShape3D } from "replicad";
import { startKernel, check } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { project, read, solid, snapshot } from "../src/model.ts";
await startKernel();
await mkdir("examples", { recursive: true });
const source = read(
  await readFile("examples/Constrained mounting plate.estudio", "utf8"),
).document.items[0];
source.visible = false;
const pad = solid("Extrude", "Plate · 8 mm");
pad.dims.Depth = 8;
pad.dependencies = [source.id];
pad.visible = false;
const plate = buildPart(pad, [source]);
const face = plate.faces.findIndex(
  (f) => f.geomType === "PLANE" && f.normalAt().z > 0.999,
);
assert.ok(face >= 0);
const bore = solid("Hole", "Centre bore", 0, "#89aeda");
bore.dependencies = [pad.id];
bore.dims = { ...bore.dims, Face: face + 1, Diameter: 30, Depth: 12 };
const doc = project("Machined flange plate", [source, pad, bore]);
const target = "examples/Machined flange plate";
await writeFile(target + ".estudio", snapshot(doc));
const saved = read(await readFile(target + ".estudio", "utf8"));
assert.deepEqual(saved, doc);
const result = buildPart(bore, saved.document.items, true);
const expected = 8 * (120 * 70 - (4 - Math.PI) * 36 - Math.PI * (4 * 25 + 225));
assert.ok(Math.abs(check(result) - expected) < 1e-5);
assert.equal(result.faces.length, 15);
const step = await result.blobSTEP().text();
await writeFile(target + ".step", step);
const back = await importSTEP(new Blob([step]));
assert.ok(isShape3D(back));
assert.ok(Math.abs(check(back) - expected) < 1e-5);
console.log("Verified machined plate in mm³", check(result), check(back));
