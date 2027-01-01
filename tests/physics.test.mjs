import { crossings } from "../src/analysis/rotor.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { read, snapshot } from "../src/model.ts";
import {
  verifyStudies,
  settings,
  readyForSolve,
  recorded,
  job,
  report,
} from "../src/analysis/study.ts";
import { interpret, clauses } from "../src/assistant/offline.ts";
import { validatePlan } from "../src/assistant/plan.ts";
test("Shaft and blade-pass frequencies cross at the correct speed", () => {
  const a = crossings([150, 400], { blades: 3, low: 3000, high: 10000 });
  assert.deepEqual(
    a.filter((c) => c.inside).map((c) => c.rpm),
    [3000, 8000, 9000],
  );
  assert.throws(() => crossings([150], { blades: 0, low: 0, high: 2000 }));
  assert.throws(() => crossings([150], { blades: 2, low: 8000, high: 1000 }));
});
const lab = read(
  readFileSync("examples/Kestrel simulation lab.estudio", "utf8"),
);
const done = read(
  readFileSync("examples/Kestrel simulations solved.estudio", "utf8"),
);
const [heat, modal, buck] = done.document.studies;
test("Version 11 preserves all four study types and migrates legacy static work", () => {
  const old = read(readFileSync("examples/Kestrel 185.estudio", "utf8"));
  assert.equal(old.version, 12);
  assert.ok(old.document.studies[0].last.summary.displacement > 0);
  assert.deepEqual(read(snapshot(done)), done);
  assert.throws(
    () => read(snapshot({ ...lab, version: 10 })),
    /Unsupported study type/,
  );
  assert.deepEqual(
    lab.document.studies.map((s) => job(s).mode),
    ["thermal", "modal", "buckling", "static"],
  );
  assert.ok(lab.document.studies.every(readyForSolve));
  assert.equal(job(heat, false).mode, "mesh");
});
test("Thermal conditions reject invalid magnitudes and shared or unbound boundaries", () => {
  const base = { ...heat, last: undefined };
  for (const delta of [
    { conductivity: 0 },
    { temperature: -274 },
    { film: -1 },
    { ambient: NaN },
    { power: Infinity },
    { cooled: [heat.fixed[0]] },
    { cooled: [3, 3] },
  ]) {
    assert.throws(() =>
      verifyStudies([{ ...base, physics: { ...heat.physics, ...delta } }]),
    );
  }
  assert.equal(
    readyForSolve({
      ...base,
      fixed: [],
      physics: { ...heat.physics, cooled: [] },
    }),
    false,
  );
  assert.equal(readyForSolve({ ...base, loaded: [] }), false);
  assert.ok(readyForSolve({ ...base, fixed: [] }));
  assert.equal(
    readyForSolve({
      ...base,
      fixed: [],
      physics: { ...heat.physics, film: 0 },
    }),
    false,
  );
});
test("Mode counts, density, residuals, preload and result types are validated", () => {
  const bad = [
    { ...modal, physics: { ...modal.physics, count: 9 } },
    { ...modal, physics: { ...modal.physics, density: 0 } },
    { ...modal, loaded: heat.loaded },
    { ...modal, last: heat.last },
    {
      ...modal,
      last: {
        ...modal.last,
        spectrum: { ...modal.last.spectrum, values: [3, 2, 1] },
      },
    },
    {
      ...modal,
      last: {
        ...modal.last,
        spectrum: { ...modal.last.spectrum, residuals: [0.01, 0, 0] },
      },
    },
    {
      ...heat,
      last: { ...heat.last, thermal: { ...heat.last.thermal, minimum: 300 } },
    },
    { ...buck, last: { ...buck.last, preload: undefined } },
    { ...buck, force: [0, 0, 0] },
  ];
  for (const s of bad) assert.throws(() => verifyStudies([s]));
  assert.equal(settings("modal", "Aluminium").density, 2700);
  assert.equal(settings("thermal", "Steel").conductivity, 50);
});
test("Physics reports preserve inputs, units and solver limits without serialising field arrays", () => {
  for (const s of [heat, modal, buck]) {
    const result = {
      ...s.last,
      key: s.key,
      faces: Array.from({ length: 14 }, () => ({
        kind: "Plane",
        center: [0, 0, 0],
        area: 22,
      })),
      flux: [12],
      vectors: [[1, 0, 0]],
    };
    const file = report("Lab", "Arm", s, result);
    assert.match(file, /CAD face signature/);
    assert.match(
      file,
      s === heat
        ? /Heat removed by convection/
        : s === modal
          ? /174.7059 Hz/
          : /reference load/,
    );
    assert.throws(
      () => report("Lab", "Arm", s, { ...result, key: "unrelated" }),
      /Solve/,
    );
    assert.equal(recorded(result).vectors, undefined);
    assert.equal(recorded(result).flux, undefined);
  }
});
test("Assistant recognises combined thermal, vibration and compression studies with bounded inputs", () => {
  const prompt =
    "Prepare an arm cooling study with 1.5 W\nCalculate 3 vibration modes\nPrepare a buckling study with 100 N";
  const parse = (s) =>
    interpret(
      s,
      clauses(s).map(() => [{ name: "Study", score: 0.7 }]),
      lab,
      undefined,
      true,
    ).plan;
  assert.deepEqual(validatePlan(parse(prompt)), {
    base: "Current",
    armHeat: 1.5,
    armModes: 3,
    armCompression: 100,
  });
  assert.throws(() => parse("Thermal study"), /watts/);
  assert.throws(() => validatePlan(parse("Find 100 vibration modes")), /eight/);
  assert.throws(
    () => validatePlan(parse("Arm buckling with -10 N")),
    /positive/,
  );
});
