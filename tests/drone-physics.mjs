import { startKernel } from "../src/kernel.ts";
import { buildPart } from "../src/modelling.ts";
import { read, snapshot } from "../src/model.ts";
import {
  job,
  recorded,
  settings,
  initial,
  report,
} from "../src/analysis/study.ts";
import { makeCompound } from "replicad";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const { solve } = await import(
  process.env.STUDIO_RUNNER
    ? pathToFileURL(resolve(process.env.STUDIO_RUNNER)).href
    : "../desktop/analysis/runner.cjs"
);
const source = read(await readFile("examples/Kestrel 185.estudio", "utf8"));
source.name = "Kestrel · Arm simulations";
const d = source.document,
  stat = d.studies[0],
  arm = d.items.find((i) => i.id === stat.part);
await startKernel();
const shape = makeCompound([
  buildPart(
    { ...arm, position: [0, 0, 0], rotation: [0, 0, 0] },
    d.items,
    true,
  ),
]);
const step = await shape.blobSTEP().text();
shape.delete();
const mesh = await solve(step, job(stat, false), () => {});
assert.equal(mesh.key, stat.key);
d.studies = [];
for (const mode of ["thermal", "modal", "buckling"]) {
  const s = {
    ...initial(arm.id),
    key: stat.key,
    fixed: stat.fixed,
    loaded: mode === "modal" ? [] : stat.loaded,
    physics: settings(mode, "Aluminium"),
    size: mode === "thermal" ? 4 : 6,
  };
  if (mode === "thermal") {
    s.name = "Arm cooling · 1.5 W";
    s.physics.power = 1.5;
    s.physics.cooled = mesh.faces.flatMap((f, i) =>
      s.fixed.includes(i) || s.loaded.includes(i) ? [] : [i],
    );
  } else if (mode === "modal") {
    s.name = "Arm vibration · 3 modes";
  } else {
    s.name = "Arm compression · 100 N";
    s.force = [-100, 0, 0];
  }
  d.studies.push(s);
}
d.studies.push({ ...stat, name: "Arm bending · 12 N", last: undefined });
read(snapshot(source));
await writeFile(".artifacts/Kestrel simulation lab.estudio", snapshot(source));
for (const s of d.studies.slice(0, 3)) {
  const result = await solve(step, job(s), console.log);
  assert.equal(s.key, result.key);
  s.last = recorded(result);
  read(snapshot(source));
  console.log(s.name, JSON.stringify(s.last));
  if (s.physics.mode === "thermal") {
    assert.ok(result.thermal.maximum > 25 && result.thermal.convected > 0);
    assert.ok(Math.abs(result.thermal.imbalance) < 1e-6);
  } else {
    assert.ok(
      result.spectrum.values.length === 3 && result.spectrum.values[0] > 0,
    );
    assert.ok(result.spectrum.residuals.every((x) => x < 1e-5));
  }
  await writeFile(
    ".artifacts/drone-" + s.physics.mode + ".json",
    JSON.stringify(result),
  );
}
await writeFile(
  ".artifacts/Kestrel simulations solved.estudio",
  snapshot(source),
);
console.log("PASS Kestrel arm cooling, modes and stability");
