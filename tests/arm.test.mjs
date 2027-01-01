import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { read, snapshot } from "../src/model.ts";
import {
  armStudies,
  checkArm,
  pairCurrent,
  partner,
} from "../src/analysis/arm.ts";
import { verifyStudies } from "../src/analysis/study.ts";
const project = read(
  readFileSync("examples/Kestrel arm study.estudio", "utf8"),
);
const source = { ...project.document.studies[0], order: 1, refine: [7] };
const inputs = {
  material: "Custom",
  young: 46000,
  poisson: 0.28,
  density: 2100,
  force: [0, 0, 8],
  rotor: { blades: 3, low: 2500, high: 14000 },
};
const pos = [0, 0, 0];
function simulate(j) {
  const r = {
    key: j.key,
    nodes: 300,
    volume: 300,
    meshVolume: 300,
    quality: 0.5,
    elements: Math.floor(1000 / j.size),
  };
  if (j.mode === "modal")
    return {
      ...r,
      spectrum: {
        kind: "modal",
        dofs: 900,
        values: [220, 480, 1280],
        residuals: [0, 0, 0],
        locations: [pos, pos, pos],
      },
    };
  return {
    ...r,
    summary: {
      dofs: 900,
      sampling: "corners",
      loadArea: 1,
      displacement: 1,
      stress: 80,
      strain: 0.01,
      energy: 4,
      residual: 0,
      meanLoaded: 1,
      surfaceFace: 7,
      surfaceStress: 80,
      atSurfaceStress: pos,
      atDeflection: pos,
      atStress: pos,
      atStrain: pos,
      reaction: [0, 0, -8],
    },
  };
}

test("Arm check uses one support, material and refinement for all four solves", async () => {
  const calls = [];
  const pair = await checkArm(source, inputs, async (j) => {
    calls.push(j);
    return simulate(j);
  });
  assert.deepEqual(
    calls.map((j) => [j.mode, j.size]),
    [
      ["static", 7.2],
      ["static", 5.4],
      ["static", 4],
      ["modal", 4],
    ],
  );
  for (const j of calls) {
    assert.equal(j.key, source.key);
    assert.deepEqual(j.fixed, source.fixed);
    assert.deepEqual(j.refine, [7]);
    assert.equal(j.young, inputs.young);
    assert.equal(j.poisson, inputs.poisson);
    assert.equal(j.order, 2);
  }
  assert.deepEqual(calls[0].loaded, source.loaded);
  assert.deepEqual(calls[0].force, inputs.force);
  assert.deepEqual(calls[3].loaded, []);
  assert.equal(calls[3].density, 2100);
  assert.equal(pair.load.name, "Motor arm · 8 N");
  assert.equal(pair.load.last.summary.comparison.length, 3);
  const all = [pair.load, pair.vibration];
  assert.equal(pairCurrent(pair, all), pair);
  assert.equal(
    pairCurrent(pair, [pair.load, { ...pair.vibration, last: undefined }]),
    undefined,
  );
  const doc = structuredClone(project);
  doc.document.studies = all;
  const saved = read(snapshot(doc)).document.studies;
  assert.equal(partner(saved[0], saved), saved[1]);
  assert.equal(
    partner(saved[0], [saved[0], { ...saved[1], armSource: undefined }]),
    undefined,
  );
  assert.equal(
    partner(saved[0], [saved[0], { ...saved[1], part: crypto.randomUUID() }]),
    undefined,
  );
  assert.equal(
    partner(saved[0], [...saved, { ...saved[1], id: crypto.randomUUID() }]),
    undefined,
  );
});
test("Arm check rejects missing selections, unsupported inputs and impossible speed bands", () => {
  for (const fields of [
    { fixed: [] },
    { loaded: [] },
    { physics: { mode: "modal" } },
    { key: "" },
  ])
    assert.throws(() => armStudies({ ...source, ...fields }, inputs));
  for (const fields of [
    { density: 0 },
    { force: [0, 0, 0] },
    { rotor: { ...inputs.rotor, high: 500 } },
    { rotor: { ...inputs.rotor, blades: 1.5 } },
  ])
    assert.throws(() => armStudies(source, { ...inputs, ...fields }));
  assert.throws(() => verifyStudies([{ ...source, armSource: source.id }]));
});
test("Interrupted or mismatched solves leave the source intact", async () => {
  const before = structuredClone(source);
  for (const n of [1, 2, 3, 4]) {
    let i = 0;
    await assert.rejects(
      checkArm(source, inputs, async (j) => {
        if (++i === n) throw Error("cancelled");
        return simulate(j);
      }),
      /cancelled/,
    );
    assert.equal(i, n);
    await assert.rejects(
      checkArm(source, inputs, async (j) => {
        if (--i === 0) return { ...simulate(j), key: "other" };
        return simulate(j);
      }),
      /geometry|match this part/i,
    );
  }
  assert.deepEqual(source, before);
});
