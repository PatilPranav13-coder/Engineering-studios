import { useState } from "react";
import { type Study, type Vector, fmt } from "./study.ts";
import { type Observation, comparison } from "./probe.ts";
import { ProbeReview } from "./MeshReview.tsx";
import { Crosshair } from "lucide-react";

const axes = ["X", "Y", "Z"];
type Props = {
  study: Study;
  live: boolean;
  picking: boolean;
  canPick: boolean;
  toggle: () => void;
  setPoint: (point?: Vector) => void;
  record: (data?: Observation) => void;
};

export function ProbePanel({
  study: s,
  live,
  picking,
  canPick,
  toggle,
  setPoint,
  record,
}: Props) {
  const q = s.last?.summary,
    sample = q?.probe,
    a = s.observation;
  const c = a && q && comparison(a, q, s.last!.date);
  const [axis, select] = useState<Observation["axis"]>(a?.axis ?? 2);
  const [message, say] = useState("");
  return (
    <details className="probe-panel" open={!!(s.probe || a || picking)}>
      <summary>Displacement probe</summary>
      <p>
        Use part-local coordinates in mm. The same point must lie in every mesh.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const point = axes.map((k) => Number(data.get(k))) as Vector;
          if (!s.probe || point.some((v, i) => v !== s.probe![i]))
            setPoint(point);
          say("Point set. Solve again if the location changed.");
        }}
      >
        <div className="fea-vector">
          {axes.map((k, i) => (
            <label key={k}>
              {k}
              <input
                name={k}
                aria-label={"Probe " + k}
                type="number"
                required
                min={-1e9}
                max={1e9}
                step="any"
                defaultValue={s.probe?.[i]}
              />
            </label>
          ))}
        </div>
        <div className="probe-actions">
          <button type="submit" className="on">
            Set point
          </button>
          <button
            type="button"
            disabled={!canPick}
            onClick={toggle}
            className={picking ? "on" : ""}
          >
            <Crosshair />
            {picking ? "Cancel pick" : "Pick point"}
          </button>
        </div>
      </form>
      {picking ? (
        <p>
          Click a point on the mesh. Flat surfaces work best across mesh sizes.
        </p>
      ) : !canPick ? (
        <p>Preview the mesh to pick a point.</p>
      ) : null}
      {s.probe && (
        <>
          <p>Set at {s.probe.map((n) => fmt(n, 8)).join(", ")} mm</p>
          <button className="fea-wide" onClick={() => setPoint()}>
            Remove probe
          </button>
          {!sample && (
            <p>Solve static or run Arm check to evaluate this point.</p>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {sample && (
        <>
          <h3>{live ? "Signed motion" : "Saved motion"} · mm</h3>
          {!live && <p>Historical values. Solve again to check this model.</p>}
          <div className="fea-data">
            {axes.map((k, i) => (
              <div className="probe-value" key={k}>
                <span>{k}</span>
                <b>{fmt(sample.offset[i], 7)}</b>
              </div>
            ))}
          </div>
          <label>
            Compare axis
            <select
              aria-label="Probe axis"
              value={axis}
              onChange={(e) =>
                select(Number(e.target.value) as Observation["axis"])
              }
            >
              {axes.map((k, i) => (
                <option key={k} value={i}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          {q?.comparison && (
            <div className="fea-data">
              <span>Mesh size</span>
              <b>Motion {axes[axis]}</b>
              {q.comparison.map((row) => (
                <div className="probe-value" key={row.size}>
                  <span>{fmt(row.size)} mm</span>
                  <b>{fmt(row.probe![axis], 7)} mm</b>
                </div>
              ))}
            </div>
          )}
          {q?.comparison ? (
            <ProbeReview rows={q.comparison} axis={axis} />
          ) : (
            <p className="fea-warn">
              Probe mesh sensitivity unchecked. Run Check convergence.
            </p>
          )}
          {live && (
            <form
              key={s.last?.date + "-" + axis + "-" + (a?.run ?? "")}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const readings = data
                  .getAll("reading")
                  .filter((v) => v !== "")
                  .map(Number);
                if (!readings.length) {
                  say("Enter at least one signed reading in mm.");
                  return;
                }
                record({
                  run: s.last!.date,
                  point: sample.point,
                  axis,
                  readings,
                  note: String(data.get("note") ?? "").trim(),
                });
                say(
                  "Readings recorded. Apply studies and save the project to keep them.",
                );
              }}
            >
              <p>
                Repeat readings along {axes[axis]} in mm, relative to the
                unloaded part. Leave unused fields blank.
              </p>
              <div className="fea-vector">
                {[0, 1, 2].map((i) => (
                  <label key={i}>
                    #{i + 1}
                    <input
                      name="reading"
                      type="number"
                      step="any"
                      min={-1e9}
                      max={1e9}
                      aria-label={"Reading " + (i + 1)}
                      defaultValue={
                        c && a?.axis === axis ? a.readings[i] : undefined
                      }
                    />
                  </label>
                ))}
              </div>
              <label className="probe-note">
                Specimen and setup
                <input
                  name="note"
                  maxLength={160}
                  defaultValue={c ? a?.note : ""}
                />
              </label>
              <button className="fea-wide" type="submit">
                {a ? "Replace readings" : "Record readings"}
              </button>
            </form>
          )}
        </>
      )}
      {a && (
        <div className="probe-result">
          <b>
            {c ? "Recorded" : "Earlier run"} · {axes[a.axis]} (mm)
          </b>
          <p>
            {a.readings.join(", ")}
            {a.note ? " · " + a.note : ""}
          </p>
          {c ? (
            <>
              <p>Mean {fmt(c.mean, 7)} mm</p>
              <p>
                Measured − predicted <b>{fmt(c.difference, 7)} mm</b>
              </p>
              {q?.comparison && a.axis !== axis && (
                <ProbeReview rows={q.comparison} axis={a.axis} />
              )}
              <p>One point cannot verify peak stress.</p>
            </>
          ) : (
            <p>
              At {a.point.map((n) => fmt(n, 8)).join(", ")} mm. Excluded from
              comparison. Check test conditions before recording new readings.
            </p>
          )}
          <button
            onClick={() => {
              record();
              say("");
            }}
          >
            Clear readings
          </button>
        </div>
      )}
    </details>
  );
}
