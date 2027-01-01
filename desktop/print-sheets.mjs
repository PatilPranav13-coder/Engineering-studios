// Print only the vector sheets produced by desktop/sheets.mjs to a single A3 review PDF.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.route("**/*", (r) => r.abort());
  const files = ["Kestrel X4", "Spur reducer"];
  const drawings = await Promise.all(
    files.map((f) => readFile("examples/" + f + " assembly.svg", "utf8")),
  );
  await page.setContent(
    '<!doctype html><meta charset="utf-8"><title>Engineering Studio - assembly review</title><style>@page{size:420mm 297mm;margin:0}body{margin:0}svg{display:block;break-after:page}svg:last-child{break-after:auto}</style>' +
      drawings.join(""),
  );
  await page.pdf({
    path: "examples/Assembly review.pdf",
    preferCSSPageSize: true,
    printBackground: true,
  });
} finally {
  await browser.close();
}
