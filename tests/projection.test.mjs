import { test } from "node:test";
import assert from "node:assert/strict";
import { startKernel, body, place } from "../src/kernel.ts";
import { projectEdges } from "../src/projection.ts";
import { makeCylinder } from "replicad";
await startKernel();
test("Projected extents and axes in mm match placed solids", () => {
  const s = place(
    body("Box", { Width: 30, Depth: 16, Height: 7 }),
    [10, 20, 5],
    [0, 0, 0],
  );
  try {
    for (const [view, min, max] of [
      ["Top", [-5, 12], [25, 28]],
      ["Front", [-5, 5], [25, 12]],
      ["Right", [12, 5], [28, 12]],
    ]) {
      const p = projectEdges(s, view);
      for (let i = 0; i < 2; i++) {
        assert.ok(Math.abs(p.min[i] - min[i]) < 1e-6);
        assert.ok(Math.abs(p.max[i] - max[i]) < 1e-6);
      }
    }
    const iso = projectEdges(s, "Isometric");
    assert.equal(iso.hidden.length, 0);
    assert.equal(iso.visible.length, 9);
  } finally {
    s.delete();
  }
});
test("Hidden line removal makes vertical through-hole edges dashed in front view", () => {
  const s = body("Box", { Width: 30, Depth: 16, Height: 7 }).cut(
    makeCylinder(3, 10, [0, 0, -1]),
  );
  try {
    const front = projectEdges(s, "Front"),
      top = projectEdges(s, "Top");
    assert.ok(front.hidden.length >= 2);
    assert.ok(
      top.visible.some(
        (path) =>
          path.length >= 24 &&
          path.every(([x, y]) => Math.abs(Math.hypot(x, y) - 3) < 1e-6),
      ),
    );
    assert.throws(() => projectEdges(s, "Top", true, 0), /positive/);
  } finally {
    s.delete();
  }
});
