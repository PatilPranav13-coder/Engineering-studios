import type { GcsWrapper } from "@salusoft89/planegcs";
import { dist, type Entity } from "./geometry.ts";
import {
  rule,
  lookup,
  ref,
  key,
  round,
  verifyRules,
  type Geometry,
  type Rule,
} from "./constraints.ts";
import { solve } from "./solve.ts";

// A direct size edit drives a matching dimension. Otherwise hold that input for this solve only.
export function propose(gcs: GcsWrapper, g: Geometry, before?: Entity[]) {
  if (!before) return solve(gcs, g);
  const prev = lookup(before),
    es = lookup(g.entities),
    held: Rule[] = [],
    rules = [...g.rules];
  function drive(r: Rule) {
    const i = rules.findIndex((old) => {
      const size = ["Radius", "Diameter"];
      if (
        old.kind !== r.kind &&
        !(size.includes(old.kind) && size.includes(r.kind))
      )
        return false;
      const ids = old.refs.map(key);
      return r.refs.every((p) => ids.includes(key(p)));
    });
    if (i < 0) held.push(r);
    else
      rules[i] = {
        ...rules[i],
        value: r.value! * (rules[i].kind === "Diameter" ? 2 : 1),
      };
  }
  for (const e of g.entities) {
    const old = prev.get(e.id);
    if (!old || !rules.some((r) => r.refs.some((a) => a.entity === e.id)))
      continue;
    const p = (i: number) => ref(e, "point", i);
    const changed = (a: number, b: number) => Math.abs(a - b) > 1e-8;
    if (e.kind === "Rectangle" || e.kind === "Ellipse") {
      if (changed(old.width!, e.width!))
        drive(rule(es, "Distance", [p(0), p(1)]));
      if (changed(old.height!, e.height!))
        drive(rule(es, "Distance", [p(0), p(e.kind === "Ellipse" ? 2 : 3)]));
    }
    const role = round(e);
    if (role && e.kind !== "Arc" && changed(old.radius!, e.radius!))
      drive(rule(es, "Radius", [ref(e, role)]));
    const length =
      e.kind === "Line" &&
      changed(
        dist(old.points[0], old.points[1]),
        dist(e.points[0], e.points[1]),
      );
    const lengthDriver =
      length &&
      rules.some(
        (r) => r.kind === "Distance" && r.refs.every((a) => a.entity === e.id),
      );
    if (lengthDriver) drive(rule(es, "Distance", [p(0), p(1)]));
    e.points.forEach((v, i) => {
      if (dist(v, old.points[i]) <= 1e-8) return;
      const fixed = rules.find(
        (r) => r.kind === "Fixed" && key(r.refs[0]) === key(p(i)),
      );
      if (fixed)
        throw Error(
          "This point is fixed. Remove its Fixed constraint before moving it.",
        );
      held.push(rule(es, "Fixed", [p(i)]));
    });
  }
  if (!held.length) return solve(gcs, { entities: g.entities, rules });
  const pinned = { entities: g.entities, rules: [...rules, ...held] };
  try {
    const result = solve(gcs, pinned);
    const final = solve(gcs, { entities: result.entities, rules });
    verifyRules({ ...pinned, entities: final.entities });
    return final;
  } catch {
    throw Error(
      "Conflicting edit. Change the driving dimensions or release the affected constraints.",
    );
  }
}
