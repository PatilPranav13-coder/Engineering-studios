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
import { job, verifyStudies } from "../src/analysis/study.ts";
import {
  frequencyReview,
  frequencyReport,
} from "../src/analysis/frequencies.ts";
import {
  surfacePoint,
  comparison,
  probeReport,
} from "../src/analysis/probe.ts";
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
      ...(j.probe && { probe: { point: [...j.probe], offset: [0, 0, -0.25] } }),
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

test("The three static solves track one point and a measurement belongs to only one recorded run", async () => {
  const probe = [119, 0, 5],
    calls = [];
  const { load, vibration } = await checkArm(
    { ...source, probe },
    inputs,
    async (j) => {
      calls.push(j);
      return simulate(j);
    },
  );
  assert.deepEqual(
    calls.map((j) => j.probe),
    [probe, probe, probe, undefined, undefined, undefined],
  );
  assert.equal(job(load, false).probe, undefined);
  assert.equal(vibration.probe, undefined);
  const a = (load.observation = {
    point: probe,
    axis: 2,
    readings: [-0.3, 0, -0.3],
    note: "Fixture A",
    run: load.last.date,
  });
  const q = load.last.summary;
  const c = comparison(a, q, load.last.date);
  assert.ok(Math.abs(c.difference - 0.05) < 1e-10);
  assert.equal(c.predicted, -0.25);
  const doc = structuredClone(project);
  doc.document.studies = [load, vibration];
  const saved = read(snapshot(doc)).document.studies;
  assert.deepEqual(
    saved[1].last.spectrum.comparison,
    vibration.last.spectrum.comparison,
  );
  assert.deepEqual(saved[0].observation, a);
  assert.deepEqual(
    saved[0].last.summary.comparison.map((p) => p.probe[2]),
    [-0.25, -0.25, -0.25],
  );
  assert.match(probeReport(load, q).join("\n"), /Fixture A/);
  const rerun = {
    ...load,
    last: { ...load.last, date: "2021-10-11T12:15:00.000Z" },
  };
  assert.equal(comparison(a, q, rerun.last.date), undefined);
  assert.doesNotMatch(
    probeReport(rerun, q).join("\n"),
    /Fixture A|Mean measured/,
  );
  for (const change of [
    { point: [0, 0, 0] },
    { axis: 3 },
    { readings: [] },
    { readings: [NaN] },
    { readings: [1, 2, 3, 4] },
    { note: "a\nb" },
  ])
    assert.throws(() =>
      verifyStudies([{ ...load, observation: { ...a, ...change } }]),
    );
  assert.throws(() => verifyStudies([{ ...vibration, probe }]));
  assert.throws(() => verifyStudies([{ ...load, probe: [1, 2] }]));
  assert.throws(() => verifyStudies([{ ...load, probe: [1, 2, 3] }]));
  const broken = JSON.parse(JSON.stringify(load));
  broken.last.summary.comparison[2].probe[0] = 1;
  assert.throws(() => verifyStudies([broken]));
  await assert.rejects(
    checkArm({ ...source, probe }, inputs, async (j) =>
      simulate({ ...j, probe: [0, 0, 0] }),
    ),
    /location changed/,
  );
});
test("A pick on an exaggerated shape uses original local coordinates", () => {
  const v = [0, 0, 5, 10, 0, 5, 0, 12, 5],
    t = [0, 1, 2];
  const projected = new Float64Array([10, 0, 0, 110, 40, 0, 10, 100, 0]);
  assert.deepEqual(surfacePoint(v, t, projected, 0, 35, 60), [2.5, 6, 5]);
  assert.equal(surfacePoint(v, t, projected, 0, 90, 99), undefined);
  assert.equal(surfacePoint(v, t, new Float64Array(9), 0, 0, 0), undefined);
});

test("Arm check uses one support, material and refinement for all six solves", async () => {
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
      ["modal", 7.2],
      ["modal", 5.4],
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
  for (const n of [1, 2, 3, 4, 5, 6]) {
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

const runs = () => [
  { size: 7.2, elements: 100, values: [100, 202] },
  { size: 5.4, elements: 110, values: [101, 199] },
  { size: 4, elements: 121, values: [100, 200] },
];
test("A speed crossing can move outside the range even below the frequency change limit", () => {
  const rows = runs(),
    band = { blades: 2, low: 3000, high: 6000 };
  const check = frequencyReview(rows, band);
  assert.ok(check.checks.every((c) => c.ok));
  // The two orders swap their sorted positions on mesh 2. The boundary is inclusive.
  assert.equal(check.edges.length, 2);
  assert.deepEqual(
    check.edges.find((e) => e.mode === 1),
    { mode: 1, order: 1, speeds: [6000, 6060, 6000] },
  );
  assert.deepEqual(
    check.edges.find((e) => e.mode === 2),
    { mode: 2, order: 2, speeds: [6060, 5970, 6000] },
  );
  assert.equal(frequencyReview(rows, { ...band, high: 6060 }).edges.length, 0);
  assert.equal(frequencyReview(rows, { ...band, blades: 1 }).edges.length, 1);
  assert.equal(frequencyReview(rows).edges.length, 0);
  assert.match(
    frequencyReport(rows, band).join("\n"),
    /crossing speeds by mesh .*6000 +6060 +6000/,
  );
});
test("Mesh checks distinguish insufficient growth, a drifting frequency and a stable rank", () => {
  const rows = runs();
  rows[0].values[0] = 103.02;
  rows[0].values[1] = 208;
  const c = frequencyReview(rows);
  assert.deepEqual(
    c.checks.map((v) => v.status),
    ["Within 2%", "Above 2%"],
  );
  rows[1].elements = 109;
  assert.ok(
    frequencyReview(rows).checks.every(
      (v) => v.status === "Inconclusive" && !v.ok,
    ),
  );
});
test("Reopening rejects mismatches, unsorted frequencies and incomplete vibration checks, while older records still open", async () => {
  const { vibration } = await checkArm(source, inputs, async (j) =>
    simulate(j),
  );
  for (const corrupt of [
    (rows) => rows.pop(),
    (rows) => rows[0].values.reverse(),
    (rows) => rows[1].values.pop(),
    (rows) => (rows[1].values[1] = Infinity),
    (rows) => (rows[0].values[0] = 0),
    (rows) => rows[2].values[0]++,
    (rows) => rows[2].elements++,
    (rows) => (rows[1].size = 6),
    (rows) => (rows[0].elements = -1),
  ]) {
    const copy = structuredClone(vibration);
    corrupt(copy.last.spectrum.comparison);
    assert.throws(() => verifyStudies([copy]), /vibration mesh/i);
  }
  delete vibration.last.spectrum.comparison;
  assert.doesNotThrow(() => verifyStudies([vibration]));
});
