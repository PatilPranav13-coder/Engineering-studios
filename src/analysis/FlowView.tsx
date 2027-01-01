import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Result } from "./study.ts";
import type { FlowSummary } from "./flow.ts";
import { cutFlow, exportCut, unit, type FluidField } from "./slice.ts";
import "./flow.css";

const fmt = (v: number) => String(Number(v.toPrecision(5)));
const palette = [
  [37, 66, 155],
  [35, 163, 224],
  [57, 210, 175],
  [248, 220, 95],
  [239, 97, 62],
];
const colors = palette.map((rgb) => "rgb(" + rgb.join(",") + ")");
export function FlowStats({ q }: { q: FlowSummary }) {
  const t = q.transport;
  return (
    <>
      <h3>Laminar flow</h3>
      <div className="fea-tags">
        <span>Flow</span>
        <b>{fmt(60000 * q.rate)} L/min</b>
        <span>Inlet mean</span>
        <b>{fmt(q.mean)} m/s</b>
        <span>Peak nodal</span>
        <b>{fmt(q.maximum)} m/s</b>
        <span>Inlet Re</span>
        <b>{fmt(q.reynolds)}</b>
        <span>Imbalance</span>
        <b>{fmt(q.imbalance * 100)}%</b>
        {t && (
          <>
            <span>Outlet bulk</span>
            <b>{fmt(t.outlet)} °C</b>
            <span>Hottest node</span>
            <b>{fmt(t.maximum)} °C</b>
            <span>Advected</span>
            <b>{fmt(t.advected * 1000)} mW</b>
          </>
        )}
      </div>
      {t?.stabilised && (
        <p>
          Additional diffusion applied. Refine the mesh to check for numerical
          smearing.
        </p>
      )}
      <details className="flow-history">
        <summary>
          {q.history.length} iterations · {q.history.at(-1)?.toExponential(2)}
        </summary>
        <p>Relative residuals</p>
        {q.history.map((v, i) => (
          <div key={i}>
            {i + 1} · {v.toExponential(4)}
          </div>
        ))}
      </details>
    </>
  );
}
export function FlowView({
  r,
  say,
}: {
  r: Result;
  say: (message: string) => void;
}) {
  const [axis, orient] = useState(2),
    [percent, move] = useState(50),
    [field, select] = useState<FluidField>("Speed"),
    [arrows, toggle] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null),
    probe = useRef<HTMLOutputElement>(null);
  const cut = useMemo(
    () => cutFlow(r, axis, percent / 100),
    [r, axis, percent],
  );
  const { w, h, x, y, vectors, data, length, height } = cut;
  const values = data[field];
  let low = Infinity,
    high = -Infinity;
  for (const v of values)
    if (Number.isFinite(v)) {
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
  const range = high - low || 1;
  useLayoutEffect(() => {
    probe.current!.textContent = "";
    const node = canvas.current!,
      ctx = node.getContext("2d")!;
    const bitmap = document.createElement("canvas");
    bitmap.width = w;
    bitmap.height = h;
    const source = bitmap.getContext("2d")!,
      pixels = source.createImageData(w, h);
    values.forEach((v, k) => {
      if (!Number.isFinite(v)) return;
      const t = ((v - low) / range) * (palette.length - 1),
        n = Math.min(palette.length - 2, Math.floor(t));
      for (let c = 0; c < 3; c++)
        pixels.data[4 * k + c] =
          palette[n][c] + (t - n) * (palette[n + 1][c] - palette[n][c]);
      pixels.data[4 * k + 3] = 255;
    });
    source.putImageData(pixels, 0, 0);
    function render() {
      const W = node.clientWidth,
        H = node.clientHeight;
      node.width = Math.max(1, Math.round(W * devicePixelRatio));
      node.height = Math.max(1, Math.round(H * devicePixelRatio));
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      ctx.drawImage(bitmap, 0, 0, W, H);
      if (!arrows || W < 1 || H < 1) return;
      ctx.strokeStyle = "rgba(5,21,36,.8)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let b = 14; b < H; b += 24)
        for (let a = 14; a < W; a += 24) {
          const k = Math.floor((a * w) / W) + w * Math.floor((b * h) / H);
          const u = vectors[x][k],
            v = -vectors[y][k],
            s = Math.hypot(u, v);
          if (s < r.flow!.maximum * 0.015) continue;
          const dx = u / s,
            dy = v / s,
            l = Math.min(10, 3 + (7 * s) / r.flow!.maximum),
            ex = a + l * dx,
            ey = b + l * dy;
          ctx.moveTo(a - l * dx, b - l * dy);
          ctx.lineTo(ex, ey);
          ctx.lineTo(ex - 4 * dx + 2.8 * dy, ey - 4 * dy - 2.8 * dx);
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - 4 * dx - 2.8 * dy, ey - 4 * dy + 2.8 * dx);
        }
      ctx.stroke();
    }
    const observer = new ResizeObserver(render);
    observer.observe(node);
    render();
    return () => observer.disconnect();
  }, [cut, values, low, range, arrows, x, y, w, h, r, vectors]);
  const csv = async () => {
    try {
      const file = await window.desktop.save(
        exportCut(cut),
        undefined,
        "Flow section",
        "csv",
      );
      if (file) say("Saved " + file.name);
    } catch (e) {
      say(String(e));
    }
  };
  return (
    <div className="flow-view">
      <div className="flow-row">
        {(Object.keys(unit) as FluidField[])
          .filter((f) => f !== "Temperature" || cut.hasHeat)
          .map((f) => (
            <button
              key={f}
              aria-pressed={field === f}
              onClick={() => select(f)}
            >
              {f}
            </button>
          ))}
        <button onClick={() => toggle(!arrows)} aria-pressed={arrows}>
          Vectors
        </button>
        <button onClick={csv}>Export CSV</button>
      </div>
      <div className="flow-row">
        <select
          aria-label="Section plane"
          value={axis}
          onChange={(e) => orient(Number(e.target.value))}
        >
          {["YZ", "XZ", "XY"].map((s, i) => (
            <option value={i} key={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          aria-label="Section position"
          type="range"
          min={0}
          max={100}
          value={percent}
          onChange={(e) => move(Number(e.target.value))}
        />
        <b>
          {"XYZ"[axis]} = {fmt(cut.at)} mm
        </b>
      </div>
      <div className="flow-field">
        <canvas
          ref={canvas}
          style={{
            width: "min(100cqw, " + (100 * length) / height + "cqh)",
            aspectRatio: String(length / height),
          }}
          onMouseLeave={() => {
            probe.current!.textContent = "";
          }}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect(),
              i = Math.floor(((e.clientX - box.left) * w) / box.width),
              j = Math.floor(((e.clientY - box.top) * h) / box.height),
              v = values[i + j * w];
            probe.current!.textContent = Number.isFinite(v)
              ? "XYZ (" +
                cut.point(i, j).map(fmt).join(", ") +
                ") mm   ·   " +
                fmt(v) +
                " " +
                unit[field]
              : "Outside fluid";
          }}
        />
      </div>
      <output ref={probe} />
      {Number.isFinite(low) ? (
        <div className="flow-row">
          {fmt(low)}
          <div
            style={{
              height: 8,
              flex: 1,
              borderRadius: 5,
              background: "linear-gradient(90deg," + colors.join(",") + ")",
            }}
          />
          {fmt(high)} {unit[field]}
        </div>
      ) : (
        <p>No fluid at this section.</p>
      )}
      <small>
        {"XYZ"[x]} → · {"XYZ"[y]} ↑ ·{" "}
        {field === "Pressure" ? "Gauge pressure" : field} on this section
        {arrows ? "   ·   In-plane velocity arrows" : ""}
      </small>
    </div>
  );
}
