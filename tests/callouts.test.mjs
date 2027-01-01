import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "../src/drawing/layout.ts";
import { newSheet, viewStamp } from "../src/drawing/sheets.ts";
import { svg } from "../src/drawing/ink.ts";
const view = {
  visible: [
    [
      [-20, -30],
      [20, -30],
      [20, 30],
      [-20, 30],
      [-20, -30],
    ],
  ],
  hidden: [],
  min: [-20, -30],
  max: [20, 30],
};
const data = { views: { Top: view }, count: 1, size: [40, 60, 10] };
const mark = (kind, points, text = "") => ({
  kind,
  points,
  text,
  id: crypto.randomUUID(),
  stamp: viewStamp(view),
  view: "Top",
  tolerance: "",
});
const sheet = {
  ...newSheet("Callout test"),
  template: "Top",
  scale: 1,
  overall: false,
};
test("Projection annotations use model units at different sheet scales", () => {
  const marks = [
    {
      ...mark("Linear", [
        [0, 0],
        [6, 8],
        [20, 30],
      ]),
      tolerance: "±0.1",
    },
    mark("Angle", [
      [0, 10],
      [0, 0],
      [10, 10],
      [17, 20],
    ]),
    mark("Radius", [
      [0, 0],
      [3, 4],
      [21, 0],
    ]),
    mark("Centre line", [
      [-16, 0],
      [16, 0],
    ]),
    mark(
      "GD&T",
      [
        [0, 0],
        [12, 8],
      ],
      "Position|Ø0.20|A|B",
    ),
    mark(
      "GD&T",
      [
        [0, 0],
        [12, 12],
      ],
      "Flatness|0.01",
    ),
    mark(
      "GD&T",
      [
        [0, 0],
        [12, 16],
      ],
      "Perpendicular|0.05|A",
    ),
    mark(
      "Finish",
      [
        [1, 2],
        [12, -10],
      ],
      "Ra 1.6",
    ),
  ];
  for (const scale of [0.5, 1, 2]) {
    const doc = layout({ ...sheet, marks, scale }, data);
    assert.deepEqual(doc.issues, []);
    const text = svg(doc);
    for (const v of ["10.00 ±0.1", "45.00°", "R5.00", "Ø0.20", "Ra 1.6"])
      assert.ok(text.includes(v));
    for (const m of marks) assert.ok(doc.ink.some((i) => i.mark === m.id));
  }
});
test("Callout text extending outside the view requires review", () => {
  const marks = [
    mark(
      "Note",
      [
        [0, 0],
        [199, 0],
      ],
      "Text beyond the frame",
    ),
  ];
  assert.match(layout({ ...sheet, marks }, data).issues[0], /extends past/);
});
