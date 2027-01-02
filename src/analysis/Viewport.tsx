import { useLayoutEffect, useRef, useState } from "react";
import { surfaceValue } from "./surface.ts";
import { surfacePoint } from "./probe.ts";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  fmt,
  xyz,
  type Result,
  type Field,
  type Study,
  type Boundary,
  type Vector,
} from "./study.ts";
const colours = [
  [44, 64, 176],
  [18, 148, 225],
  [26, 198, 183],
  [164, 218, 102],
  [255, 211, 66],
  [244, 123, 37],
  [208, 46, 58],
];
function rgb(r: number, g: number, b: number) {
  return (
    (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)
  );
}
const lut = Array.from({ length: 512 }, (_, i) => {
  const x = (i / 511) * 6,
    k = Math.min(5, Math.floor(x)),
    v = colours[k].map((c, j) => c + (x - k) * (colours[k + 1][j] - c));
  return rgb(v[0], v[1], v[2]);
});
type Camera = { az: number; el: number; x: number; y: number; zoom: number };
const iso: Camera = { az: -1.17, el: 0.63, x: 0, y: 0, zoom: 1 };
type Props = {
  guided?: boolean;
  r: Result;
  study: Study;
  field: Field;
  factor: number;
  index: number;
  animate: boolean;
  wire: boolean;
  boundary: Boundary;
  pick: (face: number, point?: Vector) => void;
  highlight: number | number[];
  showBC: boolean;
};
function magnitude(a: number[], i: number) {
  return Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
}
const units = {
  Displacement: "mm",
  Stress: "MPa",
  Strain: "µε",
  Temperature: "°C",
  Flux: "W/m²",
  Mode: "relative",
};
const minimum = (r: Result, f: Field) =>
  f === "Temperature" && r.thermal ? r.thermal.minimum : 0;
const maximum = (r: Result, f: Field) =>
  f === "Temperature" && r.thermal
    ? r.thermal.maximum
    : f === "Flux" && r.thermal
      ? r.thermal.peak
      : f === "Mode" && r.spectrum
        ? 1
        : !r.summary
          ? 0
          : f === "Displacement"
            ? r.summary.displacement
            : f === "Stress"
              ? r.summary.stress
              : r.summary.strain * 1e6;
function sample(r: Result, f: Field, i: number, index = 0) {
  if (f === "Flux" && r.flux) return r.flux[i];
  if (f === "Temperature" && r.temperatures)
    return (
      (r.temperatures[r.triangles[3 * i]] +
        r.temperatures[r.triangles[3 * i + 1]] +
        r.temperatures[r.triangles[3 * i + 2]]) /
      3
    );
  if (f === "Mode" && r.vectors) {
    const a = r.vectors[index];
    return (
      (magnitude(a, r.triangles[3 * i]) +
        magnitude(a, r.triangles[3 * i + 1]) +
        magnitude(a, r.triangles[3 * i + 2])) /
      3
    );
  }
  return !r.summary
    ? 0
    : f === "Stress"
      ? r.mises![i]
      : f === "Strain"
        ? r.strain![i] * 1e6
        : (magnitude(r.offsets!, r.triangles[i * 3]) +
            magnitude(r.offsets!, r.triangles[i * 3 + 1]) +
            magnitude(r.offsets!, r.triangles[i * 3 + 2])) /
          3;
}
// Orthographic triangle rasterisation with a depth and picking buffer shared by all graphics modes.
function paint(canvas: HTMLCanvasElement, props: Props, c: Camera) {
  const { r, study, field, factor, wire, highlight, showBC } = props;
  const res = Math.min(devicePixelRatio, 1.5),
    w = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * res))),
    h = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * res)));
  const ctx = canvas.getContext("2d")!,
    img = ctx.createImageData(w, h);
  const probe = new Float64Array(w * h);
  const tensors =
    !!r.surfaceTensors && (field === "Stress" || field === "Strain");
  const pixels = new Uint32Array(img.data.buffer),
    depth = new Float32Array(w * h).fill(-Infinity),
    hits = new Int32Array(w * h).fill(-1);
  const point = (x: number, y: number, z: number) => {
    const u = x * Math.cos(c.az) + y * Math.sin(c.az);
    return [
      -x * Math.sin(c.az) + y * Math.cos(c.az),
      u * Math.sin(c.el) - z * Math.cos(c.el),
      u * Math.cos(c.el) + z * Math.sin(c.el),
    ];
  };
  const verts = r.vertices,
    v = new Float64Array(verts.length);
  const offsets = r.vectors?.[props.index] ?? r.offsets;
  let l = Infinity,
    t = Infinity,
    right = -Infinity,
    bot = -Infinity;
  for (let k = 0; k < verts.length; k += 3) {
    const at = (j: number) => verts[k + j] + factor * (offsets?.[k + j] ?? 0);
    const [x, y, z] = point(at(0), at(1), at(2));
    v[k] = x;
    v[k + 1] = y;
    v[k + 2] = z;
    const [u, w] = r.spectrum
      ? point(verts[k], verts[k + 1], verts[k + 2])
      : [x, y];
    l = Math.min(l, u);
    t = Math.min(t, w);
    right = Math.max(right, u);
    bot = Math.max(bot, w);
  }
  const scale =
    c.zoom * 0.82 * Math.min(w / (right - l || 1), h / (bot - t || 1));
  for (let k = 0; k < v.length; k += 3) {
    v[k] = (v[k] - (right + l) / 2) * scale + w / 2 + c.x * res;
    v[k + 1] = (v[k + 1] - (t + bot) / 2) * scale + h / 2 + c.y * res;
    v[k + 2] *= scale;
  }
  const low = minimum(r, field),
    range = maximum(r, field) - low;
  const max = range < 1e-10 ? 1 : range;
  const faces = r.faces.map((_, i) =>
    (Array.isArray(highlight) ? highlight.includes(i) : i === highlight)
      ? rgb(255, 192, 60)
      : showBC && study.fixed.includes(i)
        ? rgb(47, 201, 155)
        : showBC && study.loaded.includes(i)
          ? rgb(250, 117, 70)
          : showBC &&
              ((study.physics?.mode === "thermal" &&
                study.physics.cooled.includes(i)) ||
                (study.physics?.mode === "flow" &&
                  study.physics.heated.includes(i)))
            ? rgb(66, 155, 255)
            : 0,
  );
  for (let i = 0; i < r.faceIds.length; i++) {
    const a = r.triangles[i * 3] * 3,
      b = r.triangles[i * 3 + 1] * 3,
      d = r.triangles[i * 3 + 2] * 3;
    const x = v[a],
      y = v[a + 1],
      z = v[a + 2],
      ex = v[b] - x,
      ey = v[b + 1] - y,
      ez = v[b + 2] - z,
      fx = v[d] - x,
      fy = v[d + 1] - y,
      fz = v[d + 2] - z;
    const det = ex * fy - ey * fx;
    if (Math.abs(det) < 1e-7) continue;
    const x0 = Math.max(0, Math.floor(Math.min(x, x + ex, x + fx))),
      x1 = Math.min(w - 1, Math.ceil(Math.max(x, x + ex, x + fx)));
    const y0 = Math.max(0, Math.floor(Math.min(y, y + ey, y + fy))),
      y1 = Math.min(h - 1, Math.ceil(Math.max(y, y + ey, y + fy)));
    const nx = ey * fz - ez * fy,
      ny = ez * fx - ex * fz;
    const light =
      0.48 +
      0.52 *
        Math.abs(
          (-0.32 * nx - 0.51 * ny + 0.79 * det) / Math.hypot(nx, ny, det),
        );
    const tone =
      faces[r.faceIds[i]] ||
      (!r.summary && !r.thermal && !r.spectrum
        ? rgb(169 * light, 202 * light, 234 * light)
        : 0);
    const s = sample(r, field, i, props.index);
    const value = (k: number) =>
      field === "Temperature" && r.temperatures
        ? r.temperatures[k / 3]
        : (field === "Displacement" || field === "Mode") && offsets
          ? magnitude(offsets, k / 3)
          : s;
    const va = value(a),
      vb = value(b) - va,
      vd = value(d) - va;
    const thick = (0.42 * res) / Math.abs(det);
    const m1 = Math.hypot(fx, fy) * thick,
      m2 = Math.hypot(ex, ey) * thick,
      m3 = Math.hypot(ex - fx, ey - fy) * thick;
    for (let j = y0; j <= y1; j++)
      for (let k = x0; k <= x1; k++) {
        const u = ((k - x) * fy - (j - y) * fx) / det,
          beta = ((j - y) * ex - (k - x) * ey) / det;
        if (u < 0 || beta < 0 || u + beta > 1) continue;
        const idx = j * w + k,
          distance = z + ez * u + fz * beta;
        if (distance < depth[idx]) continue;
        depth[idx] = distance;
        hits[idx] = i;
        probe[idx] = tensors
          ? surfaceValue(r, i, u, beta, field === "Strain") *
            (field === "Strain" ? 1e6 : 1)
          : va + u * vb + beta * vd;
        const base =
          tone ||
          lut[
            Math.max(
              0,
              Math.min(511, Math.round((511 * (probe[idx] - low)) / max)),
            )
          ];
        pixels[idx] =
          wire && (u < m1 || beta < m2 || 1 - u - beta < m3)
            ? ((base >>> 1) & 0x7f7f7f) | 0xff000000
            : base;
      }
  }
  // Retain CAD boundaries so uniform result bands do not conceal holes and steps.
  if (!wire)
    for (let i = w; i < h * w; i++) {
      const a = hits[i];
      if (a < 0) continue;
      if (
        r.faceIds[a] !== r.faceIds[hits[i - 1]] ||
        r.faceIds[a] !== r.faceIds[hits[i - w]]
      ) {
        pixels[i] = ((pixels[i] >>> 1) & 0x7f7f7f) | 0xff000000;
      }
    }
  ctx.putImageData(img, 0, 0);
  ctx.scale(res, res);
  // Mark the actual sampled corner (or linear face centroid) using the
  // already deformed screen coordinates of the displayed surface.
  const peak = r.summary?.atSurfaceStress;
  if (peak && (field === "Stress" || highlight === r.summary?.surfaceFace)) {
    let distance = Infinity,
      x = 0,
      y = 0;
    for (let i = 0; i < r.faceIds.length; i++) {
      if (r.faceIds[i] !== r.summary?.surfaceFace) continue;
      const indices = [0, 1, 2].map((j) => 3 * r.triangles[3 * i + j]);
      const groups =
        r.summary.sampling === "corners" ? indices.map((k) => [k]) : [indices];
      for (const group of groups) {
        const mean = (a: ArrayLike<number>, j: number) =>
          group.reduce((sum, k) => sum + a[k + j], 0) / group.length;
        const d = peak.reduce(
          (sum, p, j) => sum + (mean(verts, j) - p) ** 2,
          0,
        );
        if (d < distance) {
          distance = d;
          x = mean(v, 0) / res;
          y = mean(v, 1) / res;
        }
      }
    }
    if (Number.isFinite(distance)) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#162335";
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      const left = Math.max(2, Math.min(w / res - 93, x + 12));
      const top = Math.max(2, Math.min(h / res - 24, y - 30));
      ctx.fillStyle = "#162335";
      ctx.fillRect(left, top, 90, 21);
      ctx.fillStyle = "#fff";
      ctx.font = "11px Segoe UI,sans-serif";
      ctx.fillText("Surface peak", left + 8, top + 14);
      ctx.restore();
    }
  }
  if (study.probe) {
    const pos = study.probe.map(
      (n, i) => n + factor * (r.summary?.probe?.offset[i] ?? 0),
    ) as Vector;
    const [u, v] = point(...pos);
    const x = ((u - (right + l) / 2) * scale + w / 2) / res + c.x;
    const y = ((v - (t + bot) / 2) * scale + h / 2) / res + c.y;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.fillStyle = "#ffbd45";
    ctx.fill();
    ctx.strokeStyle = "#102435";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, 2 * Math.PI);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  const ox = 48,
    oy = h / res - 50;
  ctx.font = "bold 11px Segoe UI, sans-serif";
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].forEach(([x, y, z], i) => {
    const [u, v] = point(x, y, z);
    ctx.strokeStyle = ctx.fillStyle = ["#ef766c", "#41cc96", "#5aaaff"][i];
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + u * 26, oy + v * 26);
    ctx.stroke();
    ctx.fillText("XYZ"[i], ox + u * 35 - 3, oy + v * 35 + 4);
  });
  return (e: React.PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) * w) / box.width),
      y = Math.floor(((e.clientY - box.top) * h) / box.height);
    const i = x >= 0 && x < w && y >= 0 && y < h ? y * w + x : -1;
    return {
      triangle: hits[i] ?? -1,
      value: probe[i] ?? 0,
      point:
        props.boundary === "Probe" && hits[i] >= 0
          ? surfacePoint(verts, r.triangles, v, hits[i], x, y)
          : undefined,
    };
  };
}
export function Viewport(props: Props) {
  const { r, field, boundary } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const [c, camera] = useState(props.guided ? { ...iso, az: -2.05 } : iso),
    [over, hover] = useState(-1),
    [reading, read] = useState(0);
  const drag = useRef<{
    x: number;
    y: number;
    c: Camera;
    pan: boolean;
    did: boolean;
  } | null>(null);
  const hit = useRef<
    (e: React.PointerEvent) => {
      triangle: number;
      value: number;
      point?: Vector;
    }
  >(() => ({ triangle: -1, value: 0 }));
  useLayoutEffect(() => {
    const canvas = ref.current!;
    let frame = 0,
      previous = 0;
    const draw = () => {
      const factor = props.animate
        ? props.factor * Math.sin(performance.now() * 0.004)
        : props.factor;
      if (!props.animate) hover(-1);
      hit.current = paint(canvas, { ...props, factor }, c);
    };
    function tick(now: number) {
      if (now - previous >= 40) {
        draw();
        previous = now;
      }
      frame = requestAnimationFrame(tick);
    }
    if (props.animate) frame = requestAnimationFrame(tick);
    const watch = new ResizeObserver(draw);
    watch.observe(canvas);
    draw();
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [
    r,
    props.factor,
    props.index,
    props.animate,
    field,
    props.highlight,
    props.study,
    props.wire,
    props.showBC,
    props.boundary,
    c,
  ]);
  const zoom = (f: number) =>
    camera({ ...c, zoom: Math.min(30, Math.max(0.4, c.zoom * f)) });
  const face = r.faces[r.faceIds[over]];
  return (
    <div className="fea-model">
      <div className="fea-viewbar">
        <button onClick={() => camera(iso)}>
          <RotateCcw />
          Fit
        </button>
        <button
          onClick={() => camera({ ...iso, az: -Math.PI / 2, el: Math.PI / 2 })}
        >
          Top
        </button>
        <button onClick={() => camera({ ...iso, az: -Math.PI / 2, el: 0 })}>
          Front
        </button>
        <button onClick={() => camera({ ...iso, az: 0, el: 0 })}>Right</button>
        <button aria-label="Zoom out study" onClick={() => zoom(0.8)}>
          <ZoomOut />
        </button>
        <button aria-label="Zoom in study" onClick={() => zoom(1.25)}>
          <ZoomIn />
        </button>
      </div>
      <canvas
        ref={ref}
        aria-label="Analysis mesh"
        onWheel={(e) => zoom(e.deltaY > 0 ? 0.88 : 1 / 0.88)}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            c,
            did: false,
            pan: e.button !== 0 || e.shiftKey,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) {
            const p = hit.current(e);
            hover(p.triangle);
            read(p.value);
            return;
          }
          const x = e.clientX - d.x,
            y = e.clientY - d.y;
          if (!d.did && Math.hypot(x, y) < 3) return;
          d.did = true;
          hover(-1);
          camera(
            d.pan
              ? { ...d.c, x: d.c.x + x, y: d.c.y + y }
              : {
                  ...d.c,
                  az: d.c.az - x * 0.009,
                  el: Math.max(
                    -Math.PI / 2,
                    Math.min(Math.PI / 2, d.c.el + y * 0.009),
                  ),
                },
          );
        }}
        onPointerLeave={() => hover(-1)}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          const { triangle: i, point } = hit.current(e);
          if (drag.current && !drag.current.did && !drag.current.pan && i >= 0)
            props.pick(r.faceIds[i], point);
          drag.current = null;
        }}
      />
      {(r.summary || r.thermal || r.spectrum) && (
        <div className="fea-legend">
          <b>
            {field}
            {r.spectrum ? " " + (props.index + 1) : ""} · {units[field]}
          </b>
          <div />
          <span>{fmt(minimum(r, field))}</span>
          <span>{fmt(maximum(r, field))}</span>
        </div>
      )}
      <div className="fea-hint">
        {boundary === "Probe"
          ? "Click to set a displacement probe in part coordinates"
          : face
            ? "F" +
              (r.faceIds[over] + 1) +
              " · " +
              face.kind +
              " · " +
              fmt(face.area) +
              " mm²" +
              (r.summary || r.thermal || r.spectrum
                ? (field === "Displacement"
                    ? " · Display estimate "
                    : " · Surface ") +
                  fmt(reading) +
                  " " +
                  units[field]
                : " · Centre " + xyz(face.center))
            : (boundary === "Inspect"
                ? "Hover to inspect"
                : props.study.physics?.mode === "flow"
                  ? "Click to assign " +
                    (boundary === "Fix"
                      ? "inlet"
                      : boundary === "Load"
                        ? "outlet"
                        : "heated wall")
                  : props.study.physics?.mode === "thermal"
                    ? "Click to assign " +
                      (boundary === "Fix"
                        ? "temperature"
                        : boundary === "Load"
                          ? "heat"
                          : "convection")
                    : "Click a face to " + boundary.toLowerCase()) +
              " · Drag to orbit · Shift-drag to pan"}
      </div>
    </div>
  );
}
