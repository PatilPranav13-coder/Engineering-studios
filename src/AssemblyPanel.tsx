import { useLayoutEffect, useMemo, useState } from "react";
import { X, ScanLine, ClipboardList, Boxes } from "lucide-react";
import type { Item, Solid } from "./model.ts";
import type { Display } from "./kernel.ts";
import type { Clash } from "./scan.ts";
import { rotorSpacing, summary, type ReviewOverlay } from "./assembly.ts";
import { scanParts } from "./service.ts";
import "./assembly.css";
const num = (n: number) => Number(n.toFixed(3));
export function AssemblyPanel({
  items,
  meshes,
  close,
  show,
  choose,
  parameters,
  example,
  motion,
  jointCount,
}: {
  motion: () => void;
  jointCount: number;
  example: () => void;
  items: Item[];
  meshes: Map<string, Display>;
  close: () => void;
  show: (data?: ReviewOverlay) => void;
  choose: (ids: string[]) => void;
  parameters: () => void;
}) {
  const { rows, missing, mass, center } = useMemo(
    () => summary(items, meshes),
    [items, meshes],
  );
  const { list, pairs } = useMemo(() => rotorSpacing(items), [items]);
  const [expand, explode] = useState(0),
    [discs, display] = useState(true),
    [mark, toggle] = useState(false);
  const [scan, setScan] = useState<{
    items: Item[];
    running?: boolean;
    hits?: Clash[];
    error?: string;
  }>();
  const result = scan?.items === items ? scan : undefined;
  const issues = result?.hits;
  const [focus, highlight] = useState<Clash>();
  const name = (id: string) => items.find((v) => v.id === id)?.name;
  useLayoutEffect(() => {
    const flagged = focus && issues?.includes(focus) ? [focus] : (issues ?? []);
    show({
      expand,
      discs,
      centroid: mark ? center : undefined,
      clashes: flagged.flatMap((v) => [v.a, v.b]),
    });
    return () => show();
  }, [expand, discs, mark, center, issues, show, focus]);
  const check = async () => {
    setScan({ items, running: true });
    highlight(undefined);
    explode(0);
    try {
      setScan({ items, hits: await scanParts(items) });
    } catch (e) {
      setScan({ items, error: (e as Error).message });
    }
  };
  return (
    <>
      <div className="paneltitle">
        Assembly review
        <button aria-label="Close assembly" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inspector assembly-pane">
        <button
          className="action"
          onClick={motion}
          aria-label="Joints and motion"
        >
          Joints & motion <small>{jointCount} · J</small>
        </button>
        {!list.length && (
          <button className="action" onClick={example}>
            Open quadcopter example
          </button>
        )}
        <h4>
          <Boxes />
          {rows.length} visible bodies
        </h4>
        <div className="stat">
          Estimated mass<b>{missing ? "Incomplete" : num(mass) + " g"}</b>
        </div>
        {center && (
          <>
            <div className="stat">Centre of mass</div>
            <b>{center.map(num).join(" · ")} mm</b>
            <label>
              <input
                type="checkbox"
                checked={mark}
                onChange={(e) => toggle(e.target.checked)}
              />
              Show centre of mass
            </label>
          </>
        )}
        {missing > 0 && (
          <p>
            Set density under Measure for {missing} remaining bodies to get a
            total.
          </p>
        )}
        <div className="stat">
          Exploded view
          <button disabled={!expand} onClick={() => explode(0)}>
            Reset
          </button>
        </div>
        <input
          aria-label="Exploded view"
          type="range"
          min="0"
          max="100"
          value={expand}
          onChange={(e) => explode(+e.target.value)}
        />
        {list.length > 0 && (
          <>
            <h4>Rotor envelopes</h4>
            <label>
              <input
                type="checkbox"
                checked={discs}
                onChange={(e) => display(e.target.checked)}
              />
              Show swept discs
            </label>
            {pairs.length > 0 && (
              <div
                className={
                  "clearance-result " + (pairs[0].gap <= 0 ? "risk" : "")
                }
              >
                <span>Minimum XY tip gap</span>
                <strong>{num(pairs[0].gap)} mm</strong>
                <small>
                  {pairs[0].gap <= 0
                    ? "Disc envelopes overlap or touch"
                    : "Based on nominal rotor diameters"}
                </small>
              </div>
            )}
            {list.some((r) => !r.level) && (
              <p className="error">
                Tilted rotors are excluded from swept checks.
              </p>
            )}
            <button className="action" onClick={parameters}>
              Edit parameters
            </button>
          </>
        )}
        <button
          className="action primary"
          disabled={rows.length < 2 || result?.running}
          onClick={check}
        >
          <ScanLine />
          {result?.running ? "Checking pairs…" : "Check interference"}
        </button>
        {result?.error && <p className="error">{result.error}</p>}
        {issues && (
          <div className="assembly-issues">
            {!issues.length ? (
              <b>No volume overlaps found</b>
            ) : (
              <b>{issues.length} possible conflicts</b>
            )}
            {issues.map((c, i) => (
              <button
                key={i}
                className={c === focus ? "on" : ""}
                onClick={() => highlight(c === focus ? undefined : c)}
              >
                {name(c.a)} × {name(c.b)}
                <small>
                  {c.sweep ? "Rotor envelope" : "Static overlap"} ·{" "}
                  {num(c.volume)} mm³
                </small>
              </button>
            ))}
          </div>
        )}
        <p>
          Uses assembled positions and sums the visible bodies. Overlapping
          parts count separately. Rotor checks use conservative envelopes.
          Example densities are estimates. No flight or load simulation.
        </p>
        <h4>
          <ClipboardList />
          Parts list
        </h4>
        {rows.map((r) => (
          <button
            className="bom-line"
            key={r.item.id}
            title={"Inspect " + r.item.name}
            onClick={() => choose([r.item.id])}
          >
            <span>{r.item.name}</span>
            <small>{r.mass !== undefined ? num(r.mass) + " g" : "—"}</small>
          </button>
        ))}
      </div>
    </>
  );
}
