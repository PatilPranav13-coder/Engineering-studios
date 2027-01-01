import {
  convergence,
  percentChange,
  probeChange,
  type MeshRun,
} from "./convergence.ts";
import { fmt } from "./study.ts";
import "./meshReview.css";

export function MeshReview({
  rows,
  saved = false,
}: {
  rows: MeshRun[];
  saved?: boolean;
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
      <p role="status" className={stable ? "" : "fea-warn"}>
        {message}
      </p>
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
