import { test } from "node:test";
import assert from "node:assert/strict";
import { startKernel } from "../src/kernel.ts";
import { solid, project, read, snapshot } from "../src/model.ts";
import {
  newSheet,
  job,
  verifySheets,
  viewStamp,
} from "../src/drawing/sheets.ts";
import { layout, perPage } from "../src/drawing/layout.ts";
import { generateDrawing } from "../src/drawing/generate.ts";
import { measure, crop, model, paper, snap } from "../src/drawing/geometry.ts";
import { svg, dxf } from "../src/drawing/ink.ts";
import { partsCSV, partsList } from "../src/drawing/list.ts";
await startKernel();
const deck = solid("Frame plate", "Deck");
deck.position = [15, 20, 5];
const s = newSheet("Kestrel & <Deck>");
const data = generateDrawing([deck], job(s));
const top = data.views.Top;
const note = {
  kind: "Note",
  id: crypto.randomUUID(),
  stamp: viewStamp(top),
  text: "<hole> & bore",
  tolerance: "",
  points: [
    [15, 20],
    [25, 30],
  ],
  view: "Top",
};
test("Drawing version migration and validated annotation persistence", () => {
  const p = project("Sample", [deck]);
  p.version = 8;
  assert.equal(read(snapshot(p)).version, 12);
  p.version = 9;
  p.document.sheets = [{ ...s, marks: [note] }];
  assert.deepEqual(read(snapshot(p)).document.sheets, p.document.sheets);
  assert.throws(() => verifySheets([s, s]), /duplicate/);
  for (const q of [
    { paper: "prototype" },
    { template: "Script" },
    { scale: -1 },
    { marks: [{ ...note, points: [[1, 2]] }] },
    { precision: 5 },
    { notes: "bad\ntext" },
  ])
    assert.throws(() => verifySheets([{ ...s, ...q }]));
});
test("Four projections share a scale, extents and real circular snaps", () => {
  const doc = layout(s, data);
  assert.equal(doc.frames.length, 4);
  const f = doc.frames[0];
  assert.equal(f.name, "Top");
  assert.equal(f.center[0], doc.frames[2].center[0]);
  assert.ok(doc.ink.some((i) => i.pen === "Hidden"));
  assert.ok(
    !layout({ ...s, hidden: false }, data).ink.some((i) => i.pen === "Hidden"),
  );
  assert.deepEqual(model(f, paper(f, [15, 20])), [15, 20]);
  const circle = top.circles[0],
    rim = top.visible[circle.index][0];
  const q = snap(f, paper(f, rim), 0.01, true);
  assert.ok(q.center);
  assert.ok(
    Math.abs(measure("Diameter", [q.center, q.point]) - 2 * circle.radius) <
      1e-6,
  );
  assert.ok(
    doc.ink.some(
      (i) => i.pen === "Dimension" && i.value === data.size[0].toFixed(2),
    ),
  );
  assert.equal(
    measure("Angle", [
      [3, 0],
      [0, 0],
      [0, 5],
    ]),
    90,
  );
  assert.throws(() =>
    measure("Vertical", [
      [0, 0],
      [1, 0],
    ]),
  );
  assert.throws(() => layout({ ...s, scale: 100 }, data), /Scale/);
});
test("Paper exports preserve dimensions, escape markup and reject stale picks", () => {
  const doc = layout({ ...s, marks: [note] }, data);
  assert.deepEqual(doc.issues, []);
  const xml = svg(doc),
    cad = dxf(doc);
  const tables = Array.from(
    cad.matchAll(
      /0\r\nTABLE\r\n2\r\n(\w+)\r\n5\r\n([0-9A-F]+)\r\n330\r\n0\r\n100\r\nAcDbSymbolTable\r\n/g,
    ),
  );
  assert.deepEqual(
    tables.map((m) => m[1]),
    ["LTYPE", "LAYER"],
  );
  assert.notEqual(tables[0][2], tables[1][2]);
  assert.ok(
    xml.includes('width="420mm"') &&
      xml.includes("&lt;hole&gt; &amp; bore") &&
      !xml.includes("<hole>"),
  );
  assert.ok(
    cad.includes("LWPOLYLINE") &&
      cad.includes("AcDbText") &&
      cad.endsWith("EOF\r\n"),
  );
  assert.ok(
    layout({ ...s, marks: [{ ...note, stamp: "stale" }] }, data).issues.length,
  );
  assert.ok(
    layout(
      {
        ...s,
        marks: [
          {
            ...note,
            points: [
              [0, 0],
              [999, 999],
            ],
          },
        ],
      },
      data,
    ).issues.length,
  );
});
test("Cutting plane hatch stays in projected boundaries and crop clips crossing lines", () => {
  const block = solid("Box");
  block.dims = { Width: 40, Depth: 20, Height: 8 };
  const a = { ...s, template: "Section" };
  const cut = generateDrawing([block], job(a)),
    doc = layout(a, cut);
  assert.ok(Math.abs(cut.area - 800) < 1e-5);
  assert.ok(doc.ink.some((i) => i.pen === "Hatch"));
  for (const i of doc.ink.filter((i) => i.pen === "Hatch"))
    for (const p of i.points) {
      const [x, y] = model(doc.frames[0], p);
      assert.ok(Math.abs(x) <= 20.00001 && Math.abs(y) <= 10.00001);
    }
  const detail = crop(
    {
      min: [-10, -10],
      max: [10, 10],
      visible: [
        [
          [-10, 0],
          [10, 0],
        ],
      ],
      hidden: [],
    },
    0,
    0,
    6,
    6,
  );
  assert.deepEqual(detail.visible, [
    [
      [-3, 0],
      [3, 0],
    ],
  ]);
  for (const template of ["Auxiliary", "Exploded", "Detail"]) {
    const set = { ...s, template };
    const result = generateDrawing([block], job(set));
    assert.ok(layout(set, result).ink.length > 10);
  }
});
test("Parts list groups linked parts, flags missing mass and paginates", () => {
  const b = solid("Instance");
  b.dependencies = [deck.id];
  const rows = partsList([deck, b], new Map());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].qty, 2);
  const csv = partsCSV([{ ...rows[0], name: '=X,"example"', mass: 5.25 }]);
  assert.ok(csv.includes(`"'=X,""example"""`));
  assert.ok(csv.endsWith("2,,2.62500,5.25000\r\n"));
  const parts = { ...s, template: "Parts list", paper: "A4" };
  assert.ok(svg(layout(parts, data, rows)).includes("MASS INCOMPLETE"));
  const table = Array.from({ length: perPage(parts) + 1 }, (_, i) => ({
    ...rows[0],
    name: "Part" + i,
  }));
  assert.ok(
    svg(layout({ ...parts, page: 1 }, data, table)).includes(
      "LIST PAGE   2 / 2",
    ),
  );
});
