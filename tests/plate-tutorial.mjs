import { _electron } from "playwright-core";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { startKernel, check } from "../src/kernel.ts";
import { importSTEP } from "replicad";
await mkdir(".artifacts", { recursive: true });
const profile = await mkdtemp(resolve(".artifacts/plate-"));
const executablePath = process.env.STUDIO_EXE;
const file = resolve(profile, "plate.step");
const app = await _electron.launch({
  executablePath,
  args: [
    "--user-data-dir=" + profile,
    "--software",
    ...(executablePath ? [] : ["."]),
  ],
  timeout: 90000,
});
try {
  const p = await app.firstWindow();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(24000);
  await app.evaluate(({ dialog, BrowserWindow }, file) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.unmaximize();
    win.setContentSize(1024, 700);
    dialog.showMessageBoxSync = () => 1;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, file);
  const click = async (name) => {
    console.log("Click", name);
    const scope = p.locator("dialog[open]").last();
    await ((await scope.count()) ? scope : p)
      .getByRole("button", { name, exact: true })
      .first()
      .click();
  };
  const snap = (name) =>
    p.screenshot({ path: ".artifacts/plate-" + name + ".png", scale: "css" });
  try {
    await p.locator(".start-screen[open]").waitFor();
    await snap("home");
    await click("Plate tutorial · 2 min");
    const sk = p.locator(".sketch[open]");
    await sk.waitFor();
    const target = p.locator(".plate-target");
    await target.waitFor();
    await snap("first");
    for (let i = 0; i < 3; i++) {
      if (i > 0) await click("Circle");
      for (let n = 0; n < 2; n++) {
        await target.click();
        if (!n)
          await sk
            .getByText(/Point 2/)
            .first()
            .waitFor();
      }
      await target.waitFor({ state: "detached" });
      if (i === 1) await snap("hole");
    }
    await click("Finish sketch");
    await p.getByText("Valid solid preview").waitFor();
    assert.equal(await p.getByLabel("Feature Depth").inputValue(), "6");
    await snap("solid");
    await click("Apply extrude");
    await p.locator(".plate-export").waitFor();
    await snap("export");
    await click("Export STEP");
    await p
      .locator(".console")
      .filter({ hasText: "Exported visible solids" })
      .waitFor();
    await startKernel();
    const part = await importSTEP(new Blob([await readFile(file)]));
    assert.equal(part.solids.length, 1);
    assert.ok(Math.abs(check(part) - (80 * 40 - 2 * Math.PI * 16) * 6) < 1e-4);
    assert.equal(
      part.faces.filter(
        (f) => f.geomType === "CYLINDRE" || f.geomType === "CYLINDER",
      ).length,
      2,
    );
    console.log(
      "PASS two-hole 80 x 40 x 6 mm plate, volume and two cylindrical faces in STEP",
    );
    await click("New project");
    await p.locator(".blank-start").waitFor();
    await click("Extrude");
    await p.getByText("Draw a closed shape first").waitFor();
    await p.waitForTimeout(400);
    assert.equal(await p.locator(".feature-report.problem").count(), 0);
    await snap("empty");
    await click("Start sketch");
    await sk.getByText(/Click two opposite corners/).waitFor();
    for (const [x, y] of [
      [0, 0],
      [35, 20],
    ]) {
      await p.getByLabel("Point X", { exact: true }).fill(String(x));
      await p.getByLabel("Point Y", { exact: true }).fill(String(y));
      await click("Place point");
    }
    await click("Finish sketch");
    await p.getByText("Valid solid preview").waitFor();
    await click("Apply extrude");
    await p
      .locator(".console")
      .filter({ hasText: "Created Extrude" })
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS empty Extrude, sketch prompt, Rectangle, back to Extrude",
    );
    await click("New project");
    await p.locator(".blank-start").waitFor();
    await click("Sketch");
    await click("Mounting plate");
    await sk.getByLabel("Width", { exact: true }).waitFor();
    await click("Check profile");
    await sk.locator(".sk-report").filter({ hasText: "5768.035406" }).waitFor();
    await click("Discard");
    await click("Sketch");
    await click("Constrained plate");
    await sk
      .locator(".rel-status")
      .filter({ hasText: "Fully constrained" })
      .waitFor();
    await sk.locator('[data-dimension="2"]').click();
    assert.ok(
      await sk
        .getByLabel("Dimension 2", { exact: true })
        .evaluate((el) => el === document.activeElement),
    );
    await click("Discard");
    assert.deepEqual(errors, []);
    console.log("PASS both plate examples from drawing mode");
  } catch (e) {
    await snap("failed");
    throw e;
  }
} finally {
  await app.close();
}
