import { _electron } from "playwright-core";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { read } from "../src/model.ts";

await mkdir(".artifacts", { recursive: true });
const folder = await mkdtemp(resolve(".artifacts/graphics-"));
const path = resolve(folder, "offline.estudio");
const executablePath = process.env.STUDIO_EXE;
let app, page;
const errors = [];
const menu = () => page.locator(".graphics-panel");
const click = async (name) => {
  console.log("Click", name);
  const start = page.locator(".start-screen[open]");
  const scope = (await start.count()) ? start : page;
  await scope.getByRole("button", { name, exact: true }).first().click();
};
const radio = (name) => menu().getByRole("radio", { name, exact: true });
const ready = async () =>
  page.locator("footer").filter({ hasText: "Ready" }).waitFor();
const start = async (flags = []) => {
  app = await _electron.launch({
    executablePath,
    args: [
      "--user-data-dir=" + resolve(folder, "profile"),
      ...flags,
      ...(executablePath ? [] : ["."]),
    ],
    timeout: 90000,
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
    dialog.showMessageBoxSync = () => 1;
  }, path);
  await page.locator(".start-screen[open]").waitFor();
};
const shortcut = (key) =>
  page.keyboard.press(
    (process.platform === "darwin" ? "Meta" : "Control") + "+" + key,
  );
const getFrame = async () => {
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );
  return page.evaluate(() => ({
    angles: [...document.querySelectorAll(".cube polygon")].flatMap((p) =>
      p
        .getAttribute("points")
        .split(/[, ]/)
        .map((v) => Number((+v).toFixed(3))),
    ),
    scale: document.querySelector(".scale").style.width,
    projection: document
      .querySelector("footer")
      .innerText.includes("Perspective"),
  }));
};
const checkSVG = async () => {
  await page
    .locator(".surface > svg path")
    .first()
    .waitFor({ state: "attached" });
  await page.locator("footer").filter({ hasText: "Software · SVG" }).waitFor();
  assert.equal(
    await page.locator(".surface>canvas:not(.motion-trace)").count(),
    0,
  );
};
try {
  await start();
  await click("New design");
  await click("Add a box");
  await page.locator(".console").filter({ hasText: "Created Box" }).waitFor();
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("46");
  await width.press("Enter");
  await page.locator(".console").filter({ hasText: "Updated Box" }).waitFor();
  await ready();
  await click("Perspective");
  const rect = await page.locator(".surface").boundingBox();
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 42, y + 23, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -105);
  await page.waitForTimeout(350);
  const before = await getFrame();
  assert.ok(before.angles.length > 0 && before.projection);
  const canvas = page.locator(".surface>canvas:not(.motion-trace)");
  const hadGL = await canvas.count();
  if (hadGL) {
    const lost = await canvas.evaluate((c) => {
      const gl = c.getContext("webgl2");
      const ext = gl.getExtension("WEBGL_lose_context");
      if (!ext) return false;
      ext.loseContext();
      return true;
    });
    assert.ok(lost, "WebGL context loss extension required for this test");
    await checkSVG();
    await page
      .locator(".console")
      .filter({ hasText: "WebGL connection was lost" })
      .waitFor();
    console.log("PASS live loss of WebGL 2 context");
  } else {
    await checkSVG();
    console.log(
      "No WebGL context on this runner. Checking automatic SVG fallback.",
    );
  }
  assert.deepEqual(await getFrame(), before);
  await click("Graphics settings");
  await menu()
    .getByRole("status")
    .getByText(/lost|could not start/)
    .waitFor();
  await page.screenshot({
    path: ".artifacts/graphics-fallback.png",
    scale: "css",
  });
  // Simulate a driver refusing both antialiased and unfiltered contexts.
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const attempted = [];
    window.restoreGraphics = () => {
      HTMLCanvasElement.prototype.getContext = original;
      return attempted;
    };
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === "webgl2") {
        attempted.push(options.antialias);
        return null;
      }
      return original.apply(this, arguments);
    };
  });
  await click("Retry WebGL");
  await menu()
    .getByText(/could not start/)
    .waitFor();
  assert.deepEqual(await page.evaluate(() => window.restoreGraphics()), [
    true,
    false,
  ]);
  await checkSVG();
  await click("Retry WebGL");
  if (hadGL) await canvas.waitFor();
  await radio("Software").check();
  await checkSVG();
  await click("Done");
  assert.deepEqual(await getFrame(), before);
  assert.equal(await width.inputValue(), "46");
  await page.getByLabel("Pick mode", { exact: true }).selectOption("Face");
  await page.mouse.click(x, y);
  await page.getByText("Pick point", { exact: false }).waitFor();
  await click("Undo");
  assert.equal(await width.inputValue(), "30");
  await click("Redo");
  assert.equal(await width.inputValue(), "46");
  await shortcut("s");
  await page.locator(".console").filter({ hasText: "Saved offline" }).waitFor();
  assert.equal(
    read(await readFile(path, "utf8")).document.items[0].dims.Width,
    46,
  );
  await app.close();
  app = undefined;
  await start();
  await click("Open project");
  await page.locator(".start-screen").waitFor({ state: "detached" });
  await ready();
  await checkSVG();
  assert.equal(
    await page.getByLabel("Width", { exact: true }).inputValue(),
    "46",
  );
  await click("Graphics settings");
  assert.ok(await radio("Software").isChecked());
  await radio("Automatic").check();
  if (hadGL) await page.locator(".surface>canvas").first().waitFor();
  await click("Done");
  await app.close();
  app = undefined;
  await start(["--software"]);
  await click("Continue to workspace");
  await checkSVG();
  await click("Graphics settings");
  assert.ok(await radio("Automatic").isDisabled());
  await menu()
    .getByText(/--software/)
    .waitFor();
  await click("Done");
  await app.close();
  app = undefined;
  await start();
  // Chromium flags may still allow a software WebGL implementation.
  // Reinitialize the app with both WebGL 2 context requests denied.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    window.denied = [];
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === "webgl2") {
        window.denied.push(options?.antialias);
        return null;
      }
      return original.apply(this, arguments);
    };
  });
  await page.reload();
  await page.locator(".start-screen[open]").waitFor();
  await click("Continue to workspace");
  await checkSVG();
  assert.deepEqual(await page.evaluate(() => window.denied.slice(0, 2)), [
    true,
    false,
  ]);
  await click("Graphics settings");
  await menu()
    .getByText(/could not start/)
    .waitFor();
  assert.ok(await radio("Automatic").isChecked());
  assert.deepEqual(errors, []);
  console.log(
    "PASS camera orientation and zoom, picking, undo, redo, save, reopen, renderer choice and forced software mode",
  );
} finally {
  await app?.close();
}
