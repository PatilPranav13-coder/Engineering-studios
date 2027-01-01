import { useLayoutEffect, useRef, useState } from "react";
import * as I from "lucide-react";
import type { Project } from "../model.ts";
import { Scene, defaults } from "../scene.ts";
import { build, type Draft } from "./client.ts";
import "./assistant.css";

const examples = [
  [
    "Quadcopter",
    "Design a quadcopter with a 280 mm wheelbase, 5 inch props and 3 blades; create a drawing",
  ],
  [
    "Bracket",
    "A bracket 60 mm wide, 48 mm deep, 55 mm high and 5 mm thick with 6 mm holes",
  ],
  ["Gearbox", "Design a 3:1 gearbox with module 2"],
  ["Tube", "Tube with outside diameter 45 mm, bore 36 mm and length 110 mm"],
  [
    "Inline four",
    "Design a four-cylinder engine with 2 litres displacement and 86 mm stroke",
  ],
  [
    "City bus",
    "An electric city bus with 40 seats, 300 km range and 12 tonnes gross weight",
  ],
  ["Equation", "Plot z = 4*sin(x)*cos(y) from -6 to 6"],
];
const edits = [
  ["Inspect", "Check interference"],
  ["Drawing", "Create a drawing"],
  ["Parts list", "Generate a bill of materials"],
  ["Add body", "Add a red 20 x 30 x 12 mm box at (0, 0, 40)"],
];
const drone = [
  ["Rotor gap", "Optimize rotor clearance to 15 mm"],
  ["Arm study", "Prepare a motor arm study with 12 N"],
  [
    "Simulation lab",
    "Prepare an arm cooling study with 1.5 W\nCalculate 3 vibration modes\nPrepare a buckling study with 100 N",
  ],
  ["Wheelbase", "Set wheelbase to 300 mm"],
  ["Payload", "Check 150 g payload with 5 N thrust per motor"],
];
function Preview({
  draft,
  software,
  light,
}: {
  draft: Draft;
  software: boolean;
  light: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<Scene | null>(null);
  const [sweeps, show] = useState(false);
  useLayoutEffect(() => {
    const scene = new Scene(
      host.current!,
      () => {},
      () => {},
      software,
    );
    view.current = scene;
    return () => {
      scene.dispose();
      view.current = null;
    };
  }, [draft, software]);
  useLayoutEffect(() => {
    view.current?.set(
      draft.active,
      draft.meshes,
      [],
      { ...defaults, light, axes: false },
      null,
      undefined,
      { expand: 0, discs: sweeps, clashes: draft.clashes },
    );
  }, [draft, light, software, sweeps]);
  useLayoutEffect(() => {
    view.current?.fit("Isometric");
  }, [draft, software]);
  return (
    <>
      <div className="ai-scene" ref={host} />
      <div className="ai-views">
        {draft.active.some(
          (i) => i.type === "Body" && i.kind === "Propeller",
        ) && (
          <button className={sweeps ? "on" : ""} onClick={() => show(!sweeps)}>
            <I.Orbit />
            Sweeps
          </button>
        )}
        <button onClick={() => view.current?.fit("Top")}>Top</button>
        <button onClick={() => view.current?.fit("Isometric")}>
          <I.Box />
          Isometric
        </button>
      </div>
    </>
  );
}
type Props = {
  project: Project;
  selected?: string;
  software: boolean;
  light: boolean;
  close: () => void;
  apply: (d: Draft, edit: boolean) => void;
};
export function Assistant({
  project,
  selected,
  software,
  light,
  close,
  apply,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    job = useRef<AbortController | null>(null);
  const [edit, mode] = useState(false),
    [prompt, write] = useState(""),
    [status, say] = useState(""),
    [error, fail] = useState("");
  const [draft, update] = useState<Draft>(),
    [parent, refine] = useState<Draft>(),
    [scan, check] = useState(false),
    [drawing, sheet] = useState(false);
  const [external, provider] = useState(false),
    [model, choose] = useState(""),
    [models, options] = useState<string[]>([]),
    [image, attach] = useState<string>();
  const current = parent?.model ?? project,
    selection = parent?.ids.at(-1) ?? (edit ? selected : undefined),
    isEdit = edit || !!parent;
  const starters = isEdit
    ? [
        ...edits,
        ...(current.document.parameters.some((p) => p.name === "Wheelbase")
          ? drone
          : []),
        ...(selection ? [["Recolour", "Make the selected part blue"]] : []),
      ]
    : examples;
  const busy = !!status,
    shown = draft ?? parent;
  function stop() {
    job.current?.abort();
    job.current = null;
    say("");
  }
  useLayoutEffect(() => {
    dialog.current?.showModal();
    input.current?.focus();
    return stop;
  }, []);
  function invalidate() {
    update(undefined);
    fail("");
  }
  function reset(value: boolean) {
    invalidate();
    mode(value);
    refine(undefined);
    write("");
    check(false);
    sheet(false);
    input.current?.focus();
  }
  function next() {
    refine(draft);
    invalidate();
    write("");
    check(false);
    sheet(false);
    input.current?.focus();
  }
  async function reload() {
    choose("");
    options([]);
    fail("");
    try {
      const names = await window.desktop.aiModels();
      if (!names.length) throw Error("No local Ollama models found.");
      options(names);
      choose(names[0]);
    } catch (e) {
      fail(
        String(e).replace(
          /^Error: Error invoking remote method .*?Error: /,
          "",
        ),
      );
    }
  }
  async function loadImage(file?: File) {
    invalidate();
    attach(undefined);
    if (!file) return;
    if (
      file.size > 4194304 ||
      !["image/png", "image/jpeg"].includes(file.type)
    ) {
      fail("Choose a PNG or JPEG up to 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => attach(String(reader.result));
    reader.onerror = () => fail("Could not read this image.");
    reader.readAsDataURL(file);
  }
  const ready = !!prompt.trim() && (!external || !!model);
  async function run() {
    if (!ready || busy) return;
    const ctrl = (job.current = new AbortController());
    const signal = ctrl.signal;
    invalidate();
    try {
      const d = await build(
        current,
        selection,
        isEdit,
        prompt,
        external ? model : "",
        external ? image?.split(",")[1] : undefined,
        scan,
        drawing,
        signal,
        (s) => {
          if (!signal.aborted) say(s);
        },
      );
      if (!signal.aborted)
        update(
          parent ? { ...d, changes: [...parent.changes, ...d.changes] } : d,
        );
    } catch (e) {
      if (!signal.aborted) fail(e instanceof Error ? e.message : String(e));
    } finally {
      if (!signal.aborted) {
        say("");
        job.current = null;
      }
    }
  }
  const dismiss = () => {
    stop();
    close();
  };
  return (
    <dialog
      className="assistant"
      aria-label="Design assistant"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="ai-top">
        <I.Sparkles />
        <strong>Design assistant</strong>
        <div className="grow" />
        <select
          aria-label="Assistant engine"
          disabled={busy}
          value={external ? "ollama" : "built-in"}
          onChange={(e) => {
            invalidate();
            const enabled = e.target.value === "ollama";
            provider(enabled);
            attach(undefined);
            if (enabled) void reload();
          }}
        >
          <option value="built-in">On-device · MiniLM</option>
          <option value="ollama">Local Ollama</option>
        </select>
        <button aria-label="Close assistant" onClick={dismiss}>
          <I.X />
        </button>
      </div>
      <div className="ai-body">
        <div className="ai-form">
          <fieldset disabled={busy}>
            <div className="ai-modes">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  className={value === edit ? "on" : ""}
                  onClick={() => reset(value)}
                >
                  {value ? "Edit project" : "New design"}
                </button>
              ))}
            </div>
            {isEdit && (
              <div className="ai-target">
                {parent ? "Refining preview" : "Editing"} · {current.name}
                {selection
                  ? " / " +
                    (current.document.items.find((i) => i.id === selection)
                      ?.name ?? "")
                  : ""}
              </div>
            )}
            {external && (
              <>
                <div className="ai-local">
                  <select
                    aria-label="Ollama model"
                    value={model}
                    onChange={(e) => {
                      invalidate();
                      choose(e.target.value);
                    }}
                  >
                    {models.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                  <button aria-label="Refresh models" onClick={reload}>
                    <I.RefreshCw />
                  </button>
                </div>
                <p>
                  Preview sends your prompt, reference and relevant design
                  fields to your local Ollama server. Choose a vision model for
                  images.
                </p>
                <input
                  aria-label="Reference image"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => loadImage(e.target.files?.[0])}
                />
                {image && <img src={image} alt="Design reference" />}
              </>
            )}
            <label htmlFor="ai-instruction">
              {isEdit
                ? "Describe your changes"
                : "What would you like to build?"}
            </label>
            <textarea
              id="ai-instruction"
              ref={input}
              aria-label="Design instructions"
              maxLength={2400}
              placeholder={starters[0][1]}
              value={prompt}
              onChange={(e) => {
                write(e.target.value);
                invalidate();
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void run();
              }}
            />
            <p>
              Use millimetres by default. Put each instruction on a new line.
            </p>
            <div className="ai-chips">
              {starters.map(([name, text]) => (
                <button
                  key={name}
                  title={text}
                  onClick={() => {
                    write(text);
                    invalidate();
                    input.current?.focus();
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <label>
              <input
                type="checkbox"
                checked={scan}
                onChange={(e) => {
                  check(e.target.checked);
                  invalidate();
                }}
              />{" "}
              Check interference
            </label>
            <label>
              <input
                type="checkbox"
                checked={drawing}
                onChange={(e) => {
                  sheet(e.target.checked);
                  invalidate();
                }}
              />{" "}
              Add a drawing sheet
            </label>
          </fieldset>
          <button
            className="ai-primary"
            disabled={!busy && !ready}
            onClick={busy ? stop : run}
          >
            {busy ? (
              <>
                <I.Square />
                Stop
              </>
            ) : (
              <>
                <I.Play />
                Build preview
              </>
            )}
          </button>
          {error && <div role="alert">{error}</div>}
        </div>
        <div className="ai-stage">
          {shown ? (
            <>
              <Preview draft={shown} software={software} light={light} />
              <div className="ai-caption">
                <strong>{shown.model.name}</strong>
                <span>
                  {shown.count} visible solids
                  {shown.mass !== undefined
                    ? " · " + shown.mass.toFixed(1) + " g estimated"
                    : ""}
                </span>
              </div>
            </>
          ) : (
            <div className="ai-welcome">
              <I.Box />
              <strong>Preview your design</strong>
              <span>
                Describe a part or choose an example. You can rotate the model
                and revise its dimensions before applying.
              </span>
            </div>
          )}
          {busy && (
            <div className="ai-wait">
              <I.LoaderCircle />
              {status}
            </div>
          )}
        </div>
        <div
          className="ai-result"
          key={shown?.model.document.modified ?? "empty"}
        >
          {shown ? (
            <>
              <h3>{draft ? "Design review" : "Previous preview"}</h3>
              <p>{shown.intent}</p>
              {shown.issues.length > 0 && (
                <details open className="ai-warnings">
                  <summary>{shown.issues.length} potential conflicts</summary>
                  {shown.issues.map((s, i) => (
                    <div key={i}>{s}</div>
                  ))}
                </details>
              )}
              <h5>Changes</h5>
              {shown.changes.map((s, i) => (
                <div className="ai-change" key={i}>
                  {s}
                </div>
              ))}
              <h5>Checks & assumptions</h5>
              {shown.notes.map((s, i) => (
                <p key={i}>{s}</p>
              ))}
              <details>
                <summary>Features · {shown.active.length}</summary>
                {shown.active.map((i) => (
                  <p key={i.id}>
                    {i.name}
                    {i.type === "Body"
                      ? " · " +
                        Object.entries(i.dims)
                          .map(([k, v]) => k + " " + Number(v.toFixed(3)))
                          .join(", ")
                      : ""}
                  </p>
                ))}
              </details>
            </>
          ) : (
            <>
              <h3>How it works</h3>
              <h5>1 Describe</h5>
              <p>
                {external
                  ? "Generate a structured design plan with an installed model."
                  : "MiniLM matches common parts and assemblies. A dimension parser reads values and units."}
              </p>
              <h5>2 Inspect</h5>
              <p>
                The CAD kernel rebuilds each part. Check the listed changes for
                missed requirements and default values.
              </p>
              <h5>3 Apply</h5>
              <p>
                {edit
                  ? "Keep the changes as one undoable edit."
                  : "Open the result in a separate, unsaved tab."}{" "}
                Continue working with the usual CAD tools.
              </p>
            </>
          )}
        </div>
      </div>
      <div className="ai-bottom">
        <I.ShieldCheck />
        <span>
          {external
            ? "Local server · 127.0.0.1"
            : "Offline · No project data leaves this device"}
        </span>
        <div className="grow" />
        <button onClick={dismiss}>Cancel</button>
        {draft && (
          <button className="on" onClick={next}>
            Refine preview
          </button>
        )}
        <button
          className="ai-primary"
          disabled={!draft || busy || !draft.changes.length}
          onClick={() => {
            if (draft)
              try {
                apply(draft, edit);
              } catch (e) {
                fail(String(e));
              }
          }}
        >
          {edit ? "Apply changes" : "Open as new project"}
          <I.ArrowRight />
        </button>
      </div>
    </dialog>
  );
}
