import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { read } from "../src/model.ts";
export async function analysisTest({
  app,
  page,
  button,
  field,
  dir,
  shortcut,
  wait,
  software,
}) {
  page.setDefaultTimeout(120000);
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [dir + "/arm.estudio"],
    });
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: dir + "/arm." + opts.filters[0].extensions[0],
    });
  }, dir);
  await button("File");
  await page
    .locator(".menu")
    .getByText("Drone arm study", { exact: true })
    .click();
  const modal = page.locator(".fea");
  const click = (name) =>
    modal.getByRole("button", { name, exact: true }).click();
  const ready = async () => {
    await modal
      .locator(".fea-progress")
      .waitFor({ state: "hidden", timeout: 560000 });
    if (await modal.locator(".fea-msg").count())
      throw Error(await modal.locator(".fea-msg").innerText());
  };
  await modal.waitFor();
  assert.equal(await field("Study name").inputValue(), "Motor arm · 10 N");
  await click("Generate mesh");
  await ready();
  await modal.locator("canvas").waitFor();
  assert.equal(await modal.locator(".fea-faces .loaded").count(), 4);
  await click("Clear");
  await click("Fix");
  await click("Face 8");
  await click("Load");
  for (const k of [9, 11, 13, 14]) await click("Face " + k);
  await page.screenshot({ path: dir + "/arm-mesh.png" });
  await click("Check convergence");
  await ready();
  await modal.locator(".fea-stat").first().waitFor();
  assert.match(await modal.locator(".fea-stat").first().innerText(), /0.546/);
  await click("Stress");
  await field("Deformation").selectOption("10");
  await page.screenshot({ path: dir + "/arm-stress.png" });
  await click("Export surface CSV");
  await modal
    .locator(".fea-msg")
    .filter({ hasText: "Saved arm.csv" })
    .waitFor();
  const rows = (await readFile(dir + "/arm.csv", "utf8"))
    .trim()
    .split("\n")
    .slice(1);
  const peak = Math.max(...rows.map((row) => Number(row.split(",")[6])));
  assert.ok(peak > 0);
  await modal.getByText("Advanced", { exact: true }).click();
  await click("Strain");
  await click("Displacement");
  await page.screenshot({
    path: dir + (software ? "/arm-software.png" : "/arm.png"),
  });
  await click("Report");
  await modal
    .locator(".fea-msg")
    .filter({ hasText: "Saved arm.txt" })
    .waitFor();
  const report = await readFile(dir + "/arm.txt", "utf8");
  assert.match(report, /0.546/);
  assert.match(report, /F14/);
  assert.match(report, /MESH CONVERGENCE/);
  assert.match(report, /Unaveraged element corners/);
  await click("Apply studies");
  await shortcut("Shift+s");
  await page.waitForTimeout(650);
  const doc = read(await readFile(dir + "/arm.estudio", "utf8"));
  assert.ok(doc.document.studies[0].last.summary.residual < 1e-5);
  const q = doc.document.studies[0].last.summary;
  assert.equal(q.comparison.length, 3);
  assert.equal(q.sampling, "corners");
  assert.ok(Math.abs(q.surfaceStress - peak) < 1e-6);
  console.log(
    "PASS surface peak, mesh sensitivity report and saved comparison",
    q.comparison,
  );
  await shortcut("w");
  await shortcut("o");
  await wait();
  await page.keyboard.press("F6");
  await modal.waitFor();
  await modal.locator(".fea-record").filter({ hasText: "0.546" }).waitFor();
  await click("Generate mesh");
  await ready();
  await field("Refine face").selectOption("7");
  await click("Generate mesh");
  await ready();
  await click("Remove refinement F8");
  await click("Solve static");
  await click("Cancel job");
  await modal.locator(".fea-msg").filter({ hasText: "cancelled" }).waitFor();
  await click("Discard");
  console.log(
    "PASS packaged arm mesh, face assignment, static fields, report, persistence and cancellation",
  );
}
