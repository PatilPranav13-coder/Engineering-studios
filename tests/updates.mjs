import { _electron } from "playwright-core";
import { mkdir, mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import manifest from "../package.json" with { type: "json" };

await mkdir(".artifacts", { recursive: true });
const profile = await mkdtemp(resolve(".artifacts/updates-"));
const executablePath = process.env.STUDIO_EXE;
const desktop = await _electron.launch({
  executablePath,
  args: [
    "--user-data-dir=" + profile,
    ...(executablePath ? [] : ["."]),
    "--software",
  ],
  timeout: 60000,
});
try {
  const page = await desktop.firstWindow();
  await page.locator("header").waitFor();
  if (await page.locator(".start-screen[open]").count())
    await page
      .getByRole("button", { name: "Continue to workspace", exact: true })
      .click();
  if (executablePath) {
    const installation = await desktop.evaluate(({ app }) => ({
      version: app.getVersion(),
      packaged: app.isPackaged,
    }));
    assert.deepEqual(installation, {
      version: manifest.version,
      packaged: true,
    });
    console.log("PASS packaged app version", installation.version);
  }
  await desktop.evaluate(({ app, dialog }) => {
    dialog.showMessageBox = async (_, options) => {
      app.testUpdateDialog = options;
      return { response: 0 };
    };
  });
  for (const name of ["Help", "Software updates"])
    await page.getByRole("button", { name, exact: true }).first().click();
  await page.locator("footer").filter({ hasText: "Ready" }).waitFor();
  const info = await desktop.evaluate(({ app }) => app.testUpdateDialog);
  assert.deepEqual(info.buttons, ["Close", "Release page"]);
  assert.match(info.detail, /requires? a signed release/);
  assert.equal(
    info.message,
    "Engineering Studio " +
      (await desktop.evaluate(({ app }) => app.getVersion())),
  );
  console.log(
    "PASS unsigned build explains update limits without checking or downloading",
  );
} finally {
  await desktop.close();
}
