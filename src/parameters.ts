import type { Item, Project, Sketch, Curve } from "./model.ts";
import { sample, unitScale, type Formula } from "./math.ts";
import { unitsFor, axisIndex, validateGraph } from "./operations.ts";
import { dimension, verifyRules } from "./sketch/constraints.ts";
import type { WireData } from "./wire.ts";

export type Unit = "mm" | "°" | "";
export type Parameter = { name: string; formula: string; unit: Unit };
export type Binding = { item: string; field: string; formula: string };
export type Variables = { parameters: Parameter[]; bindings: Binding[] };
type Quantity = { value: number; length: number; angle: number };
const quantity = (value: number, unit: Unit = ""): Quantity => ({
  value,
  length: +(unit === "mm"),
  angle: +(unit === "°"),
});
const sameUnit = (a: Quantity, b: Quantity) =>
  a.length === b.length && a.angle === b.angle;
const suffix = new Map<string, Quantity>([
  ["mm", quantity(1, "mm")],
  ["cm", quantity(10, "mm")],
  ["m", quantity(1000, "mm")],
  ["in", quantity(25.4, "mm")],
  ["deg", quantity(1, "°")],
  ["°", quantity(1, "°")],
  ["rad", quantity(180 / Math.PI, "°")],
]);
const reserved = new Set([
  "pi",
  "e",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "abs",
  "sqrt",
  "log",
  "exp",
  "x",
  "y",
  "z",
  "u",
  "v",
  "r",
  "t",
  "theta",
  ...suffix.keys(),
]);
const word = /^[a-z][a-z0-9_]{0,39}$/i;
const tokens = /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z][a-z0-9_]*|[^\s]/gi;
type Resolver = (name: string) => Quantity;
// Evaluate a bounded arithmetic grammar. Unit powers travel with intermediate values.
function calculate(source: string, unit: Unit, resolve: Resolver) {
  if (typeof source !== "string" || !source.trim() || source.length > 160)
    throw Error("Use a formula with 1–160 characters.");
  const parts = source.toLowerCase().replaceAll("π", "pi").match(tokens) ?? [];
  let index = 0,
    typed = false;
  const peek = () => parts[index] ?? "";
  function atom(): Quantity {
    const term = parts[index++];
    if (term === "+" || term === "-") {
      const q = expr(3);
      return { ...q, value: term === "-" ? -q.value : q.value };
    }
    if (term === "(" || term === "sqrt" || term === "abs") {
      if (term !== "(" && parts[index++] !== "(")
        throw Error("Expected opening parenthesis.");
      const q = expr(0);
      if (parts[index++] !== ")") throw Error("Missing closing parenthesis.");
      if (term === "sqrt")
        return {
          value: Math.sqrt(q.value),
          length: q.length / 2,
          angle: q.angle / 2,
        };
      return term === "abs" ? { ...q, value: Math.abs(q.value) } : q;
    }
    if (term === "pi" || term === "e")
      return quantity(term === "pi" ? Math.PI : Math.E);
    if (term && Number.isFinite(Number(term))) {
      const scale = suffix.get(peek());
      if (!scale) return quantity(Number(term));
      index++;
      typed = true;
      return { ...scale, value: Number(term) * scale.value };
    }
    if (!term || !word.test(term))
      throw Error("Expected a number or parameter.");
    typed = true;
    return resolve(term);
  }
  function expr(min: number): Quantity {
    let a = atom();
    while (true) {
      const op = peek(),
        power =
          op === "^"
            ? 4
            : op === "*" || op === "/"
              ? 2
              : op === "+" || op === "-"
                ? 1
                : -1;
      if (power < min) return a;
      index++;
      const b = expr(power + (op === "^" ? 0 : 1));
      if (op === "+" || op === "-") {
        if (!sameUnit(a, b))
          throw Error(
            "Add or subtract matching units. Give offsets a unit such as 5 mm.",
          );
        a = { ...a, value: a.value + (op === "+" ? b.value : -b.value) };
      } else if (op === "^") {
        if (b.angle || b.length || Math.abs(b.value) > 100)
          throw Error("Use a unitless exponent within ±100.");
        a = {
          value: a.value ** b.value,
          length: a.length * b.value,
          angle: a.angle * b.value,
        };
      } else {
        const sign = op === "*" ? 1 : -1;
        a = {
          value: op === "*" ? a.value * b.value : a.value / b.value,
          length: a.length + sign * b.length,
          angle: a.angle + sign * b.angle,
        };
      }
      if (!Number.isFinite(a.value))
        throw Error("Invalid calculation or division by zero.");
    }
  }
  const result = expr(0);
  if (peek())
    throw Error("Unexpected " + peek() + ". Use * for multiplication.");
  if (!Number.isFinite(result.value) || Math.abs(result.value) > 1e9)
    throw Error("Use a finite result within ±1 billion.");
  if (typed && !sameUnit(result, quantity(0, unit)))
    throw Error("Expected " + (unit || "a unitless number") + ".");
  return quantity(result.value, unit);
}
export function evaluate(parameters: Parameter[]) {
  if (!Array.isArray(parameters) || parameters.length > 128)
    throw Error("Use up to 128 named parameters.");
  const pending = new Map<string, Parameter>(),
    values = new Map<string, Quantity>(),
    visiting = new Set<string>();
  for (const p of parameters) {
    if (
      !p ||
      typeof p.name !== "string" ||
      !word.test(p.name) ||
      !["mm", "°", ""].includes(p.unit)
    )
      throw Error(
        "Start names with a letter and use up to 40 letters, numbers or underscores.",
      );
    const id = p.name.toLowerCase();
    if (reserved.has(id))
      throw Error(p.name + " is reserved for equations or units.");
    if (pending.has(id)) throw Error("Duplicate parameter " + p.name + ".");
    pending.set(id, p);
  }
  function resolve(id: string): Quantity {
    const known = values.get(id);
    if (known) return known;
    const p = pending.get(id);
    if (!p) throw Error("Unknown parameter " + id + ".");
    if (visiting.has(id)) throw Error("Circular reference to " + p.name + ".");
    visiting.add(id);
    try {
      const q = calculate(p.formula, p.unit, resolve);
      values.set(id, q);
      return q;
    } catch (e) {
      throw Error(p.name + " · " + (e as Error).message);
    } finally {
      visiting.delete(id);
    }
  }
  pending.forEach((_, id) => resolve(id));
  return values;
}
type Values = ReturnType<typeof evaluate>;
export function amount(formula: string, unit: Unit, values: Values) {
  return calculate(formula, unit, (id) => {
    const q = values.get(id);
    if (!q) throw Error("Unknown parameter " + id + ".");
    return q;
  }).value;
}
export function withSymbols(f: Formula, values: Values): Formula {
  const symbols: Record<string, number> = {};
  for (const s of [f.expression, f.second, f.third]) {
    for (const id of s?.toLowerCase().match(tokens) ?? []) {
      const q = values.get(id);
      if (q)
        symbols[id] = q.length
          ? q.value / unitScale(f)
          : q.angle
            ? (q.value * Math.PI) / 180
            : q.value;
    }
  }
  const { symbols: old, ...base } = f;
  return Object.keys(symbols).length ? { ...base, symbols } : base;
}
export type Target = {
  field: string;
  label: string;
  unit: Unit;
  value: number;
};
export function targets(it: Item): Target[] {
  const fields: Target[] = [];
  if (it.type === "Body")
    for (const [field, value] of Object.entries(it.dims)) {
      if (["Edge", "Face"].includes(field) || axisIndex(it.kind, field))
        continue;
      fields.push({
        field,
        label: field,
        value,
        unit: unitsFor(it.kind, field),
      });
    }
  if (it.type === "Sketch")
    it.rules.forEach((r, i) => {
      if (dimension(r.kind))
        fields.push({
          field: r.id,
          label: "#" + (i + 1) + " " + r.kind,
          value: r.value!,
          unit: r.kind === "Angle" ? "°" : "mm",
        });
    });
  for (const key of ["position", "rotation"] as const)
    it[key].forEach((value, i) =>
      fields.push({
        field: key + i,
        label: (key === "position" ? "Position " : "Rotate ") + "XYZ"[i],
        value,
        unit: key === "position" ? "mm" : "°",
      }),
    );
  return fields;
}
function assignments(
  items: Item[],
  bindings: Binding[],
  values: Values,
  checking = false,
) {
  if (!Array.isArray(bindings) || bindings.length > 2048)
    throw Error("Use up to 2,048 dimension links.");
  const fields = new Map(
    items.map((it) => [it.id, new Map(targets(it).map((t) => [t.field, t]))]),
  );
  const result = new Map<string, Map<string, number>>();
  for (const b of bindings) {
    const target = fields.get(b?.item)?.get(b?.field);
    if (!target)
      throw Error(
        "A linked dimension is missing. Remove its link in Parameters first.",
      );
    const map = result.get(b.item) ?? new Map<string, number>();
    if (map.has(b.field)) throw Error("Duplicate dimension link.");
    const name =
      items.find((it) => it.id === b.item)!.name + " · " + target.label;
    try {
      const n = amount(b.formula, target.unit, values);
      if (checking && n !== target.value)
        throw Error(
          "Driven by " + b.formula + ". Edit or unlink it in Parameters.",
        );
      if (Math.abs(n) > 100000) throw Error("Use a value within ±100,000.");
      map.set(b.field, n);
      result.set(b.item, map);
    } catch (e) {
      throw Error(name + " · " + (e as Error).message);
    }
  }
  return result;
}
export function verifyParameters({
  items,
  parameters,
  bindings,
}: Project["document"]) {
  const values = evaluate(parameters);
  assignments(items, bindings, values, true);
  for (const it of items)
    if (
      it.type === "Equation" &&
      JSON.stringify(it.formula.symbols) !==
        JSON.stringify(withSymbols(it.formula, values).symbols)
    )
      throw Error(
        it.name + " · Equation parameters disagree with this project.",
      );
}
export async function propagate(
  items: Item[],
  variables: Variables,
  solve: (s: Sketch) => Promise<Pick<Sketch, "entities">>,
  fit: (c: Curve) => Promise<WireData>,
  force = false,
) {
  const values = evaluate(variables.parameters);
  const links = assignments(items, variables.bindings, values);
  const next: Item[] = [];
  for (const original of items) {
    const map = links.get(original.id);
    let it = original;
    try {
      if (map) {
        const position = [...it.position] as Item["position"],
          rotation = [...it.rotation] as Item["rotation"];
        for (let i = 0; i < 3; i++) {
          position[i] = map.get("position" + i) ?? position[i];
          rotation[i] = map.get("rotation" + i) ?? rotation[i];
        }
        it = { ...it, position, rotation };
        if (it.type === "Body") {
          const dims = { ...it.dims };
          for (const key of Object.keys(dims))
            dims[key] = map.get(key) ?? dims[key];
          it = { ...it, dims };
        }
      }
      if (
        it.type === "Sketch" &&
        (force ||
          it.rules.some((r) => map?.has(r.id) && map.get(r.id) !== r.value))
      ) {
        const rules = it.rules.map((r) =>
          map?.has(r.id) ? { ...r, value: map.get(r.id)! } : r,
        );
        const { entities } = await solve({ ...it, rules });
        it = { ...it, entities, rules };
        verifyRules(it);
      }
      if (it.type === "Equation") {
        const formula = withSymbols(it.formula, values);
        if (
          force ||
          JSON.stringify(formula.symbols) !== JSON.stringify(it.formula.symbols)
        ) {
          it = { ...it, formula, segments: sample(formula) };
          if (it.cad) it = { ...it, cad: await fit(it) };
        }
      }
      next.push(
        it === original ? it : { ...it, modified: new Date().toISOString() },
      );
    } catch (e) {
      throw Error(it.name + " · " + (e as Error).message);
    }
  }
  validateGraph(next);
  return next;
}
