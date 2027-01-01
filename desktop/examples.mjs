import { mkdir, writeFile, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { curve, project, snapshot, read, solid } from "../src/model.ts";
import { defaultsFor } from "../src/math.ts";
import { buildWire, exportWire } from "../src/wire.ts";
import { body, check, startKernel } from "../src/kernel.ts";
import { importSTEP } from "replicad";
await startKernel();
await mkdir("examples", { recursive: true });
const path = curve({
  ...defaultsFor("Parametric 3D"),
  expression: "14*cos(t)",
  second: "14*sin(t)",
  third: "4*t/pi",
  max: 10 * Math.PI,
  samples: 601,
  tolerance: 0.002,
  width: 3,
});
path.name = "Coil centreline";
path.cad = buildWire(path.formula).report;
const guide = solid("Cylinder", "Reference mandrel", 0, "#546f91");
guide.dims = { Radius: 12, Height: 40 };
assert.ok(check(body(guide.kind, guide.dims)) > 0);
const section = curve({
  ...defaultsFor("Parametric 2D"),
  expression: "1.5*cos(t)",
  second: "1.5*sin(t)",
  plane: "XZ",
});
section.name = "Wire section";
section.position = [14, 0, 0];
section.color = "#53d4ae";
section.cad = buildWire(section.formula).report;
const sketch = project("Coil layout", [path, guide, section]);
const file = "examples/Coil layout.estudio";
await writeFile(file, snapshot(sketch));
assert.deepEqual(read(await readFile(file, "utf8")), sketch);
const step = await exportWire(path.formula, path.position, path.rotation);
await writeFile("examples/Coil centreline.step", step);
const shape = await importSTEP(new Blob([step]));
const length = shape.edges.reduce((sum, e) => sum + e.length, 0);
const expected = Math.hypot(140 * Math.PI, 40);
assert.ok(Math.abs(length - expected) < 0.02);
console.log("Coil path in mm", {
  length,
  expected,
  area: section.cad.area,
  report: path.cad,
});
