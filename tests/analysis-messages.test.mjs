import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisMessage } from "../src/analysis/messages.ts";

test("Study errors keep the technical detail apart from the next action", () => {
  for (const [diagnostic, expected] of [
    ["Local analysis runtime is missing.", /setup:analysis/],
    ["No module named 'numpy'", /solver could not start/],
    ["Mesh requires 180,000 degrees of freedom.", /Increase Size/],
    ["Matrix is exactly singular", /fixed faces/],
    ["Geometry changed.", /Generate the mesh/],
    ["ENOSPC", /disk space/],
    ["TypeError: Cannot read properties of undefined", /Check your setup/],
    [
      "Probe outside the 4 mm mesh. Choose a point inside the solid.",
      /Choose a point/,
    ],
  ]) {
    const raw =
      "Error: Error invoking remote method 'study': Error: " + diagnostic;
    const msg = analysisMessage(raw);
    assert.match(msg.text, expected);
    assert.doesNotMatch(msg.text, /invoking remote method|Error:|Traceback/);
    assert.equal(msg.details, raw);
  }
});
test("Study status and cancellation remain concise", () => {
  for (const text of [
    "Analysis cancelled.",
    "Saved report.txt",
    "Pick a point directly on the mesh.",
  ])
    assert.deepEqual(analysisMessage(text), { text });
});
