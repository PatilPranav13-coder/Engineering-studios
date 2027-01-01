import { readFile, writeFile, copyFile } from "node:fs/promises";
import { read } from "../src/model.ts";
import assert from "node:assert/strict";
export async function exchangeTest({
  app,
  page,
  dir,
  button,
  field,
  change,
  status,
  shortcut,
  wait,
}) {
  const pick = async (path) =>
    app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, path);
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (_, options) => ({
      canceled: false,
      filePath: dir + "/exchange." + options.filters[0].extensions[0],
    });
  }, dir);
  await copyFile("examples/Machined flange plate.step", dir + "/mount.step");
  await pick(dir + "/mount.step");
  await button("New project");
  await button("Import geometry");
  await status("Imported mount.step");
  await wait();
  await button("Measure");
  await page.getByText("58,784.638 mm³", { exact: true }).waitFor();
  await change("Density", "2500");
  await status("Updated mount");
  await page.getByText("0.1469616 kg", { exact: true }).waitFor();
  await shortcut("s");
  await status("Saved exchange");
  await shortcut("w");
  await wait();
  await pick(dir + "/exchange.estudio");
  await shortcut("o");
  await wait();
  await button("Measure");
  await page.getByText("0.1469616 kg", { exact: true }).waitFor();
  const saved = read(await readFile(dir + "/exchange.estudio", "utf8")).document
    .items[0];
  assert.equal(saved.imported.format, "STEP");
  assert.equal(saved.density, 2500);
  await page.screenshot({ path: dir + "/imported.png" });
  await button("New project");
  await button("Box");
  await status("Created Box");
  await wait();
  for (const ext of ["stl", "obj"]) {
    await button("File");
    await button("Export " + ext.toUpperCase() + " · visible bodies");
    await status("Exported exchange." + ext);
    await button("New project");
    await pick(dir + "/exchange." + ext);
    await shortcut("i");
    await status("Imported exchange." + ext);
    await wait();
    await button("Measure");
    await page.getByText("15,000 mm³", { exact: true }).waitFor();
  }
  await writeFile(dir + "/invalid.stl", "solid broken\nendsolid broken");
  await pick(dir + "/invalid.stl");
  await button("Import geometry");
  await status("four triangular faces");
  assert.equal(await page.locator(".node").count(), 1);
  await page.getByText("15,000 mm³", { exact: true }).waitFor();
  console.log(
    "PASS native STEP import, project embedding, density persistence, STL and OBJ round trips, failed import recovery",
  );
}
