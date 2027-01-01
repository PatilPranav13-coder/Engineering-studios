import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { read } from "../src/model.ts";
export async function features({
  app,
  page,
  button,
  change,
  field,
  wait,
  status,
  dir,
  shortcut,
}) {
  const rounded = (n) =>
    n.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " mm³";
  const volume = (w, bore = 0) =>
    (w * 60 - (4 - Math.PI) * 36 - 64 * Math.PI - bore ** 2 * Math.PI) * 8;
  const check = async (n) =>
    page.getByText(rounded(n), { exact: true }).first().waitFor();
  const node = (name) => page.locator(".pick").filter({ hasText: name });
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [dir + "/solid.estudio"],
    });
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: dir + "/solid." + opts.filters[0].extensions[0],
    });
  }, dir);
  await button("New project");
  await button("Sketch");
  await button("Constrained plate");
  await page
    .locator(".rel-status")
    .filter({ hasText: "Fully constrained" })
    .waitFor();
  await button("Finish sketch");
  await button("Extrude");
  await field("Feature Depth").fill("0");
  await page.locator(".feature-report.problem").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Apply extrude", exact: true })
      .isEnabled(),
    false,
  );
  await field("Feature Depth").fill("8");
  await check(volume(100));
  await page.waitForTimeout(350);
  await page.screenshot({ path: dir + "/extrusion.png" });
  await button("Apply extrude");
  await status("Created Extrude 1");
  await wait();
  await button("Measure");
  await check(volume(100));
  await node("Sketch 1").dblclick();
  await page
    .locator(".rel-status")
    .filter({ hasText: "Fully constrained" })
    .waitFor();
  await change("Dimension 2", "120");
  await page.locator('input[aria-label="Dimension 2"][value="120"]').waitFor();
  await button("Finish sketch");
  await page.locator("dialog.sketch").waitFor({ state: "detached" });
  await node("Extrude 1").click();
  await wait();
  await button("Measure");
  await check(volume(120));
  await field("View").selectOption("Top");
  await field("Pick mode").selectOption("Face");
  await page.waitForTimeout(350);
  const board = await page.locator(".surface").boundingBox();
  await page.mouse.click(board.x + board.width / 2, board.y + board.height / 2);
  await button("Drill hole");
  await field("Feature Diameter").fill("30");
  await check(volume(120, 15));
  await button("Apply hole");
  await status("Created Hole 1");
  await wait();
  await button("Measure");
  await check(volume(120, 15));
  await page.screenshot({ path: dir + "/machined.png" });
  await button("Undo");
  assert.equal(await node("Hole 1").count(), 0);
  await button("Redo");
  await node("Hole 1").waitFor();
  await shortcut("s");
  await status("Saved solid");
  const saved = read(await readFile(dir + "/solid.estudio", "utf8")).document
    .items;
  assert.equal(saved.length, 3);
  assert.deepEqual(
    saved.map((it) => it.visible),
    [false, false, true],
  );
  assert.deepEqual(saved[2].dependencies, [saved[1].id]);
  await button("File");
  await button("Export STEP · visible bodies");
  await status("solid.step");
  assert.match(
    await readFile(dir + "/solid.step", "utf8"),
    /MANIFOLD_SOLID_BREP/,
  );
  await shortcut("w");
  await wait();
  await shortcut("o");
  await wait();
  await node("Hole 1").click();
  await button("Measure");
  await check(volume(120, 15));
  await node("Extrude 1").click();
  await page.keyboard.press("Delete");
  await status("requires its source");
  assert.equal(await node("Extrude 1").count(), 1);
  await button("New project");
  for (const k of ["Cone", "Torus", "Prism"]) {
    await button("Insert");
    await button(k);
    await status("Created " + k);
  }
  await wait();
  await page.screenshot({ path: dir + "/primitives.png" });
  console.log(
    "PASS live solid preview, sketch-driven rebuild, face hole, STEP export, undo and dependency guard",
  );
}
