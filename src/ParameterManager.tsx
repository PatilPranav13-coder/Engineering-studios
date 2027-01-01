import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { Braces, X, Plus, Trash2, Check, Link2, Unlink } from "lucide-react";
import type { Project } from "./model.ts";
import {
  evaluate,
  amount,
  targets,
  type Parameter,
  type Variables,
  type Unit,
} from "./parameters.ts";
import "./history.css";
const format = (n: number) => Number(n.toPrecision(8)).toString();
export function ParameterManager({
  doc,
  selected,
  apply,
  close,
}: {
  doc: Project;
  selected?: string;
  apply: (v: Variables) => Promise<void>;
  close: () => void;
}) {
  const d = doc.document;
  const [parameters, setParameters] = useState(d.parameters),
    [bindings, setBindings] = useState(d.bindings);
  const [id, choose] = useState(selected ?? d.items[0]?.id),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const item = d.items.find((it) => it.id === id);
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = modal.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const fields = item ? targets(item) : [];
  let error = "",
    values: ReturnType<typeof evaluate> | undefined;
  const results = new Map<string, number>();
  try {
    values = evaluate(parameters);
    for (const b of bindings) {
      const it = d.items.find((i) => i.id === b.item)!,
        field = targets(it).find((f) => f.field === b.field)!;
      try {
        results.set(b.item + b.field, amount(b.formula, field.unit, values));
      } catch (e) {
        throw Error(
          it.name + " · " + field.label + " · " + (e as Error).message,
        );
      }
    }
  } catch (e) {
    error = (e as Error).message;
  }
  function update(i: number, delta: Partial<Parameter>) {
    setParameters((prev) =>
      prev.map((p, k) => (i === k ? { ...p, ...delta } : p)),
    );
  }
  function assign(field: string, formula: string) {
    const list = bindings.filter((b) => b.item !== id || b.field !== field);
    if (formula.trim()) list.push({ item: id!, field, formula });
    setBindings(list);
  }
  // Focus only at the commit which inserts the new row. A deferred animation
  // callback can otherwise steal focus from the next field as typing begins.
  const focusNewRow = useRef(false);
  useLayoutEffect(() => {
    if (!focusNewRow.current) return;
    focusNewRow.current = false;
    modal.current
      ?.querySelector<HTMLInputElement>(
        '[aria-label="Parameter name ' + parameters.length + '"]',
      )
      ?.focus();
  }, [parameters.length]);
  function add() {
    focusNewRow.current = true;
    setParameters((prev) => [...prev, { name: "", formula: "", unit: "mm" }]);
  }
  return (
    <dialog
      ref={modal}
      className="params"
      aria-label="Parameters"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="paneltitle">
        <Braces />
        Parameters
        <div className="grow" />
        <button title="Cancel changes" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      <div
        className="param-columns"
        inert={busy}
        onInput={() => setFailure("")}
      >
        <div>
          <div className="param-head">
            Project variables
            <div className="grow" />
            <button disabled={parameters.length >= 128} onClick={add}>
              <Plus />
              Add parameter
            </button>
          </div>
          <div className="param-table">
            <div className="var-row legend">
              <span>Name</span>
              <span>Formula</span>
              <span>Unit</span>
              <span>Value</span>
            </div>
            {parameters.map((p, i) => (
              <div className="var-row" key={i}>
                <input
                  aria-label={"Parameter name " + (i + 1)}
                  maxLength={40}
                  placeholder="Length"
                  value={p.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                <input
                  aria-label={"Formula " + (i + 1)}
                  maxLength={160}
                  placeholder="120 mm"
                  value={p.formula}
                  onChange={(e) => update(i, { formula: e.target.value })}
                />
                <select
                  aria-label={"Unit " + (i + 1)}
                  value={p.unit}
                  onChange={(e) => update(i, { unit: e.target.value as Unit })}
                >
                  <option>mm</option>
                  <option>°</option>
                  <option value="">1</option>
                </select>
                <output
                  title={String(values?.get(p.name.toLowerCase())?.value ?? "")}
                >
                  {values
                    ? format(values.get(p.name.toLowerCase())!.value)
                    : "—"}
                </output>
                <button
                  aria-label={"Remove parameter " + (i + 1)}
                  onClick={() => {
                    setFailure("");
                    setParameters(parameters.filter((_, j) => j !== i));
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            {!parameters.length && (
              <div className="param-empty">
                <Braces />
                <strong>Drive several features with one value</strong>
                <span>
                  Create Length = 120 mm and Width = Length / 2.
                  <br />
                  Link them to dimensions on the right.
                </span>
                <button
                  onClick={() =>
                    setParameters([
                      { name: "Length", formula: "120 mm", unit: "mm" },
                      { name: "Width", formula: "Length / 2", unit: "mm" },
                    ])
                  }
                >
                  Add example pair
                </button>
              </div>
            )}
          </div>
          <div className="param-note">
            Use + − * / ^, sqrt and abs. Lengths accept mm, cm, m and in. Angles
            accept deg and rad. Choose 1 for counts and ratios. Equation
            Designer accepts these names directly.
          </div>
        </div>
        <div>
          <div className="param-head">
            <Link2 />
            Dimension links
            <div className="grow" />
            <small>{bindings.length} total</small>
          </div>
          {item ? (
            <>
              <select
                className="param-choice"
                aria-label="Link feature"
                value={id}
                onChange={(e) => choose(e.target.value)}
              >
                {d.items.map((it, i) => (
                  <option key={it.id} value={it.id}>
                    {i + 1} · {it.name}{" "}
                    {bindings.some((b) => b.item === it.id) ? " (linked)" : ""}
                  </option>
                ))}
              </select>
              <div className="param-table" key={id}>
                <div className="link-row legend">
                  <span>Dimension</span>
                  <span>Formula</span>
                  <span>Result</span>
                </div>
                {fields.map((f) => {
                  const b = bindings.find(
                    (b) => b.item === id && b.field === f.field,
                  );
                  const n = b ? results.get(id! + f.field) : f.value;
                  return (
                    <div
                      className={"link-row " + (b ? "linked" : "")}
                      key={f.field}
                    >
                      <span title={f.label}>{f.label}</span>
                      <input
                        aria-label={"Link " + f.label}
                        list="param-options"
                        maxLength={160}
                        value={b?.formula ?? ""}
                        placeholder="Unlinked"
                        onChange={(e) => assign(f.field, e.target.value)}
                      />
                      <output title={String(n ?? "")}>
                        {n === undefined ? "—" : format(n) + f.unit}
                      </output>
                      {b && (
                        <button
                          aria-label={"Unlink " + f.label}
                          onClick={() => {
                            setFailure("");
                            assign(f.field, "");
                          }}
                        >
                          <Unlink />
                        </button>
                      )}
                    </div>
                  );
                })}
                <datalist id="param-options">
                  {parameters.map((p, i) => (
                    <option key={i} value={p.name} />
                  ))}
                </datalist>
              </div>
              <div className="param-note">
                Clear a link to keep the last applied value. Check face and edge
                selections after changing the shape.
              </div>
            </>
          ) : (
            <div className="param-note">
              Create a sketch or solid to link dimensions.
            </div>
          )}
        </div>
      </div>
      <div className="param-footer">
        <span className={error || failure ? "error" : ""} role="status">
          {busy
            ? "Checking geometry…"
            : error ||
              failure ||
              "Apply to solve sketches and rebuild dependent features."}
        </span>
        <div className="grow" />
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          className="action primary"
          disabled={busy || !!error}
          onClick={async () => {
            setBusy(true);
            setFailure("");
            try {
              await apply({ parameters, bindings });
              close();
            } catch (e) {
              setFailure((e as Error).message);
              setBusy(false);
            }
          }}
        >
          <Check />
          Apply parameters
        </button>
      </div>
    </dialog>
  );
}
