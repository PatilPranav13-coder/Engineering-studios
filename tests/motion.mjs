import { read } from "../src/model.ts";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function motionTest({
  page,
  app,
  dir,
  button,
  wait,
  status,
  shortcut,
  field,
  change,
  software,
}) {
  page.setDefaultTimeout(90000);
  const suffix = software ? "-svg" : "";
  const path = dir + "/reducer" + suffix + ".estudio";
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
  }, path);
  const row = (name) =>
    page.locator(".joint-item").filter({ hasText: name }).first();
  const shown = async (n) =>
    page
      .locator(".motion-card output")
      .filter({ hasText: new RegExp("^" + n + "°$") })
      .waitFor();
  await button("File");
  await button("Gearbox example");
  console.log("Requested reducer");
  await status("Opened spur reducer");
  console.log("Opened reducer");
  await wait();
  await shown(0);
  assert.equal(await page.locator(".joint-item").count(), 10);
  await button("Play motion");
  await page.waitForTimeout(650);
  await button("Pause");
  console.log("Paused motion");
  const progress = parseFloat(await field("Current travel").innerText());
  assert.ok(progress > 0);
  await field("Motion travel").fill("180");
  await shown(180);
  assert.match(await row("Output shaft").innerText(), /-90°/);
  await wait();
  await page.screenshot({ path: dir + "/gearbox" + suffix + ".png" });
  await button("Check pose");
  await page.locator(".motion .pose-check").waitFor();
  const report = await page.locator(".pose-check").innerText();
  console.log("Reducer pose", report);
  assert.match(report, /No volume overlaps found/);
  await button("Apply pose");
  await status("Applied joint changes");
  await button("Undo");
  await shown(0);
  await button("Redo");
  await shown(180);
  await shortcut("s");
  await status("Saved reducer");
  const data = read(await readFile(path, "utf8")).document;
  const index = data.items.find((it) => it.name === "Output index");
  assert.ok(Math.abs(index.position[1] - 24) < 1e-7);
  await shortcut("w");
  await wait();
  await shortcut("o");
  await status("Opened Spur reducer");
  await wait();
  await page.keyboard.press("j");
  await shown(180);
  await button("Parameters");
  await field("Formula 2").fill("30");
  await button("Apply parameters");
  await status("Applied parameters");
  await wait();
  assert.match(await row("Output shaft").innerText(), /-120°/);
  await button("Check pose");
  await page.locator(".motion .pose-check").waitFor();
  assert.match(
    await page.locator(".pose-check").innerText(),
    /No volume overlaps found/,
  );
  await button("Detach");
  await page
    .locator(".motion .error")
    .filter({ hasText: "Link two moving joints" })
    .waitFor();
  assert.equal(await page.locator(".joint-item").count(), 10);
  await button("New project");
  await button("Box");
  await wait();
  await button("Cylinder");
  await wait();
  await page.locator(".pick").filter({ hasText: "Box 1" }).first().click();
  await page.keyboard.press("j");
  await button("Add joint");
  await field("Joint type").selectOption("Slider");
  await field("Joint axis").selectOption({ label: "X" });
  await button("Create joint");
  await page.getByText("Check a range of motion").click();
  await field("Sample count").selectOption("5");
  await button("Scan motion");
  await page
    .locator(".stroke-scan")
    .getByText("2 flagged / 5 checked")
    .waitFor();
  await button("Preview -12.5 mm");
  assert.equal(await field("Motion travel").inputValue(), "-12.5");
  await field("Motion travel").fill("-20");
  await button("Check pose");
  await page
    .locator(".pose-check")
    .filter({ hasText: "1 possible conflict" })
    .waitFor();
  await button("Apply pose");
  await wait();
  await button("Edit joint");
  await field("Joint type").selectOption("Fixed");
  await button("Keep placement");
  await button("Update joint");
  await page.getByText("Rigid attachment").waitFor();
  await button("Close motion");
  await change("X", "7");
  await wait();
  await page.locator(".pick").filter({ hasText: "Cylinder 1" }).first().click();
  assert.equal(+(await field("X").inputValue()), 25);
  await page.keyboard.press("j");
  await button("Detach");
  await page
    .locator(".motion")
    .getByText(/Select a parent/)
    .waitFor();
  console.log(
    "PASS gearbox playback, signed ratios, collision checks, persistence, slider and fixed mates",
  );
}
