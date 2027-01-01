import { useState, useEffect, useLayoutEffect, useMemo } from "react";
import {
  CheckCircle2,
  Pin,
  Unlink,
  FlipVertical2,
  Box,
  Axis3d,
} from "lucide-react";
import type { Display } from "./kernel.ts";
import type { Inspection } from "./inspect.ts";
import type { Hit } from "./scene.ts";
import { inspectParts } from "./service.ts";
import { changed, type Solid, type Item } from "./model.ts";
import {
  material,
  massProperties,
  comparePoints,
  axisNames,
  type Overlay,
  type PickRecord,
  type SamplePoint,
} from "./metrology.ts";
import "./inspect.css";
const fmt = (n: number, places = 3) =>
  Math.abs(n) > 0 && Math.abs(n) < 10 ** -places && Math.abs(n) > 1e-10
    ? n.toExponential(3)
    : (Math.abs(n) < 1e-10 ? 0 : n).toLocaleString("en-US", {
        maximumFractionDigits: places,
      });
const vec = (v: number[]) => v.map((x) => fmt(x)).join(" · ");
const stat = (name: string, value: string) => (
  <div className="stat">
    <span>{name}</span>
    <b title={value}>{value}</b>
  </div>
);
type Stats = Inspection["properties"];
function Mass({
  part,
  items,
  edit,
  stats,
}: {
  part: Solid;
  items: Item[];
  edit: (b: Solid) => void;
  stats: Stats;
}) {
  const assigned = material(part, items);
  const [value, set] = useState(String(assigned?.density ?? ""));
  useEffect(
    () => set(String(assigned?.density ?? "")),
    [part, assigned?.density],
  );
  const properties =
    assigned && massProperties(stats.volume, stats.moments, assigned.density);
  const save = () => {
    if (value === String(assigned?.density ?? "")) return;
    set(String(assigned?.density ?? ""));
    edit(changed(part, { density: value.trim() ? Number(value) : undefined }));
  };
  return (
    <>
      <h4>
        <Axis3d />
        Mass properties
      </h4>
      <label className="field">
        <span>Density</span>
        <div>
          <input
            aria-label="Density"
            type="number"
            min="0"
            step="any"
            placeholder="Enter value"
            value={value}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                set(String(assigned?.density ?? ""));
                e.stopPropagation();
              }
            }}
            onBlur={save}
          />
          <small>kg/m³</small>
        </div>
      </label>
      {assigned && assigned.from.id !== part.id && (
        <small>Inherited from {assigned.from.name}</small>
      )}
      {properties ? (
        <>
          {stat("Mass", fmt(properties.mass, 7) + " kg")}
          <details>
            <summary>Centroidal inertia · kg·mm²</summary>
            {axisNames.map((name, i) => (
              <div key={name}>
                {stat(
                  "I" + name.toLowerCase() + name.toLowerCase(),
                  fmt(properties.inertia[i], 6),
                )}
              </div>
            ))}
            <small>World axes through the centre of mass</small>
          </details>
        </>
      ) : (
        <small>
          Set a uniform material density to calculate mass and inertia.
        </small>
      )}
      {stat("Centre of mass", vec(stats.center))}
      <small>World X · Y · Z in mm, uniform density</small>
      <h4>
        <Box />
        Bounding box · mm
      </h4>
      {stat("Size", vec(stats.box.size))}
      {stat("Minimum", vec(stats.box.min))}
      {stat("Maximum", vec(stats.box.max))}
    </>
  );
}
function SliceView({
  slice,
  axis,
}: {
  slice: NonNullable<Inspection["slice"]>;
  axis: number;
}) {
  const { vertices, triangles, lines } = slice.cap;
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  let x = Infinity,
    y = Infinity,
    X = -Infinity,
    Y = -Infinity;
  for (let i = 0; i < vertices.length; i += 3) {
    x = Math.min(x, vertices[i + u]);
    X = Math.max(X, vertices[i + u]);
    y = Math.min(y, -vertices[i + v]);
    Y = Math.max(Y, -vertices[i + v]);
  }
  const pad = Math.max(X - x, Y - y) * 0.08;
  if (!(pad > 0) || triangles.length > 120000 || lines.length > 240000)
    return null;
  const point = (a: number[], i: number) => a[i + u] + "," + -a[i + v];
  let fill = "",
    stroke = "";
  for (let i = 0; i < triangles.length; i += 3)
    fill +=
      "M" +
      point(vertices, 3 * triangles[i]) +
      "L" +
      point(vertices, 3 * triangles[i + 1]) +
      "L" +
      point(vertices, 3 * triangles[i + 2]) +
      "Z";
  for (let i = 0; i < lines.length; i += 6)
    stroke += "M" + point(lines, i) + "L" + point(lines, i + 3);
  return (
    <svg
      className="slice-view"
      aria-label="Section profile"
      viewBox={[x - pad, y - pad, X - x + 2 * pad, Y - y + 2 * pad].join(" ")}
    >
      <path d={fill} fill="currentColor" opacity=".64" />
      <path
        d={stroke}
        stroke="currentColor"
        strokeWidth={pad * 0.09}
        fill="none"
      />
    </svg>
  );
}
type Mode = "Part" | "Compare" | "Section";
export function InspectionPanel({
  part,
  items,
  ids,
  mesh,
  hit,
  reference,
  pin,
  overlay,
  edit,
}: {
  part: Solid;
  items: Item[];
  ids: string[];
  mesh?: Display;
  hit: Hit | null;
  reference?: SamplePoint;
  pin: (point?: SamplePoint) => void;
  overlay: (value?: Overlay) => void;
  edit: (b: Solid) => void;
}) {
  const candidates = items.filter(
    (i): i is Solid => i.type === "Body" && i.id !== part.id,
  );
  const previous = ids
    .slice(0, -1)
    .reverse()
    .find((id) => candidates.some((c) => c.id === id));
  const [mode, choose] = useState<Mode>(previous ? "Compare" : "Part"),
    [second, setSecond] = useState(previous ?? "");
  useEffect(() => {
    if (previous) {
      setSecond(previous);
      choose("Compare");
    }
  }, [previous]);
  const [axis, setAxis] = useState(2),
    [offset, move] = useState<string>(),
    [reverse, flip] = useState(false);
  const [stats, showStats] = useState<{
    part: Solid;
    items: Item[];
    data: Stats;
  }>();
  const shape =
    stats?.part === part && stats.items === items ? stats.data : undefined;
  const box = shape?.box;
  const middle = box
    ? Number(((box.min[axis] + box.max[axis]) / 2).toPrecision(12))
    : undefined;
  const text = offset ?? String(middle ?? "");
  const other =
    mode === "Compare" ? candidates.find((c) => c.id === second) : undefined;
  const job = useMemo(() => {
    let pick: PickRecord | undefined;
    if (mode === "Part" && hit && hit.mode !== "Object" && mesh) {
      pick = {
        mode: hit.mode,
        number:
          hit.mode === "Face"
            ? mesh.faceNumbers[hit.index]
            : hit.mode === "Edge"
              ? mesh.edgeNumbers[hit.index]
              : hit.index + 1,
        point: hit.point,
      };
    }
    const section =
      mode === "Section" && text !== ""
        ? { axis, offset: Number(text), reverse }
        : undefined;
    return { pick, section, parts: other ? [part, other] : [part], items };
  }, [part, other, items, mesh, mode, hit, axis, text, reverse]);
  const [state, report] = useState<{
    job: typeof job;
    data?: Inspection;
    error?: string;
  }>();
  const current = state?.job === job ? state : undefined;
  const result = current?.data,
    feature = result?.feature,
    pair = result?.pair,
    slice = result?.slice;
  const point = useMemo(
    () =>
      feature && job.pick
        ? { ...job.pick, info: feature, id: part.id, name: part.name }
        : undefined,
    [feature, job, part],
  );
  const diff = reference && point ? comparePoints(reference, point) : undefined;
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        inspectParts(job.parts, job.items, {
          pick: job.pick,
          section: job.section,
        })
          .then((data) => {
            if (!active) return;
            showStats({ part, items: job.items, data: data.properties });
            report({ job, data });
          })
          .catch((e) => {
            if (active) report({ job, error: e.message });
          });
      },
      job.section ? 160 : 20,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [job, part]);
  useLayoutEffect(() => {
    if (slice)
      overlay({ id: part.id, section: { cut: slice.cut, cap: slice.cap } });
    else if (pair)
      overlay({
        id: part.id,
        overlap: pair.overlap,
        points: pair.overlap ? undefined : pair.points,
      });
    else if (reference && mode === "Part")
      overlay({
        id: part.id,
        points: point ? [reference.point, point.point] : [reference.point],
      });
    else overlay();
    return () => overlay();
  }, [mode, part, reference, point, pair, slice, overlay]);
  return (
    <section className="measure-panel">
      <div className="measure-tabs">
        {(["Part", "Compare", "Section"] as const).map((m) => (
          <button
            key={m}
            className={mode === m ? "on" : ""}
            onClick={() => choose(m)}
          >
            {m}
          </button>
        ))}
      </div>
      {mode === "Part" && (
        <>
          {point && feature && (
            <div className="pick-detail">
              <h4>
                {point.mode} {point.number} ·{" "}
                {feature.kind.toLowerCase().replaceAll("_", " ")}
              </h4>
              {feature.area !== undefined &&
                stat("Face area", fmt(feature.area) + " mm²")}
              {feature.length !== undefined &&
                stat("Edge length", fmt(feature.length) + " mm")}
              {feature.radius !== undefined && (
                <>
                  {stat("Radius", fmt(feature.radius) + " mm")}
                  {stat("Diameter", fmt(2 * feature.radius) + " mm")}
                </>
              )}
              {stat("XYZ · mm", vec(point.point))}
              <button className="action" onClick={() => pin(point)}>
                <Pin />
                {reference ? "Replace reference" : "Set reference"}
              </button>
            </div>
          )}
          {reference && (
            <div className="pick-detail">
              <div className="measure-ref">
                A · {reference.name} · {reference.mode} {reference.number}
                <button aria-label="Clear reference" onClick={() => pin()}>
                  <Unlink />
                </button>
              </div>
              {diff && point && reference !== point ? (
                <>
                  {stat(
                    diff.approximate ? "Pick distance ≈" : "Point distance",
                    fmt(diff.distance, 6) + " mm",
                  )}
                  {stat("Δ XYZ · mm", vec(diff.delta))}
                  {diff.angle !== undefined && (
                    <>
                      {stat(
                        point.mode === "Face"
                          ? "Normal angle"
                          : "Direction angle",
                        fmt(diff.angle, 5) + "°",
                      )}
                      {stat(
                        point.mode === "Face" ? "Surface angle" : "Line angle",
                        fmt(Math.min(diff.angle, 180 - diff.angle), 5) + "°",
                      )}
                    </>
                  )}
                  {diff.approximate && (
                    <small>
                      Approximate pick locations on the display mesh. Curved
                      faces use local normals.
                    </small>
                  )}
                </>
              ) : (
                <small>Pick another vertex, face or straight edge.</small>
              )}
            </div>
          )}
          {shape && (
            <>
              <div className="measure-valid">
                <CheckCircle2 />
                Valid solid geometry
              </div>
              {stat("Volume", fmt(shape.volume) + " mm³")}
              {stat("Surface area", fmt(shape.area) + " mm²")}
              {stat("Faces · edges", shape.faces + " · " + shape.edges)}
              <Mass part={part} items={items} stats={shape} edit={edit} />
              {!reference && !point && (
                <small>
                  Choose Face, Edge or Vertex in the viewport to measure
                  features. Set a reference to compare two picks.
                </small>
              )}
            </>
          )}
        </>
      )}
      {mode === "Compare" && (
        <>
          <select
            aria-label="Compare with"
            value={other?.id ?? ""}
            onChange={(e) => setSecond(e.target.value)}
          >
            <option value="">Choose a second solid…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.visible ? "" : " · hidden"}
              </option>
            ))}
          </select>
          {!other && (
            <small>
              Choose another solid here or Shift-select two bodies in the model
              browser.
            </small>
          )}
          {pair && (
            <>
              <div className={"pair-state " + pair.status}>{pair.status}</div>
              {stat("Minimum distance", fmt(pair.distance, 6) + " mm")}
              {stat("Overlap volume", fmt(pair.volume, 6) + " mm³")}
              {pair.overlap ? (
                <small>
                  Red shows the common material. Overlap within either group can
                  affect the total.
                </small>
              ) : (
                <>
                  {stat("A · mm", vec(pair.points[0]))}
                  {stat("B · mm", vec(pair.points[1]))}
                  <small>
                    One closest pair in world coordinates. Gaps up to 0.000001
                    mm are classed as contact.
                  </small>
                </>
              )}
            </>
          )}
        </>
      )}
      {mode === "Section" && (
        <>
          <div className="measure-tabs">
            {axisNames.map((name, i) => (
              <button
                key={name}
                aria-label={"Section " + name}
                className={axis === i ? "on" : ""}
                onClick={() => {
                  setAxis(i);
                  move(undefined);
                }}
              >
                {name}
              </button>
            ))}
            <button
              onClick={() => flip(!reverse)}
              title="Reverse section"
              aria-label="Reverse section"
              className={reverse ? "on" : ""}
            >
              <FlipVertical2 />
            </button>
          </div>
          {box && (
            <>
              <label className="field">
                Offset
                <div>
                  <input
                    type="number"
                    step="any"
                    aria-label="Section offset"
                    value={text}
                    onChange={(e) => move(e.target.value)}
                  />
                  <small>mm</small>
                </div>
              </label>
              <input
                aria-label="Slide section"
                type="range"
                min={box.min[axis] + box.size[axis] * 0.0001}
                max={box.max[axis] - box.size[axis] * 0.0001}
                step="any"
                value={Number(text)}
                onChange={(e) =>
                  move(String(+Number(e.target.value).toPrecision(7)))
                }
              />
              <div className="measure-ref">
                {axisNames[axis]} {reverse ? "≥" : "≤"} {text} mm
                <button onClick={() => move(undefined)}>Centre</button>
              </div>
            </>
          )}
          {!text && box && <small>Enter a plane offset.</small>}
          {slice && (
            <>
              <SliceView slice={slice} axis={axis} />
              {stat("Section area", fmt(slice.area) + " mm²")}
              {stat("Perimeter", fmt(slice.perimeter) + " mm")}
              {stat("Regions", String(slice.regions))}
              {stat("Retained volume", fmt(slice.volume) + " mm³")}
              <small>
                The highlighted cut is a preview. Return to Part to pick
                geometry. Exports use the complete solid.
              </small>
            </>
          )}
        </>
      )}
      {current?.error ? (
        <div className="error" role="alert">
          {current.error}
        </div>
      ) : (
        !current && <small role="status">Measuring…</small>
      )}
    </section>
  );
}
