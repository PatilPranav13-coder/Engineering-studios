import { _electron } from "playwright-core";
import { mkdir, mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
await mkdir(".artifacts", { recursive: true });
const profile = await mkdtemp(resolve(".artifacts/start-"));
const executablePath = process.env.STUDIO_EXE;
const app = await _electron.launch({
  executablePath,
  args: [
    "--user-data-dir=" + profile,
    "--software",
    ...(executablePath ? [] : ["."]),
  ],
  timeout: 60000,
});
const errors = [];
try {
  const page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(60000);
  const start = page.locator(".start-screen[open]");
  const click = async (name) => {
    console.log("Click", name);
    return ((await start.count()) ? start : page)
      .getByRole("button", { name, exact: true })
      .first()
      .click();
  };
  const size = async (w, h) => {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => {
        const win = BrowserWindow.getAllWindows()[0];
        win.unmaximize();
        win.setContentSize(w, h);
      },
      [w, h],
    );
    await page.waitForTimeout(250);
  };
  const snap = async (n) =>
    page.screenshot({ scale: "css", path: ".artifacts/start-" + n + ".png" });
  await start.waitFor();
  await size(950, 650);
  await snap("dark");
  assert.ok(
    (await start.locator(".start-blueprint path").getAttribute("d")).length >
      1000,
  );
  await start.getByLabel("Show on startup").uncheck();
  await click("New design");
  await page.locator(".blank-start").waitFor();
  assert.equal(await page.locator(".tabs>div").count(), 1);
  await snap("blank");
  console.log(
    "layout",
    await page.evaluate(() =>
      ["header", ".toolbar", ".blank-start"].map((k) => {
        const el = document.querySelector(k);
        return [k, el.clientWidth, el.scrollWidth];
      }),
    ),
  );
  await click("Add a box");
  await page.locator(".console").filter({ hasText: "Created Box" }).waitFor();
  await click("Switch theme");
  await click("Start screen");
  await start.waitFor();
  assert.equal(await start.getByLabel("Show on startup").isChecked(), false);
  await size(1260, 780);
  await snap("light");
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1;
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  });
  await click("Open project");
  await start.getByRole("button", { name: "Import model" }).waitFor();
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, resolve("docs/pilot/Participant/Rear right arm.step"));
  await click("Import model");
  await page
    .locator(".console")
    .filter({ hasText: "Imported Rear right arm.step" })
    .waitFor();
  assert.equal(await page.locator(".tabs>div").count(), 2);
  assert.match(
    await page.locator(".tabs>div").first().innerText(),
    /Untitled 1/,
  );
  assert.match(
    await page.locator(".tabs>div").last().innerText(),
    /Untitled 2/,
  );
  await click("Check drone arm");
  const choices = page.locator(".arm-choices");
  await choices.waitFor({ timeout: 180000 });
  assert.match(
    await choices.innerText(),
    /3\.2 mm holes on a 16 mm bolt circle/,
  );
  const review = page.getByRole("button", {
    name: "Review motor load",
    exact: true,
  });
  assert.ok(await review.isDisabled());
  assert.equal(
    await page.locator(".fea-faces .fixed, .fea-faces .loaded").count(),
    0,
  );
  await click("Fix flat end");
  assert.ok(await review.isDisabled());
  await page.getByRole("button", { name: "Load four holes" }).hover();
  assert.equal(
    await page
      .locator(".fea-strip")
      .getByText("Mesh", { exact: true })
      .locator("input")
      .isChecked(),
    false,
  );
  await snap("suggestions");
  await click("Load four holes");
  assert.ok(await review.isEnabled());
  await click("Load four holes");
  assert.ok(await review.isDisabled());
  assert.equal(await page.locator(".fea-faces .fixed").count(), 1);
  await click("Load");
  await click("Face 10");
  await choices.getByText("Loaded manually · F10").waitFor();
  await click("Face 10");
  await click("Load four holes");
  assert.deepEqual(await page.locator(".fea-faces .loaded b").allInnerTexts(), [
    "F9",
    "F11",
    "F13",
    "F14",
  ]);
  await snap("accepted");
  await click("Review motor load");
  await page
    .locator(".arm-dialog")
    .getByText(/shared across F9, F11, F13, F14/)
    .waitFor();
  await click("Back");
  await click("Discard");
  await click("Start screen");
  await click("Design with AI");
  await page.getByLabel("Design instructions").waitFor();
  await click("Close assistant");
  await click("Start screen");
  await click("Try arm check");
  await page.locator(".arm-guide").waitFor();
  await page.locator(".fea-model canvas").waitFor({ timeout: 180000 });
  assert.match(await page.locator(".fea-strip .on").innerText(), /Inspect/);
  await size(950, 650);
  await snap("guided");
  await click("Review motor load");
  await page.locator(".arm-dialog").waitFor();
  await snap("load");
  await click("Run arm check");
  await page
    .locator(".fea-progress")
    .waitFor({ state: "hidden", timeout: 420000 });
  const guide = page.locator(".arm-guide");
  await guide.getByText(/2 of 3/).waitFor();
  await page.locator(".arm-pair").getByText("Peak stress unresolved").waitFor();
  const summary = page.locator(".mesh-review");
  assert.match(await summary.innerText(), /Within 2%/);
  assert.equal(await summary.getByText("Above 5%", { exact: true }).count(), 2);
  assert.equal(
    await summary.evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await snap("bending");
  await click("Review vibration");
  await guide.getByText(/3 of 3/).waitFor();
  await snap("modes");
  await click("Return to stress");
  await guide.getByText(/2 of 3/).waitFor();
  await click("Discard");
  await click("Start screen");
  await page.keyboard.press("Escape");
  await start.waitFor({ state: "detached" });
  assert.equal(await page.locator(".tabs>div").count(), 3);
  await page.keyboard.press(
    (process.platform === "darwin" ? "Meta" : "Control") + "+k",
  );
  const find = page.getByRole("combobox", { name: "Find a command" });
  await find.fill("xyzzyy");
  await page.getByText(/No matching command/).waitFor();
  await find.fill("stress");
  assert.match(
    await page.locator("#command-list [aria-selected=true]").innerText(),
    /Engineering analysis/,
  );
  await page.keyboard.press("ArrowDown");
  assert.equal(
    await page.locator("#command-list [aria-selected=true]").count(),
    1,
  );
  await find.fill("3d print");
  await page.getByRole("option", { name: /Export STL/ }).waitFor();
  await find.fill("home");
  await page.keyboard.press("Enter");
  await start.waitFor();
  await page.keyboard.press("Escape");
  await start.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS start screen, isolated import, starter solid, optional assistant, guided arm setup, stress and vibration, themes and open tabs",
  );
} finally {
  await app.close();
}
