import { useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  LockKeyhole,
  Link2,
  Ruler,
} from "lucide-react";
import {
  relations,
  refName,
  references,
  accepts,
  key,
  lookup,
  dimension,
  measured,
  rule,
  ends,
  circle,
  position,
  type Reference,
  type Relation,
  type Rule,
  type Diagnosis,
  type Geometry,
} from "./constraints.ts";
import { parse, units, mul, add, dist, type Unit, type P } from "./geometry.ts";
import "./relations.css";
const rounded = (n: number) => String(Number(n.toFixed(6)));
const format = (v: number, k: Relation, unit: Unit) =>
  rounded(k === "Angle" ? v : v / units[unit]);
const suffix = (kind: Relation, unit: Unit) => (kind === "Angle" ? "°" : unit);
const parseValue = (s: string, k: Relation, u: Unit) =>
  parse(s, k === "Angle" ? "scalar" : u);
export function stateLabel(status?: Diagnosis) {
  if (!status) return "Solving…";
  return (
    (status.redundant.length
      ? "Over-constrained"
      : status.dof
        ? "Under-constrained"
        : "Fully constrained") +
    " · " +
    status.dof +
    " DOF"
  );
}
export type Highlight = { refs: Reference[]; kind: Relation; id?: string };
export function Relations({
  geometry: g,
  selected,
  status,
  unit,
  save,
  highlight,
  focus,
  warn,
}: {
  geometry: Geometry;
  selected: string;
  status?: Diagnosis;
  unit: Unit;
  save: (rules: Rule[]) => void;
  highlight: (info?: Highlight) => void;
  focus?: Highlight;
  warn: (s: string) => void;
}) {
  const [kind, type] = useState<Relation>("Distance"),
    [ids, pick] = useState<string[]>([]),
    [value, edit] = useState<string>(),
    [open, show] = useState(!g.rules.length);
  const es = useMemo(() => lookup(g.entities), [g.entities]);
  const options = useMemo(
    () =>
      g.entities.flatMap((e, i) =>
        references(e).map((r) => ({ r, id: key(r), name: refName(e, i, r) })),
      ),
    [g.entities],
  );
  const names = new Map(options.map((o) => [o.id, o.name]));
  const refs: Reference[] = [];
  const roles = relations[kind];
  const selectors = roles.map((_, i) => {
    const requested = accepts(kind, i, refs[0]).split("|");
    const valid = options.filter((o) => requested.includes(o.r.role));
    const match =
      valid.find((o) => o.id === ids[i]) ??
      valid.find(
        (o) => o.r.entity === selected && !refs.some((a) => key(a) === o.id),
      ) ??
      valid.find((o) => !refs.some((a) => key(a) === o.id));
    if (match) refs[i] = match.r;
    const title =
      kind === "Symmetry" && i === 2
        ? "Mirror axis"
        : kind === "Midpoint"
          ? i
            ? "Segment"
            : "Midpoint"
          : roles.length === 1
            ? "Reference"
            : "Reference " + (i + 1);
    return (
      <label key={i}>
        {title}
        <select
          aria-label={title}
          value={match?.id ?? ""}
          onFocus={() => highlight({ kind, refs: refs.filter(Boolean) })}
          onChange={(e) => {
            const next = refs.map((r) => (r ? key(r) : ""));
            next[i] = e.target.value;
            if (kind === "Equal" && i === 0) next.length = 1;
            pick(next);
            edit(undefined);
            highlight({
              kind,
              refs: next
                .map((k) => options.find((o) => o.id === k)?.r)
                .filter((v): v is Reference => !!v),
            });
          }}
        >
          {!match && <option value="">Choose {requested.join(" or ")}</option>}
          {valid.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
    );
  });
  const ready =
    roles.every((_, i) => !!refs[i]) &&
    new Set(refs.map(key)).size === roles.length;
  const input =
    value ??
    (ready && dimension(kind)
      ? format(measured(es, kind, refs), kind, unit)
      : "");
  function addRule() {
    try {
      if (!ready) throw Error("Select distinct references.");
      const v =
        dimension(kind) && value !== undefined
          ? parseValue(input, kind, unit)
          : undefined;
      const next = rule(es, kind, refs, v);
      save([...g.rules, next]);
      highlight(next);
    } catch (e) {
      warn((e as Error).message);
    }
  }
  return (
    <div className="relations">
      <div className="rel-summary">
        <strong>{status ? stateLabel(status) : "Checking constraints"}</strong>
        <span>{g.rules.length} constraints · click a label to edit</span>
      </div>
      {!!status?.redundant.length && (
        <p className="rel-redundant">
          Redundant constraints repeat an existing restriction. Remove the
          marked rows to resolve the overlap.
        </p>
      )}
      <button
        className="sk-action"
        onClick={() => {
          show(!open);
          highlight(undefined);
        }}
      >
        {open ? <ChevronDown /> : <ChevronRight />}New constraint
      </button>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addRule();
          }}
        >
          <label>
            Relation
            <select
              aria-label="Relation"
              value={kind}
              onChange={(e) => {
                type(e.target.value as Relation);
                pick([]);
                edit(undefined);
                highlight(undefined);
                warn("");
              }}
            >
              {Object.keys(relations).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {selectors}
          {dimension(kind) && (
            <label>
              Value · {suffix(kind, unit)}
              <input
                aria-label="Constraint value"
                value={input}
                onChange={(e) => edit(e.target.value)}
                onFocus={(e) => {
                  e.target.select();
                  highlight({ kind, refs: refs.filter(Boolean) });
                }}
              />
            </label>
          )}
          {!ready && (
            <p>
              Select distinct{" "}
              {roles
                .map((r) =>
                  r === "match" ? "matching geometry" : r.replace("|", " or "),
                )
                .join(", ")}{" "}
              references.
            </p>
          )}
          {kind === "Tangent" && (
            <p>
              Uses the full supporting line or circle. Check the contact
              location on finite edges.
            </p>
          )}
          {kind === "Fixed" && <p>Locks both coordinates of this point.</p>}
          {kind === "Angle" && (
            <p>
              Signed rotation from the first directed line to the second, in
              degrees.
            </p>
          )}
          <button className="sk-action" disabled={!ready}>
            <Plus />
            Add constraint
          </button>
        </form>
      )}
      <h4>Driving dimensions & relations</h4>
      {!g.rules.length && (
        <p>
          Pick geometry and add a relationship. Dimensions in this list update
          the connected geometry.
        </p>
      )}
      {g.rules.map((r, i) => {
        const [first, second] = r.refs;
        const side =
          r.kind === "Distance" &&
          es.get(first.entity)?.kind === "Rectangle" &&
          first.entity === second.entity &&
          first.index === 0;
        const name =
          side && second.index === 1
            ? "Width"
            : side && second.index === 3
              ? "Height"
              : r.kind;
        const label = i + 1 + " · " + name,
          over = status?.redundant.includes(r.id),
          dim = dimension(r.kind);
        const Icon = dim ? Ruler : r.kind === "Fixed" ? LockKeyhole : Link2;
        const text = dim ? format(r.value!, r.kind, unit) : "";
        return (
          <div
            className={
              "rel-row" +
              (focus?.id === r.id ? " active" : "") +
              (over ? " redundant" : "")
            }
            key={r.id}
            // Opening the list under a stationary pointer must not hide
            // the canvas dimensions before the first interaction.
            onPointerMove={() => {
              if (focus?.id !== r.id) highlight(r);
            }}
            onPointerLeave={() => highlight(undefined)}
          >
            <div>
              <Icon />
              <b>{label}</b>
              {dim && (
                <>
                  <input
                    id={"dim-" + r.id}
                    aria-label={"Dimension " + (i + 1)}
                    key={text + unit}
                    defaultValue={text}
                    onFocus={(e) => {
                      highlight(r);
                      e.target.select();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") {
                        e.target instanceof HTMLInputElement &&
                          (e.target.value = text);
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      const raw = e.currentTarget.value;
                      e.currentTarget.value = text;
                      if (raw === text) return;
                      try {
                        const v = parseValue(raw, r.kind, unit);
                        save(
                          g.rules.map((old) =>
                            old === r ? { ...r, value: v } : old,
                          ),
                        );
                      } catch (err) {
                        warn((err as Error).message);
                      }
                    }}
                  />
                  <small>{suffix(r.kind, unit)}</small>
                </>
              )}
              <button
                type="button"
                aria-label={"Remove constraint " + (i + 1)}
                title="Remove constraint"
                onClick={() => {
                  highlight(undefined);
                  save(g.rules.filter((old) => old !== r));
                }}
              >
                <Trash2 />
              </button>
            </div>
            <small>
              {over && <b>Redundant · </b>}
              {r.refs.map((a) => names.get(key(a))).join(" → ")}
            </small>
          </div>
        );
      })}
    </div>
  );
}
export function Overlays({
  g,
  screen,
  focus,
  unit,
  zoom,
}: {
  g: Geometry;
  screen: (p: P) => P;
  focus?: Highlight;
  unit: Unit;
  zoom: number;
}) {
  const es = lookup(g.entities);
  return (
    <g pointerEvents="none" className="rel-overlay">
      {g.rules.map((r, i) => {
        if (
          !dimension(r.kind) ||
          (!focus && i > 20) ||
          (focus && r.id !== focus.id) ||
          (!focus && ["X distance", "Y distance", "Angle"].includes(r.kind))
        )
          return null;
        const [a, b] = r.refs;
        let from: P, to: P;
        if (a.role === "point") {
          from = screen(position(es, a));
          to = screen(position(es, b));
        } else if (a.role === "line") {
          from = screen(ends(es, a)[0]);
          to = screen(ends(es, b)[1]);
        } else {
          const q = circle(es, a);
          from = screen(q.center);
          to = add(from, [q.r * zoom + 24, -q.r * zoom - 22]);
        }
        const signed = r.kind === "X distance" || r.kind === "Y distance";
        if (signed)
          to = r.kind === "X distance" ? [to[0], from[1]] : [from[0], to[1]];
        const length = dist(from, to);
        if (length < 36 && !focus) return null;
        const circular = a.role === "circle" || a.role === "size";
        const normal: P =
          circular || !length
            ? [0, 0]
            : mul([to[1] - from[1], from[0] - to[0]], 24 / length);
        if (normal[0] > 0 || (normal[1] < 0 && Math.abs(normal[0]) < 1e-6)) {
          normal[0] *= -1;
          normal[1] *= -1;
        }
        const p = add(from, normal),
          q = add(to, normal),
          mid = circular ? q : mul(add(p, q), 0.5);
        const label =
          (r.kind === "Radius" ? "R " : r.kind === "Diameter" ? "Ø " : "") +
          format(r.value!, r.kind, unit) +
          (r.kind === "Angle" ? "°" : "");
        const width = label.length * 7.5 + 18;
        return (
          <g key={r.id}>
            {r.kind !== "Angle" && (
              <path
                d={
                  "M" + from + " L" + p + " L" + q + (circular ? "" : " L" + to)
                }
                stroke="currentColor"
                fill="none"
                opacity=".85"
              />
            )}
            {[p, q].map(([x, y], idx) => (
              <circle key={idx} cx={x} cy={y} r="2" fill="currentColor" />
            ))}
            <g
              className="dim-edit"
              pointerEvents="all"
              data-dimension={i + 1}
              onPointerDown={(event) => {
                event.stopPropagation();
                event.preventDefault();
                const input = document.getElementById(
                  "dim-" + r.id,
                ) as HTMLInputElement | null;
                input?.focus({ preventScroll: true });
                input?.scrollIntoView({ block: "nearest" });
                input?.select();
              }}
            >
              <title>{"Edit dimension " + (i + 1)}</title>
              <rect
                x={mid[0] - width / 2}
                y={mid[1] - 11}
                width={width}
                height={22}
                rx="4"
                stroke="currentColor"
                fill="var(--bar)"
              />
              <text
                x={mid[0]}
                y={mid[1] + 4}
                textAnchor="middle"
                fill="currentColor"
              >
                {label}
              </text>
            </g>
          </g>
        );
      })}
      {focus?.refs.map((r, i) => {
        const e = es.get(r.entity);
        if (!e || !references(e).some((a) => key(a) === key(r))) return null;
        if (r.role === "line") {
          const [a, b] = ends(es, r).map(screen);
          return (
            <path
              key={i}
              d={"M" + a + "L" + b}
              stroke="currentColor"
              strokeWidth="4"
            />
          );
        }
        const center =
            r.role === "point" ? position(es, r) : circle(es, r).center,
          [x, y] = screen(center);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={r.role === "point" ? 5 : circle(es, r).r * zoom}
            stroke="currentColor"
            strokeWidth="2.5"
            fill="none"
          />
        );
      })}
    </g>
  );
}
