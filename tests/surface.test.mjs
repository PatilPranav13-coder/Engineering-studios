import { test } from "node:test";
import assert from "node:assert/strict";
import { surfaceValue, surfaceCsv } from "../src/analysis/surface.ts";
import { convergence, convergenceReport } from "../src/analysis/convergence.ts";
test("Interpolate the signed tensor before computing equivalent stress", () => {
  const r = {
    surfaceTensors: [1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    shearModulus: 1,
  };
  assert.equal(surfaceValue(r, 0, 0.5, 0), 0);
  assert.equal(surfaceValue(r, 0, 0.5, 0, true), 0);
  assert.ok(Math.abs(surfaceValue(r, 0, 0, 1) - Math.sqrt(12)) < 1e-10);
  assert.ok(Math.abs(surfaceValue(r, 0, 0, 1, true) - 1) < 1e-10);
  assert.throws(() => surfaceCsv(r));
});
test("Require resolved meshes and check both successive changes for displacement and stresses", () => {
  const run = (size, elements, stress, displacement = 1, surface = stress) => ({
    size,
    elements,
    stress,
    displacement,
    surface,
  });
  const rows = [run(5, 400, 24), run(4, 700, 24.1), run(3, 1300, 24.2)];
  assert.ok(convergence(rows).stable);
  assert.ok(!convergence([run(5, 690, 24), ...rows.slice(1)]).stable);
  assert.ok(!convergence([run(5, 400, 16), ...rows.slice(1)]).stable);
  assert.ok(!convergence([run(5, 400, 24, 1, 19), ...rows.slice(1)]).stable);
  assert.ok(!convergence([run(5, 400, 24, 1.04), ...rows.slice(1)]).stable);
  assert.throws(() => convergence([...rows.slice(0, 2), run(4, 900, 24)]));
  assert.match(convergenceReport(rows).join("\n"), /5% stress/);
});
