import { useState, useMemo, useEffect } from "react";
import { X, History, Check, TriangleAlert } from "lucide-react";
import { curve, revise, type Curve } from "./model.ts";
import {
  usesGrid,
  closed,
  defaultsFor,
  isSurface,
  isSpatial,
  kinds,
  scales,
  title,
  type Mode,
  type Formula,
} from "./math.ts";

import { evaluate, withSymbols, type Parameter } from "./parameters.ts";
import { parse } from "./expression.ts";
function RangeField({
  label,
  value,
  unit,
  onChange,
}: {
  label: string;
  value: number | undefined;
  unit: string;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocus] = useState(false);
  useEffect(() => {
    if (!focused && Number.isFinite(value)) setText(String(value));
  }, [value, focused]);
  return (
    <label className="field">
      <span>{label}</span>
      <div>
        <input
          aria-label={label}
          title="A number or constant expression, such as 2*pi"
          maxLength={80}
          value={text}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onChange={(e) => {
            setText(e.target.value);
            try {
              onChange(parse(e.target.value, "")(0, []));
            } catch {
              onChange(NaN);
            }
          }}
        />
        {unit && <small>{unit}</small>}
      </div>
    </label>
  );
}
const examples: Record<Mode, Record<string, Partial<Formula>>> = {
  Cartesian: Object.fromEntries(
    ["x^2", "sin(x)", "cos(x)", "sqrt(x)"].map((s) => [
      s,
      { expression: "y = " + s },
    ]),
  ),
  Implicit: {
    Circle: { expression: "x^2 + y^2 = 25" },
    Ellipse: { expression: "x^2/25 + y^2/9 = 1" },
    Hyperbola: { expression: "x*y = 4" },
  },
  "Parametric 2D": {
    Circle: { expression: "10*cos(t)", second: "10*sin(t)" },
    Ellipse: { expression: "10*cos(t)", second: "6*sin(t)" },
    Spiral: { expression: "t*cos(t)", second: "t*sin(t)", max: 6 * Math.PI },
  },
  "Parametric 3D": {
    Helix: {
      expression: "10*cos(t)",
      second: "10*sin(t)",
      third: "t",
      max: 6 * Math.PI,
    },
    Wave: { expression: "t", second: "sin(t)", third: "cos(2*t)" },
  },
  Polar: {
    Circle: { expression: "5" },
    Limaçon: { expression: "3+2*cos(theta)" },
    Rose: { expression: "5*cos(3*theta)" },
  },
  Surface: {
    Ripple: { expression: "sin(sqrt(x^2+y^2))" },
    Bowl: { expression: "x^2+y^2" },
    Saddle: { expression: "x*y" },
  },
  "Parametric surface": {
    Torus: defaultsFor("Parametric surface"),
    Sphere: {
      expression: "8*cos(u)*sin(v)",
      second: "8*sin(u)*sin(v)",
      third: "8*cos(v)",
      low: 0,
      high: Math.PI,
    },
  },
};
export function Designer({
  parameters,
  original,
  preview,
  apply,
  close,
  busy,
}: {
  parameters: Parameter[];
  original?: Curve;
  preview: (c?: Curve) => void;
  apply: (c: Curve) => void;
  close: () => void;
  busy: boolean;
}) {
  const [form, set] = useState<Formula>(
    original?.formula ?? defaultsFor("Cartesian"),
  );
  const [history, setHistory] = useState(false);
  const mode = form.kind ?? "Cartesian",
    mesh = isSurface(form),
    grid = usesGrid(form),
    param = mode.startsWith("Parametric");
  const result = useMemo(() => {
    try {
      const next = curve(withSymbols(form, evaluate(parameters)));
      return { item: original ? revise(original, next) : next };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [form, original, parameters]);
  useEffect(() => {
    preview(result.item);
  }, [result]);
  const change = (delta: Partial<Formula>) => set({ ...form, ...delta });
  const axis =
    mode === "Parametric surface"
      ? ["U", "V"]
      : mode === "Polar"
        ? ["θ"]
        : param
          ? ["t"]
          : ["X", "Y"];
  const expr = (key: "expression" | "second" | "third", label: string) => (
    <label className="equation-line">
      <small>{label}</small>
      <input
        aria-label={key === "expression" ? "Expression" : label}
        autoFocus={key === "expression"}
        maxLength={160}
        value={form[key] ?? ""}
        onChange={(e) => change({ [key]: e.target.value })}
      />
    </label>
  );
  const number = (
    key: "min" | "max" | "samples" | "low" | "high" | "tolerance" | "width",
    label: string,
    unit = "",
    placeholder = "",
  ) =>
    ["min", "max", "low", "high"].includes(key) ? (
      <RangeField
        key={mode + key}
        value={form[key]}
        label={label}
        onChange={(v) => change({ [key]: v })}
        unit={param ? "" : mode === "Polar" ? "rad" : (form.unit ?? "mm")}
      />
    ) : (
      <label className="field">
        <span>{label}</span>
        <div>
          <input
            aria-label={label}
            type="number"
            placeholder={placeholder}
            step={key === "samples" ? 1 : "any"}
            value={Number.isFinite(form[key]) ? form[key] : ""}
            onChange={(e) =>
              change({
                [key]:
                  !e.target.value && key === "tolerance"
                    ? undefined
                    : e.target.valueAsNumber,
              })
            }
          />
          {unit && <small>{unit}</small>}
        </div>
      </label>
    );
  const units = form.unit ?? "mm";
  const item = result.item;
  return (
    <>
      <div className="paneltitle">
        Equation Designer
        <button disabled={busy} title="Close designer" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inspector designer">
        <select
          className="kind"
          aria-label="Equation type"
          value={mode}
          onChange={(e) => {
            set(defaultsFor(e.target.value as Mode));
            setHistory(false);
          }}
        >
          {kinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {expr(
          "expression",
          param
            ? mesh
              ? "x(u,v)"
              : "x(t)"
            : mode === "Implicit"
              ? "F(x,y) = 0 or equality"
              : mode === "Polar"
                ? "r(θ)"
                : mesh
                  ? "z(x,y)"
                  : "y(x)",
        )}
        {param && expr("second", mesh ? "y(u,v)" : "y(t)")}
        {param && isSpatial(form) && expr("third", mesh ? "z(u,v)" : "z(t)")}
        {parameters.length > 0 && (
          <p className="symbols">
            Parameters · {parameters.map((p) => p.name).join(", ")}
          </p>
        )}
        <div className="presets">
          {Object.entries(examples[mode]).map(([label, opts]) => (
            <button key={label} onClick={() => change(opts)}>
              {label}
            </button>
          ))}
        </div>
        <section className="domain">
          <div className="stat">
            Domain
            <div>
              {!isSpatial(form) && (
                <select
                  aria-label="Plane"
                  value={form.plane ?? "XY"}
                  onChange={(e) =>
                    change({ plane: e.target.value as Formula["plane"] })
                  }
                >
                  {["XY", "XZ", "YZ"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              )}
              <select
                aria-label="Units"
                value={units}
                onChange={(e) =>
                  change({ unit: e.target.value as Formula["unit"] })
                }
              >
                {Object.keys(scales).map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>
          {number("min", "Min " + axis[0])}
          {number("max", "Max " + axis[0])}
          {grid && (
            <>
              {number("low", "Min " + axis[1])}
              {number("high", "Max " + axis[1])}
            </>
          )}
          {number("samples", grid ? "Per axis" : "Samples")}
          {!grid && number("tolerance", "Refine to", "mm", "Off")}
          {!mesh && number("width", "Line width", "px", "2")}
        </section>
        {original?.cad && (
          <p>
            Updating rebuilds the CAD wire. A failed fit keeps the last valid
            model.
          </p>
        )}
        {!!original?.history.length && (
          <>
            <button className="action" onClick={() => setHistory(!history)}>
              <History />
              History ({original.history.length})
            </button>
            {history &&
              original.history.map((old, i) => (
                <button
                  className="revision"
                  key={i}
                  onClick={() => {
                    set(old);
                    setHistory(false);
                  }}
                >
                  {old.kind ?? "Cartesian"} · {title(old)} · {old.samples}
                </button>
              ))}
          </>
        )}
        <p>
          {grid
            ? "Sampling uses a square grid."
            : "Refine to adds points where midpoint error exceeds your tolerance."}{" "}
          Bounds accept constants such as 2*pi. Functions use radians.
          Coordinates convert to mm. Check fast changes at higher resolution.
        </p>
        <p>
          Use pi, e, +, −, *, /, ^, sin, cos, tan, asin, acos, atan, sqrt, log,
          exp and abs.
        </p>
      </div>
      <div className="equation-footer">
        {item ? (
          <small>
            {mesh
              ? item.segments[0].length / 9 + " triangles"
              : (item.segments.length === 1
                  ? closed(item.segments[0])
                    ? "Closed"
                    : "Open"
                  : item.segments.length + " paths") +
                " · " +
                item.segments.reduce((a, s) => a + s.length / 3, 0) +
                " points"}
          </small>
        ) : (
          <div className="error">
            <TriangleAlert />
            {result.error}
          </div>
        )}
        <div className="equation-buttons">
          <button className="action" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            className="action primary"
            disabled={!item || busy}
            onClick={() => item && apply(item)}
          >
            <Check />
            {original ? "Update" : "Add"} {mesh ? "surface" : "curve"}
          </button>
        </div>
      </div>
    </>
  );
}
