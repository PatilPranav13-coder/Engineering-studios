import { _electron } from "playwright-core";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { read } from "../src/model.ts";

await mkdir(".artifacts", { recursive: true });
const dir = await mkdtemp(resolve(".artifacts/recovery-"));
const profile = resolve(dir, "profile");
const original = resolve(dir, "original.estudio"),
  copy = resolve(dir, "recovered.estudio");
const executablePath = process.env.STUDIO_EXE;
let app, page;
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first().click();
const shortcut = (key) =>
  page.keyboard.press(
    (process.platform === "darwin" ? "Meta" : "Control") + "+" + key,
  );
const status = (text) =>
  page.locator(".console").filter({ hasText: text }).waitFor();
const ready = () =>
  page.locator("footer").filter({ hasText: "Recovery ready" }).waitFor();
const idle = () =>
  page
    .locator("footer")
    .filter({
      hasText: "Ready",
      hasNotText: /Updating recovery|Recovery failed/,
    })
    .waitFor();
async function start(target) {
  app = await _electron.launch({
    executablePath,
    args: [
      "--user-data-dir=" + profile,
      ...(executablePath ? [] : ["."]),
      "--software",
    ],
    timeout: 40000,
  });
  page = await app.firstWindow();
  await page.locator("header").waitFor();
  if (await page.locator(".start-screen[open]").count())
    await page
      .getByRole("button", { name: "Continue to workspace", exact: true })
      .click();
  page.setDefaultTimeout(45000);
  page.on("pageerror", (err) => console.error(err));
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
    dialog.showMessageBoxSync = () => 1;
  }, target);
  assert.equal(
    await app.evaluate(({ app }) => app.getPath("userData")),
    profile,
  );
  await idle();
}
async function addBox() {
  await button("New project");
  await button("Box");
  await status("Created Box");
  await ready();
}
async function width(value) {
  const input = page.getByLabel("Width", { exact: true }).first();
  await input.fill(String(value));
  await input.press("Enter");
  await status("Updated Box");
  await ready();
  assert.equal(Number(await input.inputValue()), value);
}
try {
  await start(original);
  await addBox();
  await shortcut("s");
  await status("Saved original");
  await idle();
  const prior = await readFile(original, "utf8");
  await width(81);
  await shortcut("z");
  await page.locator(".tabs .active").filter({ hasNotText: "•" }).waitFor();
  await idle();
  assert.deepEqual(await page.evaluate(() => window.desktop.recoveries()), []);
  const folder = resolve(profile, "Recovery");
  assert.deepEqual(
    (await readdir(folder)).filter((f) => f.endsWith(".estudio")),
    [],
  );
  await width(91);
  await idle();
  await width(92);
  await idle();
  await addBox();
  await page
    .locator(".tabs .active")
    .filter({ hasText: "Untitled 2" })
    .waitFor();
  await idle();
  await ready();
  const instance = await app.evaluate(({ app }) => ({
    pid: process.pid,
    profile: app.getPath("userData"),
  }));
  assert.equal(instance.profile, profile);
  console.log("interrupting", instance.pid);
  const closed = app.waitForEvent("close", { timeout: 20000 });
  // Interrupt this isolated test instance without beforeunload or a quit dialog.
  process.kill(instance.pid, "SIGKILL");
  await closed;
  app = null;
  const files = (await readdir(folder)).filter((f) => f.endsWith(".estudio"));
  assert.equal(files.length, 3);
  for (const file of files) {
    const path = resolve(folder, file);
    if (
      JSON.parse(await readFile(path, "utf8")).name === "Untitled 1" &&
      file ===
        files
          .filter((f) => f.startsWith(file.slice(0, 36)))
          .sort()
          .at(-1)
    )
      await writeFile(path, "truncated");
  }
  await start(copy);
  await button("Recover projects (2)");
  const row = page.locator(".recoveryRow").filter({ hasText: "Untitled 1" });
  await row.getByText(/Earlier copy available/).waitFor();
  await page.screenshot({ path: resolve(".artifacts/recovery.png") });
  await row.getByRole("button", { name: "Open copy" }).click();
  await page
    .locator(".tabs .active")
    .filter({ hasText: "Untitled 1 •" })
    .waitFor();
  await ready();
  assert.equal(
    Number(
      await page.getByLabel("Width", { exact: true }).first().inputValue(),
    ),
    91,
  );
  await shortcut("s");
  await status("Saved recovered");
  await idle();
  assert.equal(await readFile(original, "utf8"), prior);
  assert.equal(read(await readFile(copy, "utf8")).name, "Untitled 1");
  await button("Recover projects (1)");
  await button("Discard");
  await button("Cancel");
  await button("Discard");
  await button("Delete copies");
  await page.locator(".recoveryDialog").waitFor({ state: "detached" });
  await addBox();
  await app.close();
  app = null;
  await start(copy);
  await button("File");
  await button("Recover projects");
  await page.getByText("No interrupted projects found.").waitFor();
  assert.deepEqual(
    (await readdir(folder)).filter((f) => f.endsWith(".estudio")),
    [],
  );
  console.log(
    "Recovery passed: interrupted process, two tabs, fallback, undo, Save As, discard and restart.",
  );
} catch (err) {
  console.error(err);
  console.error(
    await page
      ?.locator("body")
      .innerText({ timeout: 2000 })
      .catch(() => "Window closed"),
  );
  throw err;
} finally {
  await app?.close();
}
