import assert from "node:assert/strict";
export async function inspection({
  page,
  dir,
  button,
  field,
  change,
  wait,
  status,
}) {
  const panel = page.locator(".measure-panel");
  const has = async (text) =>
    panel.getByText(text, { exact: true }).first().waitFor();
  await button("New project");
  await button("Box");
  await status("Created Box");
  await wait();
  await button("Measure");
  await has("15,000 mm³");
  await change("Density", "7850");
  await status("Updated Box");
  await has("0.11775 kg");
  await page.getByText("Centroidal inertia", { exact: false }).first().click();
  await panel.getByText(/^10\.05781[23]$/).waitFor();
  await field("View").selectOption("Front");
  await field("Pick mode").selectOption("Vertex");
  await wait();
  const rect = await page.locator(".surface").boundingBox();
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2,
    unit = Math.min(rect.height, rect.width) / (Math.hypot(30, 25, 20) * 1.18);
  await page.mouse.click(x - 15 * unit, y - 10 * unit);
  await button("Set reference");
  await page.mouse.click(x + 15 * unit, y - 10 * unit);
  await has("Point distance");
  await has("30 mm");
  await page.screenshot({ path: dir + "/distance.png" });
  await button("Clear reference");
  await field("Pick mode").selectOption("Edge");
  await page.mouse.click(x, y - 10 * unit);
  await has("Edge length");
  await has("30 mm");
  await field("Pick mode").selectOption("Face");
  await page.mouse.click(x, y);
  await has("600 mm²");
  await button("Set reference");
  await field("View").selectOption("Top");
  await wait();
  await page.mouse.click(x, y);
  await has("750 mm²");
  await has("90°");
  await button("Clear reference");
  await field("Pick mode").selectOption("Object");
  await field("View").selectOption("Isometric");
  await button("Section");
  await field("Section offset").fill("6");
  await has("4,500 mm³");
  await button("Reverse section");
  await has("10,500 mm³");
  await button("Section X");
  await has("500 mm²");
  await button("Part");
  await button("Box");
  await status("Created Box 2");
  await wait();
  await page
    .locator(".pick")
    .filter({ hasText: "Box 1" })
    .first()
    .click({ modifiers: ["Shift"] });
  await has("Clear");
  await has("8 mm");
  await page.locator(".pick").filter({ hasText: "Box 2" }).click();
  await change("X", "20");
  await status("Updated Box 2");
  await wait();
  await button("Compare");
  await field("Compare with").selectOption({ label: "Box 1" });
  await has("Interference");
  await has("5,000 mm³");
  await page.screenshot({ path: dir + "/overlap.png" });
  await button("File");
  await page
    .locator(".menu")
    .getByRole("button", { name: "Parametric plate array", exact: true })
    .click();
  await status("Opened Parametric plate array");
  await wait();
  await page.locator(".pick").filter({ hasText: "Plate array" }).click();
  await button("Measure");
  await has("117,569.276 mm³");
  await button("Section");
  await has("14,696.159 mm²");
  await wait();
  await page.screenshot({ path: dir + "/section.png" });
  await button("Part");
  await has("Valid solid geometry");
  await wait();
  console.log(
    "PASS vertex distance, edge length, face area, surface angle, inertia, clearance, interference and multi-region cutaway",
  );
}
