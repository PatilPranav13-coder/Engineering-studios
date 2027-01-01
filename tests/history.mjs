import assert from "node:assert/strict";
import { readFile, copyFile } from "node:fs/promises";
import { read } from "../src/model.ts";
export async function historyTest({
  app,
  page,
  dir,
  button,
  field,
  change,
  wait,
  status,
  shortcut,
}) {
  const path = dir + "/history.estudio";
  await copyFile("examples/Parametric plate array.estudio", path);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, path);
  const node = (name) =>
    page.locator(".pick").filter({ hasText: name }).first();
  const params = page.locator("dialog.params");
  const check = async (length = 120, thickness = 8, count = 2) => {
    const volume =
      count *
      thickness *
      (length * (length / 2 + 10) -
        (4 - Math.PI) * 36 -
        Math.PI * (100 + (length / 8) ** 2));
    await page
      .getByText(
        volume.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " mm³",
        { exact: true },
      )
      .waitFor();
  };
  await shortcut("o");
  await node("Plate array").click();
  await wait();
  await button("Measure");
  await check();
  await button("Parameters");
  await params.waitFor();
  await field("Formula 1").fill("Bore");
  await params.getByText(/Circular reference/).waitFor();
  assert.equal(
    await params.getByRole("button", { name: "Apply parameters" }).isEnabled(),
    false,
  );
  await field("Formula 1").fill("140 mm");
  await field("Formula 3").fill("9 mm");
  await field("Formula 6").fill("2.5");
  await button("Apply parameters");
  await params.getByText(/integers/).waitFor();
  await field("Formula 6").fill("3");
  await page.screenshot({ path: dir + "/parameters.png" });
  await button("Apply parameters");
  await status("Applied parameters");
  await wait();
  await check(140, 9, 3);
  await button("Undo");
  await check();
  await button("Redo");
  await check(140, 9, 3);
  await button("Recompute");
  await status("Recomputed");
  await check(140, 9, 3);
  await node("Centre bore").click();
  await button("Move earlier");
  await status("requires its source");
  await button("Suppress");
  await status("2 paused");
  await node("Plate array")
    .getByText(/Needs Centre bore/)
    .waitFor();
  await page.screenshot({ path: dir + "/suppressed.png" });
  await button("Resume");
  await status("4 active");
  await node("Base extrusion").click();
  await button("Roll back here");
  await status("2 paused");
  await shortcut("s");
  await status("Saved history");
  const saved = read(await readFile(path, "utf8")).document;
  assert.equal(saved.rollback, saved.items[1].id);
  assert.equal(saved.items[3].dims.StepX, 155);
  await shortcut("w");
  await wait();
  await shortcut("o");
  await wait();
  await button("Roll forward");
  await status("4 active");
  await node("Plate array").click();
  await button("Measure");
  await check(140, 9, 3);
  await page.screenshot({ path: dir + "/history.png" });
  await button("Box");
  await status("Created Box");
  await button("Move earlier");
  await status("Move earlier");
  assert.match(await page.locator(".pick").nth(3).innerText(), /Box/);
  await button("Parameters");
  await field("Link Width").fill("Length/2");
  await button("Apply parameters");
  await status("Applied parameters");
  await wait();
  assert.equal(await field("Width").inputValue(), "70");
  await node("Plate array").click();
  await field("Replace Source").selectOption({ label: "Box 1" });
  await status("Updated Plate array");
  await page.getByText("105,000 mm³", { exact: true }).waitFor();
  await button("Undo");
  await check(140, 9, 3);
  await node("Box 1").click();
  await change("Width", "12");
  await status("Driven by");
  assert.equal(await field("Width").inputValue(), "70");
  await button("Edit dimension links");
  await button("Unlink Width");
  await button("Apply parameters");
  await params.waitFor({ state: "detached" });
  await change("Width", "61");
  await status("Updated Box");
  await button("Equation");
  await field("Expression").fill("Bore * cos(x)");
  await button("Add curve");
  await status("Stored Bore");
  await shortcut("s");
  await status("Saved history");
  const eq = read(await readFile(path, "utf8")).document.items.at(-1);
  assert.equal(eq.formula.symbols.bore, 35);
  await button("New project");
  await shortcut("m");
  await button("Add parameter");
  await field("Parameter name 1").fill("Shaft");
  await field("Formula 1").fill("2 cm");
  assert.equal(await field("Parameter name 1").inputValue(), "Shaft");
  assert.equal(await field("Formula 1").inputValue(), "2 cm");
  await params.locator(".var-row output").filter({ hasText: /^20$/ }).waitFor();
  await button("Apply parameters");
  await params.waitFor({ state: "detached" });
  await button("Cylinder");
  await status("Created Cylinder");
  await button("Parameters");
  await field("Link Radius").fill("Shaft / 2");
  await button("Apply parameters");
  await params.waitFor({ state: "detached" });
  await wait();
  assert.equal(await field("Radius").inputValue(), "10");
  await shortcut("c");
  await shortcut("v");
  await status("Pasted 1 object(s) · 1 links");
  await button("Parameters");
  await field("Formula 1").fill("3 cm");
  await button("Apply parameters");
  await params.waitFor({ state: "detached" });
  await wait();
  assert.equal(await field("Radius").inputValue(), "15");
  await button("File");
  await page
    .locator(".menu")
    .getByRole("button", { name: "Parametric plate array", exact: true })
    .click();
  await status("Opened Parametric plate array");
  await wait();
  await node("Plate array").click();
  await button("Measure");
  await check();
  console.log(
    "PASS parameter creation, linking, propagation, conflicts, undo, suppression, rollback, reorder, equations and persistence",
  );
}
