import { _electron } from "playwright-core";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { read } from "../src/model.ts";
await mkdir(".artifacts", { recursive: true });
const profile = await mkdtemp(resolve(".artifacts/arm-help-"));
const executablePath = process.env.STUDIO_EXE;
const file = resolve(profile, "refined.estudio");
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
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  await app.evaluate(({ dialog, BrowserWindow }, file) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.unmaximize();
    win.setContentSize(1024, 700);
    dialog.showMessageBoxSync = () => 1;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, file);
  const editor = page.locator("dialog.fea");
  const click = async (name) => {
    console.log(name);
    await editor.getByRole("button", { name, exact: true }).click();
  };
  const snap = (name) =>
    page.screenshot({
      path: ".artifacts/arm-help-" + name + ".png",
      scale: "css",
    });
  const wait = async () =>
    editor
      .locator(".fea-progress")
      .waitFor({ state: "hidden", timeout: 480000 });
  try {
    await page
      .locator(".start-screen")
      .getByRole("button", { name: "Try arm check" })
      .click();
    await editor.locator(".fea-model canvas").waitFor({ timeout: 120000 });
    await click("Review motor load");
    await click("Run arm check");
    await wait();
    await editor.getByText("Can I trust this?").waitFor();
    assert.equal(
      await editor.getByText("Residual", { exact: true }).isVisible(),
      false,
    );
    const label = await editor
      .locator(".peak-refine .fea-face-link")
      .innerText();
    const face = Number(label.slice(1)) - 1;
    assert.ok(face >= 0);
    const canvas = editor.locator(".fea-model canvas");
    const image = () => canvas.evaluate((c) => c.toDataURL().slice(-150000));
    const pixels = await image();
    await editor
      .locator(".fea-tags")
      .getByRole("button", { name: "Highlight F8" })
      .hover();
    await page.waitForFunction(
      (before) =>
        document
          .querySelector(".fea-model canvas")
          .toDataURL()
          .slice(-150000) !== before,
      pixels,
    );
    await editor.locator(".advanced-results summary").click();
    assert.ok(await editor.getByText("Residual", { exact: true }).isVisible());
    await editor.locator(".advanced-results summary").click();
    await editor
      .locator(".fea-panel")
      .last()
      .evaluate((el) => (el.scrollTop = 0));
    await editor.getByRole("button", { name: "Refine here and rerun" }).hover();
    await snap("peak");
    await click("Refine here and rerun");
    await wait();
    console.log(await editor.locator(".fea-msg").innerText());
    await editor
      .locator(".fea-msg")
      .filter({ hasText: "Refined " + label })
      .waitFor();
    await snap("refined");
    await click("View vibration");
    await editor.locator(".frequency-review").waitFor();
    await click("Apply studies");
    await editor.waitFor({ state: "detached" });
    await page.keyboard.press(
      (process.platform === "darwin" ? "Meta" : "Control") + "+s",
    );
    await page
      .locator(".console")
      .filter({ hasText: "Saved refined" })
      .waitFor();
    const saved = read(await readFile(file, "utf8")).document.studies;
    assert.equal(saved.length, 2);
    for (const study of saved) assert.deepEqual(study.refine, [face]);
    console.log(
      "PASS paired local refinement",
      label,
      saved.map((s) => s.last.elements),
    );
    await app.evaluate(({ ipcMain, app }, profile) => {
      if (app.getPath("userData") !== profile)
        throw Error("Test profile required");
      ipcMain.removeHandler("study");
      ipcMain.handle("study", () => {
        throw Error(
          "Local analysis runtime is missing. Install the complete application bundle.",
        );
      });
    }, profile);
    await page.keyboard.press("F6");
    await click("Generate mesh");
    await wait();
    const msg = editor.locator(".fea-msg");
    await msg.getByText(/The local solver could not start/).waitFor();
    assert.doesNotMatch(await msg.innerText(), /invoking remote method/);
    await snap("error");
    await msg.locator("summary").click();
    assert.match(await msg.innerText(), /runtime is missing/);
    await click("Discard");
    assert.deepEqual(errors, []);
    console.log("PASS solver help, hidden details and face highlighting");
  } catch (e) {
    await snap("failed");
    throw e;
  }
} finally {
  await app.close();
}
