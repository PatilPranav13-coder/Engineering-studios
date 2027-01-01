import { useState, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import * as I from "lucide-react";
import { type Project, type Solid, type Item } from "../model.ts";
import type { Display } from "../kernel.ts";
import {
  type Sheet,
  type Mark,
  type Tool,
  newSheet,
  papers,
  tools,
  templates,
  verifySheets,
} from "./sheets.ts";
import { partsList, partsCSV } from "./list.ts";
import { useProjection } from "./useProjection.ts";
import { layout, perPage } from "./layout.ts";
import { dxf, svg } from "./ink.ts";
import { Canvas } from "./Canvas.tsx";
import "./drawing.css";
const icons = [
  I.MousePointer2,
  I.Ruler,
  I.MoveHorizontal,
  I.MoveVertical,
  I.TriangleRight,
  I.Diameter,
  I.Radius,
  I.Axis3D,
  I.StickyNote,
  I.Scan,
  I.CheckCheck,
];
type State = { sheets: Sheet[]; index: number };
type Props = {
  project: Project;
  items: Item[];
  meshes: Map<string, Display>;
  apply: (s: Sheet[]) => void;
  close: () => void;
};
function Numeric({
  name,
  value,
  set,
  min,
  max,
}: {
  name: string;
  value: number | null;
  set: (n: number | null) => void;
  min: number;
  max: number;
}) {
  return (
    <label>
      {name}
      <input
        aria-label={name}
        type="number"
        min={min}
        max={max}
        step="any"
        defaultValue={value ?? ""}
        key={String(value)}
        placeholder="Midpoint"
        onBlur={(e) => {
          const el = e.currentTarget;
          if (!el.validity.valid) {
            el.value = String(value ?? "");
            return;
          }
          set(el.value === "" ? null : Number(el.value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
export function DrawingEditor({ project, items, meshes, apply, close }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [history, set] = useState<{
    past: State[];
    now: State;
    future: State[];
  }>(() => ({
    past: [],
    now: {
      sheets: project.document.sheets?.length
        ? project.document.sheets
        : [newSheet(project.name)],
      index: 0,
    },
    future: [],
  }));
  const { past, now, future } = history,
    { sheets, index } = now,
    s = sheets[index];
  const [tool, useTool] = useState<Tool>("Select"),
    [selected, select] = useState(""),
    [moving, move] = useState(false),
    [message, info] = useState(""),
    [busy, lock] = useState(false);
  const focus = s?.marks.find((m) => m.id === selected);
  const cancel = () => {
    useTool("Select");
    move(false);
    select("");
    info("");
  };
  function record(next: Sheet[], i = index) {
    try {
      verifySheets(next);
      set({
        past: [...past.slice(-59), now],
        now: { sheets: next, index: i },
        future: [],
      });
      info("");
    } catch (e) {
      info(String(e));
    }
  }
  const patch = (delta: Partial<Sheet>) =>
    record(sheets.map((q, i) => (i === index ? { ...q, ...delta } : q)));
  function travel(redo: boolean) {
    const target = redo ? future[0] : past.at(-1);
    if (!target) return;
    cancel();
    set(
      redo
        ? { past: [...past, now], now: target, future: future.slice(1) }
        : { past: past.slice(0, -1), now: target, future: [now, ...future] },
    );
  }
  function add(copy?: Sheet) {
    cancel();
    const next = newSheet(project.name, sheets.length + 1);
    if (copy)
      Object.assign(next, {
        ...copy,
        id: next.id,
        number: next.number,
        marks: copy.marks.map((m) => ({ ...m, id: crypto.randomUUID() })),
      });
    record([...sheets, next], sheets.length);
  }
  function changeMark(m: Mark) {
    if (!s) return;
    patch({
      marks: s.marks.some((q) => q.id === m.id)
        ? s.marks.map((q) => (q.id === m.id ? m : q))
        : [...s.marks, m],
    });
    useTool("Select");
    move(false);
    select(m.id);
  }
  function remove() {
    if (!s) return;
    cancel();
    patch({ marks: s.marks.filter((m) => m.id !== selected) });
  }
  const rows = useMemo(() => partsList(items, meshes), [items, meshes]);
  const { data, error, progress } = useProjection(items, s);
  const result = useMemo(() => {
    if (s && data)
      try {
        const doc = layout(s, data, rows, index, sheets.length);
        return { doc, vector: svg(doc) };
      } catch (e) {
        return { error: String(e) };
      }
    return {};
  }, [s, data, index, rows, sheets.length]);
  const { doc, vector } = result;
  const issue = error || result.error || doc?.issues[0];
  async function save(ext: "pdf" | "svg" | "dxf" | "csv") {
    if (!s || !doc || !vector || issue) return;
    lock(true);
    info("Exporting…");
    try {
      const out = await window.desktop.save(
        ext === "csv"
          ? partsCSV(rows)
          : ext === "pdf"
            ? ""
            : ext === "svg"
              ? vector
              : dxf(doc),
        undefined,
        s.number + " " + s.title,
        ext,
      );
      info(out ? "Saved " + out.name : "Export cancelled.");
    } catch (e) {
      info(String(e));
    } finally {
      lock(false);
    }
  }
  const bodies = items.filter((q): q is Solid => q.type === "Body");
  const bom = s?.template === "Parts list";
  const pages = s ? Math.ceil(rows.length / perPage(s)) : 0;
  const entry = (
    name: string,
    key: "title" | "author" | "rev" | "number" | "notes",
    max: number,
  ) => (
    <label>
      {name}
      <input
        value={s[key]}
        aria-label={name}
        maxLength={max}
        onChange={(e) => patch({ [key]: e.target.value })}
      />
    </label>
  );
  const numeric = (
    name: string,
    key:
      | "offset"
      | "cx"
      | "cy"
      | "width"
      | "height"
      | "spread"
      | "azimuth"
      | "elevation"
      | "scale",
    min = -1e6,
    max = 1e6,
  ) => (
    <Numeric
      name={name}
      value={s[key]}
      min={min}
      max={max}
      set={(v) => {
        if (v !== s[key])
          patch({
            [key]:
              v ??
              (key === "scale"
                ? 0
                : ["offset", "cx", "cy"].includes(key)
                  ? null
                  : s[key]),
          });
      }}
    />
  );
  const editText = focus && ["Note", "GD&T", "Finish"].includes(focus.kind);
  const choose = (id: string) => {
    cancel();
    select(id);
  };
  return (
    <dialog
      className="drawing"
      ref={modal}
      aria-label="Technical drawing"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onKeyDown={(e) => {
        if (busy || e.target instanceof HTMLInputElement) return;
        if (e.key === "Delete" && focus) remove();
        if (
          (e.ctrlKey || e.metaKey) &&
          ["z", "y"].includes(e.key.toLowerCase())
        ) {
          e.preventDefault();
          travel(e.shiftKey || e.key.toLowerCase() === "y");
        }
      }}
    >
      <div className="draw-header">
        <I.DraftingCompass />
        <strong>Drawing</strong>
        <span>{project.name}</span>
        <button
          aria-label="Undo drawing"
          disabled={!past.length}
          onClick={() => travel(false)}
        >
          <I.Undo2 />
        </button>
        <button
          aria-label="Redo drawing"
          disabled={!future.length}
          onClick={() => travel(true)}
        >
          <I.Redo2 />
        </button>
        {(["pdf", "svg", "dxf"] as const).map((ext) => (
          <button
            key={ext}
            title="Export active sheet"
            disabled={!doc || !!issue || busy}
            onClick={() => save(ext)}
          >
            <I.Download />
            {ext.toUpperCase()}
          </button>
        ))}
        <button onClick={close} disabled={busy}>
          Discard
        </button>
        <button
          className="draw-apply"
          onClick={() => {
            try {
              apply(sheets);
            } catch (e) {
              info(String(e));
            }
          }}
          disabled={busy}
        >
          <I.Check />
          Apply sheets
        </button>
      </div>
      <div className="draw-tools">
        {tools.map((v, i) => {
          const Icon = icons[i];
          return (
            <button
              disabled={!doc || bom}
              key={v}
              className={tool === v && !moving ? "on" : ""}
              onClick={() => {
                cancel();
                useTool(v);
              }}
            >
              <Icon />
              {v}
            </button>
          );
        })}
      </div>
      <div className="draw-content">
        <div className="draw-panel">
          <div className="draw-group">
            Sheets <span>{sheets.length} / 32</span>
          </div>
          <div className="draw-actions">
            <button
              aria-label="Add sheet"
              disabled={sheets.length === 32}
              onClick={() => add()}
            >
              <I.Plus />
              New
            </button>
            <button
              title="Duplicate sheet"
              aria-label="Duplicate sheet"
              disabled={!s || sheets.length === 32}
              onClick={() => add(s)}
            >
              <I.Copy />
            </button>
            <button
              title="Delete sheet"
              aria-label="Delete sheet"
              disabled={!s}
              onClick={() => {
                cancel();
                record(
                  sheets.filter((q) => q !== s),
                  Math.max(0, index - 1),
                );
              }}
            >
              <I.Trash2 />
            </button>
          </div>
          <div className="draw-pages">
            {sheets.map((q, i) => (
              <button
                key={q.id}
                className={i === index ? "on" : ""}
                onClick={() => {
                  cancel();
                  set({ ...history, now: { sheets, index: i } });
                }}
              >
                <I.FileText />
                <span>
                  {q.number || "Sheet " + (i + 1)}
                  <small>{q.template}</small>
                </span>
              </button>
            ))}
          </div>
          {s && (
            <>
              <div className="draw-group">Title block</div>
              {entry("Title", "title", 60)}
              {entry("Drawing no.", "number", 22)}
              {entry("Drawn by", "author", 32)}
              {entry("Revision", "rev", 8)}
              {entry("General notes", "notes", 180)}
              <p>Apply sheets, then save the project with Ctrl / ⌘ S.</p>
            </>
          )}
        </div>
        <div className="draw-center">
          {doc ? (
            <Canvas
              key={s.id}
              doc={doc}
              tool={tool}
              focus={focus}
              moving={moving}
              cancel={cancel}
              pick={choose}
              save={changeMark}
            />
          ) : (
            <div className="draw-loading">
              {progress && <I.LoaderCircle />}
              {!s ? "Add a sheet to begin." : issue || progress}
            </div>
          )}
          {(message || (issue && doc)) && (
            <div
              className={"draw-message" + (issue ? " warn" : "")}
              role="status"
            >
              {message || issue}
            </div>
          )}
        </div>
        <div className="draw-panel" key={s?.id}>
          {s && (
            <>
              <div className="draw-group">Sheet setup</div>
              <label>
                Layout
                <select
                  aria-label="Layout"
                  value={s.template}
                  onChange={(e) => {
                    cancel();
                    patch({
                      template: e.target.value as Sheet["template"],
                      page: 0,
                    });
                  }}
                >
                  {templates.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {!bom && (
                <label>
                  Source
                  <select
                    aria-label="Source"
                    value={s.source}
                    onChange={(e) => {
                      cancel();
                      patch({ source: e.target.value });
                    }}
                  >
                    <option value="">Visible assembly</option>
                    {s.source && !bodies.some((q) => q.id === s.source) && (
                      <option value={s.source}>Missing part</option>
                    )}
                    {bodies.map((q) => (
                      <option value={q.id} key={q.id}>
                        {q.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Paper
                <select
                  aria-label="Paper"
                  value={s.paper}
                  onChange={(e) =>
                    patch({ paper: e.target.value as Sheet["paper"], page: 0 })
                  }
                >
                  {Object.keys(papers).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {bom ? (
                <>
                  <label>
                    List page
                    <select
                      aria-label="List page"
                      value={s.page}
                      onChange={(e) => patch({ page: Number(e.target.value) })}
                    >
                      {s.page >= pages && (
                        <option value={s.page} disabled>
                          Missing page
                        </option>
                      )}
                      {Array.from({ length: pages }, (_, i) => (
                        <option key={i} value={i}>
                          {i + 1} / {pages}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="on"
                    disabled={!doc || !!issue || busy}
                    onClick={() => save("csv")}
                  >
                    <I.Download />
                    Export all rows · CSV
                  </button>
                  <p>
                    Visible parts grouped by original and density. Duplicate
                    this sheet to include another page.
                  </p>
                </>
              ) : (
                <>
                  <div className="draw-pair">
                    {numeric("Scale ×", "scale", 0, 1000)}
                    <button
                      className={!s.scale ? "on" : ""}
                      onClick={() => patch({ scale: 0 })}
                    >
                      Auto
                    </button>
                  </div>
                  {s.template === "Section" && (
                    <>
                      <label>
                        Cut axis
                        <select
                          aria-label="Cut axis"
                          value={s.axis}
                          onChange={(e) =>
                            patch({
                              axis: Number(e.target.value),
                              offset: null,
                            })
                          }
                        >
                          {["X", "Y", "Z"].map((v, i) => (
                            <option value={i} key={i}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      {numeric("Plane (mm)", "offset")}
                    </>
                  )}
                  {s.template === "Detail" && (
                    <>
                      <label>
                        Base view
                        <select
                          aria-label="Base view"
                          value={s.detail}
                          onChange={(e) =>
                            patch({ detail: e.target.value as Sheet["detail"] })
                          }
                        >
                          {["Top", "Front", "Right", "Isometric"].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                      {numeric("Centre X", "cx")}
                      {numeric("Centre Y", "cy")}
                      {numeric("Width", "width", 0.001)}
                      {numeric("Height", "height", 0.001)}
                    </>
                  )}
                  {s.template === "Auxiliary" && (
                    <>
                      {numeric("Azimuth °", "azimuth", -360, 360)}
                      {numeric("Elevation °", "elevation", -90, 90)}
                    </>
                  )}
                  {s.template === "Exploded" &&
                    numeric("Spread", "spread", 0, 200)}
                  <label>
                    Decimals
                    <select
                      aria-label="Decimals"
                      value={s.precision}
                      onChange={(e) =>
                        patch({ precision: Number(e.target.value) })
                      }
                    >
                      {[0, 1, 2, 3, 4].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  {(["hidden", "overall", "centres"] as const).map((k, i) => (
                    <label className="draw-check" key={k}>
                      <input
                        type="checkbox"
                        checked={s[k]}
                        onChange={() => patch({ [k]: !s[k] })}
                      />
                      {
                        [
                          "Hidden lines",
                          "Overall dimensions",
                          "Circle centres",
                        ][i]
                      }
                    </label>
                  ))}
                </>
              )}
              <div className="draw-group">
                Annotations <span>{s.marks.length}</span>
              </div>
              {focus && (
                <div className="draw-selected">
                  <strong>
                    {focus.kind} · {focus.view}
                  </strong>
                  {focus.kind !== "Centre line" && (
                    <label>
                      {editText ? "Text" : "Tolerance"}
                      <input
                        aria-label={editText ? "Annotation text" : "Tolerance"}
                        maxLength={editText ? 80 : 24}
                        value={editText ? focus.text : focus.tolerance}
                        onChange={(e) =>
                          changeMark({
                            ...focus,
                            [editText ? "text" : "tolerance"]: e.target.value,
                          })
                        }
                      />
                    </label>
                  )}
                  {focus.kind === "GD&T" && (
                    <p>
                      Separate cells with |. Start with Position, Flatness or
                      Perpendicular to draw a symbol.
                    </p>
                  )}
                  <div className="draw-actions">
                    <button
                      className={moving ? "on" : ""}
                      onClick={() => move(!moving)}
                    >
                      {focus.kind === "Centre line" ? "Move end" : "Move label"}
                    </button>
                    <button aria-label="Remove annotation" onClick={remove}>
                      <I.Trash2 />
                    </button>
                  </div>
                </div>
              )}
              {s.marks.map((m) => (
                <button
                  className={"draw-mark " + (m.id === selected ? "on" : "")}
                  key={m.id}
                  onClick={() => choose(m.id)}
                >
                  <I.PencilRuler />
                  {m.kind} · {m.view}
                </button>
              ))}
              {!bom && (
                <p>
                  Dimensions use projected distances. Snap to ends, straight
                  midpoints or centres. Hold Shift for free placement.
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {busy && <div className="draw-lock" />}
      {doc &&
        createPortal(
          <div className="drawing-print">
            <style>
              {"@page{size:" + doc.width + "mm " + doc.height + "mm;margin:0}"}
            </style>
            <div dangerouslySetInnerHTML={{ __html: vector! }} />
          </div>,
          document.body,
        )}
    </dialog>
  );
}
