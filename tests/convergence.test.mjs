import { test } from "node:test";
import { readFileSync } from "node:fs";
import { read } from "../src/model.ts";
import assert from "node:assert/strict";
import {
  convergence,
  convergenceReport,
  percentChange,
  probeChange,
} from "../src/analysis/convergence.ts";

const rows = () =>
  [0, 1, 2].map((i) => ({
    elements: [1000, 1100, 1210][i],
    size: [7.2, 5.4, 4][i],
    stress: 10,
    surface: 6,
    displacement: 1,
    probe: [-0.5, 0, 0.45],
  }));
test("screen each peak over both steps without attributing motion errors to stress", () => {
  const data = rows();
  data[0].displacement = 1.04;
  let c = convergence(data);
  assert.equal(c.warning, "Displacement unresolved");
  assert.ok(
    c.checks.stress.ok && c.checks.surface.ok && !c.checks.displacement.ok,
  );
  assert.match(c.message, /Stress is within 5%/);
  data[0].displacement = 1.02;
  data[0].stress = 10.5;
  data[0].surface = 6.3;
  assert.ok(convergence(data).stable);
  data[2].surface = 4;
  c = convergence(data);
  assert.ok(
    !c.stable &&
      c.checks.stress.ok &&
      !c.checks.surface.ok &&
      c.checks.displacement.ok,
  );
  assert.equal(c.warning, "Peak stress unresolved");
  assert.match(
    convergenceReport(data).join("\n"),
    /Surface peak stress +Above 5%/,
  );
});
test("similar element counts do not establish mesh independence", () => {
  const data = rows();
  data[2].elements = 1209;
  const c = convergence(data);
  assert.ok(!c.stable && !c.distinct);
  assert.ok(
    Object.values(c.checks).every((check) => check.status === "Inconclusive"),
  );
  assert.equal(probeChange(data, 2).status, "Meshes too similar");
});
test("a probe can change direction while maximum displacement stays constant", () => {
  const data = rows();
  data[0].probe = [-0.51, 0.001, -0.45];
  assert.ok(convergence(data).stable);
  assert.equal(probeChange(data, 0).status, "Within 2%");
  assert.equal(probeChange(data, 1).status, "No relative comparison");
  const z = probeChange(data, 2);
  assert.equal(z.status, "Direction changed");
  assert.deepEqual(z.absolute, [0.9, 0]);
  assert.deepEqual(z.relative, [2, 0]);
  assert.equal(z.ok, false);
  const report = convergenceReport(data).join("\n");
  assert.match(report, /Probe Z +Direction changed.+0\.9 mm +200%/);
  assert.match(report, /Probe Y +No relative comparison.+0\.001 mm +n\/a/);
  assert.doesNotMatch(report, /NaN|Infinity/);
});
test("a tiny nonzero component has no artificial displacement floor", () => {
  const data = rows();
  assert.ok(!probeChange(data, 1).ok);
  data.forEach((row, i) => (row.probe[1] = i === 2 ? 1e-40 : 1.03e-40));
  assert.equal(probeChange(data, 1).status, "Above 2%");
  assert.equal(percentChange(0.0200001), ">2%");
  assert.equal(percentChange(0.0500001), ">5%");
  assert.equal(percentChange(undefined), "n/a");
  delete data[1].probe;
  assert.throws(() => probeChange(data, 0), /Missing probe/);
  assert.throws(() => convergenceReport(data), /Missing probe/);
});
test("the published arm project reproduces the report and contains no placeholder measurements", () => {
  const doc = read(readFileSync("examples/Kestrel X4 - probe.estudio", "utf8"));
  const [arm, modes] = doc.document.studies;
  assert.equal(arm.observation, undefined);
  assert.equal(modes.armSource, arm.id);
  assert.deepEqual(arm.probe, [119, 0, 5]);
  assert.deepEqual(arm.force, [0, 0, 8]);
  const runs = arm.last.summary.comparison;
  const report = readFileSync("docs/kestrel-stress.txt", "utf8").replaceAll(
    "\r",
    "",
  );
  assert.ok(report.includes(convergenceReport(runs).join("\n")));
  assert.equal(probeChange(runs, 1).status, "Direction changed");
  assert.equal(probeChange(runs, 2).status, "Within 2%");
  assert.equal(convergence(runs).warning, "Peak stress unresolved");
  assert.ok(Math.abs(modes.last.spectrum.values[0] - 220.83) < 0.01);
  assert.doesNotMatch(report, /Synthetic UI|Mean measured/);
});

test("a single missing or zero finer value cannot be presented as agreement", () => {
  const data = rows();
  data[1].surface = 0;
  assert.equal(convergence(data).checks.surface.status, "Inconclusive");
  assert.doesNotMatch(convergenceReport(data).join("\n"), /Infinity|NaN/);
});
