import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { solve } from "../src/sketch/solve.ts";
import { drivenPlate } from "../src/sketch/constraints.ts";
import { startKernel } from "../src/kernel.ts";
import { sketch, read, snapshot, project } from "../src/model.ts";
import { sketchResult } from "../src/sketch/profile.ts";
await startKernel();
const solver = await make_gcs_wrapper();
try {
  const g = drivenPlate();
  g.rules[1].value = 120;
  g.rules[2].value = 70;
  g.rules[5].value = 10;
  const { entities, rules, dof, redundant } = solve(solver, g);
  assert.equal(dof, 0);
  assert.deepEqual(redundant, []);
  const s = { ...sketch("Driven plate"), entities, rules };
  const stats = await sketchResult(s, false);
  assert.ok(
    Math.abs(stats.area - (120 * 70 - 36 * (4 - Math.PI) - 100 * Math.PI)) <
      1e-6,
  );
  const doc = project("Constrained mounting plate", [s]);
  await mkdir("examples", { recursive: true });
  const file = "examples/Constrained mounting plate.estudio";
  await writeFile(file, snapshot(doc));
  assert.deepEqual(read(await readFile(file, "utf8")), doc);
  console.log(
    "Verified constrained plate",
    dof,
    "DOF,",
    rules.length,
    "constraints",
    stats,
  );
} finally {
  solver.destroy_gcs_module();
}
