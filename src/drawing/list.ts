import { original, summary } from "../assembly.ts";
import { material } from "../metrology.ts";
import type { Display } from "../kernel.ts";
import type { Item } from "../model.ts";
import type { Row } from "./sheets.ts";
export function partsList(items: Item[], meshes: Map<string, Display>) {
  const result = new Map<string, Row>();
  for (const { item, mass } of summary(items, meshes).rows) {
    const source = original(item, items),
      density = material(item, items)?.density;
    const key = source.id + "|" + density;
    const row = result.get(key);
    if (row) {
      row.qty++;
      if (row.group !== (item.component ?? "")) row.group = "Multiple";
      row.mass =
        mass === undefined || row.mass === undefined
          ? undefined
          : row.mass + mass;
    } else
      result.set(key, {
        qty: 1,
        group: item.component ?? "",
        density,
        mass,
        name: source.name,
        kind: source.kind,
      });
  }
  return Array.from(result.values());
}
export function partsCSV(rows: Row[]) {
  const cell = (v: string) => {
    const text = v.replace(/[\u0000-\u001f]/g, " ");
    const value = /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const header =
    "Item,Component,Group,Feature,Quantity,Density (kg/m3),Each (g),Total (g)";
  const lines = rows.map((r, i) =>
    [
      i + 1,
      cell(r.name),
      cell(r.group),
      cell(r.kind),
      r.qty,
      r.density ?? "",
      r.mass === undefined ? "" : (r.mass / r.qty).toFixed(5),
      r.mass?.toFixed(5) ?? "",
    ].join(","),
  );
  return "\uFEFF" + [header, ...lines, ""].join("\r\n");
}
