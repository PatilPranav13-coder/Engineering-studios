import { mkdir, writeFile, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { project, read, sketch, snapshot } from "../src/model.ts";
import { plate } from "../src/sketch/geometry.ts";
import { sketchResult } from "../src/sketch/profile.ts";
import { startKernel } from "../src/kernel.ts";
import { importSTEP } from "replicad";
await startKernel();
await mkdir("examples", { recursive: true });
const s = { ...sketch("Plate outline and holes"), entities: plate() };
const p = project("Mounting plate", [s]);
const file = "examples/Mounting plate.estudio";
await writeFile(file, snapshot(p));
assert.deepEqual(read(await readFile(file, "utf8")), p);
const report = await sketchResult(s, false);
assert.equal(report.closed, 5);
assert.equal(report.open, 0);
assert.ok(
  Math.abs(report.area - (100 * 60 - 36 * (4 - Math.PI) - 4 * 16 * Math.PI)) <
    1e-7,
);
const step = await sketchResult(s, true);
await writeFile("examples/Mounting plate.step", step);
const imported = await importSTEP(new Blob([step]));
assert.equal(imported.edges.length, 12);
assert.ok(
  Math.abs(imported.edges.reduce((n, e) => n + e.length, 0) - report.length) <
    1e-7,
);
console.log("Plate profile in mm and mm²", report);
