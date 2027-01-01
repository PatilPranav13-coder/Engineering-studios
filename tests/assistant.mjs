import { copyFile, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { read } from "../src/model.ts";
export async function assistantTest({
  app,
  page,
  dir,
  button,
  field,
  shortcut,
  wait,
  software,
}) {
  page.setDefaultTimeout(220000);
  const path =
    dir + "/ai-" + (software ? "cpu" : "gpu") + "-" + Date.now() + ".estudio";
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
  }, path);
  const dialog = page.locator("dialog.assistant");
  async function preview(prompt) {
    console.log("Preview", prompt);
    await field("Design instructions").fill(prompt);
    await button("Build preview");
    await dialog
      .locator(".ai-result h3")
      .filter({ hasText: "Design review" })
      .or(dialog.locator('[role="alert"]'))
      .waitFor();
    const alert = dialog.locator('[role="alert"]');
    if (await alert.count()) throw Error(await alert.innerText());
    await page.waitForTimeout(600);
  }
  async function save() {
    await shortcut("s");
    await wait();
    return read(await readFile(path, "utf8")).document;
  }
  await button("Design assistant");
  await preview(
    "Design a quadcopter with a 280 mm wheelbase, 5 inch props and 3 blades; create a drawing",
  );
  assert.match(await dialog.innerText(), /70.99 mm/);
  await button("Sweeps");
  await page.waitForTimeout(700);
  await page.screenshot({
    path: dir + (software ? "/assistant-software.png" : "/assistant.png"),
  });
  await button("Open as new project");
  await wait();
  const d = await save();
  assert.equal(d.items.length, 47);
  assert.equal(d.sheets.length, 1);
  const param = (doc, name) =>
    doc.parameters.find((p) => p.name === name).formula;
  assert.equal(param(d, "Wheelbase"), "280 mm");
  assert.equal(param(d, "Prop_Diameter"), "127 mm");
  assert.equal(param(d, "Blade_Count"), "3");
  await shortcut("Shift+j");
  await button("Edit project");
  await preview(
    "Set wheelbase to 250 mm; set propeller diameter to 185 mm; check 150 g payload with 5 N thrust per motor",
  );
  assert.match(await dialog.innerText(), /Sweeps overlap/);
  assert.ok(await dialog.locator(".ai-warnings").count());
  assert.match(await dialog.innerText(), /150 g extra payload/);
  assert.match(await dialog.innerText(), /nominal thrust/);
  await button("Refine preview");
  await preview(
    "Optimize rotor clearance to 15 mm; prepare a motor arm study with 12 N",
  );
  assert.match(await dialog.innerText(), /15\.01 mm/);
  await button("Apply changes");
  await wait();
  const edited = await save();
  assert.equal(param(edited, "Wheelbase"), "282.85 mm");
  assert.equal(edited.studies.at(-1).loaded.length, 4);
  assert.deepEqual(edited.studies.at(-1).force, [0, 0, 12]);
  await copyFile(
    path,
    dir +
      (software ? "/assistant-study-cpu.estudio" : "/assistant-study.estudio"),
  );
  await shortcut("z");
  await wait();
  assert.equal(param(await save(), "Wheelbase"), "280 mm");
  await button("Design assistant");
  await field("Design instructions").fill("Design a quadcopter");
  await button("Build preview");
  await button("Stop");
  await button("Cancel");
  console.log(
    "PASS assistant offline inference, drone generation, overlap, refinement, arm mesh, drawing, save, undo, stop",
  );
}
