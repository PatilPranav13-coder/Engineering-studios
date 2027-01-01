import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { read } from "../src/model.ts";
export async function flowTest({
  app,
  page,
  dir,
  button,
  field,
  shortcut,
  wait,
}) {
  const file = dir + "/flow-check";
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: file + "." + opts.filters[0].extensions[0],
    });
  }, file);
  await button("File");
  await page
    .locator(".menu")
    .getByText("Controller cooling duct", { exact: true })
    .click();
  const modal = page.locator("dialog.fea"),
    click = (name) => modal.getByRole("button", { name, exact: true }).click();
  await modal.waitFor();
  assert.equal(await field("Analysis type").inputValue(), "flow");
  await click("Solve flow");
  await modal
    .locator(".fea-progress")
    .waitFor({ state: "hidden", timeout: 210000 });
  if (await modal.locator(".fea-msg").count())
    throw Error(await modal.locator(".fea-msg").innerText());
  const section = modal.locator(".flow-view canvas");
  await section.waitFor();
  await section.hover({ position: { x: 45, y: 45 } });
  await page.screenshot({ path: dir + "/flow.png" });
  await click("Pressure");
  await field("Section plane").selectOption("0");
  await click("Temperature");
  await field("Section position").fill("75");
  await click("Export CSV");
  await modal.locator(".fea-msg").filter({ hasText: ".csv" }).waitFor();
  const csv = await readFile(file + ".csv", "utf8");
  assert.match(csv, /Gauge_Pa,Temperature_C/);
  assert.ok(csv.split("\n").length > 100);
  await click("Report");
  await modal.locator(".fea-msg").filter({ hasText: ".txt" }).waitFor();
  assert.match(await readFile(file + ".txt", "utf8"), /STEADY LAMINAR FLOW/);
  await click("Apply studies");
  await wait();
  await shortcut("s");
  await wait();
  const saved = read(await readFile(file + ".estudio", "utf8")).document
    .studies[0];
  assert.ok(saved.last.flow.transport.outlet > 20);
  console.log(
    "PASS cooling duct, velocity section, pressure, temperature, CSV, report and saved results",
  );
}
