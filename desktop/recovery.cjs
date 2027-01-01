const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");

const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const filename = /^([a-f0-9-]{36})\.(\d{13})\.([a-f0-9]{64})\.estudio$/;
const digest = (data) => createHash("sha256").update(data).digest("hex");
const max = 16 * 1024 * 1024;
function check(id) {
  if (typeof id !== "string" || !idPattern.test(id))
    throw Error("Invalid recovery ID.");
}
function label(data) {
  if (typeof data !== "string" || Buffer.byteLength(data) > max)
    throw Error("Recovery requires a project up to 16 MiB.");
  const p = JSON.parse(data);
  if (
    typeof p?.name !== "string" ||
    !p.name.trim() ||
    p.name.length > 180 ||
    !Array.isArray(p.document?.items)
  )
    throw Error("Invalid recovery project.");
  return p.name;
}

module.exports = function recovery(dir) {
  // All mutations, reads and shutdown cleanup share one ordered queue.
  let tail = Promise.resolve();
  const active = new Set();
  function enqueue(fn) {
    const result = tail.then(fn);
    tail = result.catch(() => {});
    return result;
  }

  async function records(filter) {
    const groups = new Map();
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    for (const file of await fs.readdir(dir)) {
      // A process killed before rename may leave a private partial copy.
      // The single-instance lock and queue exclude concurrent writers.
      if (file.endsWith(".tmp") && idPattern.test(file.slice(0, -4))) {
        await fs.unlink(path.join(dir, file)).catch(() => {});
        continue;
      }
      const match = filename.exec(file);
      if (!match || !idPattern.test(match[1])) continue;
      const [, id, stamp, hash] = match;
      if (filter && id !== filter) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups
        .get(id)
        .push({ file: path.join(dir, file), date: Number(stamp), hash });
    }
    for (const list of groups.values()) list.sort((a, b) => b.date - a.date);
    return groups;
  }

  async function valid(list) {
    for (const row of list) {
      try {
        const stat = await fs.lstat(row.file);
        if (!stat.isFile() || stat.size > max) continue;
        const data = await fs.readFile(row.file, "utf8");
        if (digest(data) === row.hash) return { row, data, name: label(data) };
      } catch (err) {
        if (err.code && err.code !== "ENOENT") throw err;
      }
    }
  }
  async function remove(id) {
    check(id);
    const list = (await records(id)).get(id) ?? [];
    for (const row of list) await fs.unlink(row.file);
    active.delete(id);
  }
  return {
    list: () =>
      enqueue(async () => {
        const entries = [];
        for (const [id, list] of await records()) {
          if (active.has(id)) continue;
          const copy = await valid(list);
          entries.push({
            id,
            name: copy?.name,
            date: (copy?.row ?? list[0]).date,
            fallback: !!copy && copy.row !== list[0],
          });
        }
        return entries.sort((a, b) => b.date - a.date);
      }),
    read: (id) =>
      enqueue(async () => {
        check(id);
        const copy = await valid((await records(id)).get(id) ?? []);
        if (!copy) throw Error("No intact recovery copy is available.");
        return copy.data;
      }),
    write: (id, data) =>
      enqueue(async () => {
        check(id);
        label(data);
        const list = (await records(id)).get(id) ?? [];
        const previous = await valid(list);
        active.add(id);
        const hash = digest(data);
        if (previous?.row.hash === hash) return;
        const date = Math.max(Date.now(), (list[0]?.date ?? 0) + 1);
        const target = path.join(dir, [id, date, hash, "estudio"].join("."));
        const tmp = path.join(dir, randomUUID() + ".tmp");
        try {
          await fs.writeFile(tmp, data, {
            mode: 0o600,
            flag: "wx",
            flush: true,
          });
          await fs.rename(tmp, target);
        } catch (err) {
          await fs.unlink(tmp).catch(() => {});
          throw err;
        }
        for (const row of list)
          if (row !== previous?.row) await fs.unlink(row.file);
      }),
    forget: (id) => enqueue(() => remove(id)),
    endSession: (discard) =>
      enqueue(async () => {
        const ids = [...active];
        active.clear();
        if (discard) {
          for (const id of ids)
            await remove(id).catch((err) => console.error(err.message));
        }
      }),
    drain: () => tail,
  };
};
