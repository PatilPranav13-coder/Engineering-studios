import {
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  type MouseEvent,
} from "react";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import {
  inFrame,
  model,
  paper,
  snap,
  type Frame,
  measure,
} from "./geometry.ts";
import { required, type Tool, type Mark, type XY } from "./sheets.ts";
import { layout, ratio } from "./layout.ts";
import { svg } from "./ink.ts";
type Doc = ReturnType<typeof layout>;
type Pick = { f: Frame; p: XY; hit?: XY; center?: XY };
export function Canvas({
  doc,
  tool,
  focus,
  moving,
  pick,
  save,
  cancel,
}: {
  doc: Doc;
  tool: Tool;
  focus?: Mark;
  moving: boolean;
  pick: (s: string) => void;
  save: (m: Mark) => void;
  cancel: () => void;
}) {
  const [factor, zoom] = useState(1),
    [fit, setFit] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const [points, put] = useState<XY[]>([]),
    [view, setView] = useState("");
  const [cursor, hover] = useState<Pick>(),
    [warning, warn] = useState("");
  const circle = tool === "Diameter" || tool === "Radius";
  const label =
    moving || (tool !== "Centre line" && points.length === required(tool) - 1);
  const active = moving || tool !== "Select";
  const focusId = focus?.id;
  const drawing = useMemo(
    () => (
      <div
        className="draw-vector"
        dangerouslySetInnerHTML={{ __html: svg(doc, focusId) }}
      />
    ),
    [doc, focusId],
  );
  useLayoutEffect(() => {
    const el = area.current!;
    const change = () =>
      setFit(
        Math.max(
          0.1,
          Math.min(
            (el.clientWidth - 40) / doc.width,
            (el.clientHeight - 40) / doc.height,
          ),
        ),
      );
    const o = new ResizeObserver(change);
    o.observe(el);
    change();
    return () => o.disconnect();
  }, [doc.width, doc.height]);
  useLayoutEffect(() => {
    put([]);
    setView("");
    warn("");
    hover(undefined);
  }, [tool, moving, doc]);
  const locate = (e: MouseEvent<HTMLDivElement>): Pick | undefined => {
    const r = e.currentTarget.getBoundingClientRect(),
      k = doc.width / r.width;
    const at: XY = [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
    const f = doc.frames.find((f) => inFrame(f, at));
    if (!f) return;
    const { point: hit, center } =
      !active || label || (e.shiftKey && !circle)
        ? {}
        : snap(f, at, 9 * k, circle);
    return { f, hit, center, p: hit ?? model(f, at) };
  };
  const click = (e: MouseEvent<HTMLDivElement>) => {
    if (!active) {
      const id = (e.target as Element)
        .closest("[data-mark]")
        ?.getAttribute("data-mark");
      pick(id ?? "");
      return;
    }
    const q = locate(e);
    if (
      !q ||
      (view && q.f.name !== view) ||
      (moving && q.f.name !== focus?.view)
    ) {
      warn("Choose a point inside the same view.");
      return;
    }
    warn("");
    const { f, p, center } = q;
    if (moving && focus) {
      save({ ...focus, points: [...focus.points.slice(0, -1), p] });
      return;
    }
    if (tool === "Select") return;
    if (circle && !points.length && !center) {
      warn("Choose a visible circular edge. Zoom in or try a face-on view.");
      return;
    }
    const next = center ? [center, p] : [...points, p];
    if (next.length < required(tool)) {
      setView(f.name);
      put(next);
      return;
    }
    if (
      [
        "Angle",
        "Linear",
        "Vertical",
        "Horizontal",
        "Radius",
        "Diameter",
      ].includes(tool)
    ) {
      try {
        measure(tool, next);
      } catch (e) {
        warn(String(e));
        put([]);
        setView("");
        return;
      }
    }
    save({
      id: crypto.randomUUID(),
      view: f.name,
      stamp: f.stamp,
      kind: tool,
      points: next,
      text:
        tool === "Note"
          ? "Note"
          : tool === "GD&T"
            ? "Position|Ø0.2|A|B"
            : tool === "Finish"
              ? "Ra 3.2"
              : "",
      tolerance: "",
    });
  };
  const f = doc.frames.find((f) => f.name === view);
  const shown = f ? points.map((q) => paper(f, q)) : [];
  const pos = cursor && paper(cursor.f, cursor.p);
  const tip = label
    ? "Click to place the label"
    : circle
      ? "Click a circular edge"
      : tool === "Select"
        ? "Select a callout to edit it"
        : tool === "Angle"
          ? ["Pick first point", "Pick the vertex", "Pick last point"][
              points.length
            ]
          : !points.length
            ? "Pick an anchor"
            : "Pick the second point";
  const unit = 1 / (fit * factor || 1);
  return (
    <div className="draw-work">
      <div className="draw-zoom">
        <span>
          {doc.scale ? ratio(doc.scale) : "NTS"} · {doc.width} × {doc.height} mm
        </span>
        <button
          aria-label="Zoom out sheet"
          onClick={() => zoom(Math.max(0.5, factor / 1.35))}
        >
          <ZoomOut />
        </button>
        <button onClick={() => zoom(1)} title="Fit sheet">
          <Maximize2 />
          {Math.round(factor * 100)}%
        </button>
        <button
          aria-label="Zoom in sheet"
          onClick={() => zoom(Math.min(12, factor * 1.35))}
        >
          <ZoomIn />
        </button>
      </div>
      <div className="draw-scroll" ref={area}>
        <div
          className="draw-sheet"
          style={{
            width: fit * factor * doc.width,
            cursor: active ? "crosshair" : "default",
          }}
          onMouseMove={(e) => hover(locate(e))}
          onMouseLeave={() => hover(undefined)}
          onClick={click}
          onContextMenu={(e) => {
            e.preventDefault();
            cancel();
          }}
        >
          {drawing}
          <svg
            className="draw-guide"
            viewBox={"0 0 " + doc.width + " " + doc.height}
          >
            {pos && shown.length > 0 && cursor?.f.name === view && (
              <polyline
                points={[...shown, pos].join(" ")}
                fill="none"
                stroke="#1878ac"
                strokeWidth={unit * 1.6}
                strokeDasharray={3 * unit}
              />
            )}
            {shown.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={unit * 4} fill="#1488ce" />
            ))}
            {pos && cursor?.hit && (
              <circle
                cx={pos[0]}
                cy={pos[1]}
                r={unit * 6}
                stroke="#ea6514"
                strokeWidth={unit * 2}
                fill="none"
              />
            )}
          </svg>
        </div>
      </div>
      <div className="draw-status">
        <span>
          {!doc.frames.length
            ? "Parts list · visible components"
            : warning || tip}
          {active && " · Esc cancels"}
        </span>
        <span>
          {cursor &&
            cursor.f.name +
              "   " +
              cursor.p.map((v) => v.toFixed(2)).join(", ") +
              " mm"}
        </span>
      </div>
    </div>
  );
}
