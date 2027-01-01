import * as T from "three";
import { rotors, type ReviewOverlay } from "./assembly.ts";
import type { Overlay, Patch } from "./metrology.ts";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { isSurface } from "./math.ts";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import type { Item } from "./model.ts";
import type { Display, Vector } from "./kernel.ts";
import { keyOf } from "./service.ts";
export const views = {
  Isometric: [1, -1.4, 1.15],
  Front: [0, -1, 0],
  Back: [0, 1, 0],
  Right: [1, 0, 0],
  Left: [-1, 0, 0],
  Top: [0, 0, 1],
  Bottom: [0, 0, -1],
} satisfies Record<string, Vector>;
export type View = keyof typeof views;
export type Selection = "Object" | "Face" | "Edge" | "Vertex";
export type Hit = { id: string; mode: Selection; index: number; point: Vector };
export const defaults = {
  style: "Shaded",
  grid: true,
  axes: true,
  edges: true,
  light: false,
  perspective: false,
  mode: "Object" as Selection,
  pan: false,
};
export type Settings = typeof defaults;
const rad = Math.PI / 180;
const vec = (v: Vector) => new T.Vector3(...v);
const attribute = (data: number[]) => new T.Float32BufferAttribute(data, 3);
import { outline } from "./sketch/geometry.ts";
function geometry(data: number[]) {
  return new T.BufferGeometry().setAttribute("position", attribute(data));
}
function free(obj: T.Object3D) {
  obj.traverse((child) => {
    if (
      child instanceof T.Mesh ||
      child instanceof T.Line ||
      child instanceof T.Points
    ) {
      child.geometry.dispose();
      for (const m of [child.material].flat()) m.dispose();
    }
  });
  obj.clear();
}
import type { Trace } from "./analysis/kinematics.ts";
export type GraphicsProblem = "unavailable" | "lost" | "render" | "restarted";
export class Scene {
  private disposed = false;
  private lastInput?: Parameters<Scene["set"]>;
  private lastPose?: Item[];
  problem?: GraphicsProblem;
  private contextLost = (event: Event) => {
    if (this.disposed || this.engine.domElement !== event.currentTarget) return;
    event.preventDefault();
    this.graphics(true, "lost");
  };
  private createWebGL() {
    // A driver can support WebGL 2 but refuse an antialiased framebuffer.
    for (const antialias of [true, false]) {
      const canvas = document.createElement("canvas");
      let renderer: T.WebGLRenderer | undefined;
      try {
        const context = canvas.getContext("webgl2", { antialias, alpha: true });
        if (!context || context.isContextLost()) continue;
        renderer = new T.WebGLRenderer({
          canvas,
          context,
          alpha: true,
          antialias,
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        canvas.addEventListener("webglcontextlost", this.contextLost);
        return renderer;
      } catch {
        if (renderer) this.releaseRenderer(renderer);
      }
    }
  }
  private releaseRenderer(engine: Scene["engine"]) {
    if (!(engine instanceof T.WebGLRenderer)) return;
    engine.domElement.removeEventListener("webglcontextlost", this.contextLost);
    try {
      engine.dispose();
      if (!engine.getContext().isContextLost()) engine.forceContextLoss();
    } catch {
      // The driver may already have torn down the context.
    }
  }
  private track?: Trace;
  private trajectory = document.createElement("canvas");
  trace(data?: Trace) {
    this.track = data;
    if (data) {
      this.trajectory.style.pointerEvents = "none";
      this.trajectory.className = "motion-trace";
      if (!this.trajectory.isConnected) this.host.append(this.trajectory);
    } else this.trajectory.remove();
    this.draw();
  }
  private drawPath() {
    if (!this.track) return;
    const { points, index } = this.track,
      canvas = this.trajectory;
    const ratio = window.devicePixelRatio;
    const width = this.width,
      height = this.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    const c = canvas.getContext("2d")!;
    c.scale(ratio, ratio);
    const coords = points.map((pt) => {
      const p = vec(pt).project(this.camera);
      return Math.abs(p.z) <= 1
        ? { x: ((1 + p.x) * width) / 2, y: ((1 - p.y) * height) / 2 }
        : undefined;
    });
    c.lineJoin = "round";
    c.lineCap = "round";
    c.beginPath();
    coords.forEach((p, i) => {
      if (p) {
        if (coords[i - 1]) c.lineTo(p.x, p.y);
        else c.moveTo(p.x, p.y);
      }
    });
    c.lineWidth = 4;
    c.strokeStyle = "#14233499";
    c.stroke();
    c.setLineDash([5, 4]);
    c.lineWidth = 2;
    c.strokeStyle = "#ffbd45";
    c.stroke();
    c.setLineDash([]);
    const pos = coords[index];
    if (pos) {
      c.beginPath();
      c.arc(pos.x, pos.y, 6, 0, Math.PI * 2);
      c.fillStyle = "#ff9739";
      c.fill();
      c.strokeStyle = "white";
      c.stroke();
    }
  }
  host: HTMLDivElement;
  labels = document.createElement("div");
  notes: { at: T.Vector3; label: HTMLSpanElement }[] = [];
  scene = new T.Scene();
  content = new T.Group();
  helpers = new T.Group();
  camera: T.OrthographicCamera | T.PerspectiveCamera =
    new T.OrthographicCamera();
  engine: T.WebGLRenderer | SVGRenderer;
  controls: OrbitControls;
  settings = { ...defaults };
  size = 200;
  observer: ResizeObserver;
  pick: (hit: Hit | null, multi: boolean, context?: [number, number]) => void;
  update: (zoom: number, orientation: T.Quaternion) => void;
  start = [0, 0];
  distance = 350;
  frame = 0;
  constructor(
    host: HTMLDivElement,
    pick: Scene["pick"],
    update: Scene["update"],
    forceSoftware: boolean,
  ) {
    this.host = host;
    this.pick = pick;
    this.update = update;
    const gl = forceSoftware ? undefined : this.createWebGL();
    this.engine = gl ?? new SVGRenderer();
    if (!gl && !forceSoftware) this.problem = "unavailable";
    host.replaceChildren(this.engine.domElement, this.labels);
    this.labels.style.cssText = "pointer-events:none;overflow:hidden";
    this.scene.add(this.content, this.helpers);
    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(
      vec(views.Isometric).normalize().multiplyScalar(this.distance),
    );
    this.controls = this.bind();
    const sky = new T.HemisphereLight(0xf5f9ff, 0x7887ab, 1.45);
    sky.position.set(0, 0, 100);
    const key = new T.DirectionalLight(0xfffaff, 2.05);
    key.position.set(-3, -4, 7);
    const rim = new T.DirectionalLight(0xcce3ff, 1.15);
    rim.position.set(3, 4, 2);
    this.scene.add(sky, key, rim);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    host.addEventListener("pointerdown", this.down, true);
    host.addEventListener("pointerup", this.release, true);
    host.addEventListener("contextmenu", this.context);
    this.resize();
  }
  graphics(software: boolean, problem?: GraphicsProblem) {
    if (this.disposed) return;
    this.problem = problem;
    if (this.software === software) return;
    const next = software ? new SVGRenderer() : this.createWebGL();
    if (!next) {
      this.problem = "unavailable";
      return;
    }
    const target = this.controls.target.clone();
    const position = this.camera.position.clone();
    const old = this.engine;
    this.controls.dispose();
    this.engine = next;
    this.host.replaceChildren(next.domElement, this.labels);
    if (this.track) this.host.append(this.trajectory);
    this.controls = this.bind();
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.controls.update();
    // Shader-based lines need different geometry for SVG. Rebuild here
    // so the assistant preview and the main workspace behave identically.
    const pose = this.lastPose;
    if (this.lastInput) this.set(...this.lastInput);
    if (pose) this.pose(pose);
    this.releaseRenderer(old);
    this.resize();
    if (problem)
      this.host.dispatchEvent(new CustomEvent("fallback", { detail: problem }));
  }
  bind() {
    const c = new OrbitControls(this.camera, this.engine.domElement);
    c.zoomToCursor = true;
    c.minZoom = 0.0001;
    c.maxZoom = 100000;
    c.minDistance = 0.0001;
    c.maxDistance = 5000000;
    c.mouseButtons.LEFT = this.settings.pan ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    c.mouseButtons.MIDDLE = T.MOUSE.PAN;
    c.mouseButtons.RIGHT = T.MOUSE.PAN;
    c.addEventListener("change", this.draw);
    return c;
  }
  get software() {
    return this.engine instanceof SVGRenderer;
  }
  get height() {
    return Math.max(this.host.clientHeight, 1);
  }
  get width() {
    return Math.max(this.host.clientWidth, 1);
  }
  get span() {
    return this.camera instanceof T.OrthographicCamera
      ? this.size / this.camera.zoom
      : 2 *
          Math.tan(18 * rad) *
          this.camera.position.distanceTo(this.controls.target);
  }
  resize = () => {
    this.engine.setSize(this.width, this.height);
    const c = this.camera,
      aspect = this.width / this.height;
    if (c instanceof T.OrthographicCamera) {
      c.top = this.size / 2;
      c.bottom = -c.top;
      c.right = c.top * aspect;
      c.left = -c.right;
    } else c.aspect = aspect;
    c.updateProjectionMatrix();
    this.draw();
  };
  draw = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.gridStep = Math.pow(10, Math.floor(Math.log10(this.span / 6)));
      const grid = this.helpers.children[0];
      if (grid instanceof T.GridHelper) {
        grid.scale.setScalar(this.gridStep / 10);
        const { x, y } = this.controls.target;
        grid.position.set(
          Math.round(x / this.gridStep) * this.gridStep,
          Math.round(y / this.gridStep) * this.gridStep,
          0,
        );
        grid.material.color.set(
          this.software
            ? this.settings.light
              ? 0x94a8be
              : 0x475973
            : 0xffffff,
        );
      }
      if (this.camera instanceof T.OrthographicCamera) {
        const limit = Math.max(this.distance, this.size, 1) * 4;
        this.camera.near = -limit;
        this.camera.far = limit;
        this.camera.updateProjectionMatrix();
      }
      if (this.engine instanceof T.WebGLRenderer) {
        try {
          if (this.engine.getContext().isContextLost()) {
            this.graphics(true, "lost");
            return;
          }
          this.engine.render(this.scene, this.camera);
        } catch {
          this.graphics(true, "render");
          return;
        }
      } else this.engine.render(this.scene, this.camera);
      this.drawPath();
      for (const { at, label } of this.notes) {
        const p = at.clone().project(this.camera);
        label.hidden = Math.abs(p.z) > 1;
        label.style.transform =
          "translate(" +
          (((p.x + 1) * this.width) / 2 + 5) +
          "px," +
          (((1 - p.y) * this.height) / 2 - 18) +
          "px)";
      }
      if (this.software)
        this.engine.domElement.style.background = "transparent";
      this.update(this.span / this.height, this.camera.quaternion.clone());
    });
  };
  zoom(factor: number) {
    const c = this.camera;
    if (c instanceof T.OrthographicCamera)
      c.zoom = Math.min(1e5, Math.max(0.0001, c.zoom * factor));
    else
      c.position
        .sub(this.controls.target)
        .multiplyScalar(1 / factor)
        .add(this.controls.target);
    c.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }
  private rotorLayout = false;
  private gearLayout = false;
  sectioning = false;
  gridStep = 10;
  fit(view?: View, only?: string[], padding = 1.18) {
    const c = this.camera;
    const dir = view
      ? vec(views[view]).normalize()
      : c.position.clone().sub(this.controls.target).normalize();
    const box = new T.Box3();
    for (const child of this.content.children)
      if (!only || only.includes(child.name))
        box.expandByObject(
          child,
          !child.children.some((c) => c instanceof Line2),
        );
    const center = box.getCenter(new T.Vector3());
    const extent = box.isEmpty()
      ? 120
      : Math.max(0.01, box.getSize(new T.Vector3()).length());
    const dims = box.getSize(new T.Vector3());
    this.size =
      view === "Top" && only && !box.isEmpty()
        ? Math.max(
            0.01,
            dims.y * padding,
            (dims.x * 1.26 * this.height) / this.width,
          )
        : extent * padding * Math.max(1, this.height / this.width);
    if (
      (this.rotorLayout || this.gearLayout) &&
      !only &&
      !box.isEmpty() &&
      c instanceof T.OrthographicCamera
    ) {
      const right = new T.Vector3().crossVectors(c.up, dir);
      if (right.length() < 1e-6) right.set(1, 0, 0);
      else right.normalize();
      const up = new T.Vector3().crossVectors(dir, right).normalize();
      const projected = (ax: T.Vector3) =>
        Math.abs(ax.x) * dims.x +
        Math.abs(ax.y) * dims.y +
        Math.abs(ax.z) * dims.z;
      this.size =
        Math.max(
          (projected(right) * this.height) / this.width,
          projected(up),
          0.1,
        ) * 1.13;
    }
    this.distance = this.size / (2 * Math.tan(18 * rad));
    c.position.copy(center).addScaledVector(dir, this.distance);
    c.zoom = 1;
    c.near =
      c instanceof T.PerspectiveCamera
        ? Math.max(0.00001, this.distance / 10000)
        : -1000000;
    c.far = 2e6;
    this.controls.target.copy(center);
    this.controls.update();
    this.resize();
  }
  set(
    items: Item[],
    meshes: Map<string, Display>,
    ids: string[],
    s: Settings,
    hit: Hit | null,
    overlay?: Overlay,
    review?: ReviewOverlay,
  ) {
    this.lastInput = [items, meshes, ids, s, hit, overlay, review];
    this.lastPose = undefined;
    this.settings = s;
    this.sectioning = !!overlay?.section;
    this.gearLayout = items.some(
      (i) => i.type === "Body" && i.kind === "Spur gear",
    );
    this.rotorLayout =
      items.some((i) => i.type === "Body" && i.kind === "Propeller") &&
      items.length > 5;
    if (s.perspective !== this.camera instanceof T.PerspectiveCamera) {
      const target = this.controls.target.clone(),
        dir = this.camera.position.clone().sub(target).normalize();
      this.size = this.span;
      this.controls.dispose();
      this.camera = s.perspective
        ? new T.PerspectiveCamera(36, 1, 0.005, 2e6)
        : new T.OrthographicCamera(-1, 1, 1, -1, -1e6, 2e6);
      this.camera.position
        .copy(target)
        .addScaledVector(dir, this.size / (2 * Math.tan(18 * rad)));
      this.camera.up.set(0, 0, 1);
      this.controls = this.bind();
      this.controls.target.copy(target);
      this.controls.update();
      this.resize();
    }
    this.controls.mouseButtons.LEFT = s.pan ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    this.host.style.cursor = s.pan ? "grab" : "default";
    this.notes = [];
    this.labels.replaceChildren();
    free(this.content);
    free(this.helpers);
    if (s.grid) {
      const grid = new T.GridHelper(
        1200,
        120,
        s.light ? 0xb5c4d3 : 0x45556b,
        s.light ? 0xbcc9d9 : 0x445268,
      );
      grid.rotation.x = Math.PI / 2;
      grid.material.transparent = true;
      grid.material.opacity = this.rotorLayout || this.gearLayout ? 0.22 : 0.38;
      grid.material.depthWrite = false;
      this.helpers.add(grid);
    }
    if (s.axes)
      for (let i = 0; i < 3; i++) {
        const v = new T.Vector3().setComponent(i, 1100000);
        const axis = new T.Line(
          geometry([...v.clone().negate().toArray(), ...v.toArray()]),
          new T.LineBasicMaterial({
            color: [0xf47779, 0x54c490, 0x579eff][i],
            transparent: true,
            opacity: 0.68,
          }),
        );
        this.helpers.add(axis);
      }
    for (const item of items) {
      if (!item.visible || overlay?.section) continue;
      const group = new T.Group();
      group.name = item.id;
      group.position.fromArray(item.position);
      if (review?.expand)
        group.position.multiply(
          new T.Vector3(
            1 + review.expand / 300,
            1 + review.expand / 300,
            1 + review.expand / 45,
          ),
        );
      const [x, y, z] = item.rotation;
      group.rotation.set(x * rad, y * rad, z * rad, "ZYX");
      const selected = ids.includes(item.id),
        accent = 0x55c9ff;
      if (item.type === "Sketch") {
        for (const e of item.entities) {
          if (e.kind === "Text") {
            const label = document.createElement("span");
            label.textContent = e.text!;
            label.style.cssText =
              "position:absolute;left:0;top:0;white-space:pre;font-weight:500";
            label.style.color = selected ? "#55c9ff" : item.color;
            this.labels.append(label);
            this.notes.push({
              at: group.localToWorld(new T.Vector3(...e.points[0], 0)),
              label,
            });
          }
          const pts = outline(e);
          const paths =
            pts.length > 1
              ? [pts]
              : [
                  [
                    [pts[0][0] - 1, pts[0][1]],
                    [pts[0][0] + 1, pts[0][1]],
                  ],
                  [
                    [pts[0][0], pts[0][1] - 1],
                    [pts[0][0], pts[0][1] + 1],
                  ],
                ];
          for (const path of paths) {
            const props = {
              color: selected ? accent : item.color,
              depthTest: false,
            };
            const line = new T.Line(
              geometry(path.flatMap(([x, y]) => [x, y, 0])),
              e.construction
                ? new T.LineDashedMaterial({
                    ...props,
                    dashSize: 2,
                    gapSize: 1,
                  })
                : new T.LineBasicMaterial(props),
            );
            if (e.construction) line.computeLineDistances();
            line.userData = { id: item.id, mode: "Object" };
            line.renderOrder = 6;
            group.add(line);
          }
        }
      } else if (item.type === "Equation" && isSurface(item.formula)) {
        const g = geometry(item.segments[0]);
        g.computeVertexNormals();
        const props = {
          color: item.color,
          side: T.DoubleSide,
          transparent: s.style === "Transparent",
          opacity: s.style === "Transparent" ? 0.48 : 1,
          wireframe: s.style === "Wireframe",
        };
        const surface = new T.Mesh(
          g,
          s.style === "Solid"
            ? new T.MeshBasicMaterial(props)
            : new T.MeshPhongMaterial({
                ...props,
                emissive: selected ? 0x112642 : 0x000000,
                shininess: 28,
              }),
        );
        surface.userData = { id: item.id, mode: "Object" };
        group.add(surface);
      } else if (item.type === "Equation") {
        for (const pts of item.segments) {
          const width = item.formula.width ?? 2;
          if (!this.software && width > 1) {
            const shape = new LineGeometry().setPositions(pts);
            const material = new LineMaterial({
              color: selected ? accent : item.color,
              linewidth: width,
              depthTest: false,
              transparent: true,
            });
            const line = new Line2(shape, material);
            line.userData = { id: item.id, mode: "Object" };
            line.renderOrder = 5;
            group.add(line);
            continue;
          }
          const line = new T.Line(
            geometry(pts),
            new T.LineBasicMaterial({
              color: selected ? accent : item.color,
              linewidth: width,
              depthTest: false,
              transparent: true,
            }),
          );
          line.renderOrder = 5;
          line.userData = { id: item.id, mode: "Object" };
          group.add(line);
        }
      } else {
        const data = meshes.get(keyOf(item, items));
        if (!data) continue;
        const g = geometry(data.vertices)
          .setIndex(data.triangles)
          .setAttribute("normal", attribute(data.normals));
        const wire = s.style === "Wireframe",
          clear = s.style === "Transparent";
        const props = {
          color: review?.clashes.includes(item.id) ? "#ed5b3e" : item.color,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
          transparent: clear || wire,
          opacity: wire ? 0 : clear ? 0.35 : 1,
          depthWrite: !clear && !wire,
        };
        const mat =
          s.style === "Solid"
            ? new T.MeshBasicMaterial(props)
            : new T.MeshPhongMaterial({
                ...props,
                specular: 0x444d60,
                shininess: 40,
              });
        const mesh = new T.Mesh(g, mat);
        mesh.userData = { id: item.id, mode: "Face", data };
        group.add(mesh);
        if (
          (s.edges && !(review && this.rotorLayout)) ||
          wire ||
          selected ||
          s.mode === "Edge"
        ) {
          const edges = new T.LineSegments(
            geometry(data.lines),
            new T.LineBasicMaterial({
              color: selected ? accent : 0x192333,
              transparent: true,
              opacity: selected || wire ? 0.96 : 0.74,
              depthTest: !wire,
            }),
          );
          edges.userData = { id: item.id, mode: "Edge", data };
          group.add(edges);
        }
        if (s.mode === "Vertex") {
          const vertices = new T.Points(
            geometry(data.points),
            new T.PointsMaterial({
              color: accent,
              size: 6,
              sizeAttenuation: false,
            }),
          );
          vertices.userData = { id: item.id, mode: "Vertex", data };
          group.add(vertices);
        }
        if (selected && hit?.id === item.id && hit.mode === s.mode) {
          const ix = hit.index;
          if (hit.mode === "Face" && data.faceGroups[ix]) {
            const { start, count } = data.faceGroups[ix];
            const face = geometry(data.vertices).setIndex(
              data.triangles.slice(start, start + count),
            );
            group.add(
              new T.Mesh(
                face,
                new T.MeshBasicMaterial({
                  color: accent,
                  transparent: true,
                  opacity: 0.55,
                  polygonOffset: true,
                  polygonOffsetFactor: -2,
                }),
              ),
            );
          } else if (hit.mode === "Edge" && data.edgeGroups[ix]) {
            const { start, count } = data.edgeGroups[ix];
            group.add(
              new T.LineSegments(
                geometry(data.lines.slice(start * 3, (start + count) * 3)),
                new T.LineBasicMaterial({ color: 0xffad45, depthTest: false }),
              ),
            );
          } else if (hit.mode === "Vertex")
            group.add(
              new T.Points(
                geometry(data.points.slice(ix * 3, ix * 3 + 3)),
                new T.PointsMaterial({
                  color: 0xff9d36,
                  size: 10,
                  sizeAttenuation: false,
                  depthTest: false,
                }),
              ),
            );
        }
      }
      this.content.add(group);
    }
    if (overlay) {
      const render = (
        data: Patch,
        color: number,
        edge: number,
        order: number,
        through = false,
      ) => {
        const g = geometry(data.vertices).setIndex(data.triangles);
        g.computeVertexNormals();
        const options = {
          color,
          side: T.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -order,
          polygonOffsetUnits: -order,
          transparent: through,
          opacity: through ? 0.86 : 1,
          depthTest: !through,
        };
        const mesh = new T.Mesh(
          g,
          order === 1
            ? new T.MeshPhongMaterial(options)
            : new T.MeshBasicMaterial(options),
        );
        const outline = new T.LineSegments(
          geometry(data.lines),
          new T.LineBasicMaterial({
            color: edge,
            depthTest: !through,
            transparent: true,
          }),
        );
        mesh.renderOrder = order;
        outline.renderOrder = order + 1;
        const group = new T.Group();
        group.name = overlay.id;
        group.add(mesh, outline);
        this.content.add(group);
      };
      if (overlay.section) {
        render(overlay.section.cut, 0x8ea8c7, 0x244366, 1);
        render(overlay.section.cap, 0xffb343, 0x924524, 3);
      }
      if (overlay.overlap) render(overlay.overlap, 0xff5138, 0x921e17, 9, true);
      if (overlay.points?.length) {
        const points = overlay.points,
          coords = points.flat(),
          color = s.light ? 0xa84800 : 0xffb649;
        const dots = new T.Points(
          geometry(coords),
          new T.PointsMaterial({
            color,
            size: 9,
            sizeAttenuation: false,
            depthTest: false,
            transparent: true,
          }),
        );
        dots.renderOrder = 13;
        this.helpers.add(dots);
        if (points.length > 1) {
          const line = new T.Line(
            geometry(coords),
            new T.LineDashedMaterial({
              color,
              dashSize: 1.4,
              gapSize: 0.7,
              depthTest: false,
              transparent: true,
            }),
          );
          line.computeLineDistances();
          line.renderOrder = 12;
          this.helpers.add(line);
        }
        points.forEach((p, i) => {
          const label = document.createElement("span");
          label.textContent = i ? "B" : "A";
          label.className = "measure-label";
          this.labels.append(label);
          this.notes.push({ at: vec(p), label });
        });
      }
    }
    if (review?.discs)
      for (const { part, radius, level } of rotors(items)) {
        if (!level) continue;
        const location = this.content.getObjectByName(part.id)?.position;
        if (!location) continue;
        const color = review.clashes.includes(part.id) ? 0xff6644 : 0x4cb9ee;
        const disc = new T.Mesh(
          new T.CircleGeometry(radius, 72),
          new T.MeshBasicMaterial({
            color,
            side: T.DoubleSide,
            transparent: true,
            opacity: 0.075,
            depthWrite: false,
          }),
        );
        const loop = new T.LineLoop(
          geometry(
            Array.from({ length: 96 }, (_, i) => [
              radius * Math.cos((i * Math.PI) / 48),
              radius * Math.sin((i * Math.PI) / 48),
              0,
            ]).flat(),
          ),
          new T.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }),
        );
        loop.position.copy(location);
        disc.position.copy(location);
        this.helpers.add(loop, disc);
      }
    if (review?.centroid && !review.expand) {
      const dot = new T.Points(
        geometry(review.centroid),
        new T.PointsMaterial({
          color: 0xffb94b,
          transparent: true,
          size: 10,
          sizeAttenuation: false,
          depthTest: false,
        }),
      );
      dot.renderOrder = 15;
      this.helpers.add(dot);
      const label = document.createElement("span");
      label.textContent = "CM";
      label.className = "measure-label";
      this.labels.append(label);
      this.notes.push({ at: vec(review.centroid), label });
    }
    this.draw();
  }
  // During playback only the rigid transforms change. Reuse all OCCT meshes.
  pose(items: Item[]) {
    this.lastPose = items;
    const byId = new Map(items.map((i) => [i.id, i]));
    for (const group of this.content.children) {
      const part = byId.get(group.name);
      if (!part || part.type !== "Body") continue;
      group.position.fromArray(part.position);
      const [x, y, z] = part.rotation;
      group.rotation.set(x * rad, y * rad, z * rad, "ZYX");
    }
    this.draw();
  }
  down = (e: PointerEvent) => {
    this.start = [e.clientX, e.clientY];
  };
  context = (e: MouseEvent) => e.preventDefault();
  release = (e: PointerEvent) => {
    if (
      this.sectioning ||
      e.button === 1 ||
      this.settings.pan ||
      Math.hypot(e.clientX - this.start[0], e.clientY - this.start[1]) > 4
    )
      return;
    const rect = this.host.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.params.Line.threshold = ray.params.Points.threshold =
      (this.span / this.height) * 6;
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / this.width - 1,
        1 - (2 * (e.clientY - rect.top)) / this.height,
      ),
      this.camera,
    );
    const mode = this.settings.mode;
    // A pick may arrive between a mode change and the next animation frame.
    this.content.updateMatrixWorld(true);
    const hits = ray.intersectObjects(this.content.children, true);

    const face = hits.find((h) => h.object.userData.mode === "Face");
    const curve = hits.find((h) => h.object.userData.mode === "Object");
    const h =
      (mode === "Object" && curve) ||
      hits.find((h) => {
        const tag = h.object.userData.mode;
        if (!tag) return false;
        if (mode === "Object") return tag === "Face" || tag === "Object";
        return (
          tag === mode &&
          (!face ||
            h.distance <= face.distance + ray.params.Line.threshold ||
            this.settings.style === "Wireframe")
        );
      });
    let picked: Hit | null = null;
    if (h) {
      const { id, data } = h.object.userData as { id: string; data: Display };
      let index = h.index ?? 0;
      if (mode === "Face")
        index = data.faceGroups.findIndex(
          (g) =>
            g.start <= h.faceIndex! * 3 && g.start + g.count > h.faceIndex! * 3,
        );
      if (mode === "Edge")
        index = data.edgeGroups.findIndex(
          (g) => index >= g.start && index < g.start + g.count,
        );
      const point =
        mode === "Vertex"
          ? h.object.localToWorld(
              new T.Vector3().fromArray(data.points, index * 3),
            )
          : h.point;
      picked = { id, mode, index, point: point.toArray() };
    }
    this.pick(
      picked,
      e.shiftKey || e.ctrlKey || e.metaKey,
      e.button === 2 ? [e.clientX, e.clientY] : undefined,
    );
  };
  dispose() {
    this.disposed = true;
    this.lastInput = undefined;
    this.lastPose = undefined;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.host.removeEventListener("pointerdown", this.down, true);
    this.host.removeEventListener("pointerup", this.release, true);
    this.host.removeEventListener("contextmenu", this.context);
    free(this.scene);
    this.releaseRenderer(this.engine);
    this.host.replaceChildren();
  }
}
