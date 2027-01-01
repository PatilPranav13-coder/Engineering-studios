import { useLayoutEffect, useRef, useState } from "react";
import type { Item } from "./model.ts";
import type { Joint } from "./joints.ts";
import type { Clash } from "./scan.ts";
import { scanParts } from "./service.ts";
type Sample = { travel: number; hits: Clash[] };
const number = (v: number) => Number(v.toFixed(4));
export function StrokeScan({
  joint,
  pose,
  choose,
  name,
  disabled,
}: {
  joint: Joint;
  pose: (travel: number) => Item[];
  choose: (travel: number) => void;
  name: (id: string) => string | undefined;
  disabled: boolean;
}) {
  const [running, run] = useState(false),
    [samples, show] = useState<Sample[]>([]),
    [error, fail] = useState(""),
    [count, limit] = useState(9);
  const start = useRef<HTMLInputElement>(null),
    end = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const scan = async () => {
    const a = start.current!.valueAsNumber,
      b = end.current!.valueAsNumber;
    const key = ++generation.current;
    const next: Sample[] = [];
    show([]);
    fail("");
    run(true);
    try {
      if (
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a >= b ||
        a < joint.min ||
        b > joint.max
      )
        throw Error("Enter an increasing range inside the travel limits.");
      for (let i = 0; i < count; i++) {
        const travel = i === count - 1 ? b : a + ((b - a) * i) / (count - 1);
        const hits = await scanParts(pose(travel));
        if (generation.current !== key) return;
        next.push({ travel, hits });
        show([...next]);
      }
    } catch (e) {
      if (generation.current === key) fail((e as Error).message);
    } finally {
      if (generation.current === key) run(false);
    }
  };
  const conflicts = samples.filter((p) => p.hits.length);
  const unit = joint.kind === "Revolute" ? "°" : " mm";
  return (
    <details className="stroke-scan">
      <summary>Check a range of motion</summary>
      <small>
        Samples visible bodies and level rotor envelopes. Collisions between
        samples can be missed.
      </small>
      <label>
        From {unit}
        <input
          aria-label="Scan start"
          type="number"
          ref={start}
          step="any"
          disabled={running}
          defaultValue={joint.min}
          onChange={() => show([])}
        />
      </label>
      <label>
        To {unit}
        <input
          aria-label="Scan end"
          type="number"
          ref={end}
          step="any"
          disabled={running}
          defaultValue={joint.max}
          onChange={() => show([])}
        />
      </label>
      <label>
        Positions
        <select
          aria-label="Sample count"
          value={count}
          disabled={running}
          onChange={(e) => {
            limit(+e.target.value);
            show([]);
          }}
        >
          {[3, 5, 9, 17, 33].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {running ? (
        <button
          className="action"
          onClick={() => {
            generation.current++;
            run(false);
          }}
        >
          Stop · {samples.length} / {count}
        </button>
      ) : (
        <button className="action" disabled={disabled} onClick={scan}>
          Scan motion
        </button>
      )}
      {error && <p className="error">{error}</p>}
      {!!samples.length && (
        <>
          <div className="stat">
            {conflicts.length} flagged / {samples.length} checked
          </div>
          <div className="stroke-points">
            {samples.map(({ hits, travel }) => (
              <button
                key={travel}
                aria-label={"Preview " + number(travel) + unit}
                title={
                  number(travel) + unit + " · " + hits.length + " conflicts"
                }
                className={hits.length ? "flag" : ""}
                onClick={() => choose(travel)}
              />
            ))}
          </div>
          {conflicts.map((s) => (
            <button
              className="stroke-result"
              key={s.travel}
              onClick={() => choose(s.travel)}
            >
              {number(s.travel)}
              {unit} · {s.hits.length} flagged
              <small>
                {name(s.hits[0].a)} × {name(s.hits[0].b)}
              </small>
            </button>
          ))}
        </>
      )}
    </details>
  );
}
