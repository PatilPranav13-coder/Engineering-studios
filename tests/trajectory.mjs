import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function trajectoryTest({
  app,
  page,
  dir,
  button,
  field,
  wait,
  software,
}) {
  const file = dir + (software ? "/trajectory-software" : "/trajectory");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: file + "." + opts.filters[0].extensions[0],
    });
  }, file);
  await button("File");
  await button("Quadcopter example");
  await wait();
  await button("Joints and motion");
  await button("Motion study");
  assert.equal(await field("Local X").inputValue(), "70");
  await button("Run motion study");
  const sample = field("Motion sample"),
    panel = page.locator(".trajectory");
  const ready = async () => {
    await sample.or(panel.locator("[role=alert]")).waitFor();
    if (await panel.locator("[role=alert]").count())
      throw Error(await panel.locator("[role=alert]").innerText());
    await page.locator(".motion-trace").waitFor();
  };
  await ready();
  await sample.fill("60");
  await field("Motion plot").selectOption("accel");
  await panel.getByText("90°", { exact: true }).waitFor();
  await button("Export CSV");
  await panel.getByRole("status").filter({ hasText: ".csv" }).waitFor();
  const csv = (await readFile(file + ".csv", "utf8")).trim().split("\r\n");
  assert.equal(csv.length, 242);
  const q = csv[61].split(",").map(Number);
  assert.ok(Math.abs(q[19] - 14000 * Math.PI) < 1e-4);
  await button("Report");
  await panel.getByRole("status").filter({ hasText: ".txt" }).waitFor();
  assert.match(
    await readFile(file + ".txt", "utf8"),
    /Integrated path length\s+439\.82/,
  );
  await field("Motion profile").selectOption("Smooth");
  assert.equal(await page.locator(".motion-trace").count(), 0);
  await field("Motion duration").fill("1");
  await button("Run motion study");
  await ready();
  await sample.fill("85");
  await field("Motion plot").selectOption("speed");
  await panel.locator(".traj-results").scrollIntoViewIfNeeded();
  await page.waitForTimeout(550);
  await page.screenshot({ path: file + ".png" });
  await button("Preview this pose in Joints");
  await field("Current travel").waitFor();
  assert.equal(await page.locator(".motion-trace").count(), 0);
  const travel = parseFloat(await field("Current travel").innerText());
  assert.ok(travel > 60 && travel < 110);
  console.log(
    "PASS Kestrel constant and smooth motion, sample scrub, reports, viewport trace and return to joints",
    travel,
  );
}
