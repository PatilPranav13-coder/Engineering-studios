import type { Item, Project } from "./model.ts";
import { validateGraph } from "./operations.ts";

type Document = Project["document"];
type State = Pick<Document, "suppressed" | "rollback">;
export function validateHistory({ items, suppressed, rollback }: Document) {
  const known = new Set<string>();
  for (const it of items) {
    if (it.dependencies.some((id) => !known.has(id)))
      throw Error(it.name + " requires its source earlier in the history.");
    if (
      it.hiddenByFeature !== undefined &&
      typeof it.hiddenByFeature !== "boolean"
    )
      throw Error("Invalid visibility state.");
    known.add(it.id);
  }
  if (
    !Array.isArray(suppressed) ||
    suppressed.length > items.length ||
    new Set(suppressed).size !== suppressed.length ||
    suppressed.some((id) => !known.has(id)) ||
    (rollback !== null && !known.has(rollback))
  )
    throw Error("Invalid suppression or rollback reference.");
}
// A pause is transitive. Keep rows, dependency IDs and visibility intentions intact.
export function stages(items: Item[], state: State) {
  const inactive = new Map<string, string>();
  let stopped = false;
  for (const item of items) {
    const missing = item.dependencies.find((id) => inactive.has(id));
    if (stopped) inactive.set(item.id, "After rollback");
    else if (state.suppressed.includes(item.id))
      inactive.set(item.id, "Suppressed");
    else if (missing)
      inactive.set(
        item.id,
        "Needs " + items.find((it) => it.id === missing)!.name,
      );
    if (item.id === state.rollback) stopped = true;
  }
  const active = items.filter((it) => !inactive.has(it.id));
  const used = new Set(
    active
      .filter((i) => i.type === "Body" && i.kind !== "Instance")
      .flatMap((i) => i.dependencies),
  );
  const shown = active.map((it) =>
    !it.visible && it.hiddenByFeature && !used.has(it.id)
      ? { ...it, visible: true }
      : it,
  );
  return { inactive, active: shown };
}
export type Action =
  | "Suppress"
  | "Resume"
  | "Roll back here"
  | "Roll forward"
  | "Move earlier"
  | "Move later";
export function historyChange(
  d: Document,
  action: Action,
  id: string,
): Document {
  const i = d.items.findIndex((it) => it.id === id);
  if (action === "Roll forward") return { ...d, rollback: null };
  if (i < 0) throw Error("Choose a feature first.");
  if (action === "Roll back here") return { ...d, rollback: id };
  if (action === "Suppress" || action === "Resume") {
    const suppressed = d.suppressed.filter((v) => v !== id);
    if (action === "Suppress") suppressed.push(id);
    return { ...d, suppressed };
  }
  if (d.rollback) throw Error("Roll forward before reordering.");
  const j = i + (action === "Move earlier" ? -1 : 1);
  if (j < 0 || j >= d.items.length) throw Error("End of history.");
  const items = d.items.slice();
  [items[i], items[j]] = [items[j], items[i]];
  validateGraph(items);
  const next = { ...d, items };
  validateHistory(next);
  return next;
}
export function migrateItems(items: Item[]) {
  // Before v6 a sketch could choose a guide created after that sketch.
  const result: Item[] = [],
    seen = new Set<string>();
  const used = new Set(
    items.filter((i) => i.type === "Body").flatMap((i) => i.dependencies),
  );
  for (const it of items) {
    if (
      it.type === "Sketch" &&
      it.dependencies.length &&
      !seen.has(it.dependencies[0])
    ) {
      const guide = items.find((i) => i.id === it.dependencies[0]);
      if (guide?.type === "Equation") {
        result.push(guide);
        seen.add(guide.id);
      }
    }
    if (!seen.has(it.id)) result.push(it);
    seen.add(it.id);
    if (!it.visible && used.has(it.id)) it.hiddenByFeature = true;
  }
  return result;
}
