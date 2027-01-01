import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { read } from "../src/model.ts";
import { startKernel, check } from "../src/kernel.ts";
import { importSTEP } from "replicad";

export async function armTest({
  app,
  page,
  dir,
  button,
  field,
  shortcut,
  wait,
}) {
  const file = dir + "/checked-arm";
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: file + "." + opts.filters[0].extensions[0],
    });
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file + ".estudio"],
    });
  }, file);
  const editor = page.locator("dialog.fea");
  const setup = editor.locator(".arm-dialog");
  const click = (name) =>
    editor.getByRole("button", { name, exact: true }).click();
  const done = async () => {
    await editor
      .locator(".fea-progress")
      .waitFor({ state: "hidden", timeout: 420000 });
    if (await editor.locator(".fea-msg").count())
      throw Error(await editor.locator(".fea-msg").innerText());
  };
  await button("File");
  await page
    .locator(".menu")
    .getByText("Drone arm study", { exact: true })
    .click();
  const probe = editor.locator(".probe-panel");
  await probe.locator("summary").click();
  for (const [axis, value] of [
    ["X", 119],
    ["Y", 0],
    ["Z", 5],
  ])
    await field("Probe " + axis).fill(String(value));
  await click("Set point");
  await probe.getByText("Set at 119, 0, 5 mm").waitFor();
  await click("Arm check");
  await setup.waitFor();
  assert.equal(await field("Motor force Z").inputValue(), "10");
  await field("Arm material").selectOption("Steel");
  assert.equal(await setup.getByLabel("Density (kg/m³)").inputValue(), "7850");
  await setup.getByLabel("Density (kg/m³)").fill("7777");
  await field("Material name").fill("Test stock");
  await click("Save locally");
  await click("Back");
  await click("Arm check");
  await field("Arm material").selectOption({ label: "Test stock" });
  assert.equal(await setup.getByLabel("Density (kg/m³)").inputValue(), "7777");
  await setup.locator("summary").click();
  await click("Remove from library");
  await field("Arm material").selectOption("Aluminium");
  await field("Motor force Z").fill("0");
  await click("Run arm check");
  await setup.getByText(/nonzero motor force/).waitFor();
  await field("Motor force Z").fill("8");
  await field("Max rpm").fill("10000");
  await field("Blades").fill("2");
  await page.screenshot({ path: dir + "/arm-setup.png" });
  await click("Run arm check");
  await done();
  const pair = editor.locator(".arm-pair");
  await pair.getByText("Peak stress unresolved").waitFor();
  assert.equal(await field("Study name").inputValue(), "Motor arm · 8 N");
  const peak = await editor.locator(".fea-stat").first().innerText();
  const displacement = Number(peak.match(/([\d.]+) mm/)?.[1]);
  assert.ok(Math.abs(displacement / 0.43691 - 1) < 0.001, peak);
  await page.screenshot({ path: dir + "/arm-pair.png" });
  await click("View vibration");
  assert.equal(await field("Analysis type").inputValue(), "modal");
  assert.equal(await editor.locator(".fea-stat").count(), 3);
  assert.equal(await field("Rotor blades").inputValue(), "2");
  const modalReview = editor.locator(".frequency-review");
  assert.equal(await modalReview.locator("tbody tr").count(), 3);
  await modalReview.getByText("Frequencies by mesh").click();
  await modalReview.getByText(/7.2 mm ·/).waitFor();
  await click("Report");
  await editor
    .locator(".fea-msg")
    .filter({ hasText: "checked-arm.txt" })
    .waitFor();
  const modalReport = await readFile(file + ".txt", "utf8");
  assert.match(modalReport, /VIBRATION MESH CHANGES/);
  assert.match(modalReport, /Mode 1 +Within 2%/);
  const frequencies = modalReport
    .split("VIBRATION MESH CHANGES")[1]
    .trim()
    .split("\n")
    .slice(1, 4)
    .map((line) => line.trim().split(/\s+/).map(Number));
  assert.deepEqual(
    frequencies.map((row) => row[0]),
    [7.2, 5.4, 4],
  );
  const speeds = frequencies.map((row) => row[2] * 30);
  const limit = (Math.min(...speeds) + Math.max(...speeds)) / 2;
  await field("Maximum rpm").fill(String(limit));
  await field("Maximum rpm").press("Enter");
  await pair.getByText("Check the speed range").waitFor();
  await modalReview.getByText(/A crossing moves across/).waitFor();
  await modalReview.getByText("Frequencies by mesh").click();
  await modalReview.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: dir + "/arm-frequencies.png" });
  await field("Maximum rpm").fill("10000");
  await field("Maximum rpm").press("Enter");
  await pair.getByText("Check the speed range").waitFor({ state: "detached" });
  await click("View stress");
  assert.equal(await editor.locator(".fea-stat").first().innerText(), peak);
  await field("Probe axis").selectOption("1");
  await probe
    .getByText(/Probe Y · (Direction changed|Above 2%|No relative comparison)/)
    .waitFor();
  await field("Probe axis").selectOption("2");
  await probe.getByText("Probe Z · Within 2%").waitFor();
  await click("Record readings");
  await probe.getByText(/Enter at least one/).waitFor();
  await field("Reading 1").fill("0.4");
  await field("Reading 2").fill("0.5");
  await probe.getByLabel("Specimen and setup").fill("Synthetic UI test");
  await click("Record readings");
  await probe.getByText(/Mean 0.45 mm/).waitFor();
  await page.screenshot({ path: dir + "/arm-probe.png" });
  await click("Report");
  await editor
    .locator(".fea-msg")
    .filter({ hasText: "checked-arm.txt" })
    .waitFor();
  const report = await readFile(file + ".txt", "utf8");
  assert.match(report, /Part-local point XYZ .*119, 0, 5/);
  assert.match(report, /Synthetic UI test/);
  assert.match(report, /Maximum displacement +Within 2%/);
  assert.match(report, /Global peak stress +Above 5%/);
  assert.match(report, /Surface peak stress +Above 5%/);
  assert.match(report, /Probe Z +Within 2%/);
  await editor.locator(".part-output summary").click();
  for (const ext of ["step", "stl"]) {
    await click(ext.toUpperCase());
    await editor
      .locator(".fea-msg")
      .filter({ hasText: "checked-arm." + ext })
      .waitFor();
  }
  const stl = await readFile(file + ".stl");
  assert.ok(stl.length > 84);
  assert.equal(stl.readUInt32LE(80) * 50 + 84, stl.length);
  await click("Apply studies");
  await wait();
  await shortcut("s");
  await page
    .locator(".console")
    .filter({ hasText: "Saved checked-arm" })
    .waitFor();
  const doc = read(await readFile(file + ".estudio", "utf8"));
  const [a, b] = doc.document.studies;
  assert.equal(doc.document.studies.length, 2);
  assert.equal(a.last.summary.comparison.length, 3);
  assert.deepEqual(a.probe, [119, 0, 5]);
  assert.equal(b.probe, undefined);
  assert.deepEqual(a.observation.readings, [0.4, 0.5]);
  const rows = a.last.summary.comparison;
  console.log("Arm probe by mesh", JSON.stringify(rows));
  const delta = Number(
    report.match(/Measured minus predicted \[mm\]\s+([\d.e+-]+)/)?.[1],
  );
  assert.ok(Math.abs(delta - (0.45 - rows[2].probe[2])) < 1e-9);
  // Gmsh can choose different coarse tetrahedra on each platform. Check
  // signed Z against the reference and independently check the distance
  // below the peak displacement on that same mesh.
  const references = [
    [7.2, 0.4216582, 0.013494],
    [5.4, 0.4229704, 0.013352],
    [4, 0.4233729, 0.013536],
  ];
  for (const [i, [size, z, gap]] of references.entries()) {
    const row = rows[i];
    assert.equal(row.size, size);
    const tolerance = i === 2 ? 0.0003 : 0.005 * z;
    assert.ok(Math.abs(row.probe[2] - z) < tolerance, JSON.stringify(row));
    assert.ok(
      Math.abs(row.displacement - row.probe[2] - gap) < 0.0003,
      JSON.stringify(row),
    );
    const values = report
      .split("\n")
      .find((line) => line.startsWith("Mesh " + size + " mm    XYZ"));
    assert.deepEqual(
      values?.split("]    ")[1].trim().split(", ").map(Number),
      row.probe.map((n) => Number(n.toPrecision(8))),
    );
  }
  assert.ok(Math.abs(a.last.summary.reaction[2] + 8) < 1e-5);
  assert.deepEqual(a.fixed, b.fixed);
  assert.equal(a.part, b.part);
  assert.equal(b.rotor.high, 10000);
  assert.equal(b.armSource, a.id);
  assert.ok(Math.abs(b.last.spectrum.values[0] - 220.83) < 1);
  assert.deepEqual(
    b.last.spectrum.comparison.map((row) => [
      row.size,
      row.elements,
      ...row.values.map((v) => Number(v.toPrecision(8))),
    ]),
    frequencies,
  );
  console.log(
    "PASS three modal meshes, crossing limit, vibration report and save",
    JSON.stringify(frequencies),
  );
  await shortcut("w");
  await wait();
  await shortcut("o");
  await wait();
  await page.keyboard.press("F6");
  await field("Study").selectOption("1");
  await editor
    .locator(".fea-record .frequency-review")
    .getByText("Within 2%")
    .first()
    .waitFor();
  await field("Study").selectOption("0");
  await probe.getByText(/Mean 0.45 mm/).waitFor();
  await probe.getByText(/Historical values/).waitFor();
  await probe.getByText("Probe Z · Within 2%").waitFor();
  await click("Arm check");
  await setup.getByText(/paired vibration study/).waitFor();
  assert.equal(await field("Max rpm").inputValue(), "10000");
  await click("Run arm check");
  await click("Cancel job");
  await editor.locator(".fea-msg").filter({ hasText: "cancelled" }).waitFor();
  assert.equal(await field("Study").locator("option").count(), 2);
  await editor
    .locator(".fea-record")
    .filter({ hasText: "Peak stress unresolved" })
    .waitFor();
  await click("Discard");
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file + ".step"],
    });
  }, file);
  await button("New project");
  await button("Import geometry");
  await page
    .locator(".console")
    .filter({ hasText: "Imported checked-arm.step" })
    .waitFor();
  await wait();
  await page.keyboard.press("F6");
  await click("Arm check");
  await click("Set up faces");
  await done();
  await editor.locator("canvas").waitFor();
  await click("Face 8");
  await click("Load");
  await click("Face 9");
  assert.equal(await editor.locator(".fea-faces .loaded").count(), 1);
  await click("Apply studies");
  await wait();
  await button("Check drone arm");
  await editor.locator(".arm-choices").waitFor({ timeout: 180000 });
  assert.equal(await field("Study").locator("option").count(), 2);
  assert.equal(await editor.locator(".fea-faces .loaded").count(), 0);
  await click("Fix flat end");
  await click("Load four holes");
  await click("Review motor load");
  await setup.getByText(/shared across F9/).waitFor();
  await field("Motor force Z").fill("8");
  await click("Run arm check");
  await done();
  const importedPeak = await editor.locator(".fea-stat").first().innerText();
  assert.ok(
    Math.abs(
      Number(importedPeak.match(/([\d.]+) mm/)?.[1]) / displacement - 1,
    ) < 0.005,
    importedPeak,
  );
  await click("View vibration");
  const firstMode = await editor.locator(".fea-stat").first().innerText();
  assert.ok(
    Math.abs(
      Number(firstMode.match(/([\d.]+) Hz/)?.[1]) / b.last.spectrum.values[0] -
        1,
    ) < 0.005,
    firstMode,
  );
  await click("View stress");
  await field("Deformation").selectOption("25");
  await click("Top");
  await probe.locator("summary").click();
  await click("Pick point");
  await editor.locator(".fea-model canvas").click();
  await probe.getByText(/Set at/).waitFor();
  assert.ok(Math.abs(Number(await field("Probe Z").inputValue()) - 5) < 1e-6);
  assert.equal(await editor.locator(".fea-stat").count(), 0);
  await click("Remove probe");
  await field("Study").selectOption("0");
  assert.match(await editor.locator(".fea-tags").innerText(), /F9/);
  assert.doesNotMatch(await editor.locator(".fea-tags").innerText(), /F11/);
  await click("Discard");
  await startKernel();
  const solid = await importSTEP(new Blob([await readFile(file + ".step")]));
  assert.equal(solid.solids.length, 1);
  assert.ok(Math.abs(check(solid) - a.last.volume) < 1e-4);
  console.log(
    "PASS arm check, stock, convergence, vibration, cancellation, paired save, single-part STEP and STL, imported arm setup",
  );
}
