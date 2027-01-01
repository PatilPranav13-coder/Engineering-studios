import { read } from "../src/model.ts";
import { readFile, copyFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function physicsTest({
  app,
  page,
  button,
  field,
  dir,
  shortcut,
  wait,
  software,
}) {
  page.setDefaultTimeout(60000);
  const suffix = software ? "-software" : "";
  const file = dir + "/physics" + suffix;
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file + ".estudio"],
    });
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: file + "." + opts.filters[0].extensions[0],
    });
  }, file);
  await button("File");
  await page
    .locator(".menu")
    .getByText("Drone simulation lab", { exact: true })
    .click();
  const modal = page.locator("dialog.fea");
  const click = (name) =>
    modal.getByRole("button", { name, exact: true }).click();
  const run = async (name) => {
    await click(name);
    await modal
      .locator(".fea-progress")
      .waitFor({ state: "hidden", timeout: 210000 });
    if (await modal.locator(".fea-msg").count())
      throw Error(await modal.locator(".fea-msg").innerText());
    await modal.locator("canvas").waitFor();
  };
  const capture = (name) =>
    page.screenshot({ path: dir + "/" + name + suffix + ".png" });
  const report = async (title) => {
    await click("Report");
    await modal.locator(".fea-msg").filter({ hasText: "Saved" }).waitFor();
    const output = await readFile(file + ".txt", "utf8");
    assert.ok(output.includes(title));
  };
  await modal.waitFor();
  assert.equal(await field("Analysis type").inputValue(), "thermal");
  await run("Generate mesh");
  await click("Clear");
  await click("Temperature");
  await click("Face 8");
  await click("Heat");
  for (const n of [9, 11, 13, 14]) await click("Face " + n);
  await click("Cool remaining faces");
  assert.ok((await modal.locator(".cooled").count()) > 1);
  await run("Solve thermal");
  assert.match(await modal.locator(".fea-stat").first().innerText(), /32\.8/);
  await capture("thermal");
  await click("Heat flux");
  await capture("flux");
  await report("Net heat imbalance");
  console.log("PASS temperature and flux, boundary reassignment, report");
  for (const [i, name, expected, title] of [
    [1, "modal", 174.71, "NATURAL"],
    [2, "buckling", 15.1823, "LINEAR BUCKLING"],
  ]) {
    await field("Study").selectOption(String(i));
    assert.equal(await field("Analysis type").inputValue(), name);
    await run("Solve " + name);
    assert.equal(await modal.locator(".fea-stat").count(), 3);
    // The mesh can vary across Gmsh builds. Check the numerical value
    // and unit against the example, independently of display rounding.
    const text = await modal.locator(".fea-stat").first().innerText();
    const first = /^Mode 1\s+([\d.]+)\s+(Hz|×)$/.exec(text);
    assert.ok(first, text);
    assert.equal(first[2], name === "modal" ? "Hz" : "×");
    assert.ok(Math.abs(Number(first[1]) / expected - 1) < 0.001, text);
    await click("Mode 2");
    await click("Animate shape");
    await page.waitForTimeout(580);
    await click("Pause shape");
    await click("Mode 1");
    if (i === 1) {
      await click("Add speed sweep");
      assert.equal(await field("Rotor blades").inputValue(), "3");
      await modal.locator(".rpm").scrollIntoViewIfNeeded();
      assert.equal(await modal.locator(".rpm-cross").count(), 3);
      await capture("speed-sweep");
      await modal.locator(".fea-stat").first().scrollIntoViewIfNeeded();
    }
    await capture(name);
    await report(i === 1 ? "ROTATIONAL SPEED SCREEN" : title);
    console.log("PASS", name, "modes and report");
  }
  await field("Study").selectOption("3");
  assert.equal(await field("Analysis type").inputValue(), "static");
  await run("Solve static");
  assert.match(await modal.locator(".fea-stat").first().innerText(), /0\.972/);
  await click("Apply studies");
  await shortcut("s");
  await wait();
  const data = read(await readFile(file + ".estudio", "utf8"));
  await copyFile(file + ".estudio", file + "-four.estudio");
  const [thermal, modalStudy, buckling, stat] = data.document.studies;
  assert.equal(data.version, 12);
  assert.ok(Math.abs(thermal.last.thermal.imbalance) < 1e-6);
  assert.equal(modalStudy.last.spectrum.values.length, 3);
  assert.equal(modalStudy.rotor.blades, 3);
  assert.ok(Math.abs(buckling.last.spectrum.values[0] / 15.1823 - 1) < 0.001);
  assert.ok(buckling.last.spectrum.residuals.every((value) => value < 1e-5));
  assert.ok(stat.last.summary.residual < 1e-5);
  await shortcut("w");
  await shortcut("o");
  await wait();
  await page.keyboard.press("F6");
  await modal.locator(".fea-record").filter({ hasText: "32.8" }).waitFor();
  await click("Duplicate study");
  await field("Analysis type").selectOption("modal");
  assert.equal(await field("Mode count").inputValue(), "3");
  assert.equal(await modal.locator(".fea-record").count(), 0);
  await click("Delete study");
  await field("Study").selectOption("1");
  await click("Solve modal");
  await click("Cancel job");
  await modal.locator(".fea-msg").filter({ hasText: "cancelled" }).waitFor();
  await click("Discard");
  if (!software) {
    await button("Design assistant");
    await button("Edit project");
    await button("Simulation lab");
    await button("Build preview");
    const pane = page.locator("dialog.assistant");
    await pane
      .locator(".ai-result h3")
      .filter({ hasText: "Design review" })
      .or(pane.locator('[role="alert"]'))
      .waitFor({ timeout: 210000 });
    if (await pane.locator('[role="alert"]').count())
      throw Error(await pane.locator('[role="alert"]').innerText());
    assert.match(await pane.innerText(), /Prepare Steady thermal/);
    await button("Apply changes");
    await wait();
    await shortcut("s");
    await wait();
    const updated = read(await readFile(file + ".estudio", "utf8"));
    assert.deepEqual(
      updated.document.studies.slice(4).map((s) => s.physics.mode),
      ["thermal", "modal", "buckling"],
    );
    assert.equal(updated.document.studies[4].physics.power, 1.5);
    assert.deepEqual(updated.document.studies[6].force, [-100, 0, 0]);
    console.log("PASS optional assistant study preparation");
  }
  console.log(
    "PASS 4 study persistence, static regression, mode change, cancellation",
    suffix,
  );
}
