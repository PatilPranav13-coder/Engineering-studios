// Development drawing generator. Process the packaged examples using their saved geometry.
import { readFile, writeFile } from "node:fs/promises";
import { makeCompound } from "replicad";
import { read } from "../src/model.ts";
import { stages } from "../src/history.ts";
import { buildPart } from "../src/modelling.ts";
import { startKernel } from "../src/kernel.ts";
import { bounds } from "../src/inspect.ts";
import { projectEdges } from "../src/projection.ts";
import assert from "node:assert/strict";
await startKernel();
const fmt = (n) => Number(n.toFixed(3));
const text = (x, y, s, size = 3, anchor = "middle", fill = "#18364d") =>
  `<text x="${x}" y="${y}" fill="${fill}" text-anchor="${anchor}" font-size="${size}">${s}</text>`;
const line = (x, y, x2, y2) =>
  `<path d="M${x} ${y} L${x2} ${y2}" stroke="#637d8d" stroke-width=".2" fill="none"/>`;
function dimension(a, b, y, from, label) {
  return (
    line(a, from, a, y - 2) +
    line(b, from, b, y - 2) +
    line(a, y, b, y) +
    `<path d="M${a} ${y}l3 -.5v1z M${b} ${y}l-3 -.5v1z" fill="#176989"/>` +
    text((a + b) / 2, y - 1.8, label, 3.2, "middle", "#176989")
  );
}
function sheet(title, number, count, views, size) {
  const scale = [1, 2, 2.5, 4, 5, 10].find(
    (k) => Math.max(size[0], size[1]) / k < 162 && size[2] / k < 48,
  );
  assert.ok(scale);
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm" font-family="Arial, sans-serif"><rect width="420" height="297" fill="white"/><rect x="8" y="8" width="404" height="281" fill="none" stroke="#18364d" stroke-width=".5"/>`,
  ];
  for (const [name, cx, cy] of [
    ["Top", 109, 102],
    ["Front", 109, 219],
    ["Right", 311, 219],
    ["Isometric", 311, 102],
  ]) {
    const { visible, hidden, min, max } = views[name];
    const s =
      name === "Isometric"
        ? [1, 2, 2.5, 4, 5, 10].find(
            (k) => (max[0] - min[0]) / k <= 182 && (max[1] - min[1]) / k <= 160,
          )
        : scale;
    const x = (v) => fmt(cx + (v - (min[0] + max[0]) / 2) / s),
      y = (v) => fmt(cy - (v - (min[1] + max[1]) / 2) / s);
    const path = (list) =>
      list
        .map(
          (points) => "M" + points.map(([u, v]) => x(u) + " " + y(v)).join("L"),
        )
        .join("");
    lines.push(
      `<g id="${name}" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${path(hidden)}" stroke="#8294a5" stroke-width=".15" stroke-dasharray="1.8 1"/><path d="${path(visible)}" stroke="#14283a" stroke-width=".27"/></g>`,
    );
    lines.push(
      text(
        cx,
        name === "Isometric"
          ? Math.max(167, cy + (max[1] - min[1]) / (2 * s) + 7)
          : cy === 102
            ? 188
            : 250,
        name.toUpperCase() + (name === "Isometric" ? "  /  1∶" + s : ""),
        3.2,
        "middle",
        "#146d8e",
      ),
    );
    if (name === "Top")
      lines.push(
        dimension(
          x(min[0]),
          x(max[0]),
          y(max[1]) - 8,
          y(max[1]) - 1,
          fmt(size[0]),
        ),
      );
    if (name === "Right") {
      lines.push(
        dimension(
          x(min[0]),
          x(max[0]),
          y(max[1]) - 7,
          y(max[1]) - 1,
          fmt(size[1]),
        ),
      );
      const end = x(max[0]);
      lines.push(
        `<g transform="translate(${end} ${cy}) rotate(-90)">${dimension(-size[2] / (2 * s), size[2] / (2 * s), 9, 1, fmt(size[2]))}</g>`,
      );
    }
  }
  lines.push(
    line(8, 255, 412, 255),
    line(212, 255, 212, 289),
    line(345, 255, 345, 289),
    line(212, 276, 412, 276),
    text(
      15,
      264,
      "ENGINEERING STUDIO    /    ASSEMBLY REVIEW",
      3.8,
      "start",
      "#176989",
    ),
    text(
      15,
      273,
      "Third-angle projection   ·   Overall dimensions in mm   ·   " +
        count +
        " visible bodies",
      3.5,
      "start",
    ),
    text(
      15,
      282,
      "Concept geometry only. Verify interfaces and tolerances before manufacture.",
      3.2,
      "start",
    ),
    text(219, 263, "ASSEMBLY", 3, "start", "#176989"),
    text(219, 272, title, 6, "start"),
    text(
      219,
      284,
      "A3    /    SCALE  1∶" +
        scale +
        "    /    REV  A    /    SHEET  " +
        (number === "ES-X4-001" ? 1 : 2) +
        " OF 2",
      3.6,
      "start",
    ),
    text(352, 263, "DRAWING", 3, "start", "#176989"),
    text(352, 272, number, 5, "start"),
    text(352, 284, "PRELIMINARY", 3.7, "start", "#b2521b"),
    "</svg>",
  );
  return lines.join("\n");
}
for (const [file, no] of [
  ["Spur reducer", "ES-GR-001"],
  ["Kestrel X4", "ES-X4-001"],
]) {
  const p = read(await readFile("examples/" + file + ".estudio", "utf8"));
  const items = stages(p.document.items, p.document).active;
  const bodies = items.filter((i) => i.visible && i.type === "Body");
  const shape = makeCompound(bodies.map((b) => buildPart(b, items, true)));
  const size = bounds(shape).size,
    views = {};
  for (const [name, axes] of [
    ["Top", [0, 1]],
    ["Front", [0, 2]],
    ["Right", [1, 2]],
    ["Isometric", null],
  ]) {
    const view = projectEdges(shape, name);
    views[name] = view;
    console.log(
      file,
      name,
      view.visible.length,
      view.hidden.length,
      view.max.map((a, i) => fmt(a - view.min[i])),
    );
    if (axes)
      axes.forEach((axis, i) =>
        assert.ok(Math.abs(size[axis] - (view.max[i] - view.min[i])) < 0.06),
      );
  }
  const svg = sheet(file, no, bodies.length, views, size);
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
  await writeFile("examples/" + file + " assembly.svg", svg);
  shape.delete();
}
