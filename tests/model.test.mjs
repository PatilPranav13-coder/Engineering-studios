import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/math.ts";
import {
  example,
  curve,
  replace,
  read,
  snapshot,
  tab,
  commit,
  travel,
} from "../src/model.ts";
const formula = { expression: "y = x^2", min: -5, max: 5, samples: 101 };
const plot = (expression, opts = {}) =>
  sample({ ...formula, expression, ...opts });
test("Cartesian functions, signs, precedence, endpoints", () => {
  const [v] = sample(formula);
  assert.equal(v.length, 303);
  assert.deepEqual(v.slice(-3), [5, 25, 0]);
  for (const [expr, expected] of [
    ["y = sin(x)", Math.sin(5)],
    ["-x^2", -25],
    ["2x + 5", 15],
    ["exp(-x^2)", Math.exp(-25)],
    ["2^3^2", 512],
    ["x^-2", 0.04],
  ])
    assert.ok(Math.abs(plot(expr).at(-1).at(-2) - expected) < 1e-12);
});
test("separates poles between samples and skips invalid domains", () => {
  for (const expression of [
    "1/x",
    "1/(x-0.13)",
    "1/(x-0.13)^2",
    "tan(x)",
    "x^-1",
  ])
    assert.ok(plot(expression, { samples: 100 }).length >= 2, expression);
  assert.equal(plot("sqrt(x)")[0][0], 0);
  assert.throws(() => plot("sqrt(-1)"));
});
test("rejects scripts and unsafe ranges", () => {
  for (const s of [
    "",
    "foo(x)",
    'fetch("x")',
    "globalThis",
    "x=3",
    "constructor.constructor()",
    "1;2",
    "sin(x",
    "x".repeat(300),
    "x+",
  ])
    assert.throws(() => plot(s));
  for (const opts of [
    { min: 10 },
    { max: NaN },
    { samples: 2 },
    { samples: 8.1 },
    { samples: 1e8 },
  ])
    assert.throws(() => plot("x", opts));
});
test("round trip editable definitions, points, dimensions, history", () => {
  const p = example(),
    q = replace(p, [...p.document.items, curve(formula)]);
  const t = commit(tab(p), q);
  assert.deepEqual(read(snapshot(t.doc)), q);
  assert.equal(travel(t).doc, p);
  assert.equal(travel(travel(t), true).doc, q);
  assert.equal(commit(travel(t), p).future.length, 0);
});
test("rejects malformed, stale and foreign documents", () => {
  for (const damage of [
    (p) => (p.unit = "inch"),
    (p) => (p.document.items[0].segments[0][1] = 400),
    (p) => p.document.items.push(p.document.items[0]),
    (p) => p.document.items[0].dependencies.push("missing"),
    (p) => (p.document.items[0].position = [1, 2]),
  ]) {
    const p = replace(example(), [curve(formula)]);
    damage(p);
    assert.throws(() => read(snapshot(p)));
  }
});
