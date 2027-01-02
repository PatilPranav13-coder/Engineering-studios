import { useState, useEffect, useRef, useLayoutEffect, useMemo } from "react";
import * as L from "lucide-react";
import { changed, type Sketch, type Item, type Curve } from "../model.ts";
import { drivenPlate, freeCount, type Diagnosis } from "./constraints.ts";
import { resolveSketch } from "./client.ts";
import {
  Relations,
  Overlays,
  stateLabel,
  type Highlight,
} from "./Relations.tsx";
import { isSurface } from "../math.ts";
import { planes, projectCurve } from "./frame.ts";
import {
  type P,
  type Tool,
  type Entity,
  type Unit,
  counts,
  create,
  plate,
  validate,
  units,
  parse,
  outline,
  transform,
  add,
  sub,
  mul,
  dist,
  rad,
  turn,
} from "./geometry.ts";
import { corner } from "./corner.ts";
import { cut, targets, snap, type Target } from "./snap.ts";
import { checkSketch } from "../service.ts";
import type { Report } from "./profile.ts";
import "./sketch.css";
const icons = {
  Select: L.MousePointer2,
  Point: L.Dot,
  Line: L.Slash,
  Polyline: L.Waypoints,
  Rectangle: L.RectangleHorizontal,
  Circle: L.Circle,
  Arc: L.Radius,
  Ellipse: L.Orbit,
  Spline: L.Spline,
  Polygon: L.Hexagon,
  Slot: L.Pill,
  Text: L.Type,
  Trim: L.Scissors,
  Extend: L.MoveUpRight,
  Split: L.Split,
};
type Mode = keyof typeof icons;
const edits = ["Move", "Copy", "Rotate", "Scale", "Mirror", "Offset"] as const;
type Edit = (typeof edits)[number];
const fmt = (n: number) => String(Number(n.toFixed(6)));
const coord = (p: P) => p.map(fmt).join(",");
const hint: Partial<Record<Mode, string>> = {
  Select: "Pick an entity to edit or drag it to move",
  Arc: "Start, point on arc, end",
  Ellipse: "Centre, then corner of bounding box",
  Slot: "Pick the two end centres",
  Polygon: "Centre, then first vertex",
  Circle: "Centre, then a point on the rim",
  Rectangle: "Click two opposite corners to draw a rectangle",
  Polyline: "Add points · Enter to complete",
  Spline: "Add fit points · Enter to complete",
  Trim: "Click the line section to remove",
  Extend: "Click near the line end to extend",
  Split: "Click where you want to split a line",
};
function Numeric({
  label,
  value,
  unit,
  save,
}: {
  label: string;
  value: number;
  unit: Unit | "scalar";
  save: (value: string) => void;
}) {
  const text = fmt(value / (unit === "scalar" ? 1 : units[unit]));
  return (
    <label className="sk-field">
      {label}
      <input
        aria-label={label}
        key={text}
        defaultValue={text}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.value = text;
            e.currentTarget.blur();
          } else if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const n = e.target.value;
          if (n !== text) save(n);
          e.target.value = text;
        }}
      />
    </label>
  );
}
export function SketchEditor({
  initial,
  tutorial,
  endTutorial,
  items,
  apply,
  close,
}: {
  initial: Sketch;
  tutorial: boolean;
  endTutorial: () => void;
  items: Item[];
  apply: (s: Sketch) => Promise<void>;
  close: () => void;
}) {
  const [s, set] = useState(initial),
    [past, back] = useState<Sketch[]>([]),
    [future, forward] = useState<Sketch[]>([]);
  const [mode, choose] = useState<Mode>(
      initial.entities.length ? "Select" : "Rectangle",
    ),
    [selected, pick] = useState(""),
    [points, pending] = useState<P[]>([]),
    [construction, build] = useState(false);
  const [unit, unitSet] = useState<Unit>("mm"),
    [snaps, enable] = useState(true),
    [grid, showGrid] = useState(true);
  const [error, warn] = useState(""),
    [result, report] = useState<{ source: Sketch; value: Report }>(),
    [busy, checking] = useState(false);
  const [edit, operation] = useState<Edit>("Move"),
    [value, amount] = useState("10"),
    [dy, vertical] = useState("0");
  const [x, X] = useState("0"),
    [y, Y] = useState("0");
  const [cursor, hover] = useState<Target>(),
    [center, pan] = useState<P>([0, 0]),
    [zoom, magnify] = useState(5),
    [size, resize] = useState<P>([700, 500]);
  const canvas = useRef<SVGSVGElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ at: P; center: P; entity?: Entity } | null>(null);
  const [moving, ghost] = useState<Entity>();
  const entities = s.entities,
    choice = entities.find((e) => e.id === selected),
    drawing = Object.hasOwn(counts, mode),
    kind = mode as Tool;
  const lessonPoints: P[][] = [
    [
      [-40, -20],
      [40, 20],
    ],
    [
      [-25, 0],
      [-21, 0],
    ],
    [
      [25, 0],
      [29, 0],
    ],
  ];
  const expected = entities.length === 0 ? "Rectangle" : "Circle";
  const target =
    tutorial && mode === expected
      ? lessonPoints[entities.length]?.[points.length]
      : undefined;
  const lessonHint =
    entities.length >= 3
      ? "Choose Finish sketch to give the plate thickness."
      : mode !== expected
        ? "Choose " + expected + " in the left toolbar."
        : entities.length === 0
          ? points.length
            ? "Click the opposite corner to make an 80 × 40 mm plate."
            : "Click the blue target to place the first corner."
          : points.length
            ? "Click the rim to set an 8 mm diameter."
            : "Click the centre of hole " +
              entities.length +
              " on the blue target.";
  const [relations, showRelations] = useState(initial.rules.length > 0);
  const [focus, highlight] = useState<Highlight>();
  const diagnoses = useRef(new WeakMap<Sketch, Diagnosis>());
  const [solving, setSolving] = useState(false);
  const [lastCheck, setLastCheck] = useState<{
    source: Sketch;
    failed: boolean;
  }>();
  const current = s.rules.length
    ? diagnoses.current.get(s)
    : {
        dof: entities.reduce((sum, e) => sum + freeCount(e), 0),
        redundant: [],
      };
  useEffect(() => {
    if (!s.rules.length || diagnoses.current.has(s)) return;
    let active = true;
    setSolving(true);
    resolveSketch(s)
      .then((result) => {
        if (!active) return;
        diagnoses.current.set(s, {
          dof: result.dof,
          redundant: result.redundant,
        });
        setLastCheck({ source: s, failed: false });
      })
      .catch((e) => {
        if (active) {
          setLastCheck({ source: s, failed: true });
          warn(e.message);
        }
      })
      .finally(() => {
        if (active) setSolving(false);
      });
    return () => {
      active = false;
    };
  }, [s]);
  const guides = items.filter(
    (it): it is Curve => it.type === "Equation" && !isSurface(it.formula),
  );
  const guide = guides.find((c) => s.dependencies.includes(c.id));
  const refs = useMemo(
    () => [...s.boundary, ...(guide ? projectCurve(guide, s) : [])],
    [s, guide],
  );
  const paths = useMemo(() => entities.map(outline), [entities]);
  const baseTargets = useMemo(() => targets(entities, refs), [entities, refs]);
  const targetsHere = useMemo(
    () =>
      points.length > 1 && (mode === "Polyline" || mode === "Spline")
        ? {
            ...baseTargets,
            points: [...baseTargets.points, { p: points[0], label: "Close" }],
          }
        : baseTargets,
    [baseTargets, points, mode],
  );
  const [other, pair] = useState(""),
    [cornerValue, setCorner] = useState("2");
  const partner = entities.find((e) => e.id === other && e.id !== selected);
  function join(style: "Fillet" | "Chamfer") {
    if (!choice || !partner) return;
    const [first, second, bridge] = corner(
      choice,
      partner,
      style,
      parse(cornerValue, unit),
    );
    store(
      {
        entities: [
          ...entities.map((e) =>
            e === choice ? first : e === partner ? second : e,
          ),
          bridge,
        ],
      },
      bridge.id,
    );
    pair("");
  }
  const scale = units[unit],
    measure = (v: number) => fmt(v / scale);
  const [w, h] = size,
    half = mul(size, 0.5);
  const screen = (p: P): P => [
    w / 2 + (p[0] - center[0]) * zoom,
    h / 2 - (p[1] - center[1]) * zoom,
  ];
  const world = (p: P): P => [
    center[0] + (p[0] - w / 2) / zoom,
    center[1] - (p[1] - h / 2) / zoom,
  ];
  const path = (ps: P[]) => ps.map((p) => coord(screen(p))).join(" ");
  const o = screen([0, 0]),
    step = scale * 10 ** Math.floor(Math.log10(80 / zoom / scale)),
    space = step * zoom;
  function fit() {
    const box = canvas.current!.getBoundingClientRect();
    const coords = [...paths, ...refs].flat();
    if (!coords.length) {
      pan([0, 0]);
      magnify(Math.min(box.width / 150, box.height / 100));
      return;
    }
    const min: P = [Infinity, Infinity],
      max: P = [-Infinity, -Infinity];
    for (const p of coords)
      for (const i of [0, 1]) {
        min[i] = Math.min(min[i], p[i]);
        max[i] = Math.max(max[i], p[i]);
      }
    pan(mul(add(min, max), 0.5));
    magnify(
      Math.max(
        0.0001,
        Math.min(
          300,
          (box.width * 0.78) / Math.max(1, max[0] - min[0]),
          (box.height * 0.76) / Math.max(1, max[1] - min[1]),
        ),
      ),
    );
  }
  useLayoutEffect(() => {
    const el = canvas.current!;
    dialog.current!.showModal();
    const obs = new ResizeObserver(([entry]) =>
      resize([entry.contentRect.width, entry.contentRect.height]),
    );
    obs.observe(el);
    fit();
    el.focus();
    return () => {
      obs.disconnect();
      dialog.current?.close();
    };
  }, []);
  function attempt(fn: () => void) {
    try {
      warn("");
      fn();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Invalid geometry.");
    }
  }
  function switchTool(tool: Mode, id = "") {
    if (tool !== "Select") showRelations(false);
    highlight(undefined);
    choose(tool);
    pick(id);
    pending([]);
    warn("");
    ghost(undefined);
    drag.current = null;
  }
  function store(delta: Partial<Sketch>, id = selected) {
    if (
      delta.entities &&
      delta.entities.reduce((n, e) => n + e.points.length, 0) > 4096
    )
      throw Error("Limit the sketch to 4,096 control points.");
    if ((delta.entities ?? entities).length > 512)
      throw Error("Limit sketches to 512 entities.");
    if (solving || busy) return;
    const next = changed(s, delta);
    function accept(sk: Sketch, status?: Diagnosis) {
      if (!sk.entities.length) showRelations(false);
      if (status) diagnoses.current.set(sk, status);
      set(sk);
      pick(id);
      back([...past.slice(-79), s]);
      forward([]);
      warn("");
      highlight(undefined);
    }
    if (!next.rules.length) {
      accept(next);
      return;
    }
    if (
      next.rules.some((r) =>
        r.refs.some((p) => !next.entities.some((e) => e.id === p.entity)),
      )
    ) {
      warn(
        "Remove the related constraints before deleting or cutting this entity.",
      );
      return;
    }
    if (!delta.rules && !delta.entities && current) {
      accept(next, current);
      return;
    }
    setSolving(true);
    warn("");
    resolveSketch(next, delta.rules ? undefined : s.entities)
      .then(({ entities, rules, dof, redundant }) => {
        accept({ ...next, entities, rules }, { dof, redundant });
      })
      .catch((e) => {
        warn(e.message);
        highlight(undefined);
      })
      .finally(() => setSolving(false));
  }
  function undo(redo = false) {
    const list = redo ? future : past,
      prev = list.at(-1);
    if (!prev) return;
    set(prev);
    switchTool("Select");
    if (redo) {
      forward(future.slice(0, -1));
      back([...past, s]);
    } else {
      back(past.slice(0, -1));
      forward([...future, s]);
    }
  }
  function modify(e: Entity) {
    validate(e);
    store({ entities: entities.map((i) => (i.id === e.id ? e : i)) });
  }
  function remove() {
    if (choice)
      attempt(() =>
        store({ entities: entities.filter((i) => i !== choice) }, ""),
      );
  }
  function complete(ps: P[]) {
    const e = validate(create(kind, ps, construction));
    store({ entities: [...entities, e] }, e.id);
    switchTool("Select", e.id);
  }
  function place(p: P) {
    if (tutorial && (!target || dist(p, target) > 1e-6 || construction))
      throw Error(
        construction
          ? "Turn off Construction for a solid profile."
          : "Follow the blue target or choose End tutorial to draw freely.",
      );
    const ps = [...points, p];
    if (!counts[kind] && ps.length > 512)
      throw Error("Complete the path before adding another point.");
    if (
      ps.length === counts[kind] ||
      (!counts[kind] && ps.length >= 4 && dist(p, points[0]) < 1e-7)
    )
      complete(ps);
    else pending(ps);
  }
  function transformSelected() {
    if (!choice) return;
    const v = parse(
      value,
      edit === "Scale" || edit === "Rotate" ? "scalar" : unit,
    );
    const e = transform(
      choice,
      edit,
      v,
      edit === "Copy" || edit === "Move" ? parse(dy, unit) : 0,
      edit === "Mirror" ? [v, 0] : choice.points[0],
    );
    if (e.id !== selected) store({ entities: [...entities, e] }, e.id);
    else modify(e);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (solving || busy) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        if (["z", "y"].includes(e.key.toLowerCase())) {
          e.preventDefault();
          undo(e.shiftKey || e.key.toLowerCase() === "y");
        }
        return;
      }
      if (e.key === "Escape") switchTool("Select");
      if (e.key === "Delete" || e.key === "Backspace") remove();
      if (e.key === "Enter" && drawing && counts[kind] === 0)
        attempt(() => complete(points));
      if (e.key.toLowerCase() === "f") fit();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function local(e: React.MouseEvent): P {
    const box = canvas.current!.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  }
  function pointer(e: React.MouseEvent) {
    const p = world(local(e));
    if (target && dist(p, target) * zoom <= 17)
      return { p: target, label: "Tutorial" };
    return snaps && drawing && !e.altKey
      ? snap(p, targetsHere, 9 / zoom, grid ? step : 0, points.at(-1))
      : { p, label: "" };
  }
  function down(e: React.PointerEvent<SVGSVGElement>) {
    const el = e.currentTarget;
    el.focus();
    el.setPointerCapture(e.pointerId);
    const at = local(e);
    if (e.button === 1 || e.button === 2 || e.shiftKey) {
      drag.current = { at, center };
      return;
    }
    attempt(() => {
      if (drawing) {
        place(pointer(e).p);
        return;
      }
      const id =
        (e.target as SVGElement)
          .closest("[data-id]")
          ?.getAttribute("data-id") ?? "";
      const ent = entities.find((i) => i.id === id);
      if (mode === "Trim" || mode === "Split" || mode === "Extend") {
        if (!ent) throw Error("Pick a line on the canvas.");
        const pieces = cut(ent, entities, world(at), mode);
        store(
          { entities: entities.flatMap((i) => (i === ent ? pieces : [i])) },
          pieces[0]?.id,
        );
        return;
      }
      pick(id);
      if (ent && !relations) drag.current = { at, center, entity: ent };
    });
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    hover(pointer(e));
    if (!d) return;
    const [dx, dy] = sub(local(e), d.at);
    if (d.entity) {
      if (Math.hypot(dx, dy) > 2)
        attempt(() =>
          ghost(transform(d.entity!, "Move", dx / zoom, -dy / zoom)),
        );
      else ghost(undefined);
    } else pan(add(d.center, [-dx / zoom, dy / zoom]));
  }
  function zoomBy(f: number, anchor = half) {
    const z = Math.max(0.0001, Math.min(5000, zoom * f)),
      p = world(anchor);
    pan(add(p, mul(sub(center, p), zoom / z)));
    magnify(z);
  }
  function preview() {
    if (!drawing || !cursor) return;
    const ps = [...points, cursor.p];
    try {
      if (counts[kind] > ps.length) return ps;
      return outline(validate(create(kind, ps, construction)));
    } catch {
      return ps;
    }
  }
  const rubber = preview();
  const summary = result?.source === s ? result.value : undefined;
  function field(
    label: string,
    n: number,
    change: (v: number) => void,
    u: Unit | "scalar" = unit,
  ) {
    return (
      <Numeric
        key={label + selected + u}
        label={label}
        value={n}
        unit={u}
        save={(v) => attempt(() => change(parse(v, u)))}
      />
    );
  }
  function dimensions(e: Entity) {
    const a = e.points[0],
      b = e.points[1],
      pt = screen(a);
    let v: P | undefined,
      text = "";
    if (e.kind === "Rectangle") {
      v = screen(add(a, turn([e.width!, 0], rad * e.angle!)));
      text = measure(e.width!) + " × " + measure(e.height!);
    }
    if (e.kind === "Line") {
      v = screen(b);
      text = measure(dist(a, b));
    }
    if (e.kind === "Circle") {
      v = screen(add(a, [e.radius!, 0]));
      text = "Ø " + measure(2 * e.radius!);
    }
    if (!v) return;
    const mid = mul(add(pt, v), 0.5),
      width = text.length * 7.5 + 20;
    return (
      <g pointerEvents="none" transform={"translate(" + coord(mid) + ")"}>
        <rect
          x={-width / 2}
          y={-32}
          width={width}
          height="23"
          rx="4"
          fill="var(--active)"
          stroke="var(--accent)"
        />
        <text textAnchor="middle" y="-16" fill="var(--text)">
          {text}
        </text>
      </g>
    );
  }
  return (
    <dialog
      className={"sketch" + (relations ? " relations-open" : "")}
      aria-busy={solving}
      inert={solving || busy}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        switchTool("Select");
      }}
    >
      <div className="sk-head">
        <L.PencilRuler />
        <strong>{s.name}</strong>
        <select
          aria-label="Sketch plane"
          value={s.plane}
          onChange={(e) => {
            const plane = e.target.value as keyof typeof planes;
            store(
              (plane as string) === "Face"
                ? {
                    plane: "Face",
                    position: initial.position,
                    rotation: initial.rotation,
                    boundary: initial.boundary,
                  }
                : {
                    plane,
                    position: [0, 0, 0],
                    rotation: planes[plane],
                    boundary: [],
                  },
            );
          }}
        >
          {initial.plane === "Face" && (
            <option value="Face">Face snapshot</option>
          )}
          {Object.keys(planes).map((p) => (
            <option value={p} key={p}>
              {p} plane
            </option>
          ))}
        </select>
        <select
          aria-label="Sketch units"
          value={unit}
          onChange={(e) => unitSet(e.target.value as Unit)}
        >
          {Object.keys(units).map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <button
          title="Undo sketch edit"
          disabled={!past.length}
          onClick={() => undo()}
        >
          <L.Undo2 />
        </button>
        <button
          title="Redo sketch edit"
          disabled={!future.length}
          onClick={() => undo(true)}
        >
          <L.Redo2 />
        </button>
        <button
          title="Constraints"
          aria-label="Constraints"
          className={
            "rel-status " +
            (relations ? "on " : "") +
            (current?.redundant.length
              ? "over"
              : current?.dof === 0 && entities.length
                ? "solved"
                : "")
          }
          disabled={!entities.length || !!points.length}
          onClick={() => {
            switchTool("Select", selected);
            showRelations(!relations);
          }}
        >
          <L.Link2 />
          {entities.length > 0 && (
            <span className="rel-caption">Constraints · </span>
          )}
          {!entities.length
            ? "Constraints"
            : lastCheck?.source === s && lastCheck.failed
              ? "Solver error"
              : solving
                ? "Solving…"
                : stateLabel(current)}
        </button>
        <span style={{ flex: 1 }} />
        <button onClick={close}>Discard</button>
        <button
          className="sk-finish"
          disabled={
            busy ||
            !entities.length ||
            !!points.length ||
            !current ||
            (tutorial && entities.length < 3)
          }
          onClick={async () => {
            checking(true);
            warn("");
            try {
              await apply(s);
            } catch (e) {
              warn(
                e instanceof Error ? e.message : "Could not rebuild the model.",
              );
            } finally {
              checking(false);
            }
          }}
        >
          <L.Check />
          Finish sketch
        </button>
      </div>
      <div className="sk-left">
        <h4>Draw</h4>
        <div className="sk-tools">
          {(Object.keys(icons) as Mode[]).map((m) => {
            const Icon = icons[m];
            return (
              <button
                key={m}
                className={mode === m ? "on" : ""}
                onClick={() => switchTool(m)}
              >
                <Icon />
                {m}
              </button>
            );
          })}
        </div>
        <button
          className={construction ? "on" : ""}
          onClick={() => build(!construction)}
          aria-pressed={construction}
        >
          <L.ScanLine />
          Construction
        </button>
        <h4>Entities · {entities.length}</h4>
        <div className="sk-list">
          {entities.map((e, i) => {
            const Icon = icons[e.kind];
            return (
              <button
                key={e.id}
                className={selected === e.id ? "on" : ""}
                onClick={() => switchTool("Select", e.id)}
              >
                <Icon />
                {e.kind} {i + 1}
                {e.construction && <L.ScanLine />}
              </button>
            );
          })}
          {!entities.length && (
            <p>Choose a drawing tool or load the mounting plate.</p>
          )}
        </div>
      </div>
      <div className="sk-stage">
        <svg
          ref={canvas}
          tabIndex={0}
          aria-label="Sketch canvas"
          className="sk-canvas"
          style={{ cursor: mode === "Select" ? "default" : "crosshair" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => {
            if (moving) attempt(() => modify(moving));
            ghost(undefined);
            drag.current = null;
          }}
          onPointerCancel={() => {
            ghost(undefined);
            drag.current = null;
          }}
          onContextMenu={(e) => e.preventDefault()}
          onPointerLeave={() => hover(undefined)}
          onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, local(e))}
        >
          <defs>
            <pattern
              id="skGrid"
              width={space}
              height={space}
              x={o[0]}
              y={o[1]}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={"M " + space + " 0 H0 V" + space}
                fill="none"
                stroke="var(--border)"
                strokeWidth="1.1"
              />
            </pattern>
          </defs>
          {grid && <rect width="100%" height="100%" fill="url(#skGrid)" />}
          <path d={"M0 " + o[1] + " H" + w} stroke="#d56668" opacity=".7" />
          <path d={"M" + o[0] + " 0 V" + h} stroke="#40ad85" opacity=".75" />
          <circle
            cx={o[0]}
            cy={o[1]}
            r="4"
            fill="var(--bg)"
            stroke="var(--muted)"
          />
          {refs.map((ps, i) => (
            <polyline
              key={i}
              points={path(ps)}
              stroke={i < s.boundary.length ? "var(--muted)" : "#df9d42"}
              strokeWidth="1.4"
              strokeDasharray="6 4"
              fill="none"
            />
          ))}
          {entities.map((ent, i) => {
            const e = moving?.id === ent.id ? moving : ent,
              active = e.id === selected,
              ps = e === ent ? paths[i] : outline(e),
              a = screen(ps[0]),
              d = path(ps);
            return (
              <g
                data-id={e.id}
                key={e.id}
                className={
                  "sk-entity" +
                  (active ? " chosen" : "") +
                  (e.construction ? " guide" : "")
                }
                fill="none"
              >
                {e.kind === "Text" ? (
                  <text
                    transform={
                      "translate(" + coord(a) + ") rotate(" + -e.angle! + ")"
                    }
                    fill="currentColor"
                    fontSize={e.height! * zoom}
                  >
                    {e.text}
                  </text>
                ) : e.kind === "Point" ? (
                  <circle cx={a[0]} cy={a[1]} r="4" fill="currentColor" />
                ) : (
                  <>
                    <polyline
                      points={d}
                      stroke="transparent"
                      strokeWidth="14"
                    />
                    <polyline
                      points={d}
                      stroke="currentColor"
                      strokeWidth={active ? 2.5 : 1.8}
                      strokeDasharray={e.construction ? "8 5" : undefined}
                    />
                  </>
                )}
                {active &&
                  e.points.map((p, i) => {
                    const [x, y] = screen(p);
                    return (
                      <rect
                        key={i}
                        x={x - 3}
                        y={y - 3}
                        width="6"
                        height="6"
                        fill="var(--bg)"
                        stroke="currentColor"
                      />
                    );
                  })}
              </g>
            );
          })}
          {!relations && choice && dimensions(moving ?? choice)}
          {relations && (
            <Overlays
              g={s}
              focus={focus}
              unit={unit}
              zoom={zoom}
              screen={screen}
            />
          )}
          {rubber && (
            <polyline
              points={path(rubber)}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
              strokeDasharray="5 3"
              pointerEvents="none"
            />
          )}
          {cursor && drawing && (
            <g
              transform={"translate(" + coord(screen(cursor.p)) + ")"}
              stroke="var(--accent)"
              pointerEvents="none"
            >
              <path d="M-10 0H10 M0 -10V10" />
              {cursor.label && (
                <>
                  <rect x="-5" y="-5" width="10" height="10" fill="none" />
                  <text x="10" y="-10" stroke="none" fill="var(--text)">
                    {cursor.label}
                  </text>
                </>
              )}
            </g>
          )}
          {target && (
            <g
              transform={"translate(" + coord(screen(target)) + ")"}
              className="plate-target"
            >
              <circle
                r={14}
                fill="#207af236"
                stroke="#3996ff"
                strokeWidth="2"
              />
              <circle r={5} fill="#207af2" stroke="white" strokeWidth="1.5" />
            </g>
          )}
        </svg>
        <div className="sk-float">
          <button title="Fit sketch (F)" onClick={fit}>
            <L.Maximize />
          </button>
          <button title="Zoom in" onClick={() => zoomBy(1.3)}>
            <L.Plus />
          </button>
          <button title="Zoom out" onClick={() => zoomBy(1 / 1.3)}>
            <L.Minus />
          </button>
          <button className={grid ? "on" : ""} onClick={() => showGrid(!grid)}>
            <L.Grid3X3 />
            Grid
          </button>
          <button className={snaps ? "on" : ""} onClick={() => enable(!snaps)}>
            <L.Magnet />
            Snap
          </button>
        </div>
        <div className={"sk-hint" + (error ? " bad" : "")} role="status">
          {error ||
            (tutorial
              ? lessonHint
              : relations
                ? "Edit a dimension and press Enter · F to fit"
                : mode === "Rectangle" && points.length
                  ? "Click the opposite corner · Esc to cancel"
                  : mode === "Select" &&
                      choice &&
                      ["Rectangle", "Circle", "Polygon", "Ellipse"].includes(
                        choice.kind,
                      )
                    ? "Edit the dimensions or choose Finish sketch, then Extrude"
                    : hint[mode]) ||
            "Pick a point or enter coordinates"}
        </div>
      </div>

      {relations && entities.length > 0 ? (
        <div className="sk-right">
          <Relations
            geometry={s}
            selected={selected}
            unit={unit}
            status={current}
            save={(rules) => attempt(() => store({ rules }))}
            focus={focus}
            highlight={highlight}
            warn={warn}
          />
        </div>
      ) : (
        <div className="sk-right" key={mode + selected}>
          {tutorial && (
            <div className="plate-step">
              <strong>
                {entities.length
                  ? "2 / 4 · Add two holes"
                  : "1 / 4 · Sketch a plate"}
              </strong>
              <p>{lessonHint}</p>
              {target && (
                <button
                  className="sk-action"
                  onClick={() => attempt(() => place(target))}
                >
                  Place at {target.join(", ")} mm
                </button>
              )}
              {!target && entities.length < 3 && (
                <button
                  className="sk-action"
                  onClick={() => switchTool(expected)}
                >
                  Use {expected}
                </button>
              )}
              <button onClick={endTutorial}>End tutorial</button>
            </div>
          )}
          <h4>Profile</h4>
          <button
            className="sk-action"
            disabled={busy || !entities.length}
            onClick={async () => {
              warn("");
              checking(true);
              try {
                report({ source: s, value: await checkSketch(s) });
              } catch (e) {
                warn(String(e));
              } finally {
                checking(false);
              }
            }}
          >
            <L.Scan />
            {busy ? "Checking…" : "Check profile"}
          </button>
          {summary && (
            <div className="sk-report">
              <div>
                {summary.closed} closed · {summary.open} open
              </div>
              <div>
                Length {measure(summary.length)} {unit}
              </div>
              {summary.area !== undefined && (
                <div>
                  Area {fmt(summary.area / scale ** 2)} {unit}²
                </div>
              )}
              {summary.closed > 1 && summary.area === undefined && (
                <p>Loops checked separately. Combined area unavailable.</p>
              )}
            </div>
          )}

          {drawing && (
            <>
              <h4>
                {kind} · Point {points.length + 1}
              </h4>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  attempt(() => place([parse(x, unit), parse(y, unit)]));
                }}
              >
                <label className="sk-field">
                  X
                  <input
                    aria-label="Point X"
                    value={x}
                    onChange={(e) => X(e.target.value)}
                  />
                </label>
                <label className="sk-field">
                  Y
                  <input
                    aria-label="Point Y"
                    value={y}
                    onChange={(e) => Y(e.target.value)}
                  />
                </label>
                <button className="sk-action">
                  <L.Plus />
                  Place point
                </button>
              </form>
              {!counts[kind] && (
                <button
                  className="sk-action"
                  disabled={points.length < 2}
                  onClick={() => attempt(() => complete(points))}
                >
                  Complete {kind.toLowerCase()}
                </button>
              )}
              <button onClick={() => switchTool("Select")}>
                Cancel drawing
              </button>
              <p>
                Dimensions accept mm, cm, m, in and ft. Hold Alt to bypass
                snaps.
              </p>
            </>
          )}
          {choice && (
            <>
              <h4>
                {choice.kind} · {unit}
              </h4>
              {choice.points.map((p, i) => (
                <div key={i}>
                  {p.map((n, k) =>
                    field(
                      (k ? "Y" : "X") +
                        (choice.points.length === 1 ? "" : " " + (i + 1)),
                      n,
                      (v) => {
                        const pts = choice.points.map((a) => [...a] as P);
                        pts[i][k] = v;
                        modify({ ...choice, points: pts });
                      },
                    ),
                  )}
                </div>
              ))}
              {(["width", "height", "radius", "angle", "sides"] as const).map(
                (k) =>
                  choice[k] === undefined
                    ? null
                    : field(
                        choice.kind === "Ellipse"
                          ? k === "width"
                            ? "X radius"
                            : k === "height"
                              ? "Y radius"
                              : "Angle °"
                          : choice.kind === "Slot" && k === "radius"
                            ? "End radius"
                            : k === "angle"
                              ? "Angle °"
                              : k[0].toUpperCase() + k.slice(1),
                        choice[k],
                        (v) => modify({ ...choice, [k]: v }),
                        k === "angle" || k === "sides" ? "scalar" : unit,
                      ),
              )}
              {choice.kind === "Line" &&
                field(
                  "Length",
                  dist(choice.points[0], choice.points[1]),
                  (v) => {
                    if (v <= 0) throw Error("Use a positive length.");
                    modify(
                      transform(
                        choice,
                        "Scale",
                        v / dist(choice.points[0], choice.points[1]),
                      ),
                    );
                  },
                )}
              {choice.kind === "Rectangle" && (
                <>
                  <div className="sk-pair">
                    {(["Fillet", "Chamfer"] as const).map((style) => (
                      <button
                        key={style}
                        className={choice.style === style ? "on" : ""}
                        onClick={() =>
                          attempt(() =>
                            modify({
                              ...choice,
                              style,
                              corner:
                                choice.corner ||
                                Math.min(
                                  3,
                                  choice.width! / 4,
                                  choice.height! / 4,
                                ),
                            }),
                          )
                        }
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                  {field(
                    choice.style === "Fillet"
                      ? "Fillet radius"
                      : "Chamfer size",
                    choice.corner!,
                    (v) => modify({ ...choice, corner: v }),
                  )}
                </>
              )}
              {choice.kind === "Text" && (
                <label className="sk-field">
                  Label
                  <input
                    key={choice.id + choice.text}
                    defaultValue={choice.text}
                    maxLength={120}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    onBlur={(e) => {
                      const text = e.target.value;
                      attempt(() => modify({ ...choice, text }));
                      e.target.value = choice.text!;
                    }}
                  />
                </label>
              )}
              <button
                className={choice.construction ? "on" : ""}
                onClick={() =>
                  modify({ ...choice, construction: !choice.construction })
                }
              >
                <L.ScanLine />
                {choice.construction ? "Use as profile" : "Make construction"}
              </button>
              {choice.kind === "Line" &&
                entities.some((e) => e.kind === "Line" && e !== choice) && (
                  <>
                    <h4>Joined corner</h4>
                    <select
                      aria-label="Joining line"
                      value={partner?.id ?? ""}
                      onChange={(e) => pair(e.target.value)}
                    >
                      <option value="">Choose second line</option>
                      {entities.map(
                        (e, i) =>
                          e !== choice &&
                          e.kind === "Line" && (
                            <option key={e.id} value={e.id}>
                              Line {i + 1}
                            </option>
                          ),
                      )}
                    </select>
                    <label className="sk-field">
                      Size
                      <input
                        aria-label="Corner size"
                        value={cornerValue}
                        onChange={(e) => setCorner(e.target.value)}
                      />
                    </label>
                    <div className="sk-pair">
                      {(["Fillet", "Chamfer"] as const).map((style) => (
                        <button
                          key={style}
                          disabled={!partner}
                          onClick={() => attempt(() => join(style))}
                        >
                          {style}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              <h4>Modify</h4>
              <div className="sk-mods">
                {edits.map((k) => (
                  <button
                    key={k}
                    className={edit === k ? "on" : ""}
                    onClick={() => {
                      operation(k);
                      amount(
                        k === "Scale"
                          ? "2"
                          : k === "Rotate"
                            ? "45"
                            : k === "Mirror"
                              ? "0"
                              : "10",
                      );
                      vertical("0");
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  attempt(transformSelected);
                }}
              >
                <label className="sk-field">
                  {edit === "Scale"
                    ? "Factor"
                    : edit === "Rotate"
                      ? "Angle °"
                      : edit === "Mirror"
                        ? "Axis X"
                        : edit === "Offset"
                          ? "Distance"
                          : "Δ X"}
                  <input
                    aria-label="Transform value"
                    value={value}
                    onChange={(e) => amount(e.target.value)}
                  />
                </label>
                {(edit === "Move" || edit === "Copy") && (
                  <label className="sk-field">
                    Δ Y
                    <input
                      aria-label="Transform Y"
                      value={dy}
                      onChange={(e) => vertical(e.target.value)}
                    />
                  </label>
                )}
                <button className="sk-action">
                  Apply {edit.toLowerCase()}
                </button>
              </form>
              <button onClick={remove}>
                <L.Trash2 />
                Delete
              </button>
            </>
          )}
          {!tutorial &&
            !choice &&
            (!drawing || (!entities.length && !points.length)) && (
              <>
                <h4>Sketch setup</h4>
                {!entities.length && (
                  <button
                    className="sk-action"
                    onClick={() => {
                      const g = drivenPlate();
                      switchTool("Select", g.entities[0].id);
                      store(g, g.entities[0].id);
                      pan([0, 0]);
                      magnify(Math.min((w - 60) / 148, h / 107));
                      showRelations(true);
                    }}
                  >
                    <L.Link2 />
                    Constrained plate
                  </button>
                )}
                {!entities.length && (
                  <button
                    className="sk-action"
                    onClick={() => {
                      const es = plate();
                      switchTool("Select", es[0].id);
                      store({ entities: es }, es[0].id);
                      pan([0, 0]);
                      magnify(Math.min(w / 142, h / 102));
                    }}
                  >
                    <L.Component />
                    Mounting plate
                  </button>
                )}
                <p>
                  Click to draw. Shift-drag to pan and scroll to zoom. Press Esc
                  to cancel the current tool.
                </p>
                {s.plane === "Face" && (
                  <p>
                    This plane and outline capture the selected face at
                    creation.
                  </p>
                )}
              </>
            )}
          {guides.length > 0 && (
            <>
              <h4>Equation guide</h4>
              <select
                aria-label="Equation guide"
                value={s.dependencies[0] ?? ""}
                onChange={(e) =>
                  store({
                    dependencies: e.target.value ? [e.target.value] : [],
                  })
                }
              >
                <option value="">None</option>
                {guides.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <p>
                Projected reference only. Changing the equation updates this
                guide.
              </p>
            </>
          )}
        </div>
      )}
      <div className="sk-foot">
        <b>{mode}</b>
        <span>
          {s.plane} · {unit}
        </span>
        <span>{grid ? "Grid " + measure(step) + " " + unit : "Grid off"}</span>
        <span>
          {cursor
            ? "X " + measure(cursor.p[0]) + "   Y " + measure(cursor.p[1])
            : " "}
        </span>
        <span>{cursor?.label}</span>
      </div>
    </dialog>
  );
}
