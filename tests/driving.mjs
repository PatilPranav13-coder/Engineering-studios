import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { read } from "../src/model.ts";
export async function driving({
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
  const state = async (text) => {
    await page.locator(".rel-status").filter({ hasText: text }).waitFor();
    await page.locator('dialog[aria-busy="false"]').waitFor();
  };
  const panel = page.locator(".relations");
  const rel = async (kind) => field("Relation").selectOption(kind);
  const add = () => button("Add constraint");
  await button("New project");
  await button("Sketch");
  await button("Circle");
  await field("Point X").fill("0");
  await field("Point Y").fill("0");
  await button("Place point");
  await field("Point X").fill("6");
  await button("Place point");
  await state("Under-constrained · 3 DOF");
  await button("Constraints");
  await rel("Fixed");
  await add();
  await state("Under-constrained · 1 DOF");
  await rel("Radius");
  await field("Constraint value").fill("7.5");
  await add();
  await state("Fully constrained · 0 DOF");
  await rel("Diameter");
  await field("Constraint value").fill("8");
  await add();
  await page
    .locator(".sk-hint.bad")
    .filter({ hasText: "Conflicting" })
    .waitFor();
  assert.equal(await panel.locator(".rel-row").count(), 2);
  await field("Constraint value").fill("15");
  await add();
  await state("Over-constrained");
  assert.equal(await panel.locator(".redundant").count(), 1);
  await button("Remove constraint 3");
  await state("Fully constrained");
  await page.locator('[title="Undo sketch edit"]').click();
  await state("Over-constrained");
  await page.locator('[title="Redo sketch edit"]').click();
  await state("Fully constrained");
  await button("Discard");
  await button("Sketch");
  await button("Constrained plate");
  await state("Fully constrained");
  assert.equal(await panel.locator(".rel-row").count(), 15);
  await page.locator('[data-dimension="2"]').click();
  assert.equal(
    await field("Dimension 2").evaluate((e) => document.activeElement === e),
    true,
  );
  await page.keyboard.type("12 cm");
  await page.keyboard.press("Enter");
  await page.locator('input[aria-label="Dimension 2"][value="120"]').waitFor();
  await change("Dimension 6", "10");
  await page.locator('input[aria-label="Dimension 6"][value="10"]').waitFor();
  await page.keyboard.press("f");
  await page.mouse.move(90, 90);
  await page.waitForTimeout(250);
  await page.screenshot({ path: dir + "/constraints.png" });
  await button("Constraints");
  assert.equal(await field("Width").inputValue(), "120");
  await change("Height", "70");
  await page.locator('input[aria-label="Height"][value="70"]').waitFor();
  await button("Check profile");
  const area = (120 * 70 - 36 * (4 - Math.PI) - 100 * Math.PI).toFixed(3);
  await page
    .locator(".sk-report")
    .filter({ hasText: area.slice(0, -1) })
    .waitFor();
  await button("Finish sketch");
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [dir + "/driven.estudio"],
    });
    dialog.showSaveDialog = async () => ({
      canceled: false,
      filePath: dir + "/driven.estudio",
    });
  }, dir);
  await shortcut("s");
  await status("Saved driven");
  const saved = read(await readFile(dir + "/driven.estudio", "utf8")).document
    .items[0];
  assert.equal(saved.rules.length, 15);
  assert.equal(saved.rules[1].value, 120);
  assert.equal(saved.rules[2].value, 70);
  for (const bore of saved.entities.slice(1))
    assert.ok(Math.abs(bore.radius - 5) < 1e-6);
  const [x, y] = saved.entities[4].points[0];
  assert.ok(Math.abs(x - 60) < 1e-6 && Math.abs(y - 30) < 1e-6);
  await shortcut("w");
  await wait();
  await shortcut("o");
  await wait();
  await button("Edit sketch");
  await state("Fully constrained");
  assert.equal(await field("Dimension 2").inputValue(), "120");
  await button("Discard");
  console.log(
    "PASS driving dimensions, degrees of freedom, conflict recovery, edit propagation, persistence",
  );
}
