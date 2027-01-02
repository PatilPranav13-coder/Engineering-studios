import {
  convergence,
  percentChange,
  probeChange,
  type MeshRun,
} from "./convergence.ts";
import {
  frequencyReview,
  crossingWarning,
  frequencyNote,
  type FrequencyRun,
} from "./frequencies.ts";
import type { SpeedBand } from "./rotor.ts";
import { fmt } from "./study.ts";
import "./meshReview.css";

export function MeshReview({
  rows,
  saved = false,
  hideMessage = false,
}: {
  rows: MeshRun[];
  saved?: boolean;
  hideMessage?: boolean;
}) {
  const { checks, distinct, message, stable, warning, steps } =
    convergence(rows);
  const metrics = [
    ["Displacement", checks.displacement],
    ["Peak stress", checks.stress],
    ["Surface stress", checks.surface],
  ] as const;
  return (
    <div className="mesh-review" aria-label="Mesh changes">
      {saved && warning && <b className="fea-warn">{warning}</b>}
      <table>
        <caption>Change on each refinement</caption>
        <thead>
          <tr>
            <th scope="col">Result</th>
            <th scope="col">1 → 2</th>
            <th scope="col">2 → 3</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(([label, check]) => (
            <tr key={label}>
              <th scope="row">
                {label}
                <small className={check.ok ? "" : "fea-warn"}>
                  {check.status}
                </small>
              </th>
              {check.changes.map((change, i) => (
                <td
                  key={i}
                  className={distinct && change > check.limit ? "fea-warn" : ""}
                >
                  {percentChange(change)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!distinct && (
        <p>
          Element counts changed by{" "}
          {steps.map((p) => fmt((p.growth - 1) * 100, 3) + "%").join(" and ")}.
          Each step needs at least 10% more elements.
        </p>
      )}
      {!hideMessage && (
        <p role="status" className={stable ? "" : "fea-warn"}>
          {message}
        </p>
      )}
    </div>
  );
}

export function FrequencyReview({
  rows,
  band,
}: {
  rows: FrequencyRun[];
  band?: SpeedBand;
}) {
  const { checks, edges, distinct, warning } = frequencyReview(rows, band);
  return (
    <div
      className="mesh-review frequency-review"
      aria-label="Vibration mesh changes"
    >
      <table>
        <caption>Frequency change on each refinement</caption>
        <thead>
          <tr>
            <th scope="col">Mode</th>
            <th scope="col">1 → 2</th>
            <th scope="col">2 → 3</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((c, i) => (
            <tr key={i}>
              <th scope="row">
                {i + 1} · {fmt(rows[2].values[i])} Hz
                <small className={c.ok ? "" : "fea-warn"}>{c.status}</small>
              </th>
              {c.changes.map((n, j) => (
                <td key={j} className={distinct && n > 0.02 ? "fea-warn" : ""}>
                  {percentChange(n)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {warning && (
        <p role="status" className="fea-warn">
          {warning}.{" "}
          {distinct
            ? "Refine the mesh and check the supports."
            : "Each step needs at least 10% more elements."}
        </p>
      )}
      {edges.length > 0 && (
        <div role="status" className="fea-warn">
          {crossingWarning}
          {edges.map((e) => (
            <div key={e.mode + "-" + e.order}>
              Mode {e.mode} · {e.order === 1 ? "Shaft" : "Blade pass"}
              <br />
              {e.speeds.map((n) => fmt(n, 7)).join(" → ")} rpm
            </div>
          ))}
        </div>
      )}
      <details>
        <summary>Frequencies by mesh</summary>
        {rows.map((row) => (
          <p key={row.size}>
            <b>
              {fmt(row.size)} mm · {row.elements.toLocaleString()} elements
            </b>
            <br />
            {row.values.map((v) => fmt(v, 7)).join(" · ")} Hz
          </p>
        ))}
      </details>
      <p>{frequencyNote}</p>
    </div>
  );
}

export function ProbeReview({
  rows,
  axis,
}: {
  rows: MeshRun[];
  axis: 0 | 1 | 2;
}) {
  const { ok, status, absolute, relative } = probeChange(rows, axis);
  return (
    <div className="probe-review">
      <strong className={ok ? "" : "fea-warn"}>
        Probe {"XYZ"[axis]} · {status}
      </strong>
      {absolute.map((d, i) => (
        <div key={i}>
          <span>
            {i + 1} → {i + 2}
          </span>
          <span>{fmt(d, 4)} mm</span>
          <b>{percentChange(relative[i])}</b>
        </div>
      ))}
      {!ok && (
        <p>
          Review absolute changes before comparing with measurements.
          Percentages can be misleading near zero.
        </p>
      )}
    </div>
  );
}
