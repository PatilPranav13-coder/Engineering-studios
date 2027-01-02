import { suggestMount } from "./mounts.ts";
import { MountChoices } from "./MountChoices.tsx";
import { useState, useRef, useLayoutEffect, useMemo } from "react";
import * as I from "lucide-react";
import { type Item, type Solid, type Project } from "../model.ts";
import { stepFile, meshFile } from "../service.ts";
import { Campbell } from "./Campbell.tsx";
import { FlowView, FlowStats } from "./FlowView.tsx";
import { fluids } from "./flow.ts";
import { convergence } from "./convergence.ts";
import { frequencyReview } from "./frequencies.ts";
import { MeshReview, FrequencyReview } from "./MeshReview.tsx";
import { ArmCheck } from "./ArmCheck.tsx";
import { ProbePanel } from "./ProbePanel.tsx";
import {
  checkArm,
  compareMeshes,
  compareFrequencies,
  pairCurrent,
  partner,
  type Calculate,
  type ArmInputs,
  type ArmPair,
} from "./arm.ts";
import { surfaceCsv } from "./surface.ts";
import { Viewport } from "./Viewport.tsx";
import {
  type Study,
  type Vector,
  type Result,
  type Field,
  type Boundary,
  presets,
  fmt,
  xyz,
  initial,
  faceList,
  diagnostics,
  recorded,
  report,
  verifyStudies,
  studies,
  materials,
  settings,
  assumptions,
  lastLabel,
  job,
  readyForSolve,
  type StudyType,
} from "./study.ts";
import { analysisMessage } from "./messages.ts";
import "./study.css";
type Props = {
  guided?: "example" | "part";
  project: Project;
  items: Item[];
  selected?: string;
  close: () => void;
  apply: (all: Study[]) => void;
};
function Num({
  name,
  value,
  min,
  max,
  set,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  set: (n: number) => void;
}) {
  return (
    <label>
      {name}
      <input
        type="number"
        aria-label={name}
        step="any"
        min={min}
        max={max}
        required
        key={String(value)}
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const el = e.currentTarget;
          if (!el.validity.valid) {
            el.value = String(value);
            return;
          }
          if (el.valueAsNumber !== value) set(el.valueAsNumber);
        }}
      />
    </label>
  );
}
const withoutFields = (r: Result) => ({
  ...r,
  thermal: undefined,
  flow: undefined,
  velocity: undefined,
  pressure: undefined,
  fluidTemp: undefined,
  cells: undefined,
  spectrum: undefined,
  temperatures: undefined,
  flux: undefined,
  vectors: undefined,
  preload: undefined,
  summary: undefined,
  offsets: undefined,
  mises: undefined,
  surfaceTensors: undefined,
  shearModulus: undefined,
  strain: undefined,
});
export function StudyEditor({
  project,
  items,
  selected,
  close,
  apply,
  guided,
}: Props) {
  const parts = items.filter((q): q is Solid => q.type === "Body");
  const first =
    parts.find((q) => q.id === selected) ??
    parts.find((q) => q.visible) ??
    parts[0];
  const [all, setAll] = useState<Study[]>(() => {
    const saved = project.document.studies ?? [];
    if (guided === "part" && first) {
      const arm = initial(first.id, saved.length + 1);
      arm.name = "Motor arm · 10 N";
      return [...saved, arm];
    }
    return saved.length ? saved : first ? [initial(first.id)] : [];
  });
  const [index, switchIndex] = useState(guided === "part" ? all.length - 1 : 0),
    s = all[index],
    part = parts.find((q) => q.id === s?.part);
  const [r, display] = useState<Result>(),
    [busy, progress] = useState(""),
    [message, say] = useState("");
  const [setup, setSetup] = useState(false);
  const [guide, showGuide] = useState(guided ? s?.id : undefined);
  const [pair, setPair] = useState<ArmPair>();
  const currentPair = pairCurrent(pair, all);
  const previous = partner(s, all);
  const paired =
    currentPair &&
    (s.id === currentPair.load.id || s.id === currentPair.vibration.id)
      ? currentPair
      : undefined;
  const other =
    paired &&
    all.find(
      (t) =>
        t.id ===
        (s.id === paired.load.id ? paired.vibration.id : paired.load.id),
    );
  const [view, setView] = useState<Field>("Displacement"),
    [factor, scale] = useState(1),
    [wire, edges] = useState(true),
    [bc, show] = useState(true);
  const [mode, tool] = useState<Boundary>("Fix"),
    [highlight, light] = useState<number | number[]>(-1);
  const modal = useRef<HTMLDialogElement>(null),
    stopping = useRef(false);
  useLayoutEffect(() => {
    const el = modal.current!;
    el.showModal();
    if (guided) void run(false);
    return () => el.close();
  }, []);
  const prop = items.find(
    (it): it is Solid =>
      it.type === "Body" && it.visible && it.kind === "Propeller",
  );
  const q = r?.summary;
  const pairWarning = paired?.stress.summary?.comparison
    ? convergence(paired.stress.summary.comparison).warning
    : "";
  const modalRows = paired?.modes.spectrum?.comparison;
  const modalChecks = modalRows
    ? frequencyReview(
        modalRows,
        all.find((item) => item.id === paired?.vibration.id)?.rotor,
      )
    : undefined;
  const flow = s?.physics?.mode === "flow" ? s.physics : undefined;
  const heat = s?.physics?.mode === "thermal" ? s.physics : undefined;
  const modes =
    s?.physics?.mode === "modal" || s?.physics?.mode === "buckling"
      ? s.physics
      : undefined;
  const kind = s?.physics?.mode ?? "static";
  const guiding = !!(
    guide &&
    part &&
    (paired ? paired.load.id === guide : s.id === guide && kind === "static")
  );
  const mount = useMemo(
    () => (guiding && r && !paired && !q ? suggestMount(r) : undefined),
    [guiding, r, paired, q],
  );
  const canReview = !!(s?.key && s.fixed.length && s.loaded.length);
  const solved = !!(q || r?.flow || r?.thermal || r?.spectrum);
  const [modeIndex, selectMode] = useState(0),
    [animate, play] = useState(false);
  const tools: Exclude<Boundary, "Probe">[] =
    flow || heat
      ? ["Fix", "Load", "Convection", "Inspect"]
      : kind === "modal"
        ? ["Fix", "Inspect"]
        : ["Fix", "Load", "Inspect"];
  const labels = flow
    ? {
        Fix: "Inlet",
        Load: "Outlet",
        Convection: "Heat",
        Inspect: r?.flow ? "Section" : "Inspect",
      }
    : heat
      ? {
          Fix: "Temperature",
          Load: "Heat",
          Convection: "Convection",
          Inspect: "Inspect",
        }
      : {
          Fix: "Fix",
          Load: "Load",
          Convection: "Convection",
          Inspect: "Inspect",
        };
  const panel = useRef<HTMLFieldSetElement>(null);
  const patch = (delta: Partial<Study>, keep = false) => {
    setAll((prev) =>
      prev.map((it, i) =>
        i === index
          ? {
              ...it,
              ...(!keep ? { last: undefined } : {}),
              ...(it.armSource &&
              (!keep ||
                delta.name !== undefined ||
                ("rotor" in delta && !delta.rotor))
                ? { armSource: undefined }
                : {}),
              ...delta,
            }
          : it,
      ),
    );
    if (!keep) {
      if (solved) display(withoutFields(r!));
      play(false);
      say("");
      show(true);
      if (!guiding) edges(true);
    }
  };
  const changed = (i: number) => {
    play(false);
    selectMode(0);
    switchIndex(i);
    display(undefined);
    say("");
    tool("Fix");
    light(-1);
    show(true);
    edges(true);
  };
  function selectStudy(i: number) {
    changed(i);
    const next = all[i];
    if (
      !currentPair ||
      (next.id !== currentPair.load.id && next.id !== currentPair.vibration.id)
    )
      return;
    const vibration = next.id === currentPair.vibration.id;
    const result = vibration ? currentPair.modes : currentPair.stress;
    display(result);
    show(false);
    edges(false);
    tool("Inspect");
    scale(vibration ? Math.max(0.01, Math.cbrt(result.volume) * 0.15) : 1);
    setView(vibration ? "Mode" : "Stress");
    if (panel.current) panel.current.scrollTop = 0;
  }
  const add = (copy = false) => {
    if (!first) return;
    const next = initial(first.id, all.length + 1);
    setAll([
      ...all,
      copy
        ? {
            ...s,
            id: next.id,
            name: next.name,
            last: undefined,
            observation: undefined,
            armSource: undefined,
          }
        : next,
    ]);
    changed(all.length);
  };
  const stop = () => {
    stopping.current = true;
    progress("Cancelling…");
    void window.desktop.cancelStudy();
  };
  const active = !!s && !!part;
  const ready = active && readyForSolve(s);
  const clearFaces = () => ({
    refine: [],
    fixed: [],
    loaded: [],
    ...(heat && { physics: { ...heat, cooled: [] } }),
    ...(flow && { physics: { ...flow, heated: [] } }),
  });
  const changeType = (k: StudyType) => {
    const keepSupports =
      !flow && k !== "flow" && kind !== "thermal" && k !== "thermal";
    patch({
      rotor: undefined,
      probe: undefined,
      observation: undefined,
      refine: [],
      physics: settings(k, s.material),
      ...(k === "flow" && { order: 2 as const }),
      fixed: keepSupports ? s.fixed : [],
      loaded: keepSupports && k !== "modal" ? s.loaded : [],
      name: studies[k] + " " + (index + 1),
    });
    tool("Fix");
    light(-1);
    selectMode(0);
    scale(1);
  };
  function localSolid(body: Solid): Solid {
    return { ...body, position: [0, 0, 0], rotation: [0, 0, 0] };
  }
  async function exportPart(format: "step" | "stl") {
    if (!part || busy) return;
    progress("Exporting " + part.name);
    say("");
    try {
      const parts = [localSolid(part)];
      const data =
        format === "step"
          ? await stepFile(parts, items)
          : await meshFile(parts, items, format);
      const out = await window.desktop.save(
        data,
        undefined,
        part.name,
        format === "step" ? true : "stl",
      );
      if (out) say("Saved " + out.name + " · local coordinates in mm");
    } catch (e) {
      say(String(e));
    } finally {
      progress("");
    }
  }
  async function run(
    solve: boolean,
    compare = false,
    arm?: ArmInputs,
    refineFace?: number,
  ) {
    if (!active || busy) return;
    const source =
      refineFace === undefined
        ? s
        : { ...s, refine: [...(s.refine ?? []), refineFace], last: undefined };
    stopping.current = false;
    play(false);
    progress("Preparing local solid");
    say("");
    light(refineFace ?? -1);
    try {
      verifyStudies([source]);
      const step = await stepFile([localSolid(part)], items);
      if (stopping.current) return;
      const calculate: Calculate = async (request, label) => {
        if (stopping.current) throw Error("Analysis cancelled.");
        const result = await window.desktop.study(step, request, (p) => {
          if (!stopping.current) progress(label + p);
        });
        if (stopping.current) throw Error("Analysis cancelled.");
        return result;
      };
      let result: Result;
      let stale = false;
      if (arm) {
        const completed = await checkArm(source, arm, calculate);
        if (stopping.current) return;
        const next = [...all];
        next[index] = completed.load;
        if (previous) {
          completed.vibration.id = previous.id;
          next[all.indexOf(previous)] = completed.vibration;
        } else next.push(completed.vibration);
        verifyStudies(next);
        setAll(next);
        setPair(completed);
        result = completed.stress;
      } else {
        result = compare
          ? await (kind === "modal" ? compareFrequencies : compareMeshes)(
              source,
              calculate,
            )
          : await calculate(job(s, solve), "");
        if (stopping.current) return;
        stale = !!s.key && result.key !== s.key;
        patch(
          {
            key: result.key,
            ...(refineFace !== undefined ? { refine: source.refine } : {}),
            ...(stale ? { ...clearFaces(), last: undefined } : {}),
            ...(solve ? { last: recorded(result) } : {}),
          },
          true,
        );
      }
      display(result);
      scale(
        result.spectrum ? Math.max(0.01, Math.cbrt(result.volume) * 0.15) : 1,
      );
      selectMode(0);
      setView(
        arm || refineFace !== undefined
          ? "Stress"
          : heat
            ? "Temperature"
            : modes
              ? "Mode"
              : "Displacement",
      );
      if (panel.current) panel.current.scrollTop = 0;
      show(!solve);
      edges(!solve && !guiding);
      tool(solve || (guiding && !stale) ? "Inspect" : "Fix");
      if (refineFace !== undefined)
        say(
          "Refined F" +
            (refineFace + 1) +
            " and reran the comparison. Check the new peak and mesh changes.",
        );
      if (stale)
        say("Part geometry changed. Assign boundary conditions again.");
    } catch (e) {
      say(stopping.current ? "Analysis cancelled." : String(e));
    } finally {
      progress("");
      light(-1);
      if (stopping.current) say("Analysis cancelled.");
    }
  }
  function setProbe(probe?: Vector) {
    patch({ probe });
    tool("Inspect");
    light(-1);
    if (panel.current) panel.current.scrollTop = 0;
  }
  function pick(i: number, point?: Vector) {
    if (busy || !r) return;
    if (mode === "Probe") {
      if (point) setProbe(point);
      else say("Pick a point directly on the mesh.");
      return;
    }
    if (mode === "Inspect") {
      light(i === highlight ? -1 : i);
      return;
    }
    const toggle = (a: number[], on: boolean) =>
      !on || a.includes(i) ? a.filter((v) => v !== i) : [...a, i];
    patch({
      fixed:
        flow && mode === "Fix"
          ? s.fixed.includes(i)
            ? []
            : [i]
          : toggle(s.fixed, mode === "Fix"),
      loaded:
        flow && mode === "Load"
          ? s.loaded.includes(i)
            ? []
            : [i]
          : toggle(s.loaded, mode === "Load"),
      ...(flow && {
        physics: {
          ...flow,
          heated: toggle(flow.heated, mode === "Convection"),
        },
      }),
      ...(heat && {
        physics: {
          ...heat,
          cooled: toggle(heat.cooled, mode === "Convection"),
        },
      }),
    });
  }
  async function exportReport() {
    if (!r || !part) return;
    try {
      const file = await window.desktop.save(
        report(project.name, part.name, s, r),
        undefined,
        part.name + " " + s.name,
        "txt",
      );
      if (file) say("Saved " + file.name);
    } catch (e) {
      say(String(e));
    }
  }
  const h = r?.thermal,
    spectrum = r?.spectrum;
  const notice = analysisMessage(message);
  const faceLinks = (indices: number[]) =>
    !r || !indices.length
      ? faceList(indices)
      : indices.map((i) => (
          <button
            type="button"
            className="fea-face-link"
            key={i}
            aria-label={"Highlight F" + (i + 1)}
            onMouseEnter={() => light(i)}
            onMouseLeave={() => light(-1)}
            onFocus={() => light(i)}
            onBlur={() => light(-1)}
            onClick={() => light(i)}
          >
            F{i + 1}
          </button>
        ));
  function refinePeak() {
    if (
      q?.surfaceFace === undefined ||
      !r ||
      !s ||
      s.refine?.includes(q.surfaceFace)
    )
      return;
    const vibration = paired && all.find((t) => t.id === paired.vibration.id);
    const inputs: ArmInputs | undefined =
      vibration?.physics?.mode === "modal" && vibration.rotor
        ? {
            material: s.material,
            young: s.young,
            poisson: s.poisson,
            density: vibration.physics.density,
            force: s.force,
            rotor: vibration.rotor,
          }
        : undefined;
    void run(true, true, inputs, q.surfaceFace);
  }
  const results = r?.flow ? (
    <FlowStats q={r.flow} />
  ) : h ? (
    <>
      <h3>Thermal results</h3>
      {(["Temperature", "Flux"] as const).map((f) => (
        <button
          key={f}
          aria-label={f === "Flux" ? "Heat flux" : "Temperature map"}
          className={"fea-stat" + (view === f ? " on" : "")}
          onClick={() => {
            setView(f);
            show(false);
            light(-1);
          }}
        >
          <span>{f === "Flux" ? "Heat flux" : "Peak temp."}</span>
          <b>{f === "Flux" ? fmt(h.peak) + " W/m²" : fmt(h.maximum) + " °C"}</b>
        </button>
      ))}
      <p>
        {view === "Flux"
          ? "Peak near " + xyz(h.atFlux) + " mm"
          : "Hot spot at " + xyz(h.hot) + " mm"}
      </p>
      <div className="fea-data">
        <span>Minimum</span>
        <b>{fmt(h.minimum)} °C</b>
        <span>Unknowns</span>
        <b>{h.dofs.toLocaleString()}</b>
      </div>
      <h3>Heat balance · W</h3>
      <div className="fea-data">
        <span>Total input</span>
        <b>{fmt(heat!.power + heat!.internal)}</b>
        <span>At fixed faces</span>
        <b>{fmt(h.removed)}</b>
        <span>To ambient</span>
        <b>{fmt(h.convected)}</b>
        <span>Imbalance</span>
        <b>{h.imbalance.toExponential(2)}</b>
      </div>
    </>
  ) : spectrum ? (
    <>
      <h3>{kind === "modal" ? "Natural frequencies" : "Buckling factors"}</h3>
      {spectrum.values.map((v, i) => (
        <button
          aria-label={"Mode " + (i + 1)}
          key={i}
          className={"fea-stat" + (modeIndex === i ? " on" : "")}
          onClick={() => {
            selectMode(i);
            show(false);
            light(-1);
          }}
        >
          <span>Mode {i + 1}</span>
          <b>
            {fmt(v)} {kind === "modal" ? "Hz" : "×"}
          </b>
        </button>
      ))}
      {kind === "buckling" && (
        <p>
          Ideal critical load ·{" "}
          {fmt(spectrum.values[modeIndex] * Math.hypot(...s.force))} N
        </p>
      )}
      <p>Largest relative motion at {xyz(spectrum.locations[modeIndex])} mm</p>
      <div className="fea-data">
        <span>Relative residual</span>
        <b>{spectrum.residuals[modeIndex].toExponential(2)}</b>
        <span>Unknowns</span>
        <b>{spectrum.dofs.toLocaleString()}</b>
      </div>
      <label>
        Shape scale
        <input
          aria-label="Shape scale"
          type="range"
          min="0"
          max={Math.cbrt(r!.volume) * 0.6}
          step="any"
          value={factor}
          onChange={(e) => scale(e.target.valueAsNumber)}
        />
      </label>
      <button className="fea-wide" onClick={() => play(!animate)}>
        {animate ? <I.Pause /> : <I.Play />}
        {animate ? "Pause shape" : "Animate shape"}
      </button>
      <p>Normalised shape at slow display speed. Amplitude is illustrative.</p>
      {kind === "modal" && (
        <>
          {spectrum.comparison ? (
            <FrequencyReview rows={spectrum.comparison} band={s.rotor} />
          ) : (
            <p className="fea-warn">
              One mesh only. Choose Check convergence to compare frequencies.
            </p>
          )}
          <button
            className="fea-wide"
            onClick={() =>
              patch(
                {
                  rotor: s.rotor
                    ? undefined
                    : { blades: prop?.dims.Blades ?? 2, low: 0, high: 12000 },
                },
                true,
              )
            }
          >
            {s.rotor ? "Remove speed sweep" : "Add speed sweep"}
          </button>
          {s.rotor && (
            <Campbell
              values={spectrum.values}
              index={modeIndex}
              band={s.rotor}
              set={(rotor) => patch({ rotor }, true)}
              select={selectMode}
            />
          )}
        </>
      )}
    </>
  ) : (
    q &&
    r && (
      <>
        <h3>Peak results</h3>
        {(
          [
            ["Displacement", fmt(q.displacement) + " mm"],
            ["Stress", fmt(q.stress) + " MPa"],
          ] as [Field, string][]
        ).map(([k, v]) => (
          <button
            key={k}
            aria-label={k}
            className={"fea-stat" + (view === k ? " on" : "")}
            onClick={() => {
              setView(k);
              show(false);
              light(-1);
            }}
          >
            <span>{k === "Stress" ? "Stress · von Mises" : "Deflection"}</span>
            <b>{v}</b>
          </button>
        ))}
        <p>
          {view === "Displacement"
            ? "Peak at " + xyz(q.atDeflection) + " mm"
            : view === "Stress"
              ? "Peak at " + xyz(q.atStress) + " mm"
              : q.atStrain
                ? "Peak at " + xyz(q.atStrain) + " mm"
                : "Legacy centre strain"}
        </p>
        <h3>Can I trust this?</h3>
        {q.comparison ? (
          <p className={convergence(q.comparison).stable ? "" : "fea-warn"}>
            {convergence(q.comparison).message}
          </p>
        ) : (
          <p className="fea-warn">
            Mesh unchecked. Run Check convergence before relying on peak stress.
          </p>
        )}
        {q.surfaceFace !== undefined && (
          <div className="peak-refine">
            Surface peak {faceLinks([q.surfaceFace])} · {fmt(q.surfaceStress!)}{" "}
            MPa
            {s.refine?.includes(q.surfaceFace) ? (
              <p>
                This face already uses half-size elements. If the peak still
                moves, review the support and reduce Size (mm).
              </p>
            ) : (s.refine?.length ?? 0) >= 24 ? (
              <p>Remove a refinement before adding another face.</p>
            ) : (
              <>
                <button
                  className="fea-wide on"
                  onMouseEnter={() => light(q.surfaceFace!)}
                  onMouseLeave={() => light(-1)}
                  onFocus={() => light(q.surfaceFace!)}
                  onBlur={() => light(-1)}
                  onClick={refinePeak}
                >
                  Refine here and rerun
                </button>
                <p>
                  Use half-size elements near this face and repeat{" "}
                  {paired ? "stress and vibration checks" : "the stress check"}.
                  A sharp clamp can still give an unreliable peak.
                </p>
              </>
            )}
          </div>
        )}
        {q.comparison && <MeshReview rows={q.comparison} hideMessage />}
        <label>
          Deformation
          <select
            aria-label="Deformation"
            value={factor}
            onChange={(e) => scale(Number(e.target.value))}
          >
            {[0, 1, 5, 10, 25, 50, 100, 500, 1000].map((k) => (
              <option key={k} value={k}>
                {k ? k + "×" : "Original"}
              </option>
            ))}
          </select>
        </label>
        {q.sampling && (
          <>
            <h3>Surface stress</h3>
            <p>
              At {xyz(q.atSurfaceStress!)} mm ·{" "}
              {q.sampling === "corners"
                ? "Unaveraged corners"
                : "Constant per linear element"}
            </p>
            <button
              className="fea-wide"
              onClick={async () => {
                try {
                  const file = await window.desktop.save(
                    surfaceCsv(r),
                    undefined,
                    "Surface stress",
                    "csv",
                  );
                  if (file) say("Saved " + file.name);
                } catch (e) {
                  say(String(e));
                }
              }}
            >
              Export surface CSV
            </button>
          </>
        )}
        <details className="advanced-results">
          <summary>Advanced</summary>
          <button
            aria-label="Strain"
            className={"fea-stat" + (view === "Strain" ? " on" : "")}
            onClick={() => {
              setView("Strain");
              show(false);
              light(-1);
            }}
          >
            <span>Principal strain</span>
            <b>{fmt(q.strain * 1e6)} µε</b>
          </button>
          <h3>Mesh convergence</h3>
          {q.comparison ? (
            <>
              <div className="fea-data">
                {q.comparison.map((row, i) => (
                  <div key={row.size} style={{ gridColumn: "1 / -1" }}>
                    {i + 1} · {fmt(row.size)} mm · {row.elements} tets
                    <br />
                    {fmt(row.stress)} MPa · {fmt(row.displacement)} mm
                  </div>
                ))}
              </div>
              <p>
                Limits per step · 5% peak stress, 2% displacement and 10% more
                elements. See report for all changes.
              </p>
            </>
          ) : (
            <p>
              Unchecked. Choose Check convergence before relying on the stress.
            </p>
          )}
          <h3>Equilibrium</h3>
          <div className="fea-data">
            <span>Reaction [N]</span>
            <b>{xyz(q.reaction.map((n) => (Math.abs(n) < 1e-8 ? 0 : n)))}</b>
            <span>Residual</span>
            <b>{q.residual.toExponential(2)}</b>
            <span>Strain energy</span>
            <b>{fmt(q.energy)} N mm</b>
            <span>Degrees of freedom</span>
            <b>{q.dofs.toLocaleString()}</b>
          </div>
        </details>
      </>
    )
  );
  return (
    <dialog
      ref={modal}
      className="fea"
      aria-label="Engineering analysis"
      onCancel={(e) => e.preventDefault()}
    >
      <div className="fea-header">
        <I.Activity />
        <strong>{studies[kind]}</strong>
        <span>{project.name}</span>
        {kind === "static" && part && (
          <button
            className="arm-check"
            disabled={!!busy}
            onClick={() => setSetup(true)}
          >
            <I.Plane />
            Arm check
          </button>
        )}
        <button onClick={exportReport} disabled={!solved || !!busy}>
          <I.Download />
          Report
        </button>
        <button disabled={!!busy} onClick={close}>
          Discard
        </button>
        <button
          disabled={!!busy}
          className="fea-primary"
          onClick={() => {
            try {
              verifyStudies(all);
              apply(all);
            } catch (e) {
              say(String(e));
            }
          }}
        >
          <I.Check />
          Apply studies
        </button>
      </div>
      <div className="fea-body">
        <fieldset disabled={!!busy} className="fea-panel">
          <div className="fea-row">
            <h3>Studies · {all.length}</h3>
            <button
              aria-label="Add study"
              disabled={!first || all.length >= 24}
              onClick={() => add()}
              title="New study"
            >
              <I.Plus />
            </button>
            <button
              aria-label="Duplicate study"
              disabled={!s || all.length >= 24}
              onClick={() => add(true)}
              title="Duplicate study"
            >
              <I.Copy />
            </button>
            <button
              aria-label="Delete study"
              disabled={!s}
              onClick={() => {
                setAll(all.filter((a) => a !== s));
                changed(Math.max(0, index - 1));
              }}
            >
              <I.Trash2 />
            </button>
          </div>
          {s && (
            <>
              <select
                aria-label="Study"
                value={index}
                onChange={(e) => selectStudy(Number(e.target.value))}
              >
                {all.map((s, i) => (
                  <option key={s.id} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
              <label>
                Analysis
                <select
                  aria-label="Analysis type"
                  value={kind}
                  onChange={(e) => changeType(e.target.value as StudyType)}
                >
                  {Object.entries(studies).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Name
                <input
                  value={s.name}
                  maxLength={60}
                  aria-label="Study name"
                  onChange={(e) => patch({ name: e.target.value }, true)}
                />
              </label>
              <label>
                Part
                <select
                  value={s.part}
                  aria-label="Study part"
                  onChange={(e) => {
                    patch({
                      part: e.target.value,
                      key: "",
                      probe: undefined,
                      observation: undefined,
                      ...clearFaces(),
                      last: undefined,
                    });
                    changed(index);
                  }}
                >
                  {!part && <option value={s.part}>Missing part</option>}
                  {parts.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {flow ? (
                <>
                  <h3>Fluid properties</h3>
                  <label>
                    Preset
                    <select
                      aria-label="Fluid preset"
                      value={flow.fluid}
                      onChange={(e) => {
                        const fluid = e.target.value as keyof typeof fluids;
                        patch({
                          physics: { ...flow, fluid, ...fluids[fluid] },
                        });
                      }}
                    >
                      <option>Air</option>
                      <option>Water</option>
                      <option disabled>Custom</option>
                    </select>
                  </label>
                  {(
                    [
                      ["rho", "Density (kg/m³)", 0.001, 1e5],
                      ["viscosity", "Viscosity (Pa s)", 1e-8, 1e3],
                      ["capacity", "Cp (J/kg K)", 1, 1e7],
                      ["conductivity", "k (W/m K)", 1e-5, 1e5],
                    ] as const
                  ).map(([k, name, min, max]) => (
                    <Num
                      key={k}
                      name={name}
                      value={flow[k]}
                      min={min}
                      max={max}
                      set={(n) =>
                        patch({ physics: { ...flow, fluid: "Custom", [k]: n } })
                      }
                    />
                  ))}
                  <p>
                    Choose the fluid volume as the solid. Air and water presets
                    approximate room temperature.
                  </p>
                </>
              ) : (
                <>
                  <h3>Material · isotropic</h3>
                  <label>
                    Preset
                    <select
                      aria-label="Material preset"
                      value={s.material}
                      onChange={(e) => {
                        const material = e.target.value,
                          p = presets[material];
                        patch({
                          material,
                          ...(p ? { young: p[0], poisson: p[1] } : {}),
                          ...(p &&
                            heat && {
                              physics: {
                                ...heat,
                                conductivity: materials[material][0],
                              },
                            }),
                          ...(p &&
                            modes && {
                              physics: {
                                ...modes,
                                density: materials[material][1],
                              },
                            }),
                        });
                      }}
                    >
                      {[...Object.keys(presets), "Custom"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  {heat ? (
                    <Num
                      name="k (W/m·K)"
                      value={heat.conductivity}
                      min={0.00001}
                      max={1e6}
                      set={(conductivity) =>
                        patch({
                          material: "Custom",
                          physics: { ...heat, conductivity },
                        })
                      }
                    />
                  ) : (
                    <>
                      <Num
                        name="E (MPa)"
                        value={s.young}
                        min={0.001}
                        max={1e9}
                        set={(young) => patch({ material: "Custom", young })}
                      />
                      <Num
                        name="Poisson ratio"
                        value={s.poisson}
                        min={-0.95}
                        max={0.49}
                        set={(poisson) =>
                          patch({ material: "Custom", poisson })
                        }
                      />
                      {modes?.mode === "modal" && (
                        <Num
                          name="ρ (kg/m³)"
                          value={modes.density}
                          min={0.01}
                          max={1e6}
                          set={(density) =>
                            patch({
                              material: "Custom",
                              physics: { ...modes, density },
                            })
                          }
                        />
                      )}
                    </>
                  )}
                  <p>
                    Presets are illustrative. Check the properties of your
                    material.
                  </p>
                </>
              )}
              <h3>Tetrahedral mesh</h3>
              <Num
                name="Size (mm)"
                value={s.size}
                min={0.0001}
                max={1e6}
                set={(size) => {
                  patch({ size });
                  display(undefined);
                  light(-1);
                }}
              />
              <label>
                Elements
                <select
                  aria-label="Elements"
                  disabled={!!flow}
                  value={s.order}
                  onChange={(e) =>
                    patch({ order: Number(e.target.value) as 1 | 2 })
                  }
                >
                  <option value={2}>Quadratic</option>
                  <option value={1}>Linear</option>
                </select>
              </label>
              <button
                className="fea-wide"
                disabled={!active}
                onClick={() => run(false)}
              >
                <I.Boxes />
                Generate mesh
              </button>
              {(kind === "static" || kind === "modal") && (
                <>
                  <h3>Local refinement</h3>
                  <p>
                    Target {fmt(s.size / 2)} mm near selected faces. Regenerate
                    the mesh to review the change.
                  </p>
                  {r && (
                    <select
                      aria-label="Refine face"
                      className="fea-wide"
                      value=""
                      disabled={(s.refine?.length ?? 0) >= 24}
                      onChange={(e) => {
                        if (e.target.value !== "")
                          patch({
                            refine: [
                              ...(s.refine ?? []),
                              Number(e.target.value),
                            ],
                          });
                      }}
                    >
                      <option value="">Add face…</option>
                      {r.faces.map((f, i) => (
                        <option
                          key={i}
                          value={i}
                          disabled={s.refine?.includes(i)}
                        >
                          F{i + 1} · {f.kind} · {fmt(f.area)} mm²
                        </option>
                      ))}
                    </select>
                  )}
                  <div>
                    {s.refine?.map((i) => (
                      <button
                        key={i}
                        aria-label={"Remove refinement F" + (i + 1)}
                        onClick={() =>
                          patch({ refine: s.refine?.filter((k) => k !== i) })
                        }
                      >
                        F{i + 1} ×
                      </button>
                    ))}
                  </div>
                  <button
                    className="fea-wide"
                    disabled={!ready || !!busy}
                    onClick={() => run(true, true)}
                  >
                    Check convergence
                  </button>
                  <p>
                    {kind === "modal"
                      ? "Compares frequencies on three meshes, ending at the selected size."
                      : "Runs three static solves, ending at the selected size. Compares stress and displacement."}
                  </p>
                </>
              )}
              {modes && (
                <label>
                  Modes
                  <select
                    aria-label="Mode count"
                    value={modes.count}
                    onChange={(e) =>
                      patch({
                        physics: { ...modes, count: Number(e.target.value) },
                      })
                    }
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              )}
              {flow ? (
                <>
                  <h3>Pressure ports & wall heat</h3>
                  <Num
                    name="Drop (Pa)"
                    value={flow.drop}
                    min={1e-8}
                    max={1e7}
                    set={(drop) => patch({ physics: { ...flow, drop } })}
                  />
                  <Num
                    name="Inlet (°C)"
                    value={flow.inletTemp}
                    min={-273.14}
                    max={1e4}
                    set={(inletTemp) =>
                      patch({ physics: { ...flow, inletTemp } })
                    }
                  />
                  <Num
                    name="Wall input (W)"
                    value={flow.watts}
                    min={0}
                    max={1e7}
                    set={(watts) => patch({ physics: { ...flow, watts } })}
                  />
                  <label>
                    Iterations
                    <select
                      aria-label="Iterations"
                      value={flow.iterations}
                      onChange={(e) =>
                        patch({
                          physics: {
                            ...flow,
                            iterations: Number(e.target.value),
                          },
                        })
                      }
                    >
                      {Array.from({ length: 29 }, (_, i) => (
                        <option key={i}>{i + 2}</option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Outlet gauge pressure is zero. Wall power is distributed
                    over the selected heat faces. Limit the mesh to 3,500
                    tetrahedra.
                  </p>
                </>
              ) : heat ? (
                <>
                  <h3>Heat sources & sinks</h3>
                  <Num
                    name="Fixed (°C)"
                    value={heat.temperature}
                    min={-273.15}
                    max={1e5}
                    set={(temperature) =>
                      patch({ physics: { ...heat, temperature } })
                    }
                  />
                  <Num
                    name="Surface (W)"
                    value={heat.power}
                    min={-1e9}
                    max={1e9}
                    set={(power) => patch({ physics: { ...heat, power } })}
                  />
                  <Num
                    name="Internal (W)"
                    value={heat.internal}
                    min={-1e9}
                    max={1e9}
                    set={(internal) =>
                      patch({ physics: { ...heat, internal } })
                    }
                  />
                  <Num
                    name="h (W/m²·K)"
                    value={heat.film}
                    min={0}
                    max={1e7}
                    set={(film) => patch({ physics: { ...heat, film } })}
                  />
                  <Num
                    name="Ambient (°C)"
                    value={heat.ambient}
                    min={-273.15}
                    max={1e5}
                    set={(ambient) => patch({ physics: { ...heat, ambient } })}
                  />
                  <p>
                    Surface watts are shared across Heat faces. Internal watts
                    are distributed over the whole volume. Select Convection
                    faces for air cooling.
                  </p>
                </>
              ) : (
                kind !== "modal" && (
                  <>
                    <h3>
                      {kind === "buckling"
                        ? "Reference force · N"
                        : "Total force · N"}
                    </h3>
                    <div className="fea-vector">
                      {s.force.map((v, i) => (
                        <Num
                          key={i}
                          name={"XYZ"[i]}
                          value={v}
                          min={-1e9}
                          max={1e9}
                          set={(n) => {
                            const force = [...s.force] as Vector;
                            force[i] = n;
                            patch({ force });
                          }}
                        />
                      ))}
                    </div>
                    <p>
                      Part-local axes. Force is distributed uniformly over the
                      selected load area.
                    </p>
                  </>
                )
              )}
              {s.last && !solved && (
                <div className="fea-record">
                  Saved run · {new Date(s.last.date).toLocaleDateString()}
                  <br />
                  {lastLabel(s.last)}
                  {s.last.summary?.comparison && (
                    <MeshReview rows={s.last.summary.comparison} saved />
                  )}
                  {s.last.spectrum?.kind === "modal" &&
                    (s.last.spectrum.comparison ? (
                      <FrequencyReview
                        rows={s.last.spectrum.comparison}
                        band={s.rotor}
                      />
                    ) : (
                      <p>Vibration mesh changes were not checked.</p>
                    ))}
                  <p>
                    Historical values. Solve to check this model and settings.
                  </p>
                </div>
              )}
            </>
          )}
        </fieldset>
        <div className="fea-center">
          <div className="fea-strip">
            {tools.map((k) => (
              <button
                className={mode === k ? "on" : ""}
                key={k}
                disabled={!r || !!busy}
                onClick={() => {
                  tool(k);
                  light(-1);
                  show(k !== "Inspect");
                }}
              >
                {k === "Inspect" ? (
                  <I.Scan />
                ) : k === "Convection" ? (
                  <I.Wind />
                ) : k === "Fix" ? (
                  <I.Lock />
                ) : heat ? (
                  <I.Flame />
                ) : (
                  <I.ArrowDown />
                )}
                {labels[k]}
              </button>
            ))}
            <span />
            {!(r?.flow && mode === "Inspect") && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={wire}
                    onChange={() => edges(!wire)}
                  />
                  Mesh
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={bc}
                    onChange={() => show(!bc)}
                  />
                  Faces
                </label>
              </>
            )}
          </div>
          {guiding && (
            <section className="arm-guide" aria-label="Arm check guide">
              <div>
                <strong>
                  {!paired
                    ? "1 of 3 · Check the setup"
                    : kind === "modal"
                      ? "3 of 3 · Review vibration"
                      : "2 of 3 · Review bending"}
                </strong>
                <p>
                  {!paired
                    ? !r
                      ? "Preview the arm to see its mounting faces."
                      : !canReview
                        ? mount
                          ? "Check the suggested faces on the right. Hover to preview them in yellow, or use Fix and Load to pick faces yourself."
                          : "Select Fix and click the clamped faces. Select Load and click the motor mounting faces. Click again to undo a selection."
                        : "Check the green supports and orange load faces. Review the motor load below to confirm force direction and material."
                    : kind === "modal"
                      ? "The mode shows a pattern of motion. Its size is exaggerated. Return to stress to export the part, then apply and save both studies."
                      : "Compare the changes on the right. Each column shows a finer mesh. Review any result above its limit before using it."}
                </p>
              </div>
              <button
                aria-label="Dismiss guide"
                title="Dismiss guide"
                onClick={() => {
                  light(-1);
                  showGuide(undefined);
                }}
              >
                <I.X />
              </button>
            </section>
          )}
          {paired && other && (
            <div className="arm-pair">
              <strong>
                Peak {fmt(paired.stress.summary!.displacement)} mm · Mode 1{" "}
                {fmt(paired.modes.spectrum!.values[0])} Hz
              </strong>
              {pairWarning ||
              modalChecks?.warning ||
              modalChecks?.edges.length ? (
                <span className="arm-warning">
                  {pairWarning && <div>{pairWarning}</div>}
                  {modalChecks?.warning && <div>{modalChecks.warning}</div>}
                  {!!modalChecks?.edges.length && (
                    <div>Check the speed range</div>
                  )}
                </span>
              ) : null}
              <button
                disabled={!!busy}
                onClick={() => selectStudy(all.indexOf(other))}
              >
                {kind === "modal" ? "View stress" : "View vibration"}
                <I.ArrowRight />
              </button>
            </div>
          )}
          {r?.flow && mode === "Inspect" ? (
            <FlowView r={r} say={say} />
          ) : r ? (
            <Viewport
              guided={guiding}
              r={r}
              study={s}
              field={view}
              factor={factor}
              index={modeIndex}
              animate={animate && !!spectrum}
              wire={wire}
              boundary={mode}
              pick={pick}
              highlight={highlight}
              showBC={bc}
            />
          ) : (
            <div className="fea-start">
              <I.Box />
              <strong>
                {!first
                  ? "Create or open a solid first"
                  : !s
                    ? "Add a study"
                    : !part
                      ? "Select an active solid"
                      : part.name}
              </strong>
              {active && (
                <>
                  <p>
                    {ready
                      ? "Solve with the saved face selections or regenerate the mesh to review them."
                      : flow
                        ? "Mesh the fluid volume. Select a planar inlet and outlet, then assign heated walls if needed."
                        : heat
                          ? "Generate a mesh and assign temperature or convection faces. Add heat using surface or internal power."
                          : kind === "modal"
                            ? "Generate a mesh and select the fixed support faces."
                            : "Generate a mesh, fix one or more faces, then select the faces carrying the force."}
                  </p>
                  <button disabled={!!busy} onClick={() => run(false)}>
                    <I.Boxes />
                    Preview mesh
                  </button>
                </>
              )}
            </div>
          )}
          {busy && (
            <div className="fea-progress">
              <I.LoaderCircle />
              <span>{busy}</span>
              {!busy.startsWith("Exporting ") && (
                <button onClick={stop}>Cancel job</button>
              )}
            </div>
          )}
          {message && (
            <div role="status" className="fea-msg">
              {notice.text}
              {notice.details && (
                <details key={notice.details}>
                  <summary>Technical details</summary>
                  <pre>{notice.details}</pre>
                </details>
              )}
            </div>
          )}
          <div className="fea-bottom">
            {r ? (
              <span>
                {r.nodes.toLocaleString()} vertices ·{" "}
                {r.elements.toLocaleString()} tetrahedra
              </span>
            ) : (
              <span>
                Local solver ·{" "}
                {flow ? "Pa, mm, °C" : heat ? "W, mm, °C" : "N, mm, MPa"}
              </span>
            )}
            {guiding ? (
              paired ? (
                <button
                  className="fea-primary"
                  disabled={!!busy}
                  onClick={() => {
                    if (other) selectStudy(all.indexOf(other));
                  }}
                >
                  {kind === "modal" ? "Return to stress" : "Review vibration"}
                  <I.ArrowRight />
                </button>
              ) : (
                <button
                  disabled={!canReview || !!busy}
                  className="fea-primary"
                  onClick={() => setSetup(true)}
                >
                  Review motor load <I.ArrowRight />
                </button>
              )
            ) : (
              <button
                disabled={!ready || !!busy}
                className="fea-primary"
                onClick={() => run(true)}
              >
                <I.Play />
                {"Solve " + kind}
              </button>
            )}
          </div>
        </div>
        <fieldset className="fea-panel" ref={panel} disabled={!!busy}>
          {s && (
            <>
              {mount && (
                <MountChoices
                  mount={mount}
                  study={s}
                  light={light}
                  choose={(faces, role) => {
                    patch({ [role]: faces });
                    show(true);
                    light(-1);
                    tool("Inspect");
                  }}
                />
              )}
              {q && results}
              {part && (
                <details className="part-output">
                  <summary>Export study part</summary>
                  <p>
                    {part.name} only, in local coordinates (mm). Exports the
                    undeformed geometry.
                  </p>
                  <div className="arm-exports">
                    <button className="on" onClick={() => exportPart("step")}>
                      STEP
                    </button>
                    <button className="on" onClick={() => exportPart("stl")}>
                      STL
                    </button>
                  </div>
                </details>
              )}
              {kind === "static" && part && (
                <ProbePanel
                  key={JSON.stringify([s.id, s.probe, s.last?.date])}
                  study={s}
                  live={!!q}
                  picking={mode === "Probe"}
                  canPick={!!r}
                  toggle={() => {
                    tool(mode === "Probe" ? "Inspect" : "Probe");
                    light(-1);
                    say("");
                  }}
                  setPoint={setProbe}
                  record={(observation) => patch({ observation }, true)}
                />
              )}
              {!q && results}
              <h3>Boundary conditions</h3>
              <div className="fea-tags">
                <span>{flow ? "Inlet" : heat ? "Temperature" : "Fixed"}</span>
                <b>{faceLinks(s.fixed)}</b>
                {kind !== "modal" && (
                  <>
                    <span>{flow ? "Outlet" : heat ? "Heat" : "Loaded"}</span>
                    <b>{faceLinks(s.loaded)}</b>
                  </>
                )}
                {flow && (
                  <>
                    <span>Heated</span>
                    <b>{faceLinks(flow.heated)}</b>
                  </>
                )}
                {heat && (
                  <>
                    <span>Convection</span>
                    <b>{faceLinks(heat.cooled)}</b>
                  </>
                )}
              </div>
              {r && (
                <>
                  <div className="fea-row">
                    <h3>Faces · {r.faces.length}</h3>
                    <button
                      disabled={
                        !s.loaded.length &&
                        !s.fixed.length &&
                        !heat?.cooled.length &&
                        !flow?.heated.length &&
                        !s.refine?.length
                      }
                      onClick={() => patch(clearFaces())}
                    >
                      Clear
                    </button>
                  </div>
                  {heat && (
                    <button
                      className="fea-wide"
                      onClick={() =>
                        patch({
                          physics: {
                            ...heat,
                            cooled: r.faces.flatMap((_, i) =>
                              s.fixed.includes(i) || s.loaded.includes(i)
                                ? []
                                : [i],
                            ),
                          },
                        })
                      }
                    >
                      Cool remaining faces
                    </button>
                  )}
                  <div className="fea-faces">
                    {r.faces.map((f, i) => (
                      <button
                        key={i}
                        aria-label={"Face " + (i + 1)}
                        title={"Centre [mm] " + xyz(f.center)}
                        onMouseEnter={() => light(i)}
                        onMouseLeave={() => light(-1)}
                        onClick={() => pick(i)}
                        className={
                          s.fixed.includes(i)
                            ? "fixed"
                            : s.loaded.includes(i)
                              ? "loaded"
                              : heat?.cooled.includes(i) ||
                                  flow?.heated.includes(i)
                                ? "cooled"
                                : ""
                        }
                      >
                        <b>F{i + 1}</b>
                        <span>{f.kind}</span>
                        {fmt(f.area, 4)} mm²
                      </button>
                    ))}
                  </div>
                  <h3>Mesh check</h3>
                  <div className="fea-data">
                    <span>Volume difference</span>
                    <b>{fmt((r.meshVolume / r.volume - 1) * 100, 3)}%</b>
                    <span>Min. quality</span>
                    <b>{fmt(r.quality, 3)}</b>
                  </div>
                  {diagnostics(r).map((m) => (
                    <p className="fea-warn" key={m}>
                      {m}
                    </p>
                  ))}
                </>
              )}
              <h3>Assumptions</h3>
              <p>{assumptions(kind)}</p>
              <p>
                Apply studies, then save the project. Recompute to regenerate
                result fields.
              </p>
            </>
          )}
        </fieldset>
      </div>
      {setup && part && (
        <ArmCheck
          s={s}
          part={part.name}
          blades={prop?.dims.Blades ?? 2}
          band={previous?.rotor}
          density={
            previous?.physics?.mode === "modal" &&
            s.material === previous.material &&
            s.young === previous.young &&
            s.poisson === previous.poisson
              ? previous.physics.density
              : undefined
          }
          full={!previous && all.length >= 24}
          close={() => setSetup(false)}
          preview={() => {
            setSetup(false);
            showGuide(s.id);
            if (panel.current) panel.current.scrollTop = 0;
            if (!r) void run(false);
            else {
              show(true);
              tool(s.fixed.length ? "Load" : "Fix");
            }
          }}
          submit={(inputs) => {
            setSetup(false);
            void run(true, true, inputs);
          }}
        />
      )}
    </dialog>
  );
}
