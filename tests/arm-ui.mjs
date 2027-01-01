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
  await click("View stress");
  assert.equal(await editor.locator(".fea-stat").first().innerText(), peak);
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
  assert.ok(Math.abs(a.last.summary.reaction[2] + 8) < 1e-5);
  assert.deepEqual(a.fixed, b.fixed);
  assert.equal(a.part, b.part);
  assert.equal(b.rotor.high, 10000);
  assert.equal(b.armSource, a.id);
  assert.ok(Math.abs(b.last.spectrum.values[0] - 220.83) < 1);
  await shortcut("w");
  await wait();
  await shortcut("o");
  await wait();
  await page.keyboard.press("F6");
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
  for (const i of [9, 11, 13, 14]) await click("Face " + i);
  await click("Arm check");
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
  await click("Discard");
  await startKernel();
  const solid = await importSTEP(new Blob([await readFile(file + ".step")]));
  assert.equal(solid.solids.length, 1);
  assert.ok(Math.abs(check(solid) - a.last.volume) < 1e-4);
  console.log(
    "PASS arm check, stock, convergence, vibration, cancellation, paired save, single-part STEP and STL, imported arm setup",
  );
}
