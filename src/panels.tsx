import {
  accepts,
  unitsFor,
  axisIndex,
  roles,
  isOperation,
  type Operation,
} from "./operations.ts";
import { useState, useEffect, useMemo } from "react";
import {
  Plane,
  PencilRuler,
  Box,
  Cylinder,
  Globe,
  Disc,
  SquareFunction,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  Shapes,
  Check,
  X,
  Move3d,
  Rotate3d,
  SlidersHorizontal,
} from "lucide-react";
import {
  changed,
  curve,
  palette,
  type Sketch,
  type Item,
  type Solid,
  type Curve,
  type Project,
} from "./model.ts";
import type { Display, Vector } from "./kernel.ts";
import type { Hit } from "./scene.ts";
import { isSurface, isSpatial, title } from "./math.ts";
export { Designer } from "./Designer.tsx";
export function SymbolIcon({ it }: { it: Item }) {
  const Icon =
    it.type === "Sketch"
      ? PencilRuler
      : it.type === "Equation"
        ? SquareFunction
        : it.kind === "Box" || it.kind === "Flange"
          ? Box
          : it.kind === "Sphere"
            ? Globe
            : it.kind === "Cylinder"
              ? Cylinder
              : Disc;
  return <Icon size={16} color={it.color} />;
}
import {
  Braces,
  ListTree,
  History,
  ChevronUp,
  CirclePause,
  CirclePlay,
  Undo2,
  FastForward,
  RefreshCw,
  Link2,
} from "lucide-react";
import { type Action } from "./history.ts";
import { targets } from "./parameters.ts";
export function Tree({
  groupVisibility,
  p,
  ids,
  select,
  toggle,
  context,
  design,
  draw,
  parameters,
  act,
  inactive,
  active,
  busy,
}: {
  p: Project;
  ids: string[];
  select: (id: string, multi: boolean) => void;
  toggle: (it: Item) => void;
  groupVisibility: (members: string[], visible: boolean) => void;
  context: (it: Item, x: number, y: number) => void;
  design: (it: Curve) => void;
  draw: (it: Sketch) => void;
  parameters: () => void;
  act: (command: Action | "Recompute") => void;
  inactive: Map<string, string>;
  active: Item[];
  busy: boolean;
}) {
  const groups = [
    ...new Set(
      p.document.items.flatMap((it) =>
        it.type === "Body" && it.component ? [it.component] : [],
      ),
    ),
  ];
  const [grouped, group] = useState(groups.length > 0),
    [collapsed, set] = useState<string[]>([]);
  const { items, bindings, suppressed, rollback } = p.document;
  const index = items.findIndex((i) => i.id === ids.at(-1)),
    selected = items[index],
    paused = selected && suppressed.includes(selected.id);
  function row(it: Item) {
    const stage = inactive.get(it.id);
    const shown = active.find((i) => i.id === it.id)?.visible ?? false;
    const linked = bindings.filter((b) => b.item === it.id);
    const sub =
      it.type === "Body"
        ? it.kind
        : it.type === "Sketch"
          ? it.plane + " sketch"
          : (it.formula.kind ?? "Cartesian");
    const source = it.dependencies
      .map((id) => "#" + (items.findIndex((i) => i.id === id) + 1))
      .join(", ");
    const description = stage || sub + (source ? " · " + source : "");
    return (
      <div key={it.id}>
        <div
          className={
            "node " +
            (!grouped ? "history-node " : "") +
            (ids.includes(it.id) ? "active " : "") +
            (!shown && !stage ? "dim " : "") +
            (stage ? "suspended" : "")
          }
          onContextMenu={(e) => {
            e.preventDefault();
            context(it, e.clientX, e.clientY);
          }}
        >
          <button
            className="pick"
            title={it.name + " · " + description}
            onDoubleClick={() => {
              if (stage || busy) return;
              if (it.type === "Equation") design(it);
              else if (it.type === "Sketch") draw(it);
            }}
            onClick={(e) => select(it.id, e.ctrlKey || e.metaKey || e.shiftKey)}
          >
            {!grouped && (
              <small>{String(items.indexOf(it) + 1).padStart(2, "0")}</small>
            )}
            <SymbolIcon it={it} />
            <span>
              <b>{it.name}</b>
              {(!grouped || stage) && (
                <em className={stage ? "paused" : ""}>{description}</em>
              )}
            </span>
          </button>
          {(linked.length > 0 ||
            (it.type === "Equation" && it.formula.symbols)) && (
            <Link2 className="linked-mark" />
          )}
          <button
            disabled={!!stage || busy}
            title={stage || (shown ? "Hide " : "Show ") + it.name}
            onClick={() => toggle(it)}
          >
            {shown ? <Eye /> : <EyeOff />}
          </button>
        </div>
        {!grouped && rollback === it.id && (
          <button className="history-end" onClick={() => act("Roll forward")}>
            <FastForward />
            Roll forward to end
          </button>
        )}
      </div>
    );
  }
  const tool = (
    Icon: typeof History,
    action: Action | "Recompute",
    disabled = false,
  ) => (
    <button
      aria-label={action}
      key={action}
      title={action}
      disabled={busy || disabled}
      onClick={() => act(action)}
    >
      <Icon />
    </button>
  );
  return (
    <>
      <div className="paneltitle">
        Model browser{" "}
        <button
          aria-label="Toggle grouped view"
          title={
            grouped
              ? "Show history"
              : groups.length
                ? "Group by component"
                : "Group by type"
          }
          onClick={() => group(!grouped)}
        >
          {grouped ? <ListTree /> : <Layers />}
        </button>
      </div>
      <div className="history-switch">
        <button className={!grouped ? "on" : ""} onClick={() => group(false)}>
          <History />
          History
        </button>
        <button aria-label="Parameters" disabled={busy} onClick={parameters}>
          <Braces />
          Parameters
        </button>
      </div>
      <div className="tree">
        <button className="project" onClick={() => select("", false)}>
          <FolderOpen />
          {p.name}
        </button>
        {!grouped
          ? items.map(row)
          : groups.length
            ? [...groups, ""].map((groupName) => {
                const members = items.filter(
                  (it) =>
                    (it.type === "Body" ? it.component || "" : "") ===
                    groupName,
                );
                if (!members.length) return null;
                const closed = collapsed.includes(groupName);
                const shown = members.some((it) =>
                  active.some((i) => i.id === it.id && i.visible),
                );
                return (
                  <div key={groupName}>
                    <div className="component-group">
                      <button
                        className="branch"
                        onClick={() =>
                          set(
                            closed
                              ? collapsed.filter((t) => t !== groupName)
                              : [...collapsed, groupName],
                          )
                        }
                      >
                        {closed ? <ChevronRight /> : <ChevronDown />}
                        <Layers />
                        <span>{groupName || "Ungrouped"}</span>
                        <small>{members.length}</small>
                      </button>
                      <button
                        disabled={busy}
                        title={
                          (shown ? "Hide group " : "Show group ") +
                          (groupName || "Ungrouped")
                        }
                        onClick={() =>
                          groupVisibility(
                            members.map((i) => i.id),
                            !shown,
                          )
                        }
                      >
                        {shown ? <Eye /> : <EyeOff />}
                      </button>
                    </div>
                    {!closed && <div>{members.map(row)}</div>}
                  </div>
                );
              })
            : (["Body", "Sketch", "Equation"] as const).map((type) => {
                const all = items.filter((i) => i.type === type),
                  closed = collapsed.includes(type);
                return (
                  <div key={type}>
                    <button
                      className="branch"
                      onClick={() =>
                        set(
                          closed
                            ? collapsed.filter((t) => t !== type)
                            : [...collapsed, type],
                        )
                      }
                    >
                      {closed ? <ChevronRight /> : <ChevronDown />}
                      {type === "Body" ? (
                        <Shapes />
                      ) : type === "Sketch" ? (
                        <PencilRuler />
                      ) : (
                        <SquareFunction />
                      )}
                      {type === "Body"
                        ? "Bodies"
                        : type === "Sketch"
                          ? "Sketches"
                          : "Equations"}
                      <small>{all.length}</small>
                    </button>
                    {!closed && all.map(row)}
                  </div>
                );
              })}
      </div>
      {rollback && grouped && (
        <button className="history-resume" onClick={() => act("Roll forward")}>
          Roll forward to end
        </button>
      )}
      <div className="history-tools">
        {tool(ChevronUp, "Move earlier", !!rollback || index <= 0)}
        {tool(
          ChevronDown,
          "Move later",
          !!rollback || index < 0 || index === items.length - 1,
        )}
        {tool(
          paused ? CirclePlay : CirclePause,
          paused ? "Resume" : "Suppress",
          !selected,
        )}
        {tool(
          Undo2,
          "Roll back here",
          index < 0 ||
            index === items.length - 1 ||
            !!inactive.get(selected?.id),
        )}
        {tool(FastForward, "Roll forward", !rollback)}
        {tool(RefreshCw, "Recompute", !items.length)}
      </div>
    </>
  );
}
export function Field({
  label,
  value,
  onChange,
  unit = "",
  numeric = true,
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  unit?: string;
  numeric?: boolean;
}) {
  const [s, set] = useState(String(value));
  useEffect(() => set(String(value)), [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <div>
        <input
          aria-label={unit === "°" ? "Rotate " + label : label}
          type={numeric ? "number" : "text"}
          step="any"
          value={s}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.currentTarget.value = String(value);
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            const next = e.currentTarget.value.trim();
            set(String(value));
            if (next !== String(value)) onChange(next);
          }}
        />
        {unit && <small>{unit}</small>}
      </div>
    </label>
  );
}
const format = (v: number) =>
  v.toLocaleString("en-US", { maximumFractionDigits: 3 });
export function Properties({
  checkArm,
  motion,
  inspection,
  it,
  mesh,
  p,
  edit,
  rename,
  design,
  draw,
  hit,
  count,
  measure,
  convert,
  exportCurve,
  exportSketch,
  feature,
  jump,
  inactive,
  parameters,
}: {
  parameters: () => void;
  motion: () => void;
  checkArm?: () => void;
  inspection?: React.ReactNode;
  convert: (c: Curve) => void;
  exportCurve: (c: Curve) => void;
  exportSketch: (s: Sketch) => void;
  feature: (k: Operation) => void;
  jump: (id: string) => void;
  inactive: Map<string, string>;
  it?: Item;
  mesh?: Display;
  p: Project;
  edit: (it: Item) => void;
  rename: (s: string) => void;
  design: (it: Curve) => void;
  draw: (it: Sketch) => void;
  hit: Hit | null;
  count: number;
  measure: boolean;
}) {
  return (
    <>
      <div className="paneltitle">
        {measure ? "Inspection" : "Properties"}
        <SlidersHorizontal size={15} />
      </div>
      <div className="inspector">
        {!it ? (
          <>
            <h4>Project</h4>
            <Field
              label="Name"
              numeric={false}
              value={p.name}
              onChange={rename}
            />
            <div className="stat">
              Units<b>Millimetres</b>
            </div>
            <div className="stat">
              Objects<b>{p.document.items.length}</b>
            </div>
            <p>Choose a body, sketch or equation to edit its properties.</p>
          </>
        ) : (
          <>
            <div className="object">
              <SymbolIcon it={it} />
              <div>
                <strong>{it.name}</strong>
                <small>
                  {it.type === "Body"
                    ? it.kind + " · Solid body"
                    : it.type === "Sketch"
                      ? it.plane + " · 2D sketch"
                      : (it.formula.kind ?? "Cartesian") +
                        " · " +
                        (isSpatial(it.formula)
                          ? "3D"
                          : (it.formula.plane ?? "XY"))}
                </small>
              </div>
            </div>
            {p.document.bindings.some((b) => b.item === it.id) && (
              <button
                className="param-link"
                title={p.document.bindings
                  .filter((b) => b.item === it.id)
                  .map(
                    (b) =>
                      targets(it).find((t) => t.field === b.field)?.label +
                      " = " +
                      b.formula,
                  )
                  .join("\n")}
                onClick={parameters}
              >
                <Link2 />
                Edit dimension links
              </button>
            )}
            {checkArm &&
              !measure &&
              it.type === "Body" &&
              (it.imported?.format === "STEP" || it.kind === "Motor arm") && (
                <button
                  className="param-link"
                  title="New stress and vibration studies for this part"
                  onClick={checkArm}
                >
                  <Plane />
                  Check drone arm
                </button>
              )}
            {it.type === "Body" && it.imported && (
              <p>
                {it.imported.format} ·{" "}
                {it.imported.format === "STEP"
                  ? "Imported solid"
                  : "Faceted solid in mm"}
                . Use solid tools for new features.
              </p>
            )}
            {count > 1 && <p>Editing the last of {count} selected objects.</p>}
            {inspection}
            {hit && hit.mode !== "Object" && (
              <section>
                <h4>
                  {hit.mode}{" "}
                  {(hit.mode === "Edge"
                    ? mesh?.edgeNumbers[hit.index]
                    : hit.mode === "Face"
                      ? mesh?.faceNumbers[hit.index]
                      : 0) || hit.index + 1}
                </h4>
                <p>
                  Pick point · mm
                  <br />
                  {hit.point.map(format).join(" , ")}
                </p>
                {hit.mode === "Face" && (
                  <>
                    <button className="action" onClick={() => feature("Hole")}>
                      Drill hole
                    </button>
                    <button
                      className="action"
                      onClick={() => feature("Offset face")}
                    >
                      Offset face
                    </button>
                  </>
                )}
                {hit.mode === "Edge" && (
                  <>
                    <button
                      className="action"
                      onClick={() => feature("Fillet")}
                    >
                      Fillet edge
                    </button>
                    <button
                      className="action"
                      onClick={() => feature("Chamfer")}
                    >
                      Chamfer edge
                    </button>
                  </>
                )}
              </section>
            )}
            {measure && !inspection && (
              <section>
                <h4>Measurements</h4>
                {mesh ? (
                  <>
                    <div className="stat">
                      Volume<b>{format(mesh.volume)} mm³</b>
                    </div>
                    <div className="stat">
                      Area<b>{format(mesh.area)} mm²</b>
                    </div>
                    <div className="stat">
                      Faces<b>{mesh.faceGroups.length}</b>
                    </div>
                    <div className="stat">
                      Edges<b>{mesh.edgeGroups.length}</b>
                    </div>
                  </>
                ) : it.type === "Equation" ? (
                  <div className="stat">
                    {isSurface(it.formula) ? "Triangles" : "Samples"}
                    <b>
                      {it.segments.reduce(
                        (a, b) =>
                          a + b.length / (isSurface(it.formula) ? 9 : 3),
                        0,
                      )}
                    </b>
                  </div>
                ) : (
                  <p>
                    {it.type === "Sketch"
                      ? "Use Edit sketch → Check profile for length and area."
                      : "Waiting for geometry"}
                  </p>
                )}
              </section>
            )}
            <section>
              <Field
                label="Name"
                numeric={false}
                value={it.name}
                onChange={(name) => edit(changed(it, { name }))}
              />
              {it.type === "Body" && (
                <Field
                  label="Group"
                  numeric={false}
                  value={it.component ?? ""}
                  onChange={(component) =>
                    edit(
                      changed<Solid>(it, {
                        component: component.trim() || undefined,
                      }),
                    )
                  }
                />
              )}
              {it.type === "Sketch" ? (
                <>
                  <h4>Sketch geometry</h4>
                  <div className="stat">
                    Entities<b>{it.entities.length}</b>
                  </div>
                  <div className="stat">
                    Constraints<b>{it.rules.length}</b>
                  </div>
                  <button className="action" onClick={() => draw(it)}>
                    Edit sketch
                  </button>
                  <button
                    className="action primary"
                    onClick={() => feature("Extrude")}
                  >
                    Extrude
                  </button>
                  <button
                    className="action primary"
                    onClick={() => exportSketch(it)}
                  >
                    Export sketch STEP
                  </button>
                  <p>
                    Exports curves as wires. Construction lines, points and text
                    stay in the project.
                  </p>
                </>
              ) : it.type === "Body" ? (
                <>
                  {isOperation(it.kind) && it.dependencies.length > 0 && (
                    <>
                      <h4>Feature inputs</h4>
                      {it.dependencies.map((id, i) => {
                        if (!isOperation(it.kind)) return null;
                        const role = roles(it.kind)[i];
                        const possible = p.document.items
                          .slice(0, p.document.items.indexOf(it))
                          .filter(
                            (v) =>
                              accepts(v, role) &&
                              !inactive.has(v.id) &&
                              (v.id === id || !it.dependencies.includes(v.id)),
                          );
                        return (
                          <div className="source-row" key={i}>
                            <label>
                              {role}
                              <select
                                aria-label={"Replace " + role}
                                disabled={possible.length < 2}
                                value={id}
                                onChange={(e) =>
                                  edit(
                                    changed<Solid>(it, {
                                      dependencies: it.dependencies.map(
                                        (v, j) =>
                                          j === i ? e.target.value : v,
                                      ),
                                    }),
                                  )
                                }
                              >
                                {possible.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button
                              title={"Go to " + role}
                              onClick={() => jump(id)}
                            >
                              <ChevronRight />
                            </button>
                          </div>
                        );
                      })}
                    </>
                  )}
                  {!!Object.keys(it.dims).length && <h4>Dimensions</h4>}
                  {Object.entries(it.dims).map(([k, v]) =>
                    axisIndex(it.kind, k) ? (
                      <label key={k} className="field axis-field">
                        Axis
                        <select
                          aria-label="Axis"
                          value={v}
                          onChange={(e) =>
                            edit(
                              changed<Solid>(it, {
                                dims: {
                                  ...it.dims,
                                  Axis: Number(e.target.value),
                                },
                              }),
                            )
                          }
                        >
                          {["X", "Y", "Z"].map((a, i) => (
                            <option key={a} value={i}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <Field
                        key={k}
                        label={k}
                        value={v}
                        unit={unitsFor(it.kind, k)}
                        onChange={(n) =>
                          edit(
                            changed<Solid>(it, {
                              dims: { ...it.dims, [k]: n ? Number(n) : NaN },
                            }),
                          )
                        }
                      />
                    ),
                  )}
                </>
              ) : (
                <>
                  <p>{title(it.formula)}</p>
                  {!isSurface(it.formula) && (
                    <button
                      className="action"
                      onClick={() => feature("Extrude")}
                    >
                      Extrude profile
                    </button>
                  )}
                  <button className="action" onClick={() => design(it)}>
                    Edit equation
                  </button>
                  {!isSurface(it.formula) &&
                    (!it.cad ? (
                      <button
                        className="action primary"
                        onClick={() => convert(it)}
                      >
                        Build CAD wire
                      </button>
                    ) : (
                      <>
                        <h4>{it.cad.closed ? "Closed" : "Open"} CAD wire</h4>
                        <div className="stat">
                          {it.cad.method}
                          <b>
                            {it.cad.edges}{" "}
                            {it.cad.edges === 1 ? "edge" : "edges"}
                          </b>
                        </div>
                        <div className="stat">
                          Length<b>{format(it.cad.length)} mm</b>
                        </div>
                        {it.cad.area !== undefined && (
                          <div className="stat">
                            Profile area<b>{format(it.cad.area)} mm²</b>
                          </div>
                        )}
                        {it.cad.error !== undefined && (
                          <div className="stat">
                            Peak sampled error
                            <b>{it.cad.error.toPrecision(3)} mm</b>
                          </div>
                        )}
                        <button
                          className="action primary"
                          onClick={() => exportCurve(it)}
                        >
                          Export wire STEP
                        </button>
                      </>
                    ))}
                </>
              )}
            </section>
            {p.document.joints?.some((j) => j.child === it.id) && (
              <button className="action" onClick={motion}>
                <Rotate3d />
                Edit joint placement · J
              </button>
            )}
            {(["position", "rotation"] as const).map((k) => (
              <section key={k}>
                <h4>
                  {k === "position" ? <Move3d /> : <Rotate3d />}
                  {k}
                </h4>
                <div className="coords">
                  {it[k].map((value, i) => (
                    <Field
                      key={i}
                      label={"XYZ"[i]}
                      value={value}
                      unit={k === "position" ? "" : "°"}
                      onChange={(v) => {
                        const updated: Vector = [...it[k]];
                        updated[i] = v ? +v : NaN;
                        edit(changed(it, { [k]: updated }));
                      }}
                    />
                  ))}
                </div>
              </section>
            ))}
            <section>
              <h4>Appearance</h4>
              <div className="swatches">
                {palette.map((color) => (
                  <button
                    key={color}
                    title={color}
                    style={{ background: color }}
                    onClick={() => edit(changed(it, { color }))}
                  >
                    {it.color === color && <Check size={13} />}
                  </button>
                ))}
                <input
                  type="color"
                  title="Custom colour"
                  value={it.color}
                  onChange={(e) => edit(changed(it, { color: e.target.value }))}
                />
              </div>
            </section>
          </>
        )}
      </div>
    </>
  );
}
