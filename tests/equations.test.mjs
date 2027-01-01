import test from "node:test";
import assert from "node:assert/strict";
import { defaultsFor, closed, kinds, sample, isSurface } from "../src/math.ts";
import { startKernel } from "../src/kernel.ts";
import { buildWire, exportWire } from "../src/wire.ts";
import { curve, revise, read, project, snapshot } from "../src/model.ts";
import { importSTEP } from "replicad";
await startKernel();
function near(a, b, t = 1e-8) {
  assert.ok(Math.abs(a - b) < t, a + " ≠ " + b);
}
const param = defaultsFor("Parametric 2D");
const helix = defaultsFor("Parametric 3D");
test("every equation kind preserves geometry and editable parameters", () => {
  const p = project(
    "Equations",
    kinds.map((k) => curve(defaultsFor(k))),
  );
  assert.deepEqual(read(snapshot(p)), p);
  const first = p.document.items[0];
  const edited = revise(first, curve(param));
  assert.equal(first.id, edited.id);
  assert.deepEqual(edited.history, [first.formula]);
  assert.deepEqual(
    read(snapshot(project("Revision", [edited]))).document.items[0],
    edited,
  );
});
test("original Cartesian projects migrate without changing IDs or samples", () => {
  const p = project("Old", [curve(defaultsFor("Cartesian"))]);
  p.version = 1;
  delete p.document.items[0].history;
  const q = read(snapshot(p));
  assert.equal(q.version, 12);
  assert.equal(q.id, p.id);
  assert.deepEqual(q.document.items[0].segments, p.document.items[0].segments);
});
test("implicit circle and ellipse are single closed contours", () => {
  for (const expr of [
    "x^2 + y^2 = 25",
    "x^2/25 + y^2/9 = 1",
    "x^2 + y^2 = 100",
  ]) {
    const paths = sample({
      ...defaultsFor("Implicit"),
      expression: expr,
      min: -12,
      max: 12,
      low: -12,
      high: 12,
      samples: 97,
    });
    assert.equal(paths.length, 1);
    assert.ok(closed(paths[0]));
    const p = paths[0];
    for (let j = 0; j < p.length; j += 3) {
      const x = p[j],
        y = p[j + 1];
      if (expr.includes("/")) near((x * x) / 25 + (y * y) / 9, 1);
      else near(x * x + y * y, expr.includes("100") ? 100 : 25);
    }
  }
});
test("separate isocontours stay separate, no false poles", () => {
  const f = {
    ...defaultsFor("Implicit"),
    expression: "(x^2+y^2-4)*(x^2+y^2-16)",
  };
  const paths = sample(f);
  assert.equal(paths.length, 2);
  assert.ok(paths.every(closed));
  assert.throws(() => sample({ ...f, expression: "1/(x-.12)=0" }));
});
test("curve units, planes, 3D bounds and tolerance refinement", () => {
  const [a] = sample({ ...param, plane: "YZ", unit: "in", samples: 9 });
  assert.ok(closed(a));
  near(a[0], 0);
  near(a[1], 254);
  near(a[5], 254 / Math.sqrt(2));
  const [b] = sample(helix);
  assert.ok(!closed(b));
  near(b.at(-1), 6 * Math.PI);
  const [c] = sample({ ...param, samples: 9, tolerance: 0.002 });
  assert.ok(c.length > 27);
  for (let i = 3; i < c.length; i += 3)
    assert.ok(
      10 - Math.hypot((c[i - 3] + c[i]) / 2, (c[i - 2] + c[i + 1]) / 2) <=
        0.002,
    );
});
test("polar samples and 3D discontinuities", () => {
  const [r] = sample({
    ...defaultsFor("Polar"),
    expression: "r(theta) = 5*cos(theta)",
  });
  near(r[0], 5);
  near(r[1], 0);
  near(r[120], 0);
  assert.ok(sample({ ...helix, third: "1/(t-0.22)" }).length >= 2);
});
test("surface meshes obey equations and do not bridge a pole", () => {
  const f = defaultsFor("Surface");
  for (const expression of [
    "x*y",
    "x^2+y^2",
    "sin(sqrt(x^2+y^2))",
    "1/(x-0.22)",
  ]) {
    const [v] = sample({ ...f, expression });
    assert.equal(v.length % 9, 0);
    for (let i = 0; i < v.length; i += 3) {
      const [x, y, z] = v.slice(i, i + 3);
      near(
        z,
        expression === "x*y"
          ? x * y
          : expression.startsWith("sin")
            ? Math.sin(Math.hypot(x, y))
            : expression.startsWith("1/")
              ? 1 / (x - 0.22)
              : x * x + y * y,
      );
      if (expression.startsWith("1/") && i % 9 === 0)
        assert.ok(
          (x - 0.22) * (v[i + 3] - 0.22) > 0 &&
            (x - 0.22) * (v[i + 6] - 0.22) > 0,
        );
    }
  }
  const [t] = sample(defaultsFor("Parametric surface"));
  for (let i = 0; i < t.length; i += 3)
    near((Math.hypot(t[i], t[i + 1]) - 8) ** 2 + t[i + 2] ** 2, 4);
});
test("all modes enforce variables, resolution and limits", () => {
  for (const k of kinds) {
    const f = defaultsFor(k);
    for (const d of [
      { expression: "this.valueOf()" },
      { samples: 5000 },
      { width: -1 },
      { unit: "ft" },
      { tolerance: 0 },
      { plane: "ABC" },
    ])
      assert.throws(() => sample({ ...f, ...d }));
    if (isSurface(f)) assert.throws(() => buildWire(f));
  }
  assert.throws(() => sample({ ...param, second: "x" }));
  assert.throws(() => sample({ ...helix, third: "v" }));
});
test("OCCT circular profile makes an analytic edge with correct length and planar area", async () => {
  for (const f of [
    param,
    defaultsFor("Implicit"),
    { ...defaultsFor("Polar"), expression: "5", plane: "XZ" },
  ]) {
    const { wire, report } = buildWire(f),
      r = f === param ? 10 : 5;
    assert.equal(wire.edges[0].geomType, "CIRCLE");
    assert.equal(report.closed, true);
    near(report.length, 2 * Math.PI * r);
    near(report.area, Math.PI * r * r);
  }
  const step = await exportWire(param, [11, 12, 13], [90, 0, 0]);
  const shape = await importSTEP(new Blob([step]));
  assert.equal(shape.edges[0].geomType, "CIRCLE");
  shape.boundingBox.bounds
    .flat()
    .forEach((v, i) => near(v, [1, 12, 3, 21, 12, 23][i], 1e-5));
});
test("OCCT helix is checked against independent parameter values and survives STEP", async () => {
  const f = { ...helix, tolerance: 0.002 },
    { wire, report } = buildWire(f);
  assert.equal(report.closed, false);
  assert.ok(report.error <= 0.002);
  near(wire.length, Math.sqrt(101) * 6 * Math.PI, 0.02);
  const edges = wire.edges;
  for (const [i, e] of edges.entries()) {
    for (const u of [0.073, 0.427, 0.923]) {
      const [x, y, z] = e.pointAt(u).toTuple();
      assert.ok(
        Math.hypot(x - 10 * Math.cos(z), y - 10 * Math.sin(z)) < 0.002,
        "edge " + i,
      );
    }
  }
  const step = await exportWire(f, [0, 0, 0], [0, 0, 0]);
  const restored = await importSTEP(new Blob([step]));
  near(
    restored.edges.reduce((s, e) => s + e.length, 0),
    wire.length,
    0.001,
  );
});
test("kernel rejects invalid profiles and split or disconnected curves", () => {
  for (const expression of ["1/x", "tan(x)", "sqrt(x)"])
    assert.throws(() => buildWire({ ...defaultsFor("Cartesian"), expression }));
  assert.throws(() => buildWire({ ...param, expression: "0", second: "0" }));
});
test("coordinate labels, unit conversion and constant bounds", () => {
  const f = {
    ...param,
    expression: "x(t) = 10*cos(t)",
    second: "y(t) = 10*sin(t)",
    unit: "cm",
  };
  const { report } = buildWire(f);
  near(report.area, 10000 * Math.PI, 0.00001);
  const shape = defaultsFor("Parametric surface");
  assert.deepEqual(
    sample({
      ...shape,
      expression: "x(u,v) = " + shape.expression,
      second: "y(u,v) = " + shape.second,
      third: "z(u,v) = " + shape.third,
    }),
    sample(shape),
  );
  assert.throws(() => sample({ ...param, expression: "y(t) = cos(t)" }));
});
test("implicit wire preserves a noncircular contour and its face", () => {
  const f = { ...defaultsFor("Implicit"), expression: "x^2/25+y^2/9=1" };
  const { report } = buildWire(f);
  assert.equal(report.method, "Polyline");
  near(report.area, 15 * Math.PI, 0.05);
  assert.ok(report.closed);
});
test("directed profiles use the requested planes", async () => {
  for (const [plane, index] of [
    ["XY", 2],
    ["XZ", 1],
    ["YZ", 0],
  ]) {
    const { wire } = buildWire({ ...param, plane });
    wire.boundingBox.bounds.forEach((p) => near(p[index], 0, 0.00001));
  }
});
