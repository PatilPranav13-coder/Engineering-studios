import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { solve } from "../src/sketch/solve.ts";
import { verifyRules } from "../src/sketch/constraints.ts";
import {
  evaluate,
  amount,
  withSymbols,
  propagate,
  targets,
} from "../src/parameters.ts";
import { stages, historyChange } from "../src/history.ts";
import {
  project,
  read,
  snapshot,
  commit,
  tab,
  travel,
  curve,
  solid,
  sketch,
} from "../src/model.ts";
import { defaultsFor, sample, kinds } from "../src/math.ts";
import { buildPart } from "../src/modelling.ts";
import { buildWire } from "../src/wire.ts";
import { check, startKernel } from "../src/kernel.ts";
const legacyPlate = await readFile(
  "examples/Parametric plate array.estudio",
  "utf8",
);
const fixture = () => read(legacyPlate);
const data = JSON.stringify({ ...JSON.parse(legacyPlate), version: 12 });
test("Version 6 plate migrates to 12 without changes to the document", () => {
  assert.equal(JSON.parse(legacyPlate).version, 6);
  assert.equal(snapshot(fixture()), data);
  assert.equal(snapshot(read(data)), data);
});
const gcs = await make_gcs_wrapper();
after(() => gcs.destroy_gcs_module());
const run = (d, force = false) =>
  propagate(
    d.items,
    d,
    async (s) => solve(gcs, s),
    async (c) => {
      const { wire, report } = buildWire(c.formula);
      wire.delete();
      return report;
    },
    force,
  );
const parameter = (name, formula, unit = "mm") => ({ name, formula, unit });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + " ≠ " + b);
await startKernel();
test("Forward references, dimensions, decimal exponents and unit conversion", () => {
  const values = evaluate([
    parameter("Bore_dia", "Length/4"),
    parameter("Length", "10 cm + 1 in"),
    parameter("Sweep1", "3.141592653589793 rad", "°"),
    parameter("N", "2^3", ""),
  ]);
  near(values.get("bore_dia").value, 31.35);
  near(amount("BORE_DIA*2 - .01 m", "mm", values), 52.7);
  near(amount("Sweep1 - 10 deg", "°", values), 170);
  near(amount("sqrt(length^2) / 1e1", "mm", values), 12.54);
  near(amount("Length / Bore_dia + N", "", values), 12);
  near(amount("-2^2", "mm", values), -4);
});
test("Reject dimensional mistakes, cycles, invalid identifiers and nonfinite results", () => {
  const values = evaluate([
    parameter("Length", "20"),
    parameter("Count", "2", ""),
  ]);
  for (const f of [
    "Length+4",
    "Length+2 deg",
    "Length^2",
    "2/0",
    "sqrt(-1)",
    "oops",
    "globalThis.process.exit()",
    "Count",
    "abs(2 mm",
    "Length 3",
  ])
    assert.throws(() => amount(f, "mm", values));
  assert.throws(
    () =>
      evaluate([
        parameter("Length", "Length2"),
        parameter("length2", "Length"),
      ]),
    /Circular/,
  );
  assert.throws(
    () => evaluate([parameter("Width", "1"), parameter("width", "1")]),
    /Duplicate/,
  );
  for (const id of ["x", "pi", "sin", "4hole", "__proto__"])
    assert.throws(() => evaluate([parameter(id, "1")]));
});
test("Round trip a linked plate, solve its sketch, drill and pattern after changing parameters", async () => {
  const old = fixture(),
    d = structuredClone(old.document);
  d.parameters[0].formula = "14 cm";
  d.parameters[2].formula = "9 mm";
  d.parameters[5].formula = "3";
  d.items = await run(d);
  const [s, p, h, array] = d.items;
  verifyRules(s);
  near(s.entities[0].width, 140);
  near(s.entities[0].height, 80);
  near(h.dims.Diameter, 35);
  near(h.dims.Depth, 13);
  near(p.dims.Depth, 9);
  near(array.dims.StepX, 155);
  const expected =
    3 * 9 * (140 * 80 - (4 - Math.PI) * 36 - Math.PI * (100 + 17.5 ** 2));
  const result = buildPart(array, d.items, true);
  near(check(result), expected);
  result.delete();
  const next = commit(tab(old), { ...old, document: d });
  assert.deepEqual(read(snapshot(next.doc)), next.doc);
  assert.deepEqual(travel(next).doc, old);
  assert.deepEqual(travel(travel(next), true).doc.document, d);
  assert.equal(snapshot(old), data);
});
test("Invalid direct edits, dangling links and corrupt history fail before commit or reload", () => {
  for (const edit of [
    (d) => (d.items[1].dims.Depth = 6),
    (d) => d.bindings.push(d.bindings[0]),
    (d) => (d.bindings[0].field = "unknown"),
    (d) => (d.suppressed = ["nonexistent"]),
    (d) => (d.rollback = 5),
    (d) => d.parameters.pop(),
  ]) {
    const p = fixture();
    edit(p.document);
    assert.throws(() => read(snapshot(p)));
    assert.throws(() => commit(tab(fixture()), p));
  }
});
test("Paused branches preserve the source model and expose only the last active stage", () => {
  const doc = fixture(),
    d = doc.document,
    [s, p, h, array] = d.items;
  const other = solid("Box");
  d.items.push(other);
  const temp = historyChange(d, "Suppress", h.id);
  const stage = stages(d.items, temp);
  assert.deepEqual(
    stage.active.filter((i) => i.visible).map((i) => i.id),
    [p.id, other.id],
  );
  assert.match(stage.inactive.get(array.id), /Needs/);
  assert.equal(p.visible, false);
  const rolled = historyChange(temp, "Roll back here", s.id);
  assert.deepEqual(
    stages(d.items, rolled).active.map((i) => i.id),
    [s.id],
  );
  assert.throws(() => historyChange(rolled, "Move earlier", other.id));
  const saved = read(snapshot({ ...doc, document: rolled })).document;
  const resumed = historyChange(
    historyChange(saved, "Roll forward", ""),
    "Resume",
    h.id,
  );
  assert.deepEqual(resumed, d);
});
test("Reorder only independent branches and keep guides ahead of sketches", () => {
  const d = fixture().document;
  d.items.push(solid("Box"));
  const reordered = historyChange(d, "Move earlier", d.items[4].id);
  assert.equal(reordered.items[3].kind, "Box");
  assert.equal(d.items[3].kind, "Linear pattern");
  assert.throws(
    () => historyChange(d, "Move earlier", d.items[2].id),
    /source/,
  );
  const eq = curve(defaultsFor("Cartesian")),
    s = sketch();
  s.entities = d.items[0].entities;
  s.dependencies = [eq.id];
  const legacy = project("before", [s, eq]);
  legacy.version = 5;
  const modern = read(snapshot(legacy));
  assert.equal(modern.document.items[0].id, eq.id);
  assert.throws(
    () => historyChange(modern.document, "Move earlier", s.id),
    /source/,
  );
});
test("Parameter changes to any equation family retain source text, convert units and validate samples", async () => {
  for (const mode of kinds) {
    const f = defaultsFor(mode);
    if (mode === "Implicit") f.expression = "x^2+y^2=Radius1^2";
    else if (mode === "Cartesian") f.expression = "Radius1*sin(x+Tilt)";
    else if (mode === "Surface") f.expression = "Radius1*cos(x*y)";
    else if (mode === "Polar") f.expression = "Radius1";
    else
      f.expression =
        "Radius1*cos(" + (mode === "Parametric surface" ? "u" : "t") + ")";
    const params = [parameter("Radius1", "2 cm"), parameter("Tilt", "90", "°")];
    const form = withSymbols({ ...f, unit: "cm" }, evaluate(params));
    const c = curve(form);
    near(form.symbols.radius1, 2);
    if (mode === "Cartesian") near(form.symbols.tilt, Math.PI / 2);
    const doc = project("parameter", [c]),
      d = doc.document;
    d.parameters = params;
    d.parameters[0].formula = "3 cm";
    assert.throws(() => read(snapshot(doc)));
    d.items = await run(d);
    assert.equal(d.items[0].formula.expression, f.expression);
    assert.notDeepEqual(c.segments, d.items[0].segments);
    assert.deepEqual(
      read(snapshot(doc)).document.items[0].segments,
      sample(d.items[0].formula),
    );
  }
});
test("A driven equation updates its retained CAD wire and downstream extrusion", async () => {
  const params = [parameter("Radius1", "12 mm")];
  const c = curve(
    withSymbols(
      { ...defaultsFor("Polar"), expression: "Radius1" },
      evaluate(params),
    ),
  );
  c.cad = {};
  const pad = solid("Extrude");
  pad.dependencies = [c.id];
  const d = project("polar", [c, pad]).document;
  d.parameters = params;
  params[0].formula = "15 mm";
  d.items = await run(d);
  assert.ok(Math.abs(d.items[0].cad.length - 30 * Math.PI) < 0.1);
  const shape = buildPart(d.items[1], d.items);
  assert.ok(Math.abs(check(shape) - 2250 * Math.PI) < 5);
  shape.delete();
});
test("Transforms, angles, counts and dimensional targets enforce correct units", async () => {
  const d = fixture().document,
    i = d.items[2];
  assert.ok(!targets(i).some((t) => t.field === "Face"));
  d.bindings.push(
    { item: i.id, field: "rotation2", formula: "180 deg / 2" },
    { item: i.id, field: "position1", formula: "Length/2" },
  );
  const items = await run(d);
  near(items[2].rotation[2], 90);
  near(items[2].position[1], 60);
  d.parameters[5].formula = "2.5";
  await assert.rejects(run(d), /integers/);
  d.parameters[5].formula = "2";
  d.parameters[0].formula = "-4 mm";
  await assert.rejects(run(d), /Driven plate/);
  assert.equal(snapshot(fixture()), data);
});
