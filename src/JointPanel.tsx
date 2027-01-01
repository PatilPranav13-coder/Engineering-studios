import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Plus,
  Play,
  Pause,
  RotateCcw,
  Lock,
  RotateCw,
  MoveHorizontal,
  X,
  ScanLine,
} from "lucide-react";
import type { Item, Solid, Project } from "./model.ts";
import {
  makeJoint,
  solveJoints,
  jointTravel,
  jointTree,
  drive,
  type Joint,
  type JointKind,
} from "./joints.ts";
import { verifyParameters } from "./parameters.ts";
import { scanParts } from "./service.ts";
import type { Clash } from "./scan.ts";
import "./motion.css";
import { MotionStudy } from "./analysis/MotionStudy.tsx";
import { checkPose, type Trace } from "./analysis/kinematics.ts";
import { StrokeScan } from "./StrokeScan.tsx";

const none: Joint[] = [];
const fmt = (n: number) => Number(n.toFixed(4));
const unit = (j: Joint) => (j.kind === "Revolute" ? "°" : " mm");
const icon = { Revolute: RotateCw, Slider: MoveHorizontal, Fixed: Lock };
type Props = {
  doc: Project["document"];
  active: Item[];
  ids: string[];
  busy: boolean;
  preview: (items?: Item[]) => void;
  trace: (data?: Trace) => void;
  apply: (j: Joint[]) => Promise<void>;
  back: () => void;
  close: () => void;
};
type FormProps = {
  bodies: Solid[];
  joints: Joint[];
  seed: Joint;
  edit: boolean;
  cancel: () => void;
  save: (j: Joint) => void;
  busy: boolean;
};
function JointForm({
  bodies,
  joints,
  seed,
  edit,
  cancel,
  save,
  busy,
}: FormProps) {
  const [data, set] = useState(seed);
  const [drafts, write] = useState<Record<string, string>>({});
  const expression = (name: string, value: number, label: string) => (
    <input
      type="text"
      required
      aria-label={label}
      maxLength={160}
      title="Number or parameter formula"
      value={
        drafts[name] ??
        data.formulas?.[name] ??
        String(Number(value.toPrecision(12)))
      }
      onChange={(e) => {
        const text = e.target.value;
        write({ ...drafts, [name]: text });
        set({ ...data, formulas: { ...data.formulas, [name]: text } });
      }}
    />
  );
  const clearRatio = () => {
    const formulas = { ...data.formulas },
      d = { ...drafts };
    delete formulas.ratio;
    delete d.ratio;
    write(d);
    return formulas;
  };
  const find = (id: string) => bodies.find((b) => b.id === id)!;
  const options = (which: "child" | "parent") =>
    bodies.map((b) => (
      <option
        key={b.id}
        value={b.id}
        disabled={
          which === "parent"
            ? b.id === data.child
            : b.id === data.parent || joints.some((j) => j.child === b.id)
        }
      >
        {b.name}
      </option>
    ));
  const reset = (align: boolean, parent = data.parent, child = data.child) => {
    const frame = makeJoint(find(parent), find(child), data.kind, align);
    write({});
    set({ ...frame, axis: data.axis });
  };
  const scalar = (key: "min" | "max" | "travel" | "ratio", label: string) => (
    <label>
      {label}
      {key === "ratio" ? (
        expression(key, data[key], label)
      ) : (
        <input
          type="number"
          required
          step="any"
          aria-label={label}
          value={Number.isNaN(data[key]) ? "" : data[key]}
          onChange={(e) => set({ ...data, [key]: e.target.valueAsNumber })}
        />
      )}
    </label>
  );
  const triple = (key: "anchor" | "pivot" | "orientation", label: string) => (
    <div className="joint-vector">
      <span>{label}</span>
      <div>
        {data[key].map((v, i) => (
          <label key={i}>
            {"XYZ"[i]}
            {expression(key + i, v, label + " " + "XYZ"[i])}
          </label>
        ))}
      </div>
    </div>
  );
  const moving = data.kind !== "Fixed";
  return (
    <form
      className="joint-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(data);
      }}
    >
      <h4>{edit ? "Edit joint" : "New joint"}</h4>
      <label>
        Parent
        <select
          aria-label="Joint parent"
          value={data.parent}
          onChange={(e) => reset(false, e.target.value)}
        >
          {options("parent")}
        </select>
      </label>
      <label>
        Child
        <select
          aria-label="Joint child"
          value={data.child}
          disabled={edit}
          onChange={(e) => reset(false, data.parent, e.target.value)}
        >
          {options("child")}
        </select>
      </label>
      <label>
        Type
        <select
          aria-label="Joint type"
          value={data.kind}
          onChange={(e) => {
            const kind = e.target.value as JointKind;
            set({
              ...data,
              kind,
              driver: undefined,
              formulas: clearRatio(),
              travel: 0,
              ratio: 1,
              min: kind === "Slider" ? -25 : 0,
              max: kind === "Slider" ? 25 : 360,
            });
          }}
        >
          {Object.keys(icon).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {moving && (
        <label>
          Parent axis
          <select
            aria-label="Joint axis"
            value={data.axis}
            onChange={(e) => set({ ...data, axis: +e.target.value })}
          >
            {["X", "Y", "Z"].map((a, i) => (
              <option key={i} value={i}>
                {a}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="joint-row">
        <button type="button" onClick={() => reset(false)}>
          Keep placement
        </button>
        <button type="button" onClick={() => reset(true)}>
          Align origins
        </button>
      </div>
      <small>These presets reset the frame, limits and motion link.</small>
      <details>
        <summary>Mate frames · mm / °</summary>
        {triple("anchor", "Parent anchor")}
        <label>
          <input
            type="checkbox"
            checked={!!data.fromTop}
            onChange={(e) => set({ ...data, fromTop: e.target.checked })}
          />
          Add parent height to Z
        </label>
        {triple("pivot", "Child pivot")}
        {triple("orientation", "Relative rotation")}
        <small>
          Enter numbers or parameter formulas. The child pivot meets the parent
          anchor. Rotation is applied X, then Y, then Z.
        </small>
      </details>
      {moving && (
        <>
          <h4>Limits · {unit(data)}</h4>
          {scalar("min", "Minimum travel")}
          {scalar("max", "Maximum travel")}
          <label>
            Drive
            <select
              aria-label="Motion link"
              value={data.driver ?? ""}
              onChange={(e) =>
                set({
                  ...data,
                  driver: e.target.value || undefined,
                  formulas: clearRatio(),
                  ratio: 1,
                  travel: 0,
                })
              }
            >
              <option value="">Independent</option>
              {joints
                .filter((j) => j.kind === data.kind && j.child !== data.child)
                .map((j) => (
                  <option key={j.child} value={j.child}>
                    {find(j.child).name}
                  </option>
                ))}
            </select>
          </label>
          {data.driver ? (
            <>
              {scalar("ratio", "Travel ratio")}
              <small>
                Driven travel = driver × ratio. Use a negative ratio to reverse.
              </small>
            </>
          ) : (
            scalar("travel", "Initial travel")
          )}
        </>
      )}
      <div className="joint-row">
        <button type="button" className="action" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="action primary" disabled={busy}>
          {edit ? "Update joint" : "Create joint"}
        </button>
      </div>
    </form>
  );
}
export function JointPanel({
  doc,
  active,
  ids,
  busy,
  preview,
  trace,
  apply,
  back,
  close,
}: Props) {
  const [studying, study] = useState(false);
  const joints = doc.joints ?? none;
  const bodies = doc.items.filter((i): i is Solid => i.type === "Body");
  const name = (id: string) => bodies.find((i) => i.id === id)?.name;
  const [picked, pick] = useState(ids.at(-1)),
    [form, edit] = useState<{ seed: Joint; edit: boolean }>(),
    [error, report] = useState("");
  const selected =
    joints.find((j) => j.child === picked) ??
    joints.find((j) => j.kind !== "Fixed" && !j.driver) ??
    joints[0];
  const [value, set] = useState<number>(),
    [playing, play] = useState(false),
    [period, speed] = useState(12);
  const [scan, results] = useState<{
    items: Item[];
    hits?: Clash[];
    error?: string;
  }>();
  const initial = selected?.travel ?? 0;
  const travel = value ?? initial;
  const reset = () => {
    study(false);
    play(false);
    set(undefined);
    edit(undefined);
    report("");
    results(undefined);
  };
  useLayoutEffect(() => {
    reset();
  }, [doc]);
  const pose = useMemo(() => {
    try {
      const next =
        selected && value !== undefined
          ? drive(joints, selected.child, value)
          : joints;
      const items = solveJoints(doc.items, next);
      checkPose(doc, items);
      return { items, next, values: jointTravel(next) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [doc, joints, selected, value]);
  useLayoutEffect(() => {
    preview(pose.items ?? doc.items);
    if (pose.error) play(false);
    return () => preview();
  }, [pose, doc, preview]);
  useEffect(() => {
    if (!playing || !selected) return;
    let frame = 0,
      last = performance.now(),
      v = travel,
      dir = v >= selected.max ? -1 : 1;
    const step = (now: number) => {
      const dt = Math.min(0.15, (now - last) / 1000);
      last = now;
      v += (dir * dt * (selected.max - selected.min)) / period;
      if (v >= selected.max) {
        v = selected.max;
        dir = -1;
      }
      if (v <= selected.min) {
        v = selected.min;
        dir = 1;
      }
      set(v);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, period, selected]);
  const submit = async (next: Joint[]) => {
    play(false);
    report("");
    try {
      await apply(next);
      reset();
    } catch (e) {
      report((e as Error).message);
    }
  };
  const create = () => {
    reset();
    const visible = bodies.filter((b) =>
      active.some((i) => i.id === b.id && i.visible),
    );
    const first = visible.find((b) => b.id === ids[0]) ?? visible[0];
    const free = visible.filter((b) => !joints.some((j) => j.child === b.id));
    const child =
      free.find((b) => b.id === ids[1]) ??
      free.find((b) => b !== first) ??
      free[0];
    const parent = first === child ? visible.find((v) => v !== child) : first;
    if (!parent || !child)
      return report("Show two bodies, including one without a parent joint.");
    edit({ seed: makeJoint(parent, child), edit: false });
  };
  const check = async () => {
    const items = pose.items;
    if (!items) return;
    results({ items });
    const shown = new Set(active.filter((it) => it.visible).map((it) => it.id));
    try {
      const hits = await scanParts(
        items.map((it) => ({ ...it, visible: shown.has(it.id) })),
      );
      results({ items, hits });
    } catch (e) {
      results({ items, error: (e as Error).message });
    }
  };
  const current = scan?.items === pose.items ? scan : undefined;
  const waiting = !!current && !current.hits && !current.error;
  const independent = selected && !selected.driver && selected.kind !== "Fixed";
  const vals = pose.values ?? jointTravel(joints);
  return (
    <>
      <div className="paneltitle">
        <button
          aria-label={studying ? "Back to joints" : "Back to assembly"}
          onClick={studying ? () => study(false) : back}
        >
          <ArrowLeft />
        </button>
        {studying ? "Motion study" : "Joints & motion"}
        <button aria-label="Close motion" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inspector assembly-pane motion">
        {studying && independent ? (
          <MotionStudy
            doc={doc}
            active={active}
            driver={selected}
            trace={trace}
            choose={set}
            finish={() => study(false)}
          />
        ) : form ? (
          <JointForm
            key={form.seed.child}
            seed={form.seed}
            bodies={bodies}
            joints={joints}
            edit={form.edit}
            busy={busy}
            cancel={reset}
            save={(j) => {
              pick(j.child);
              void submit(
                form.edit
                  ? joints.map((x) => (x.child === j.child ? j : x))
                  : [...joints, j],
              );
            }}
          />
        ) : (
          <>
            {selected && (
              <>
                <h4>
                  {selected.kind} · {"XYZ"[selected.axis]} axis
                </h4>
                <div className="motion-card">
                  <small>{name(selected.parent)} →</small>
                  <strong>{name(selected.child)}</strong>
                  {joints
                    .filter((j) => j.driver === selected.child)
                    .map((j) => (
                      <div className="drive-readout" key={j.child}>
                        <span>{name(j.child)}</span>
                        <b>
                          {fmt(vals.get(j.child)!)}
                          {unit(j)}
                        </b>
                      </div>
                    ))}
                  {selected.kind === "Fixed" ? (
                    <small>Rigid attachment</small>
                  ) : (
                    <>
                      <output aria-label="Current travel">
                        {fmt(vals.get(selected.child)!)}
                        {unit(selected)}
                      </output>
                      {selected.driver ? (
                        <button
                          className="action"
                          onClick={() => {
                            reset();
                            pick(selected.driver);
                          }}
                        >
                          Drive {name(selected.driver)} × {selected.ratio}
                        </button>
                      ) : (
                        <>
                          <input
                            aria-label="Motion travel"
                            type="range"
                            min={selected.min}
                            max={selected.max}
                            step="any"
                            value={Number.isFinite(travel) ? travel : initial}
                            onChange={(e) => {
                              play(false);
                              set(+e.target.value);
                            }}
                          />
                          <div className="stat">
                            <small>
                              {selected.min}
                              {unit(selected)}
                            </small>
                            <small>
                              {selected.max}
                              {unit(selected)}
                            </small>
                          </div>
                          <div className="joint-row">
                            <button
                              className="action primary"
                              disabled={busy || !!pose.error || waiting}
                              onClick={() => play(!playing)}
                            >
                              {playing ? (
                                <>
                                  <Pause />
                                  Pause
                                </>
                              ) : (
                                <>
                                  <Play />
                                  Play motion
                                </>
                              )}
                            </button>
                            <button
                              className="action"
                              aria-label="Reset motion"
                              title="Return to saved position"
                              onClick={reset}
                            >
                              <RotateCcw />
                            </button>
                            <select
                              aria-label="Stroke duration"
                              title="Seconds per stroke"
                              value={period}
                              onChange={(e) => speed(+e.target.value)}
                            >
                              {[3, 6, 12, 24, 48].map((t) => (
                                <option key={t} value={t}>
                                  {t} s
                                </option>
                              ))}
                            </select>
                          </div>
                          <label>
                            Set travel
                            <input
                              aria-label="Set travel"
                              type="number"
                              value={Number.isFinite(travel) ? fmt(travel) : ""}
                              step="any"
                              onChange={(e) => {
                                play(false);
                                set(e.target.valueAsNumber);
                              }}
                            />
                          </label>
                          <button
                            className="action"
                            disabled={
                              busy ||
                              playing ||
                              !!pose.error ||
                              value === undefined
                            }
                            onClick={() => pose.next && submit(pose.next)}
                          >
                            Apply pose
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
                {independent && (
                  <>
                    <button
                      className="action"
                      disabled={busy || waiting}
                      onClick={() => {
                        play(false);
                        set(undefined);
                        study(true);
                      }}
                    >
                      Motion study
                    </button>
                    <small>
                      Playback previews a stroke in each direction. Apply a pose
                      before saving or exporting it.
                    </small>
                  </>
                )}
                <button
                  className="action"
                  disabled={playing || busy || !!pose.error || waiting}
                  onClick={check}
                >
                  <ScanLine />
                  {waiting ? "Checking…" : "Check pose"}
                </button>
                {current?.error && <p className="error">{current.error}</p>}
                {current?.hits && (
                  <div className="pose-check">
                    {current.hits.length
                      ? current.hits.length +
                        (current.hits.length === 1
                          ? " possible conflict"
                          : " possible conflicts")
                      : "No volume overlaps found"}
                    {current.hits.map((hit) => (
                      <small key={hit.a + hit.b}>
                        {name(hit.a)} × {name(hit.b)} ·{" "}
                        {hit.sweep ? "swept" : "static"}
                      </small>
                    ))}
                    <small>
                      Visible bodies at this pose, including level rotor
                      envelopes. Other positions are unchecked.
                    </small>
                  </div>
                )}
                {independent && (
                  <StrokeScan
                    key={doc.modified + selected.child}
                    joint={selected}
                    name={name}
                    disabled={playing || busy || waiting}
                    choose={(v) => {
                      play(false);
                      set(v);
                    }}
                    pose={(v) => {
                      const next = solveJoints(
                        doc.items,
                        drive(joints, selected.child, v),
                      );
                      verifyParameters({ ...doc, items: next });
                      const ids = new Set(
                        active.filter((i) => i.visible).map((i) => i.id),
                      );
                      return next.map((i) => ({
                        ...i,
                        visible: ids.has(i.id),
                      }));
                    }}
                  />
                )}
                <div className="joint-row">
                  <button
                    className="action"
                    onClick={() => {
                      reset();
                      edit({ seed: selected, edit: true });
                    }}
                  >
                    Edit joint
                  </button>
                  <button
                    className="action"
                    disabled={busy}
                    onClick={() => submit(joints.filter((j) => j !== selected))}
                  >
                    Detach
                  </button>
                </div>
              </>
            )}
            {(pose.error || error) && (
              <p className="error">{pose.error || error}</p>
            )}
            <div className="stat">
              <h4>Joint tree · {joints.length}</h4>
              <button aria-label="Add joint" onClick={create}>
                <Plus />
                Add
              </button>
            </div>
            {!joints.length && (
              <p>
                Select a parent, Shift-select a child and press J. Or add a
                joint here and choose two bodies.
              </p>
            )}
            {jointTree(joints).map(({ joint: j, depth }) => {
              const Icon = icon[j.kind];
              return (
                <button
                  key={j.child}
                  title={name(j.parent) + " → " + name(j.child)}
                  className={"joint-item " + (j === selected ? "on" : "")}
                  style={{ paddingLeft: 5 + Math.min(depth, 6) * 11 }}
                  onClick={() => {
                    reset();
                    pick(j.child);
                  }}
                >
                  <Icon />
                  <span>{name(j.child)}</span>
                  <small>
                    {j.kind === "Fixed"
                      ? "Fixed"
                      : fmt(vals.get(j.child)!) + unit(j)}
                  </small>
                </button>
              );
            })}
          </>
        )}
        {form && error && <p className="error">{error}</p>}
      </div>
    </>
  );
}
