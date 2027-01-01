import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { makeCompound, makeBox, makeCylinder } from "replicad";
import { startKernel, check, display } from "../src/kernel.ts";
import { solid, snapshot, read, project } from "../src/model.ts";
import { importGeometry, exportMesh } from "../src/exchange.ts";
import { buildPart } from "../src/modelling.ts";
import { bounds, physical } from "../src/inspect.ts";
import { meshKey } from "../src/operations.ts";
await startKernel();
const near = (a, b, epsilon = 1e-5) =>
  assert.ok(Math.abs(a - b) < epsilon, a + " vs " + b);
const mesh = (name, text) =>
  importGeometry({ name, bytes: new TextEncoder().encode(text) });
test("STEP import preserves precise holes, dimensions, measurements and file-independent model data", async () => {
  const bytes = await readFile("examples/Machined flange plate.step");
  const bodies = await importGeometry({ name: "Mount.STP", bytes });
  const restored = read(snapshot(project("Flange", bodies))).document.items;
  const shape = buildPart(restored[0], restored, true);
  assert.equal(bodies[0].name, "Mount");
  assert.equal(bodies[0].imported.format, "STEP");
  near(check(shape), 58784.63778490036);
  assert.equal(physical(shape).faces, 15);
  assert.ok(display(shape).triangles.length > 40);
  const pad = solid("Linear pattern");
  pad.dims.StepX = 140;
  pad.dependencies = [restored[0].id];
  near(check(buildPart(pad, restored)), 3 * 58784.63778490036);
});
test("Multi-body STEP import, solid subtraction and source-specific cache keys", async () => {
  const c = makeCylinder(4, 24, [0, 0, -2]),
    b = makeBox([-15, -15, 0], [15, 15, 20]);
  const blob = makeCompound([b, c]).blobSTEP();
  const parts = await importGeometry({
    name: "Together.step",
    bytes: new Uint8Array(await blob.arrayBuffer()),
  });
  assert.equal(parts.length, 2);
  assert.notEqual(meshKey(parts[0], parts), meshKey(parts[1], parts));
  const cut = solid("Subtract");
  cut.dependencies = parts.map((v) => v.id);
  near(check(buildPart(cut, parts)), 18000 - 320 * Math.PI);
});
for (const ext of ["stl", "obj"])
  test(
    ext + " world-space mesh export, sewing, facets, multi-solid round trip",
    async () => {
      const box = solid("Box"),
        c = solid("Cylinder");
      box.position = [60, 0, 0];
      box.rotation = [0, 0, 90];
      const bytes = await exportMesh([box, c], [box, c], ext);
      const list = await importGeometry({ name: "pair." + ext, bytes });
      assert.equal(list.length, 2);
      const solids = list.map((p) => buildPart(p, list));
      const part = solids.find((s) => physical(s).faces === 6);
      near(check(part), 15000);
      near(bounds(part).min[0], 47.5);
      const cylinder = solids.find((s) => s !== part);
      const expected = Math.PI * 12 ** 2 * 28;
      near(check(cylinder), expected, expected * 0.002);
      assert.ok(check(cylinder) < expected);
    },
  );
test("ASCII STL and OBJ quadrilaterals with relative vertex indices", async () => {
  const shape = makeBox([0, 0, 0], [3, 4, 5]);
  const blob = shape.blobSTL({ binary: false });
  const [s] = await importGeometry({
    name: "a.STL",
    bytes: new Uint8Array(await blob.arrayBuffer()),
  });
  near(check(buildPart(s, [s])), 60);
  const obj = [
    "v 0 0 0",
    "v 3 0 0",
    "v 3 4 0",
    "v 0 4 0",
    "v 0 0 5",
    "v 3 0 5",
    "v 3 4 5",
    "v 0 4 5",
    "f 1 4 3 2",
    "f -4 -3 -2 -1",
    "f 1 2 6 5",
    "f 2 3 7 6",
    "f 3 4 8 7",
    "f 4 1 5 8",
  ];
  const [q] = await mesh("block.OBJ", obj.join("\n"));
  near(check(buildPart(q, [q])), 60);
  await assert.rejects(mesh("open.obj", obj.slice(0, -1).join("\n")), /Open/);
});
test("Reject broken files, unsupported formats, nested shells, empty exports and malformed native imports", async () => {
  await assert.rejects(mesh("empty.stl", "solid A\nendsolid A"));
  await assert.rejects(mesh("test.step", "ISO-10303-21;"), /Incomplete/);
  await assert.rejects(mesh("test.iges", "test"), /Choose/);
  await assert.rejects(mesh("test.obj", "v 1 2 3\nf 1 2 3"), /vertex/);
  const outer = solid("Box"),
    inner = solid("Box");
  inner.dims = { Width: 5, Depth: 5, Height: 5 };
  inner.position[2] = 5;
  await assert.rejects(
    importGeometry({
      name: "nested.stl",
      bytes: await exportMesh([outer, inner], [outer, inner], "stl"),
    }),
    /Nested/,
  );
  await assert.rejects(exportMesh([], [], "obj"));
  assert.throws(
    () => read(snapshot(project("invalid", [solid("Imported")]))),
    /imported/,
  );
});
