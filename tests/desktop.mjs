import { physicsTest } from "./physics-ui.mjs";
import { assistantTest } from "./assistant.mjs";
import { analysisTest } from "./analysis.mjs";
import { drawingTest } from "./drawing.mjs";
import { motionTest } from "./motion.mjs";
import { quadTest } from "./quad.mjs";
import { exchangeTest } from "./fileio.mjs";
import { inspection } from "./inspection.mjs";
import { historyTest } from "./history.mjs";
import { features } from "./features.mjs";
import { driving } from "./driving.mjs";
import { _electron } from "playwright-core";
import { resolve } from "node:path";
import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { read } from "../src/model.ts";
const dir = resolve(
  ".artifacts",
  process.argv.includes("--drawing") ? "drawing-check" : "",
);
await mkdir(dir, { recursive: true });
const executablePath = process.env.STUDIO_EXE,
  software = process.argv.includes("--software");
const app = await _electron.launch({
  executablePath,
  args: [
    "--user-data-dir=" +
      resolve(dir, software ? "profile-svg" : "profile-webgl"),
    ...(executablePath ? [] : ["."]),
    ...(software ? ["--software"] : []),
  ],
  timeout: 40000,
});
const errors = [];
app
  .process()
  .stderr.on("data", (b) => console.log("main", String(b).slice(0, 350)));
try {
  const page = await app.firstWindow();
  await page.locator("header").waitFor();
  if (await page.locator(".start-screen[open]").count())
    await page
      .getByRole("button", { name: "Continue to workspace", exact: true })
      .click();
  // Keep the test theme deterministic across repeated launches.
  const previousTheme = await page.evaluate(() => localStorage.theme ?? null);
  if (previousTheme === "light")
    await page.locator("button[title='Switch theme']").click();
  page.setDefaultTimeout(60000);
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    console.log(m.type(), m.text().slice(0, 250));
  });
  page.on("pageerror", (e) => {
    errors.push(String(e));
    console.log("page error", e);
  });
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [dir + "/smoke.estudio"],
    });
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: dir + "/smoke." + opts.filters[0].extensions[0],
    });
    dialog.showMessageBoxSync = () => 1;
  }, dir);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const field = (label) => page.getByLabel(label, { exact: true }).first();
  const change = async (label, v) => {
    const input = field(label);
    await input.fill(v);
    await input.press("Enter");
  };
  const wait = async () => {
    await page.waitForTimeout(350);
    await page.locator("footer").filter({ hasText: "Ready" }).waitFor();
    await page.waitForTimeout(450);
  };
  const shortcut = (key) =>
    page.keyboard.press(
      (process.platform === "darwin" ? "Meta" : "Control") + "+" + key,
    );
  const status = (text) =>
    page.locator(".console").filter({ hasText: text }).waitFor();
  const constraints = () =>
    driving({ app, page, dir, button, field, change, wait, status, shortcut });
  const modelling = () =>
    features({ app, page, dir, button, field, change, wait, status, shortcut });
  const history = () =>
    historyTest({
      app,
      page,
      dir,
      button,
      field,
      change,
      wait,
      status,
      shortcut,
    });
  const checkGeometry = () =>
    inspection({ page, dir, button, field, change, wait, status });
  const fileio = () =>
    exchangeTest({
      app,
      page,
      dir,
      button,
      field,
      change,
      wait,
      status,
      shortcut,
    });
  const quad = () =>
    quadTest({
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
    });
  const motion = () =>
    motionTest({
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
    });
  const drawings = () =>
    drawingTest({ app, page, dir, button, field, shortcut, wait, software });
  const analysis = () =>
    analysisTest({ app, page, button, field, dir, shortcut, wait, software });
  const assistant = () =>
    assistantTest({ app, page, dir, button, field, shortcut, wait, software });
  const physics = () =>
    physicsTest({ app, page, dir, button, field, shortcut, wait, software });
  if (process.argv.includes("--arm")) {
    await wait();
    await (
      await import("./arm-ui.mjs")
    ).armTest({ app, page, dir, button, field, shortcut, wait });
  } else if (process.argv.includes("--trajectory")) {
    await wait();
    await (
      await import("./trajectory.mjs")
    ).trajectoryTest({ app, page, dir, button, field, wait, software });
  } else if (process.argv.includes("--flow")) {
    await wait();
    await (
      await import("./flow-ui.mjs")
    ).flowTest({ app, page, dir, button, field, shortcut, wait });
  } else if (process.argv.includes("--physics")) {
    await wait();
    await physics();
  } else if (process.argv.includes("--assistant")) {
    await wait();
    await assistant();
  } else if (process.argv.includes("--analysis")) {
    await wait();
    await analysis();
  } else if (process.argv.includes("--drawing")) {
    await wait();
    await drawings();
  } else if (process.argv.includes("--motion")) {
    await wait();
    await motion();
  } else if (process.argv.includes("--drone-import")) {
    page.setDefaultTimeout(100000);
    await wait();
    const path = resolve(dir, "drone-import.estudio");
    const pick = (file) =>
      app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [file],
        });
      }, file);
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
    }, path);
    await pick(resolve("examples/Kestrel X4.estudio"));
    await shortcut("o");
    await status("Opened Kestrel");
    await wait();
    await button("Assembly");
    await page
      .locator(".assembly-pane")
      .getByText("36.777 mm", { exact: true })
      .waitFor();
    await wait();
    await page.screenshot({ path: dir + "/drone-native.png" });
    await page
      .locator(".pick")
      .filter({ hasText: "Rear right arm" })
      .first()
      .click();
    await field("Length").waitFor();
    await shortcut("w");
    await wait();
    await button("New project");
    await pick(resolve("examples/Kestrel X4.step"));
    await button("File");
    await page
      .locator(".menu")
      .getByRole("button", { name: /^Import STEP, STL or OBJ/ })
      .click();
    await status("Imported Kestrel X4.step · 47 solid(s)");
    console.log("Imported Kestrel STEP");
    await wait();
    assert.equal(await page.locator(".node").count(), 47);
    await shortcut("s");
    await status("Saved drone-import");
    const text = await readFile(path, "utf8");
    const data = read(text).document.items;
    assert.equal(data.length, 47);
    assert.ok(data.every((body) => body.imported.format === "STEP"));
    await shortcut("w");
    await wait();
    await pick(path);
    await shortcut("o");
    await status("Opened Untitled");
    await wait();
    assert.equal(await page.locator(".node").count(), 47);
    await button("Assembly");
    await page
      .locator(".assembly-pane")
      .getByText(/47 visible bodies/i)
      .waitFor();
    await page.screenshot({ path: dir + "/drone-import.png" });
    console.log(
      "PASS editable drone, STEP import, save and reopen",
      data.length,
      Buffer.byteLength(text),
    );
  } else if (process.argv.includes("--quad")) {
    await wait();
    await quad();
  } else if (process.argv.includes("--layout")) {
    await wait();
    await button("New project");
    await button("Box");
    await status("Created Box");
    const setDims = async (fields) => {
      for (const [k, v] of Object.entries(fields)) {
        await change(k, String(v));
        await wait();
        assert.equal(await field(k).inputValue(), String(v));
      }
    };
    await setDims({ Name: "Lower plate", Width: 58, Depth: 68, Height: 3 });
    await button("Box");
    await status("Created Box 2");
    await setDims({
      Name: "Arm A",
      Width: 105,
      Depth: 14,
      Height: 5,
      X: 48,
      Y: 48,
      Z: 3,
      "Rotate Z": 45,
    });
    await shortcut("c");
    await shortcut("v");
    await wait();
    await setDims({ Name: "Arm B", X: -48, "Rotate Z": 135 });
    await button("Cylinder");
    await status("Created Cylinder");
    await setDims({
      Name: "Motor",
      Radius: 13,
      Height: 16,
      X: 85,
      Y: 85,
      Z: 8,
    });
    await button("Fit all");
    await wait();
    await page.screenshot({ path: dir + "/layout.png" });
    await page.locator(".pick").filter({ hasText: "Arm A" }).click();
    await setDims({ Width: 108 });
    await page.locator(".pick").filter({ hasText: "Arm B" }).click();
    console.log(
      "Observed duplicate width after changing Arm A to 108",
      await field("Width").inputValue(),
    );
    console.log("Insert menu");
    await button("Insert");
    console.log(await page.locator(".menu").innerText());
  } else if (process.argv.includes("--exchange")) {
    await wait();
    await fileio();
  } else if (process.argv.includes("--inspect")) {
    await wait();
    await checkGeometry();
  } else if (process.argv.includes("--history")) {
    await wait();
    await history();
  } else if (process.argv.includes("--features")) {
    await wait();
    await modelling();
  } else if (process.argv.includes("--constraints")) {
    await wait();
    await constraints();
  } else {
    await wait();
    console.log(
      "initial",
      await page.locator("footer").innerText(),
      await page.locator(".console").innerText(),
    );
    await page.screenshot({
      path: dir + (software ? "/software.png" : "/studio.png"),
    });
    assert.equal(await page.locator(".node").count(), 4);
    if (software)
      assert.match(await page.locator("footer").innerText(), /Software/);
    await button("Measure");
    await page.getByText("Volume", { exact: false }).first().waitFor();
    await button("New project");
    await button("Box");
    await status("Created Box");
    await wait();
    await change("Width", "42");
    await status("Updated Box");
    await button("Undo");
    assert.equal(await field("Width").inputValue(), "30");
    await button("Redo");
    assert.equal(await field("Width").inputValue(), "42");
    await change("X", "4");
    await wait();
    await field("View").selectOption("Front");
    await page.waitForTimeout(200);
    const rect = await page.locator(".surface").boundingBox();
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await page.mouse.click(x, y);
    await page.locator("footer").filter({ hasText: "1 selected" }).waitFor();
    await field("Pick mode").selectOption("Face");
    await page.mouse.click(x, y);
    await page.getByText("Pick point", { exact: false }).waitFor();
    await button("Sketch");
    assert.equal(await field("Sketch plane").inputValue(), "Face");
    await button("Circle");
    const point = async (x, y) => {
      await field("Point X").fill(x);
      await field("Point Y").fill(y);
      await button("Place point");
    };
    await point("0", "0");
    await point("0.2 in", "0");
    assert.equal(await field("Radius").inputValue(), "5.08");
    await button("Check profile");
    await page.locator(".sk-report").filter({ hasText: "1 closed" }).waitFor();
    await button("Discard");
    const unit =
      Math.min(rect.height, rect.width) / (Math.hypot(42, 25, 20) * 1.18);
    await field("Pick mode").selectOption("Edge");
    await page.mouse.click(x, y - 10 * unit);
    await page
      .locator("h4")
      .filter({ hasText: /Edge [1-9]/ })
      .waitFor();
    await field("Pick mode").selectOption("Vertex");
    await page.mouse.click(x + 21 * unit, y - 10 * unit);
    await page
      .locator("h4")
      .filter({ hasText: /Vertex [1-9]/ })
      .waitFor();
    await field("Pick mode").selectOption("Object");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 100, y + 50, { steps: 6 });
    await page.mouse.up();
    await page.mouse.wheel(0, 150);
    await button("Perspective");
    await field("Display style").selectOption("Wireframe");
    await button("Reset camera");
    await field("Display style").selectOption("Shaded");
    await button("Perspective");
    await button("Cylinder");
    await status("Created Cylinder");
    await button("Sphere");
    await status("Created Sphere");
    await page
      .locator(".pick")
      .first()
      .click({ modifiers: ["Shift"] });
    await page.locator("footer").filter({ hasText: "2 selected" }).waitFor();
    await button("Isolate");
    assert.equal(await page.locator(".node.dim").count(), 1);
    await button("Show all");
    assert.equal(await page.locator(".node.dim").count(), 0);
    await button("Equation");
    await change("Min X", "-4");
    await change("Max X", "4");
    await change("Samples", "101");
    await button("Add curve");
    await button("Equation");
    await button("sin(x)");
    await page.waitForTimeout(300);
    await page.screenshot({ path: dir + "/equation.png" });
    await button("Add curve");
    await page.locator(".pick").filter({ hasText: "y = sin(x)" }).dblclick();
    await change("Samples", "301");
    await button("Update curve");
    await shortcut("s");
    await status("Saved smoke");
    const file = read(await readFile(dir + "/smoke.estudio", "utf8"));
    const parts = file.document.items;
    assert.equal(parts[0].position[0], 4);
    assert.equal(parts[0].dims.Width, 42);
    assert.deepEqual(parts[3].formula, {
      expression: "y = x^2",
      min: -4,
      max: 4,
      samples: 101,
    });
    assert.equal(parts[4].segments[0].length, 903);
    await button("File");
    await button("Export STEP · visible bodies");
    await status("Exported visible");
    assert.match(await readFile(dir + "/smoke.step", "utf8"), /ISO-10303-21/);
    await shortcut("w");
    await wait();
    await shortcut("o");
    await status("Opened Untitled");
    await wait();
    assert.equal(await page.locator(".node").count(), 5);
    await page.locator(".pick").filter({ hasText: "y = sin(x)" }).dblclick();
    assert.equal(await field("Samples").inputValue(), "301");
    await button("Cancel");
    await button("New project");
    async function design(mode) {
      await button("Equation");
      await field("Equation type").selectOption(mode);
      await page.locator(".equation-footer small").waitFor();
      await page.waitForTimeout(220);
    }
    await design("Parametric 2D");
    await change("Max t", "2*pi");
    await page.waitForFunction(
      () =>
        Number(document.querySelector('input[aria-label="Max t"]')?.value) ===
        2 * Math.PI,
    );
    assert.equal(Number(await field("Max t").inputValue()), 2 * Math.PI);
    await button("Add curve");
    await button("Build CAD wire");
    await status("OCCT validated Circle");
    await page.getByText("314.159 mm²").waitFor();
    await button("Export wire STEP");
    await status("Exported CAD wire");
    assert.match(await readFile(dir + "/smoke.step", "utf8"), /CIRCLE\s*\(/);
    await button("Edit equation");
    await field("Expression").fill("12*cos(t)");
    await field("y(t)").fill("12*sin(t)");
    await button("Update curve");
    await page.getByText("452.389 mm²").waitFor();
    await page.screenshot({ path: dir + "/circle.png" });
    await button("Edit equation");
    await field("Expression").fill("1/(t-3)");
    await button("Update curve");
    await status("continuous curve");
    await button("Cancel");
    await page.getByText("452.389 mm²").waitFor();
    await design("Parametric 3D");
    await change("Refine to", "0.002");
    await page.waitForTimeout(350);
    await page.screenshot({ path: dir + "/helix.png" });
    await button("Add curve");
    await button("Build CAD wire");
    await status("OCCT validated Cubic");
    await page.getByText("Peak sampled error", { exact: false }).waitFor();
    await design("Polar");
    await button("Rose");
    await button("Add curve");
    await design("Implicit");
    await button("Ellipse");
    await button("Add curve");
    await design("Surface");
    await button("Add surface");
    await design("Parametric surface");
    await page.screenshot({ path: dir + "/surface.png" });
    await button("Add surface");
    await shortcut("s");
    await status("already open");
    assert.equal(
      read(await readFile(dir + "/smoke.estudio", "utf8")).document.items
        .length,
      5,
    );
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [dir + "/equations.estudio"],
      });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: dir + "/equations.estudio",
      });
    }, dir);
    await page.locator('.files button[title="Save"]').click();
    await status("Saved equations");
    const reopened = read(await readFile(dir + "/equations.estudio", "utf8"));
    assert.equal(reopened.document.items.length, 6);
    assert.equal(reopened.document.items[0].history.length, 1);
    assert.equal(reopened.document.items[1].cad.method, "Cubic Bézier");
    await shortcut("w");
    await wait();
    await shortcut("o");
    await status("Opened Untitled");
    await wait();
    assert.equal(await page.locator(".node").count(), 6);
    await page.getByText("452.389 mm²").waitFor();
    await button("Edit equation");
    await button("History (1)");
    await page.locator(".revision").first().click();
    assert.equal(await field("Expression").inputValue(), "10*cos(t)");
    await button("Cancel");
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, resolve("examples/Coil layout.estudio"));
    await shortcut("o");
    await status("Opened Coil layout");
    await wait();
    await page.getByText("Open CAD wire", { exact: true }).waitFor();
    await page.screenshot({ path: dir + "/coil.png" });
    await button("Switch theme");
    await page.waitForTimeout(350);
    await page.screenshot({ path: dir + "/reopened.png" });
    if (previousTheme !== "light") await button("Switch theme");
    await button("New project");
    await button("Sketch");
    await button("Mounting plate");
    await button("Check profile");
    await page
      .locator(".sk-report")
      .filter({ hasText: "5768.035406" })
      .waitFor();
    await page.screenshot({ path: dir + "/sketch.png" });
    await change("Width", "11 cm");
    assert.equal(await field("Width").inputValue(), "110");
    await page.locator('[title="Undo sketch edit"]').click();
    assert.equal(await page.locator(".sk-entity").count(), 7);
    await button("Line");
    const board = await page.locator(".sk-canvas").boundingBox();
    await page.mouse.click(
      board.x + board.width / 2,
      board.y + board.height / 2,
    );
    await page.mouse.click(
      board.x + board.width / 2 + 70,
      board.y + board.height / 2,
    );
    assert.equal(await field("Y 2").inputValue(), "0");
    await page
      .locator(".sk-right")
      .getByText("Delete", { exact: true })
      .click();
    await button("Finish sketch");
    await status("Applied Sketch");
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [dir + "/plate.estudio"],
      });
      dialog.showSaveDialog = async (_, opts) => ({
        canceled: false,
        filePath: dir + "/plate." + opts.filters[0].extensions[0],
      });
    }, dir);
    await button("Export sketch STEP");
    await status("Exported sketch");
    assert.match(await readFile(dir + "/plate.step", "utf8"), /CIRCLE/);
    await shortcut("s");
    await status("Saved plate");
    assert.equal(
      read(await readFile(dir + "/plate.estudio", "utf8")).document.items[0]
        .entities.length,
      7,
    );
    await shortcut("w");
    await wait();
    await shortcut("o");
    await wait();
    await button("Edit sketch");
    await button("Check profile");
    await page
      .locator(".sk-report")
      .filter({ hasText: "5768.035406" })
      .waitFor();
    await button("Discard");
    await constraints();
    await modelling();
    await history();
    await checkGeometry();
    await fileio();
    await quad();
    await motion();
    await drawings();
    await analysis();
    await assistant();
    await physics();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS desktop round trip, selection, camera, editing, STEP export, console clean",
  );
} catch (err) {
  const page = app.windows()[0];
  if (page) {
    console.log(
      (
        await page
          .locator("body")
          .innerText({ timeout: 3000 })
          .catch(() => "App body unavailable")
      ).slice(-1000),
    );
    await page
      .screenshot({ path: dir + "/failure.png", timeout: 5000 })
      .catch(() => {});
  }
  throw err;
} finally {
  await app.close();
}
