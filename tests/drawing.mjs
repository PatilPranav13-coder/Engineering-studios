import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { read } from "../src/model.ts";
export async function drawingTest({
  app,
  page,
  dir,
  button,
  field,
  shortcut,
  wait,
  software,
}) {
  page.setDefaultTimeout(155000);
  const source = resolve("examples/Kestrel X4.estudio");
  await app.evaluate(
    ({ dialog }, { dir, source }) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [source],
      });
      dialog.showSaveDialog = async (_, opts) => ({
        canceled: false,
        filePath: dir + "/drawing." + opts.filters[0].extensions[0],
      });
    },
    { dir, source },
  );
  await shortcut("o");
  await wait();
  await button("Drawing");
  const modal = page.locator(".drawing");
  const ready = async () => {
    await modal.locator(".draw-vector svg").waitFor();
    await page.waitForTimeout(120);
  };
  const click = async (name) =>
    modal.getByRole("button", { name, exact: true }).click();
  const pt = async (x, y) => {
    const box = await modal.locator(".draw-sheet").boundingBox();
    await page.mouse.click(
      box.x + (x / 420) * box.width,
      box.y + (y / 297) * box.height,
    );
  };
  await ready();
  await page.screenshot({
    path: dir + (software ? "/drawing-software.png" : "/drawing.png"),
  });
  await click("Duplicate sheet");
  await field("Source").selectOption({ label: "Lower deck" });
  await field("Layout").selectOption("Top");
  await ready();
  await field("Title").fill("Kestrel X4 · Lower deck");
  await click("Note");
  await pt(130.5, 128);
  await pt(63, 105);
  await field("Annotation text").fill("Lower deck");
  await click("Undo drawing");
  await click("Redo drawing");
  await click("Horizontal");
  await pt(158, 80);
  await pt(258, 80);
  await pt(202, 55);
  await field("Tolerance").fill("±0.1");
  await field("Tolerance").fill("");
  await click("Diameter");
  await pt(262, 180);
  await pt(319, 204);
  await modal
    .locator(".draw-vector")
    .getByText("Ø3.20", { exact: true })
    .waitFor({ timeout: 5000 });
  await click("Vertical");
  await pt(158, 80);
  await pt(158, 180);
  await pt(97, 116);
  await click("Note");
  await pt(220, 120);
  await pt(240, 120);
  await click("Remove annotation");
  await field("General notes").fill(
    "Four equal mounting holes. Dimensions in millimetres. Concept for design review.",
  );
  await click("Add sheet");
  await field("Layout").selectOption("Parts list");
  await ready();
  await modal
    .locator(".draw-vector")
    .getByText("PARTS LIST", { exact: true })
    .waitFor();
  await page.screenshot({ path: dir + "/drawing-list.png" });
  await click("Export all rows · CSV");
  await modal
    .locator(".draw-message")
    .filter({ hasText: "Saved drawing.csv" })
    .waitFor({ timeout: 12000 });
  const csv = await readFile(dir + "/drawing.csv", "utf8");
  const rows = csv
    .trim()
    .split("\r\n")
    .slice(1)
    .map((row) => row.split(","));
  assert.ok(rows.length > 26);
  assert.equal(
    rows.reduce((n, r) => n + Number(r[4]), 0),
    47,
  );
  assert.ok(
    Math.abs(rows.reduce((n, r) => n + Number(r[7]), 0) - 394.788) < 0.002,
  );
  await click("Duplicate sheet");
  await field("List page").selectOption("1");
  await modal.locator(".draw-pages button").nth(1).click();
  await ready();
  await page.screenshot({ path: dir + "/drawing-part.png" });
  for (const type of ["PDF", "SVG", "DXF"]) {
    await click(type);
    await modal
      .locator(".draw-message")
      .filter({ hasText: "Saved drawing." + type.toLowerCase() })
      .waitFor({ timeout: 16000 });
    const bytes = await readFile(dir + "/drawing." + type.toLowerCase());
    assert.ok(bytes.length > 1000);
    if (type === "PDF") assert.equal(bytes.toString("ascii", 0, 4), "%PDF");
    else {
      const output = bytes.toString();
      assert.ok(output.includes("Lower deck"));
      assert.ok(output.includes("40.00"));
      if (type === "DXF")
        assert.equal((output.match(/AcDbSymbolTable\r\n/g) || []).length, 2);
    }
  }

  await click("Apply sheets");
  await shortcut("Shift+s");
  await page.waitForTimeout(800);
  const doc = read(await readFile(dir + "/drawing.estudio", "utf8"));
  assert.equal(doc.document.sheets.length, 4);
  assert.equal(doc.document.sheets[1].marks.length, 4);
  await shortcut("w");
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [dir + "/drawing.estudio"],
    });
  }, dir);
  await shortcut("o");
  await wait();
  await page.keyboard.press("d");
  await modal.locator(".draw-pages button").nth(1).click();
  await ready();
  await modal
    .locator(".draw-vector text[data-mark]")
    .getByText("Lower deck", { exact: true })
    .or(
      modal
        .locator(".draw-vector text[data-mark]")
        .filter({ hasText: "Lower deck" }),
    )
    .first()
    .waitFor();
  await click("Discard");
  await button("File");
  await page
    .locator(".menu")
    .getByText("Drone drawings", { exact: true })
    .click();
  await modal.locator(".draw-pages button").nth(1).click();
  await ready();
  await modal
    .locator(".draw-vector text[data-mark]")
    .filter({ hasText: "Ø3.20" })
    .waitFor({ timeout: 8000 });
  assert.equal(await modal.locator(".draw-pages button").count(), 4);
  await click("Discard");
  console.log(
    "PASS Kestrel drawing, annotation round trip, PDF, SVG, DXF, CSV and parts list",
  );
}
