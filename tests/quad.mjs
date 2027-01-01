import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { read } from "../src/model.ts";
export async function quadTest({
  app,
  page,
  dir,
  button,
  field,
  change,
  status,
  shortcut,
  wait,
  software,
}) {
  page.setDefaultTimeout(60000);
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: dir + "/quad." + opts.filters[0].extensions[0],
    });
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [dir + "/quad.estudio"],
    });
  }, dir);
  await button("File");
  await button("Quadcopter example");
  await status("Opened Kestrel");
  await wait();
  const panel = page.locator(".assembly-pane");
  const gap = (text) => panel.getByText(text, { exact: true }).waitFor();
  await gap("36.777 mm");
  assert.equal(await page.locator(".node").count(), 47);
  console.log("Drone overview", (await panel.innerText()).slice(0, 260));
  await page.screenshot({
    path: dir + (software ? "/quad-software.png" : "/quad.png"),
  });
  await button("Check interference");
  await gap("No volume overlaps found");
  await field("Exploded view").fill("55");
  await wait();
  await page.screenshot({ path: dir + "/exploded.png" });
  await field("Exploded view").fill("0");
  await button("Joints and motion");
  await field("Motion travel").fill("45");
  await page
    .locator(".motion-card output")
    .filter({ hasText: "45°" })
    .waitFor();
  const other = page.locator(".drive-readout b");
  assert.deepEqual(await other.allTextContents(), ["-45°", "45°", "-45°"]);
  await wait();
  await page.screenshot({
    path: dir + (software ? "/rotors-svg.png" : "/rotors.png"),
  });
  await button("Apply pose");
  await status("Applied joint changes");
  await button("Back to assembly");
  await button("Edit parameters");
  await field("Formula 2").fill("185 mm");
  await button("Apply parameters");
  await status("Applied parameters");
  await gap("-8.223 mm");
  await button("Check interference");
  await panel.getByText(/possible conflicts/).waitFor();
  console.log(
    "Oversized propellers",
    (await panel.locator(".assembly-issues").innerText()).slice(0, 260),
  );
  await page.screenshot({ path: dir + "/conflict.png" });
  await button("Undo");
  await gap("36.777 mm");
  await button("Edit parameters");
  await field("Formula 1").fill("280 mm");
  await button("Apply parameters");
  await gap("57.99 mm");
  await button("Close assembly");
  const node = (name) =>
    page.locator(".pick").filter({ hasText: name }).first();
  await node("Rear right arm").click();
  await wait();
  assert.ok(
    Math.abs(+(await field("Length").inputValue()) - (150 - 20 * Math.SQRT2)) <
      1e-7,
  );
  await node("Front left motor").click();
  await wait();
  assert.ok(
    Math.abs(+(await field("X").inputValue()) + 140 / Math.SQRT2) < 1e-7,
  );
  await shortcut("s");
  await status("Saved quad");
  const saved = read(await readFile(dir + "/quad.estudio", "utf8"));
  assert.equal(saved.document.items.length, 47);
  assert.equal(saved.document.joints[0].travel, 45);
  await shortcut("w");
  await wait();
  await shortcut("o");
  await status("Opened Kestrel");
  await wait();
  await button("Assembly");
  await gap("57.99 mm");
  await button("New project");
  await button("Insert");
  await button("Motor arm");
  await status("Created Motor arm");
  await shortcut("d");
  await status("Linked copy created");
  await change("X", "0");
  await wait();
  await change("Rotate Z", "90");
  await wait();
  await node("Motor arm 1").click();
  await change("Length", "120");
  await status("Updated Motor arm");
  await wait();
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async () => ({
      canceled: false,
      filePath: dir + "/arms.estudio",
    });
  }, dir);
  await shortcut("s");
  await status("Saved arms");
  const pair = read(await readFile(dir + "/arms.estudio", "utf8")).document
    .items;
  assert.equal(pair[0].dims.Length, 120);
  assert.equal(pair[1].dependencies[0], pair[0].id);
  assert.equal(pair[1].rotation[2], 90);
  assert.equal(pair[0].visible, true);
  console.log(
    "PASS drone, assembly review, rotor interference, undo, wheelbase edit, reopening and linked instances",
  );
}
