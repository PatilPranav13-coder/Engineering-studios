import { test } from "node:test";
import assert from "node:assert/strict";
import { matchingCommands } from "../src/commands.ts";

const commands = [
  { name: "Find command" },
  { name: "Remove" },
  { name: "Drone arm study" },
  { name: "Engineering analysis", shortcut: "F6" },
  { name: "Transform" },
  { name: "Technical drawing" },
  { name: "Export STL · visible bodies" },
  { name: "Design assistant" },
  { name: "Start screen" },
  { name: "Graphics settings" },
];
test("task words prioritize the active design over unrelated names or examples", () => {
  for (const [input, expected] of [
    ["  STRESS ", "Engineering analysis"],
    ["F6", "Engineering analysis"],
    ["move", "Transform"],
    ["3d print", "Export STL · visible bodies"],
    ["AI", "Design assistant"],
    ["drone load", "Drone arm study"],
    ["home", "Start screen"],
    ["gpu", "Graphics settings"],
    ["blank viewport", "Graphics settings"],
  ])
    assert.equal(matchingCommands(commands, input)[0]?.name, expected, input);
});
test("empty search keeps menu order, excludes the search itself and handles no matches", () => {
  assert.deepEqual(matchingCommands(commands, "  "), commands.slice(1));
  assert.deepEqual(matchingCommands(commands, "not-in-menu"), []);
});
