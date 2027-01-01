import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Project, Item, Solid } from "../model.ts";
import type { Joint } from "../joints.ts";
import type { Vector } from "../dimensions.ts";
import {
  motionCsv,
  motionLimit,
  motionReport,
  type MotionResult,
  type Trace,
  type Stroke,
} from "./kinematics.ts";
import "./trajectory.css";
const fmt = (v: number) => String(Number(v.toPrecision(5)));
type Props = {
  doc: Project["document"];
  active: Item[];
  driver: Joint;
  trace: (data?: Trace) => void;
  choose: (v?: number) => void;
  finish: () => void;
};
export function MotionStudy({
  doc,
  active,
  driver,
  trace,
  choose,
  finish,
}: Props) {
  const rotary = driver.kind === "Revolute",
    u = rotary ? "°" : "mm";
  const bodies = active.filter(
    (it): it is Solid => it.type === "Body" && it.visible,
  );
  const [target, track] = useState(driver.child);
  let source = bodies.find((b) => b.id === target);
  for (let i = 0; i < doc.items.length && source?.kind === "Instance"; i++) {
    const id = source.dependencies[0];
    source = doc.items.find(
      (b): b is Solid => b.type === "Body" && b.id === id,
    );
  }
  const radius =
    source?.kind === "Propeller"
      ? source.dims.Diameter / 2
      : (source?.dims.Radius ?? 0);
  const [progress, status] = useState<number>(),
    [result, show] = useState<MotionResult>(),
    [index, seek] = useState(0),
    [message, say] = useState(""),
    [error, fail] = useState("");
  const output = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (result) output.current?.scrollIntoView({ block: "start" });
  }, [result]);
  const worker = useRef<Worker | null>(null);
  const points = useMemo(
    () => result?.samples.map((p) => p.position),
    [result],
  );
  const frame = result?.samples[index];
  const [metric, plot] = useState<"speed" | "accel" | "rate">("speed");
  const divisor = metric === "rate" ? (rotary ? 6 : 1) : 1000;
  const series = result?.samples.map((p) => p[metric] / divisor) ?? [0];
  const low = Math.min(0, ...series),
    high = Math.max(0, ...series);
  const ordinate = (n: number) => 88 - (80 * (n - low)) / (high - low || 1);
  useLayoutEffect(
    () => () => {
      worker.current?.terminate();
      trace();
    },
    [trace],
  );
  useLayoutEffect(() => {
    if (frame && points) {
      trace({ points, index });
      choose(frame.travel);
    }
  }, [points, frame, index, trace, choose]);
  const clear = () => {
    worker.current?.terminate();
    worker.current = null;
    trace();
    say("");
    fail("");
    show(undefined);
    choose();
    status(undefined);
    seek(0);
  };
  const start = driver.min <= 0 && driver.max > 0 && rotary ? 0 : driver.min;
  const [from, setFrom] = useState(String(start)),
    [to, setTo] = useState(
      String(rotary ? Math.min(start + 360, driver.max) : driver.max),
    );
  const [time, setTime] = useState(
    radius && source?.kind === "Propeller" ? "0.01" : "1",
  );
  const [profile, setProfile] = useState<Stroke["profile"]>("Constant");
  const run = (form: HTMLFormElement) => {
    clear();
    const f = new FormData(form);
    const stroke: Stroke = {
      driver: driver.child,
      target,
      point: ["X", "Y", "Z"].map((k) => Number(f.get(k))) as Vector,
      from: Number(from),
      to: Number(to),
      seconds: Number(time),
      steps: Number(f.get("steps")),
      profile,
    };
    try {
      const job = new Worker(new URL("./motion.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = job;
      status(0);
      const stop = () => {
        status(undefined);
        job.terminate();
        worker.current = null;
      };
      job.onerror = (e) => {
        if (worker.current === job) {
          fail(e.message || "Motion worker unavailable.");
          stop();
        }
      };
      job.onmessage = ({ data }) => {
        if (worker.current !== job) return;
        if (data.percent !== undefined) {
          status(data.percent);
          return;
        }
        if (data.error) fail(data.error);
        else {
          show(data.result);
          seek(Math.round(stroke.steps / 2));
        }
        stop();
      };
      job.postMessage({ doc, stroke });
    } catch (e) {
      clear();
      fail(String(e));
    }
  };
  const save = async (csv: boolean) => {
    if (!result) return;
    try {
      const file = await window.desktop.save(
        csv ? motionCsv(result) : motionReport(result),
        undefined,
        "Motion study",
        csv ? "csv" : "txt",
      );
      if (file) say("Saved " + file.name);
    } catch (e) {
      fail(String(e));
    }
  };
  const rateUnit = rotary ? "°/s" : "mm/s";
  return (
    <div className="trajectory">
      <h4>
        {doc.items.find((i) => i.id === driver.child)?.name} · {driver.kind}
      </h4>
      <form
        onChange={clear}
        onSubmit={(e) => {
          e.preventDefault();
          run(e.currentTarget);
        }}
      >
        <fieldset disabled={progress !== undefined}>
          <label>
            Track
            <select
              aria-label="Track component"
              value={target}
              onChange={(e) => track(e.target.value)}
            >
              {!bodies.some((b) => b.id === target) && (
                <option value={target} disabled>
                  Choose a visible part
                </option>
              )}
              {bodies.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <small>Point in component coordinates (mm)</small>
          <div key={target} className="traj-fields">
            {["X", "Y", "Z"].map((k, i) => (
              <label key={k}>
                {k}
                <input
                  aria-label={"Local " + k}
                  type="number"
                  name={k}
                  step="any"
                  min={-100000}
                  max={100000}
                  defaultValue={i ? 0 : radius}
                  required
                />
              </label>
            ))}
          </div>
          <div className="traj-fields">
            <label>
              From ({u})
              <input
                type="number"
                aria-label="Travel from"
                required
                step="any"
                min={driver.min}
                max={driver.max}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To ({u})
              <input
                type="number"
                aria-label="Travel to"
                required
                step="any"
                min={driver.min}
                max={driver.max}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
          <label>
            Profile
            <select
              aria-label="Motion profile"
              value={profile}
              onChange={(e) => setProfile(e.target.value as Stroke["profile"])}
            >
              <option value="Constant">Constant rate</option>
              <option value="Smooth">Smooth start & stop</option>
            </select>
          </label>
          <label>
            Duration (s)
            <input
              type="number"
              required
              step="any"
              min={1e-5}
              max={86400}
              aria-label="Motion duration"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <label>
            Intervals
            <input
              type="number"
              aria-label="Motion intervals"
              required
              step={1}
              name="steps"
              min={20}
              max={2000}
              defaultValue={240}
            />
          </label>
          {Number(time) > 0 && (
            <small>
              Mean drive ·{" "}
              {fmt(
                (Number(to) - Number(from)) / Number(time) / (rotary ? 6 : 1),
              )}{" "}
              {rotary ? "rpm" : "mm/s"}
            </small>
          )}
          <button
            className="action traj-run"
            type="submit"
            disabled={!bodies.some((b) => b.id === target)}
          >
            Run motion study
          </button>
        </fieldset>
      </form>
      {progress !== undefined && (
        <button className="action" onClick={clear}>
          Cancel · {progress}%
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {frame && result && (
        <section ref={output} className="traj-results">
          <label>
            Plot
            <select
              aria-label="Motion plot"
              value={metric}
              onChange={(e) => plot(e.target.value as typeof metric)}
            >
              <option value="speed">Speed · m/s</option>
              <option value="accel">Acceleration · m/s²</option>
              <option value="rate">Driver · {rotary ? "rpm" : rateUnit}</option>
            </select>
          </label>
          <svg
            role="img"
            aria-label="Motion history"
            viewBox="0 0 270 102"
            onPointerDown={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              seek(
                Math.max(
                  0,
                  Math.min(
                    series.length - 1,
                    Math.round(
                      ((((e.clientX - box.left) / box.width) * 270 - 7) / 256) *
                        (series.length - 1),
                    ),
                  ),
                ),
              );
            }}
          >
            {[8, 28, 48, 68, 88].map((y) => (
              <path key={y} d={"M7 " + y + "h256"} stroke="var(--line)" />
            ))}
            <g fill="var(--muted)" fontSize="9">
              <text x="9" y="20">
                {fmt(high)}
              </text>
              <text x="9" y="98">
                {fmt(low)}
              </text>
            </g>
            <polyline
              fill="none"
              strokeWidth={2}
              stroke="var(--accent)"
              points={series
                .map(
                  (v, i) =>
                    7 + (256 * i) / (series.length - 1) + "," + ordinate(v),
                )
                .join(" ")}
            />
            <g
              transform={
                "translate(" + (7 + (256 * index) / (series.length - 1)) + " 0)"
              }
            >
              <path d="M0 6V92" stroke="#ebaa4a" />
              <circle cy={ordinate(series[index])} r={4} fill="#ebaa4a" />
            </g>
          </svg>
          <input
            type="range"
            min={0}
            max={series.length - 1}
            step={1}
            value={index}
            aria-label="Motion sample"
            onChange={(e) => seek(e.target.valueAsNumber)}
          />
          <div className="stat">
            <small>0</small>
            <strong>{fmt(frame.time)} s</strong>
            <small>{fmt(result.stroke.seconds)} s</small>
          </div>
          <dl>
            <dt>Travel</dt>
            <dd>
              {fmt(frame.travel)}
              {rotary ? "°" : " mm"}
            </dd>
            <dt>Drive</dt>
            <dd>
              {rotary
                ? fmt(frame.rate / 6) + " rpm"
                : fmt(frame.rate) + " " + rateUnit}
            </dd>
            <dt>Speed</dt>
            <dd>{fmt(frame.speed / 1000)} m/s</dd>
            <dt>Acceleration</dt>
            <dd>{fmt(frame.accel / 1000)} m/s²</dd>
            <dt>Path length</dt>
            <dd>{fmt(result.distance)} mm</dd>
          </dl>
          <small>XYZ (mm) · {frame.position.map(fmt).join(", ")}</small>
          <h4>Sampled peaks</h4>
          <button onClick={() => seek(result.peakSpeed)}>
            Speed · {fmt(result.samples[result.peakSpeed].speed / 1000)} m/s
          </button>
          <button onClick={() => seek(result.peakAccel)}>
            Acceleration · {fmt(result.samples[result.peakAccel].accel / 1000)}{" "}
            m/s²
          </button>
          <div className="joint-row">
            <button className="action" onClick={() => save(true)}>
              Export CSV
            </button>
            <button className="action" onClick={() => save(false)}>
              Report
            </button>
          </div>
          {message && <p role="status">{message}</p>}
          <button className="action" onClick={finish}>
            Preview this pose in Joints
          </button>
        </section>
      )}
      <p>
        {motionLimit}{" "}
        {profile === "Constant" ? "Start and stop impulses excluded." : ""}{" "}
        Export results before leaving this panel.
      </p>
    </div>
  );
}
