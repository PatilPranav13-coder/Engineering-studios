import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, readdir, writeFile, rm } from "node:fs/promises";
import recovery from "../desktop/recovery.cjs";
import { snapshot, project, tab, read } from "../src/model.ts";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "studio-recovery-"));
  t.after(() => rm(dir, { recursive: true }));
  const store = recovery(dir);
  return {
    dir,
    store,
    id: randomUUID(),
    files: async () =>
      (await readdir(dir)).filter((n) => n.endsWith(".estudio")).sort(),
  };
}
const doc = (name) => snapshot(project(name));
test("Each tab owns its recovery history, independent of project ID", async (t) => {
  const { store } = await fixture(t);
  const p = project("Motor arm");
  const a = tab(p).recoveryId,
    b = tab(p).recoveryId;
  assert.notEqual(a, b);
  await store.write(a, snapshot(p));
  await store.endSession(false);
  await store.write(b, snapshot(p));
  await store.endSession(true);
  assert.deepEqual(
    (await store.list()).map((x) => x.id),
    [a],
  );
  assert.deepEqual(read(await store.read(a)), p);
});
test("Queued checkpoints, save and undo cannot resurrect an older revision", async (t) => {
  const { store, id, files } = await fixture(t);
  await Promise.all([
    store.write(id, doc("v1")),
    store.write(id, doc("v2")),
    store.forget(id),
  ]);
  assert.deepEqual(await files(), []);
  await Promise.all([store.write(id, doc("v3")), store.endSession(true)]);
  assert.deepEqual(await files(), []);
});
test("Only two revisions survive. Damaged newest file falls back to an intact snapshot", async (t) => {
  const { store, id, files, dir } = await fixture(t);
  for (let n of [1, 2, 3]) await store.write(id, doc("Arm " + n));
  assert.equal((await files()).length, 2);
  await writeFile(
    join(dir, (await files())[1]),
    doc("valid JSON but wrong checksum"),
  );
  await writeFile(join(dir, randomUUID() + ".tmp"), "incomplete");
  const restarted = recovery(dir);
  const [entry] = await restarted.list();
  assert.equal(
    (await readdir(dir)).filter((f) => f.endsWith(".tmp")).length,
    0,
  );
  assert.equal(entry.fallback, true);
  assert.equal(entry.name, "Arm 2");
  assert.equal(read(await restarted.read(id)).name, "Arm 2");
  await restarted.write(id, doc("Arm 4"));
  assert.equal((await files()).length, 2);
  await writeFile(join(dir, (await files())[1]), "{");
  assert.equal(read(await restarted.read(id)).name, "Arm 2");
  await writeFile(join(dir, (await files())[0]), "");
  await restarted.endSession(false);
  assert.equal((await restarted.list())[0].name, undefined);
  await assert.rejects(restarted.read(id), /intact/);
  await restarted.forget(id);
  assert.deepEqual(await files(), []);
});
test("Invalid inputs and oversized projects cannot replace a working checkpoint", async (t) => {
  const { store, id } = await fixture(t);
  const text = doc("Working copy");
  await store.write(id, text);
  for (const unsafe of ["../file", id + "..", null, [id]]) {
    await assert.rejects(store.write(unsafe, text), /Invalid recovery ID/);
    await assert.rejects(store.read(unsafe), /Invalid recovery ID/);
    await assert.rejects(store.forget(unsafe), /Invalid recovery ID/);
  }
  for (const data of ["{}", 42, "ü".repeat(8 * 1024 * 1024 + 1)])
    await assert.rejects(store.write(id, data));
  assert.equal(await store.read(id), text);
});
