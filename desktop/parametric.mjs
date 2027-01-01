import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { project, solid, read, snapshot } from "../src/model.ts";
import { propagate } from "../src/parameters.ts";
import { startKernel, check } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { solve } from "../src/sketch/solve.ts";
const [s, p, h] = read(
  await readFile("examples/Machined flange plate.estudio", "utf8"),
).document.items;
p.name = "Base extrusion";
h.hiddenByFeature = true;
h.visible = false;
const array = solid("Linear pattern", "Plate array", 0, "#89aeda");
array.dependencies = [h.id];
const doc = project("Parametric plate array", [s, p, h, array]);
const d = doc.document;
d.parameters = [
  { name: "Length", formula: "120 mm", unit: "mm" },
  { name: "Width", formula: "Length / 2 + 10 mm", unit: "mm" },
  { name: "Thickness", formula: "8 mm", unit: "mm" },
  { name: "Bore", formula: "Length / 4", unit: "mm" },
  { name: "Mount", formula: "10 mm", unit: "mm" },
  { name: "Copies", formula: "2", unit: "" },
  { name: "Pitch", formula: "Length + 15 mm", unit: "mm" },
];
d.bindings = [
  [s, s.rules[1].id, "Length"],
  [s, s.rules[2].id, "Width"],
  [s, s.rules[5].id, "Mount"],
  [p, "Depth", "Thickness"],
  [h, "Diameter", "Bore"],
  [h, "Depth", "Thickness + 4 mm"],
  [array, "Count", "Copies"],
  [array, "StepX", "Pitch"],
].map(([it, field, formula]) => ({ item: it.id, field, formula }));
const gcs = await make_gcs_wrapper();
d.items = await propagate(
  d.items,
  d,
  async (geo) => solve(gcs, geo),
  null,
  true,
);
gcs.destroy_gcs_module();
const raw = snapshot(doc);
assert.deepEqual(read(raw), doc);
await startKernel();
const result = buildPart(d.items[3], d.items, true);
const expected =
  2 * 8 * (120 * 70 - (4 - Math.PI) * 36 - Math.PI * (4 * 25 + 225));
assert.ok(Math.abs(check(result) - expected) < 1e-5);
console.log("Parametric array volume", check(result));
await writeFile("examples/Parametric plate array.estudio", raw);
result.delete();
