import { _electron } from "playwright-core";
import { resolve } from "node:path";
import { mkdir, mkdtemp } from "node:fs/promises";
import assert from "node:assert/strict";

await mkdir(".artifacts", { recursive: true });
const profile = await mkdtemp(resolve(".artifacts/renderer-"));
const executablePath = process.env.STUDIO_EXE;
const app = await _electron.launch({
  executablePath,
  args: ["--user-data-dir=" + profile, ...(executablePath ? [] : ["."])],
  timeout: 90000,
});
try {
  const page = await app.firstWindow();
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1;
  });
  page.setDefaultTimeout(60000);
  await page
    .locator(".start-screen")
    .getByRole("button", { name: "New design" })
    .click();
  await page.getByRole("button", { name: "Add a box" }).click();
  await page.locator(".console").filter({ hasText: "Created Box" }).waitFor();
  const input = page.getByLabel("Width", { exact: true });
  await input.fill("73");
  await input.press("Enter");
  await page.locator(".console").filter({ hasText: "Updated Box" }).waitFor();
  await page.locator("footer").filter({ hasText: "Recovery ready" }).waitFor();
  assert.equal(
    await app.evaluate(({ app }) => app.getPath("userData")),
    profile,
  );
  console.log("Checkpoint ready in dedicated test profile");
  const url = await app.evaluate(async ({ BrowserWindow, app }, profile) => {
    const windows = BrowserWindow.getAllWindows();
    if (app.getPath("userData") !== profile || windows.length !== 1)
      throw Error("Not an isolated test window");
    const contents = windows[0].webContents;
    if (!contents.getURL().startsWith("studio://local/index.html"))
      throw Error("Not the test workspace");
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(
        () => reject(Error("No workspace reload")),
        60000,
      );
      contents.once("did-finish-load", () => {
        clearTimeout(deadline);
        resolve(contents.getURL());
      });
      contents.forcefullyCrashRenderer();
    });
  }, profile);
  assert.match(url, /restarted/);
  console.log("Workspace reopened", url);
  // The original Playwright Page remains marked as crashed. Exercise the
  // replacement document in the same isolated window through Electron.
  const snapshot = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    return win.webContents.executeJavaScript(`(async()=>{
      const wait=async selector=>{
        const start=performance.now();
        while(performance.now()-start<60000){
          const el=document.querySelector(selector);
          if(el && !el.disabled)return el;
          await new Promise(done=>setTimeout(done,100));
        }
        throw Error("Missing after restart: "+selector);
      };
      (await wait(".start-screen[open] .start-recover")).click();
      (await wait(".recoveryRow button.on")).click();
      await wait(".surface>svg path");
      const width=await wait('input[aria-label="Width"]');
      (await wait("footer .graphics-switch")).click();
      const status=await wait(".graphics-current");
      return {width:width.value, label:status.innerText, auto:document.querySelector('input[aria-label="Automatic"]').checked};
    })()`);
  });
  assert.equal(snapshot.width, "73");
  assert.match(snapshot.label, /workspace restarted after an interruption/);
  assert.match(snapshot.label, /Software/);
  assert.equal(snapshot.auto, true);
  console.log(
    "PASS isolated renderer crash, SVG restart, unsaved 73 mm edit recovered, automatic preference retained",
  );
} finally {
  await app.close();
}
