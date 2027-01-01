import test from "node:test";
import assert from "node:assert/strict";
import { startKernel } from "../src/kernel.ts";
import { project, snapshot, read } from "../src/model.ts";
import { buildPart } from "../src/modelling.ts";
import { rotorSpacing } from "../src/assembly.ts";
import { evaluate } from "../src/parameters.ts";
import { measureVolume } from "replicad";
import { interpret, clauses } from "../src/assistant/offline.ts";
import { validatePlan, propose } from "../src/assistant/plan.ts";
import ollama from "../desktop/assistant.cjs";
await startKernel();
function parse(s, current, selected) {
  return interpret(
    s,
    clauses(s).map(() => [{ name: "Box", score: 0.1 }]),
    current ?? project(),
    selected,
    !!current,
  ).plan;
}
const render = (s, current, selected) =>
  propose(parse(s, current, selected), current ?? project(), selected);
const values = (model) =>
  Object.fromEntries(
    [...evaluate(model.document.parameters)].map(([k, v]) => [k, v.value]),
  );
function volume(part, model) {
  const shape = buildPart(part, model.document.items, true);
  try {
    return measureVolume(shape);
  } finally {
    shape.delete();
  }
}
test("Drone diameter and wheelbase are independent and propagate into sweep sizing", async () => {
  const { model } = await render(
    "Design a 240 mm drone with 185 mm props and 3 blades; create a drawing",
  );
  const load = await render(
    "Check 150 g payload with 5 N thrust per motor",
    model,
  );
  assert.equal(values(load.model).payload_g, 150);
  assert.equal(values(load.model).motor_thrust_n, 5);
  const before = snapshot(model);
  const v = values(model);
  assert.equal(v.wheelbase, 240);
  assert.equal(v.prop_diameter, 185);
  assert.equal(v.blade_count, 3);
  assert.ok(rotorSpacing(model.document.items).pairs[0].gap < 0);
  const sized = await render("Optimize rotor clearance to 15 mm", model);
  assert.equal(values(sized.model).wheelbase, 282.85);
  assert.equal(sized.model.document.sheets[0].template, "Four views");
  assert.equal(before, snapshot(model));
  assert.equal(
    values((await render("A 5 inch quadcopter")).model).prop_diameter,
    127,
  );
});
test("Tube cut, bracket dimensions and four cylinder swept volume survive rebuild and reload", async () => {
  const tube = read(
    snapshot(
      (
        await render(
          "Tube with outer diameter 40 mm and bore 15 mm length 150 mm",
        )
      ).model,
    ),
  );
  assert.ok(
    Math.abs(
      volume(tube.document.items.at(-1), tube) - Math.PI * (400 - 56.25) * 150,
    ) < 1e-5,
  );
  const bracket = (
    await render("A bracket 60 mm wide, 50 mm high, 4 mm thick with 6 mm holes")
  ).model;
  assert.ok(
    Math.abs(
      volume(bracket.document.items.at(-1), bracket) -
        (60 * 4 * (48 + 50 - 4) - 72 * Math.PI),
    ) < 1e-5,
  );
  const engine = (
    await render(
      "Design a four-cylinder engine with 2 litres displacement and stroke 86 mm",
    )
  ).model;
  const v = values(engine);
  assert.ok(
    Math.abs(Math.PI * v.cylinder_bore ** 2 * v.stroke - 2000000) < 1e-5,
  );
  for (const part of engine.document.items.filter((p) => p.visible))
    assert.ok(volume(part, engine) > 0);
  await assert.rejects(
    render("Tube with outer diameter 20 mm and bore 21 mm"),
    /bore/,
  );
});
test("City bus seat count, packaging and energy are tied to explicit assumptions", async () => {
  const { model, notes } = await render(
    "City bus with 36 seats and 250 km range and 11 tonnes",
  );
  const v = values(model);
  assert.equal(v.gross_target_kg, 11000);
  assert.equal(v.energy_kwh, (250 * 1.2) / 0.85);
  assert.equal(
    model.document.items.filter((i) => i.component === "Seat envelopes").length,
    36,
  );
  assert.match(notes.join(" "), /No verified range/);
  assert.ok(
    volume(
      model.document.items.find((i) => i.component === "Energy storage"),
      model,
    ) > 0,
  );
});
test("Selection edits, arbitrary placement, compound steps, expressions and ratios", async () => {
  const { model } = await render(
    "make a red 60 x 40 x 8 mm box; add a cylinder diameter 12 mm height 20 mm at (0, 0, 8)",
  );
  const [box, cyl] = model.document.items;
  assert.equal(cyl.dims.Radius, 6);
  assert.deepEqual(cyl.position, [0, 0, 8]);
  const modified = await render(
    "Make the selected part blue; rotate 45 degrees around Z; set width to 7 cm",
    model,
    box.id,
  );
  const p = modified.model.document.items[0];
  assert.equal(p.dims.Width, 70);
  assert.equal(p.rotation[2], 45);
  assert.notEqual(p.color, box.color);
  assert.equal(values((await render("gearbox 3:1")).model).speed_ratio, -1 / 3);
  assert.equal(
    (await render("Plot z = 4*sin(x)*cos(y) from -6 to 6")).model.document
      .items[0].formula.min,
    -6,
  );
  assert.throws(() => parse("write a poem about autumn"), /identify/);
});
test("Reject extraneous data, nonfinite values, unsupported fields and invalid sources", async () => {
  for (const input of [
    { base: "Current", command: "x" },
    { base: "Unknown" },
    {
      base: "Empty",
      add: [{ kind: "Box", name: "A", dims: { Width: Infinity } }],
    },
    { base: "Current", change: [{ target: "A", field: "Width", value: "3" }] },
  ])
    assert.throws(() => validatePlan(input));
  await assert.rejects(
    propose(
      { base: "Empty", add: [{ kind: "Box", name: "A", dims: { Foo: 1 } }] },
      project(),
    ),
    /dimension/,
  );
  await assert.rejects(
    propose(
      {
        base: "Empty",
        add: [{ kind: "Union", name: "A", sources: ["x", "y"] }],
      },
      project(),
    ),
    /unambiguous/,
  );
});
test("Ollama adapter confines requests to local installed models and returns only a structured plan", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, "error");
    if (url.endsWith("/tags"))
      return Response.json({
        models: [
          { name: "vision:latest", size: 42 },
          { name: "cloud:latest", size: 42 },
          { name: "remote", size: 4, remote_host: "example.org" },
        ],
      });
    const input = JSON.parse(options.body);
    assert.deepEqual(input.messages[1].images, ["iVBORw0KGgoAAAA"]);
    assert.equal(input.format.additionalProperties, false);
    return Response.json({
      message: { content: JSON.stringify({ base: "Quadcopter" }) },
    });
  });
  const args = {
    model: "vision:latest",
    prompt: "Create this",
    context: "{}",
    edit: false,
    image: "iVBORw0KGgoAAAA",
  };
  assert.deepEqual(await ollama.models(), ["vision:latest"]);
  assert.deepEqual(
    validatePlan(await ollama.generate(args, new AbortController().signal)),
    { base: "Quadcopter" },
  );
  await assert.rejects(
    ollama.generate({ ...args, model: "remote" }, new AbortController().signal),
    /installed/,
  );
  assert.ok(calls.every((x) => x.startsWith("http://127.0.0.1:11434/api/")));
});
