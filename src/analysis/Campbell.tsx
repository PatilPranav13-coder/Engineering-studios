import { useState } from "react";
import { crossings, checkSpeedBand, type SpeedBand } from "./rotor.ts";
export function Campbell({
  values,
  band,
  set,
  select,
  index,
}: {
  values: number[];
  band: SpeedBand;
  set: (b: SpeedBand) => void;
  select: (i: number) => void;
  index: number;
}) {
  const [warning, warn] = useState("");
  const points = crossings(values, band).filter((c) => c.inside);
  const range = Math.max(...values, (band.high * band.blades) / 60) * 1.06;
  const x = (rpm: number) =>
    7 + ((rpm - band.low) / (band.high - band.low)) * 192;
  const y = (hz: number) => 99 - (hz * 90) / range;
  return (
    <div className="rpm">
      <h3>Speed sweep · rpm</h3>
      <div className="fea-vector">
        {(["blades", "low", "high"] as const).map((k, i) => (
          <label key={k}>
            {["Blades", "From", "To"][i]}
            <input
              type="number"
              aria-label={["Rotor blades", "Minimum rpm", "Maximum rpm"][i]}
              key={k + band[k]}
              step="any"
              defaultValue={band[k]}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const next = { ...band, [k]: e.currentTarget.valueAsNumber };
                try {
                  checkSpeedBand(next);
                  set(next);
                  warn("");
                } catch {
                  e.currentTarget.value = String(band[k]);
                  warn(
                    "Use 1–100 blades and an increasing speed interval up to 1,000,000 rpm.",
                  );
                }
              }}
            />
          </label>
        ))}
      </div>
      {warning && <p className="fea-warn">{warning}</p>}
      <svg
        viewBox="0 0 206 106"
        aria-label="Frequency versus rotor speed"
        role="img"
      >
        <path d="M7 5V99H199" fill="none" stroke="var(--border)" />
        {values.map((v, i) => (
          <line
            key={i}
            x1="7"
            x2="199"
            y1={y(v)}
            y2={y(v)}
            stroke={i === index ? "var(--text)" : "var(--muted)"}
            strokeDasharray={i === index ? "" : "3 3"}
          />
        ))}
        {[1, band.blades].map((order, i) => (
          <line
            key={i}
            x1="7"
            x2="199"
            y1={y((band.low * order) / 60)}
            y2={y((band.high * order) / 60)}
            stroke={i ? "#f1973c" : "#308cda"}
            strokeWidth={1.8}
          />
        ))}
        {points.map((c) => (
          <circle
            key={c.mode + "-" + c.order}
            r="3"
            cx={x(c.rpm)}
            cy={y(c.hz)}
            fill={c.order === 1 ? "#308cda" : "#f1973c"}
            stroke="var(--field)"
          />
        ))}
      </svg>
      <div className="rpm-key">
        <span>Shaft</span>
        <span>Blade pass</span>
        <span>Mode · Hz</span>
      </div>
      {points.map((c) => (
        <button
          className={"rpm-cross" + (index === c.mode - 1 ? " on" : "")}
          key={c.mode + "-" + c.order}
          onClick={() => select(c.mode - 1)}
        >
          M{c.mode} · {c.order === 1 ? "Shaft" : "Blades"}
          <b>{Math.round(c.rpm).toLocaleString()} rpm</b>
        </button>
      ))}
      <p>
        {points.length
          ? "Frequency crossings only."
          : "No crossings on this mesh in this interval."}{" "}
        Fixed modes, no mounted mass, response amplitude or safety prediction.
      </p>
    </div>
  );
}
