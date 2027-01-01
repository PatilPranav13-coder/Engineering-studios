import test from "node:test";
import assert from "node:assert/strict";
import { startKernel, display, body, check, sizes } from "../src/kernel.ts";
import { quadcopter } from "../src/quad.ts";
import { read, snapshot, solid, project, commit, tab } from "../src/model.ts";
import { summary, rotorSpacing } from "../src/assembly.ts";
import { collisions } from "../src/scan.ts";
import { physical } from "../src/inspect.ts";
import { propagate } from "../src/parameters.ts";
import { buildPart } from "../src/modelling.ts";
import { meshKey } from "../src/operations.ts";
await startKernel();
const near = (n, target) =>
  assert.ok(Math.abs(n - target) < 1e-5, n + " vs " + target);
test("X4 template persists 47 grouped components, handed rotors and wheelbase-driven locations", async () => {
  const p = quadcopter(),
    d = read(snapshot(p)).document;
  assert.equal(d.items.length, 47);
  assert.equal(d.bindings.length, 80);
  assert.equal(new Set(d.items.map((i) => i.component)).size, 8);
  const { list, pairs } = rotorSpacing(d.items);
  assert.deepEqual(
    list.map((r) => r.twist),
    [22, -22, 22, -22],
  );
  near(pairs[0].gap, 250 / Math.SQRT2 - 140);
  d.parameters[0].formula = "280 mm";
  d.parameters[5].formula = "6 mm";
  d.items = await propagate(d.items, d);
  const next = rotorSpacing(d.items);
  near(next.pairs[0].gap, 280 / Math.SQRT2 - 140);
  for (const r of next.list) {
    const [x, y, z] = r.part.position;
    near(Math.hypot(x, y), 140);
    near(z, 31);
    const m = d.items.find(
      (i) => i.component === r.part.component && i.name.endsWith("motor"),
    );
    near(m.position[0], x);
    near(m.position[1], y);
    near(m.position[2], 9);
  }
  assert.deepEqual(read(snapshot({ ...p, document: d })).document, d);
});
test("Linked copies use the source shape, ignore its own placement, preserve independent transforms and track edits", () => {
  const part = solid("Box"),
    instance = solid("Instance");
  part.position = [17, 23, 0];
  part.rotation = [0, 90, 45];
  instance.dependencies = [part.id];
  instance.position = [-41, 82, 5];
  instance.rotation = [0, 0, 90];
  const items = [part, instance];
  for (const width of [30, 65]) {
    part.dims.Width = width;
    const placed = physical(buildPart(instance, items, true));
    near(placed.box.size[1], width);
    near(placed.center[0], -41);
    near(placed.center[1], 82);
    assert.equal(meshKey(part, items), meshKey(instance, items));
  }
  const p = project("Broken", [instance]);
  assert.throws(() => commit(tab(p), p));
});
test("Group mass and centre include density inheritance and rotated local centres", () => {
  const first = solid("Box"),
    other = solid("Instance");
  first.density = 1500;
  other.dependencies = [first.id];
  other.position = [50, 0, 0];
  other.rotation = [0, 90, 0];
  const items = [first, other];
  const meshes = new Map([
    [meshKey(first, items), display(body("Box", first.dims))],
  ]);
  const report = summary(items, meshes);
  near(report.mass, 45);
  near(report.center[0], 30);
  near(report.center[2], 5);
  first.density = undefined;
  assert.equal(summary(items, meshes).missing, 2);
  assert.equal(summary(items, meshes).center, undefined);
});
test("Three and four blade rotors join their hubs and maintain diameter limits", () => {
  for (const count of [3, 4]) {
    const rotor = body("Propeller", {
      ...sizes.Propeller,
      Blades: count,
      Twist: -15,
    });
    assert.ok(check(rotor) > 3000);
    assert.equal(rotor.solids.length, 1);
    const { vertices } = display(rotor);
    for (let i = 0; i < vertices.length; i += 3)
      assert.ok(Math.hypot(vertices[i], vertices[i + 1]) < 70.001);
  }
});
test("Interference scan detects volume clashes and swept paths between non-touching blades", () => {
  const a = solid("Box"),
    b = solid("Box"),
    c = solid("Box");
  b.position[0] = 25;
  c.position[0] = 55;
  const result = collisions([a, b, c]);
  assert.equal(result.length, 1);
  near(result[0].volume, 2500);
  const r = solid("Propeller"),
    s = solid("Instance");
  s.dependencies = [r.id];
  s.position[1] = 130;
  const hits = collisions([r, s]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].sweep, true);
  s.visible = false;
  assert.equal(collisions([r, s]).length, 0);
});
