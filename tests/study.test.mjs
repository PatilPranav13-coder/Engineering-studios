import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { project, read, snapshot, solid } from "../src/model.ts";
import {
  initial,
  verifyStudies,
  recorded,
  diagnostics,
  report,
} from "../src/analysis/study.ts";
const arm = solid("Motor arm"),
  base = initial(arm.id);
test("Study schema, v9 migration and actual bundled drone setup", () => {
  const p = project("Arm", [arm]);
  p.version = 9;
  assert.equal(read(snapshot(p)).version, 12);
  p.document.studies = [base];
  assert.throws(() => read(snapshot(p)), /Unsupported study/);
  p.version = 10;
  assert.deepEqual(read(snapshot(p)).document.studies, [base]);
  const d = read(
    readFileSync("examples/Kestrel arm study.estudio", "utf8"),
  ).document;
  const [s] = d.studies;
  assert.equal(d.items.find((q) => q.id === s.part).kind, "Motor arm");
  assert.equal(s.loaded.length, 4);
  assert.deepEqual(s.force, [0, 0, 10]);
  assert.equal(s.last, undefined);
});
test("Study settings reject invalid input, duplicate or overlapping constraints and impossible material parameters", () => {
  for (const delta of [
    { size: 0 },
    { key: "bogus" },
    { young: NaN },
    { force: [1, 2] },
    { poisson: 0.5 },
    { order: 3 },
    { loaded: [1] },
    { key: "a".repeat(64), fixed: [1], loaded: [1] },
    { key: "a".repeat(64), loaded: [1, 1] },
    { last: {} },
  ]) {
    assert.throws(() => verifyStudies([{ ...base, ...delta }]));
  }
  assert.throws(() => verifyStudies([base, base]));
});
test("Reports bind to current analysis, include checks and reject stale picks", () => {
  const r = {
    nodes: 8,
    volume: 150,
    meshVolume: 143,
    quality: 0.09,
    elements: 6,
    summary: {
      displacement: 0.1,
      atDeflection: [1, 1, 1],
      dofs: 24,
      loadArea: 1,
      stress: 50,
      strain: 0.015,
      atStress: [1, 1, 1],
      reaction: [0, 0, 10],
      residual: 1e-12,
      energy: 0.5,
      meanLoaded: 0.1,
    },
    key: "3".repeat(64),
    faces: [0, 1].map((i) => ({ kind: "Plane", area: 1, center: [i, 0, 0] })),
  };
  const s = { ...base, last: recorded(r), fixed: [0], loaded: [1], key: r.key };
  verifyStudies([s]);
  const txt = report("Demo", "Test", s, r);
  assert.ok(
    txt.includes("Peak von Mises") &&
      txt.includes("F2") &&
      txt.includes("Reaction"),
  );
  assert.equal(diagnostics(r).length, 3);
  assert.throws(() => report("Demo", "Test", { ...s, key: "4".repeat(64) }, r));
});
