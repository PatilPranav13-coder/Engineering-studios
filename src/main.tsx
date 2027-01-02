import { useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Graphics,
  explanations,
  forcedSoftware,
  recovering,
  prefersSoftware,
  type GraphicsState,
} from "./Graphics.tsx";
import { Assistant } from "./assistant/Assistant.tsx";
import { StudyEditor } from "./analysis/StudyEditor.tsx";
import type { Job, Result } from "./analysis/study.ts";
import ductSample from "../examples/Controller cooling duct.estudio?raw";
import labSample from "../examples/Kestrel simulation lab.estudio?raw";
import armSample from "../examples/Kestrel arm study.estudio?raw";
import { DrawingEditor } from "./drawing/DrawingEditor.tsx";
import { createRoot } from "react-dom/client";
import * as L from "lucide-react";
import { Quaternion } from "three";
import { productName, version } from "../package.json";
import {
  changed,
  commit,
  example,
  meta,
  project,
  read,
  replace,
  snapshot,
  sketch,
  type Sketch,
  solid,
  tab,
  travel,
  type Tab,
  type Item,
  type Curve,
  type Solid,
  type Project,
} from "./model.ts";
import { operations, type Operation } from "./operations.ts";
import {
  FeaturePanel,
  type LiveBody,
  type FeatureRequest,
} from "./FeaturePanel.tsx";
import { type Kind, type Display } from "./kernel.ts";
import { faceFrame } from "./sketch/frame.ts";
import { cloneGeometry } from "./sketch/constraints.ts";
import { SketchEditor } from "./sketch/SketchEditor.tsx";
import { isSurface, isSpatial } from "./math.ts";
import {
  getDisplay,
  importParts,
  meshFile,
  rebuild,
  keyOf,
  stepFile,
  fitWire,
  sketchFile,
  wireFile,
} from "./service.ts";
import {
  Scene,
  defaults,
  views,
  type View,
  type Hit,
  type Selection,
} from "./scene.ts";
import { ViewCube } from "./viewcube.tsx";
import { Designer, Tree, Properties } from "./panels.tsx";
import "./style.css";
import { Home, type StartAction } from "./Home.tsx";
import { analysisMessage } from "./analysis/messages.ts";
import { CommandSearch } from "./CommandSearch.tsx";
import {
  RecoveryDialog,
  RecoveryStatus,
  useRecovery,
  type RecoveryAPI,
} from "./Recovery.tsx";
import type { Trace } from "./analysis/kinematics.ts";
import { JointPanel } from "./JointPanel.tsx";
import { gearbox } from "./gearbox.ts";
import { solveJoints, duplicateJoints, type Joint } from "./joints.ts";
import { AssemblyPanel } from "./AssemblyPanel.tsx";
import { quadcopter } from "./quad.ts";
import type { ReviewOverlay } from "./assembly.ts";
import { InspectionPanel } from "./InspectionPanel.tsx";
import type { Overlay, SamplePoint } from "./metrology.ts";
import drawingSample from "../examples/Kestrel X4 drawings.estudio?raw";
import parametricSample from "../examples/Parametric plate array.estudio?raw";
import { ParameterManager } from "./ParameterManager.tsx";
import { propagate, type Variables, verifyParameters } from "./parameters.ts";
import { resolveSketch } from "./sketch/client.ts";
import { stages, historyChange, type Action } from "./history.ts";

type FileInfo = { name: string; key: string };
declare global {
  interface Window {
    desktop: RecoveryAPI & {
      updates: () => Promise<void>;
      open: () => Promise<(FileInfo & { text: string }) | null>;
      geometry: () => Promise<import("./exchange.ts").GeometryFile | null>;
      save: (
        data: string | Uint8Array,
        key: string | undefined,
        name: string,
        step?: boolean | "stl" | "obj" | "pdf" | "svg" | "dxf" | "csv" | "txt",
        occupied?: string[],
      ) => Promise<FileInfo | null>;
      study: (
        step: string,
        settings: Job,
        progress: (text: string) => void,
      ) => Promise<Result>;
      aiModels: () => Promise<string[]>;
      aiGenerate: (input: {
        prompt: string;
        model: string;
        context: string;
        edit: boolean;
        image?: string;
      }) => Promise<import("./assistant/plan.ts").Plan>;
      aiCancel: () => Promise<void>;
      cancelStudy: () => Promise<void>;
      discard: () => Promise<boolean>;
      fullscreen: () => void;
    };
  }
}
const native = window.desktop;
const cameraViews = Object.keys(views) as View[];
const modes = ["Object", "Face", "Edge", "Vertex"] as const;
type Cmd = {
  name: string;
  run: () => unknown;
  shortcut?: string;
  disabled?: boolean;
};
const cmd = (
  name: string,
  run: () => unknown,
  shortcut = "",
  disabled = false,
): Cmd => ({ name, run, shortcut, disabled });
function App() {
  const [tabs, setTabs] = useState(() => {
    const t = tab(example());
    t.ids = [t.doc.document.items[1].id];
    return [t];
  });
  const recovery = useRecovery(tabs);
  const [home, setHome] = useState<"launch" | "menu" | null>(() =>
    localStorage.studioStart === "off" ? null : "launch",
  );
  const [guidedArm, setGuidedArm] = useState<"example" | "part">();
  const [index, setIndex] = useState(0),
    current = tabs[index],
    { doc, ids } = current,
    items = doc.document.items;
  const { inactive, active: visibleItems } = useMemo(
    () => stages(items, doc.document),
    [doc.document],
  );
  const [assistant, setAssistant] = useState(false);
  const [study, setStudy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [manager, showManager] = useState(false);
  const selected = items.find((it) => it.id === ids.at(-1));
  const [settings, settingsSet] = useState({
    ...defaults,
    light: localStorage.theme === "light",
  });
  const configure = (delta: Partial<typeof settings>) =>
    settingsSet((s) => ({ ...s, ...delta }));
  const [left, setLeft] = useState(225),
    [right, setRight] = useState(274),
    [consoleOpen, setConsole] = useState(false);
  const [log, setLog] = useState<
    Array<{ text: string; error: boolean; time: string; details?: string }>
  >([
    {
      text: "Opened bearing flange example",
      error: false,
      time: new Date().toLocaleTimeString(),
    },
  ]);
  function message(text: string, error = false) {
    const notice =
      error && text.includes("invoking remote method")
        ? analysisMessage(text)
        : { text };
    setLog((prev) => [
      ...prev.slice(-79),
      { ...notice, error, time: new Date().toLocaleTimeString() },
    ]);
  }
  const fail = (error: unknown) =>
    message(error instanceof Error ? error.message : String(error), true);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    name: string;
  } | null>(null);
  const [dialog, setDialog] = useState("");
  const [designer, setDesigner] = useState<Curve | null | undefined>();
  const [draft, setDraft] = useState<Sketch>();
  const [lesson, setLesson] = useState<string>();
  const extrudeNext = useRef<string | undefined>(undefined);
  function drawProfile(guide = false) {
    const profile = sketch(
      guide
        ? "Plate outline"
        : "Sketch " + (items.filter((i) => i.type === "Sketch").length + 1),
    );
    if (guide) newTab(project("Practice plate"));
    else closeDesigner();
    setLesson(guide ? profile.id : undefined);
    extrudeNext.current = profile.id;
    setReview(false);
    setMeasure(false);
    setDraft(profile);
  }
  const [preview, setPreview] = useState<Curve>();
  const [feature, setFeature] = useState<FeatureRequest>();
  const [liveBody, showBody] = useState<LiveBody>();
  const designing = designer !== undefined || !!feature;
  const [motion, setMotion] = useState(false);
  const posed = useRef<Item[] | undefined>(undefined);
  const traceMotion = useMemo(
    () => (data?: Trace) => scene.current?.trace(data),
    [],
  );
  const previewPose = useMemo(
    () => (list?: Item[]) => {
      posed.current = list;
      if (list) scene.current?.pose(list);
    },
    [],
  );
  useLayoutEffect(() => {
    document
      .querySelector(".tabs > .active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, tabs.length]);
  const [review, setReview] = useState(false),
    [reviewOverlay, setReviewOverlay] = useState<ReviewOverlay>();
  const [overlay, showOverlay] = useState<Overlay>();
  const [reference, pin] = useState<SamplePoint>();
  const [measure, setMeasure] = useState(false),
    [hit, setHit] = useState<Hit | null>(null);
  useLayoutEffect(() => {
    pin(undefined);
    showOverlay(undefined);
  }, [doc, measure]);
  const [meshes, setMeshes] = useState(new Map<string, Display>()),
    [pending, setPending] = useState(true);
  const [busy, setBusy] = useState(false);
  const [orient, setOrient] = useState(new Quaternion()),
    [scale, setScale] = useState(1);
  const [cameraName, setCameraName] = useState("Isometric");
  const scene = useRef<Scene | null>(null),
    host = useRef<HTMLDivElement>(null);
  const lastFeature = useRef<Solid | undefined>(undefined);
  const fitNext = useRef<View | true | undefined>("Isometric");
  const copied = useRef<Item[]>([]);
  const copiedJoints = useRef<Joint[]>([]);
  const copiedLinks = useRef<Variables["bindings"]>([]);
  const [canPaste, setPaste] = useState(false);
  const [graphics, setGraphics] = useState<GraphicsState>(() => {
    const preferred = prefersSoftware();
    return { preferred, software: forcedSoftware || preferred || recovering };
  });
  const graphicsTitle = "Graphics settings";
  function chooseGraphics(preferred: boolean) {
    const viewport = scene.current;
    if (!viewport || forcedSoftware) return;
    viewport.graphics(preferred);
    let unsaved = false;
    try {
      localStorage.setItem(
        "studioGraphics",
        preferred ? "software" : "automatic",
      );
    } catch {
      unsaved = true;
    }
    setGraphics({
      preferred,
      software: viewport.software,
      problem: viewport.problem,
      unsaved,
    });
    message(
      viewport.problem
        ? explanations[viewport.problem]
        : viewport.software
          ? "Software viewport active."
          : "WebGL 2 viewport active.",
    );
  }
  const pickRef = useRef<Scene["pick"]>(() => {});
  function update(t: Tab) {
    setTabs((old) => old.map((v, i) => (i === index ? t : v)));
  }
  function commitItems(next: Item[], selection = ids) {
    const updated = replace(doc, next),
      d = updated.document;
    if (next.length < items.length) {
      const kept = new Set(next.map((i) => i.id));
      d.bindings = d.bindings.filter((b) => kept.has(b.item));
      d.suppressed = d.suppressed.filter((id) => kept.has(id));
      if (d.rollback && !kept.has(d.rollback))
        throw Error("Roll forward before deleting the rollback point.");
    }
    update(commit(current, updated, selection));
    setHit(null);
  }
  function select(id: string, multi = false) {
    if (designing || busy) return;
    if (review && id) setReview(false);
    const next = !id
      ? []
      : multi
        ? ids.includes(id)
          ? ids.filter((x) => x !== id)
          : [...ids, id]
        : [id];
    update({ ...current, ids: next });
    setHit(null);
  }
  function context(id: string, x: number, y: number) {
    if (designing || busy) return;
    if (!ids.includes(id)) select(id);
    setMenu({ x, y, name: "Context" });
  }
  pickRef.current = (h, m, at) => {
    if (designing || busy) return;
    if (at && h) context(h.id, ...at);
    else select(h?.id ?? "", m);
    setHit(h);
  };
  useLayoutEffect(() => {
    const viewport = new Scene(
      host.current!,
      (...args) => pickRef.current(...args),
      (s, q) => {
        setScale(s);
        setOrient(q);
      },
      graphics.software,
    );
    scene.current = viewport;
    const syncGraphics = (problem = viewport.problem) => {
      setGraphics((current) => ({
        ...current,
        software: viewport.software,
        problem,
      }));
      if (problem) message(explanations[problem]);
    };
    syncGraphics(recovering ? "restarted" : viewport.problem);
    const fallback = () => syncGraphics();
    viewport.host.addEventListener("fallback", fallback);
    return () => {
      viewport.host.removeEventListener("fallback", fallback);
      viewport.dispose();
    };
  }, []);
  useEffect(() => {
    const dirty =
      assistant ||
      study ||
      drawing ||
      manager ||
      !!draft ||
      designing ||
      tabs.some((t) => t.saved !== t.doc);
    document.title =
      doc.name +
      (current.doc !== current.saved ? " *" : "") +
      " — " +
      productName;
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [tabs, index, designing, draft, manager, drawing, study, assistant]);
  useEffect(() => {
    let active = true;
    const parts = visibleItems.filter((it): it is Solid => it.type === "Body");
    setPending(true);
    Promise.all(
      parts.map(
        async (p) => [keyOf(p, items), await getDisplay(p, items)] as const,
      ),
    )
      .then((entries) => {
        if (active) {
          setMeshes(new Map(entries));
          setPending(false);
        }
      })
      .catch((e) => {
        if (active) {
          setPending(false);
          fail(e);
        }
      });
    return () => {
      active = false;
    };
  }, [visibleItems]);
  useLayoutEffect(() => {
    const viewport = scene.current!;
    if (feature && liveBody) {
      const { part, mesh } = liveBody;
      const content = [...items.map((i) => ({ ...i, visible: false })), part];
      viewport.set(
        content,
        new Map([[keyOf(part, items), mesh]]),
        [],
        settings,
        null,
      );
      if (lastFeature.current !== part) {
        lastFeature.current = part;
        viewport.fit("Isometric", [part.id]);
        setCameraName("Isometric");
      }
      return;
    }
    const rendered =
      designer !== undefined ? (preview ? [preview] : []) : visibleItems;
    viewport.set(
      rendered,
      meshes,
      designing ? [] : ids,
      settings,
      hit,
      measure && overlay?.id === selected?.id ? overlay : undefined,
      review && !designing
        ? motion
          ? { expand: 0, discs: false, clashes: [] }
          : reviewOverlay
        : undefined,
    );
    if (review && motion && !designing && posed.current)
      viewport.pose(posed.current);
    if (
      rendered.some(
        (it) => it.type === "Body" && !meshes.has(keyOf(it, rendered)),
      )
    )
      return;
    if (preview) {
      const direction =
        isSpatial(preview.formula) || preview.rotation.some((n) => n !== 0)
          ? "Isometric"
          : preview.formula.plane === "YZ"
            ? "Right"
            : preview.formula.plane === "XZ"
              ? "Front"
              : "Top";
      viewport.fit(
        direction,
        [preview.id],
        direction === "Isometric" ? 1.25 : 1.65,
      );
      setCameraName(direction);
    } else if (fitNext.current) {
      const next = fitNext.current;
      viewport.fit(next === true ? undefined : next);
      if (next !== true) setCameraName(next);
      fitNext.current = undefined;
    }
  }, [
    visibleItems,
    motion,
    review,
    reviewOverlay,
    measure,
    overlay,
    meshes,
    settings,
    ids,
    hit,
    preview,
    designing,
    liveBody,
    feature,
    designer,
  ]);
  function view(name?: View, only?: string[]) {
    scene.current?.fit(name, only);
    if (name) setCameraName(name);
  }
  function startFeature(kind?: Operation) {
    if (designing) return;
    if (doc.document.rollback)
      return message("Roll forward before adding a feature.", true);
    const picked =
      selected?.type === "Body" && hit?.id === selected.id
        ? meshes.get(keyOf(selected, items))
        : undefined;
    const edge =
        hit?.mode === "Edge" ? picked?.edgeNumbers[hit.index] : undefined,
      face = hit?.mode === "Face" ? picked?.faceNumbers[hit.index] : undefined;
    const operation =
      kind ??
      (edge
        ? "Fillet"
        : face
          ? "Hole"
          : selected?.type === "Body"
            ? "Linear pattern"
            : "Extrude");
    setReview(false);
    setFeature({
      kind: operation,
      target: selected?.id,
      number:
        "Edge" in operations[operation]
          ? edge
          : "Face" in operations[operation]
            ? face
            : undefined,
    });
    setHit(null);
    setMeasure(false);
    message("Preview " + operation + " · confirm to add a feature");
  }
  function applyFeature(part: Solid) {
    try {
      const next = items.map((i) =>
        part.kind !== "Instance" && part.dependencies.includes(i.id)
          ? changed(i, { visible: false, hiddenByFeature: true })
          : i,
      );
      commitItems([...next, part], [part.id]);
      closeDesigner();
      configure({ mode: "Object", pan: false });
      message("Created " + part.name);
    } catch (e) {
      fail(e);
    }
  }
  function closeDesigner() {
    setFeature(undefined);
    showBody(undefined);
    lastFeature.current = undefined;
    setDesigner(undefined);
    setPreview(undefined);
    fitNext.current = "Isometric";
  }
  function startSketch(existing?: Sketch) {
    if (busy || designing) return;
    if (!existing && doc.document.rollback)
      return message("Roll forward before creating a sketch.", true);
    const s =
      existing ??
      sketch("Sketch " + (items.filter((i) => i.type === "Sketch").length + 1));
    if (
      !existing &&
      selected?.type === "Body" &&
      hit?.mode === "Face" &&
      hit.id === selected.id
    ) {
      const mesh = meshes.get(keyOf(selected, items));
      if (!mesh) throw Error("Wait for the solid to finish loading.");
      Object.assign(s, faceFrame(selected, mesh, hit.index));
    }
    if (
      !existing &&
      selected?.type === "Equation" &&
      !inactive.has(selected.id) &&
      !isSurface(selected.formula)
    )
      s.dependencies = [selected.id];
    setMeasure(false);
    setReview(false);
    setDraft(s);
  }
  async function applySketch(s: Sketch) {
    const next = changed(s, {});
    const updated = items.some((i) => i.id === s.id)
      ? items.map((i) => (i.id === s.id ? next : i))
      : [...items, next];
    await checkItems(updated);
    commitItems(updated, [next.id]);
    fitNext.current = "Isometric";
    setDraft(undefined);
    if (extrudeNext.current === s.id) {
      extrudeNext.current = undefined;
      setFeature({ kind: "Extrude", target: s.id, tutorial: lesson === s.id });
    }
    message("Applied " + s.name + " · " + s.entities.length + " entities");
  }
  function startDesigner(it?: Curve) {
    if (designing) return;
    if (!it && doc.document.rollback)
      return message("Roll forward before adding an equation.", true);
    setReview(false);
    setDesigner(it ?? null);
    message("Equation preview · changes apply when you confirm");
    setHit(null);
    setMeasure(false);
    configure({ mode: "Object", pan: false });
  }
  async function applyCurve(next: Curve) {
    if (busy) return;
    setBusy(true);
    try {
      if (designer?.cad) next.cad = await fitWire(next);
      const updated = designer
        ? items.map((it) => (it.id === next.id ? next : it))
        : [...items, next];
      await checkItems(updated);
      commitItems(updated, [next.id]);
      setDesigner(undefined);
      setPreview(undefined);
      message(
        "Stored " +
          next.formula.expression +
          " · " +
          next.formula.samples +
          " samples requested",
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  function switchTo(i: number) {
    setReview(false);
    setIndex(i);
    setHit(null);
    setMeasure(false);
    closeDesigner();
  }
  function showTab(t: Tab) {
    const replaceSample =
      home === "launch" &&
      tabs.length === 1 &&
      current.saved === current.doc &&
      !current.key;
    setTabs(replaceSample ? [t] : [...tabs, t]);
    switchTo(replaceSample ? 0 : tabs.length);
  }
  function newTab(p: Project, key?: string, recoveryId?: string) {
    const t = tab(p, key);
    if (recoveryId) {
      t.recoveryId = recoveryId;
      t.saved = undefined;
    }
    t.ids = p.document.items.length ? [p.document.items[0].id] : [];
    showTab(t);
    message("Opened " + p.name);
  }
  async function close(i: number) {
    if (tabs[i].doc !== tabs[i].saved && !(await native.discard())) return;
    const next = tabs.filter((_, j) => i !== j);
    setTabs(next.length ? next : [tab(project())]);
    switchTo(
      Math.max(0, Math.min(index - (i < index ? 1 : 0), next.length - 1)),
    );
  }
  async function guarded(fn: () => unknown) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function open() {
    const file = await native.open();
    if (!file) return false;
    const existing = tabs.findIndex((t) => t.key === file.key);
    if (existing !== -1) {
      switchTo(existing);
      message("Switched to the open project");
      return true;
    }
    await loadProject(file.text, file.key);
    return true;
  }
  function blankProject() {
    let n = Math.max(1, tabs.length);
    while (tabs.some((t) => t.doc.name === "Untitled " + n)) n++;
    return project("Untitled " + n);
  }
  async function start(action: StartAction) {
    if (action === "tutorial") drawProfile(true);
    if (action === "new") newTab(blankProject());
    if (action === "open" && !(await open())) return;
    if (action === "import") {
      const file = await native.geometry();
      if (!file) return;
      const solids = await importParts(file);
      const blank = blankProject();
      const next = commit(
        tab(blank),
        replace(blank, solids),
        solids.map((i) => i.id),
      );
      snapshot(next.doc);
      await rebuild(solids);
      showTab(next);
      fitNext.current = "Isometric";
      configure({ pan: false, mode: "Object" });
      message(
        "Imported " + file.name + " into a new project. Save to keep it.",
      );
    }
    if (action === "drone") await drone();
    if (action === "arm") {
      const sample = read(armSample);
      await rebuild(sample.document.items);
      newTab(sample);
      setMotion(false);
      setGuidedArm("example");
      setStudy(true);
    }
    if (action === "assistant") assistantCommand.run();
    if (action === "help") setDialog("Workspace guide");
    if (action === "recover") recovery.show(true);
    setHome(null);
  }
  async function loadProject(text: string, key?: string, recoveryId?: string) {
    const p = read(text);
    await rebuild(stages(p.document.items, p.document).active);
    for (const item of p.document.items)
      if (item.type === "Equation" && item.cad) item.cad = await fitWire(item);
    newTab(p, key, recoveryId);
  }
  async function importCAD() {
    if (doc.document.rollback)
      throw Error("Roll forward before importing geometry.");
    const file = await native.geometry();
    if (!file) return;
    const group = await importParts(file);
    const next = [...items, ...group];
    const proposal = commit(
      current,
      replace(doc, next),
      group.map((i) => i.id),
    );
    snapshot(proposal.doc);
    await rebuild(
      stages(solveJoints(next, doc.document.joints), doc.document).active,
    );
    fitNext.current = "Isometric";
    update(proposal);
    setHit(null);
    setMeasure(false);
    configure({ pan: false, mode: "Object" });
    message(
      "Imported " +
        file.name +
        " · " +
        group.length +
        " solid(s)" +
        (group[0].imported?.format === "STEP" ? "" : " · faceted mesh in mm"),
    );
  }
  async function exportFacets(format: "stl" | "obj") {
    const parts = visibleItems.filter(
      (it): it is Solid => it.type === "Body" && it.visible,
    );
    const bytes = await meshFile(parts, visibleItems, format);
    const out = await native.save(bytes, undefined, doc.name, format);
    if (out) message("Exported " + out.name + " · visible bodies in mm");
  }
  async function save(as = false, step = false) {
    const parts = visibleItems.filter(
      (it): it is Solid => it.visible && it.type === "Body",
    );
    const content = step ? await stepFile(parts, visibleItems) : snapshot(doc);
    const file = await native.save(
      content,
      as || step ? undefined : current.key,
      doc.name,
      step,
      tabs.flatMap((t, i) => (i !== index && t.key ? [t.key] : [])),
    );
    if (!file) return;
    if (step && lesson && items.some((it) => it.id === lesson))
      setLesson(undefined);
    if (!step)
      setTabs((old) =>
        old.map((t) =>
          t.recoveryId === current.recoveryId
            ? { ...t, key: file.key, saved: doc }
            : t,
        ),
      );
    message(
      step
        ? "Exported visible solids only · " + file.name
        : "Saved " + file.name,
    );
  }
  async function add(kind: Kind) {
    if (doc.document.rollback)
      throw Error("Roll forward before inserting a solid.");
    const p = solid(
      kind,
      kind +
        " " +
        (1 + items.filter((x) => x.type === "Body" && x.kind === kind).length),
    );
    if (items.length)
      p.position[0] =
        Math.max(...items.map((it) => it.position[0])) +
        (items.some((i) => i.type === "Body" && i.kind === "Flange") ? 85 : 38);
    if (p.position[0] > 100000)
      throw Error("Move the existing objects closer to the origin first.");
    await getDisplay(p);
    setReview(false);
    fitNext.current = true;
    commitItems([...items, p], [p.id]);
    configure({ mode: "Object", pan: false });
    message("Created " + p.name);
  }
  function edit(next: Item) {
    void guarded(async () => {
      if (!next.name.trim() || next.name.length > 160)
        throw Error("Use a name with 1–160 characters.");
      if (
        [...next.position, ...next.rotation].some(
          (n) => !Number.isFinite(n) || Math.abs(n) > 1e5,
        )
      )
        throw Error("Enter a coordinate or angle within ±100,000.");
      const previous = items.find((i) => i.id === next.id)!;
      if (
        doc.document.joints?.some((j) => j.child === next.id) &&
        (previous.position.some((v, i) => v !== next.position[i]) ||
          previous.rotation.some((v, i) => v !== next.rotation[i]))
      )
        throw Error("Placement follows a joint. Press J to edit or detach it.");
      const updated = items.map((i) =>
        i.id === next.id
          ? next
          : next.type === "Body" &&
              next.kind !== "Instance" &&
              next.dependencies.includes(i.id) &&
              !previous.dependencies.includes(i.id)
            ? changed(i, { visible: false, hiddenByFeature: true })
            : i,
      );
      await checkItems(updated);
      commitItems(updated);
      message("Updated " + next.name);
    });
  }
  const visibility = (fn: (i: Item) => boolean) =>
    commitItems(
      items.map((i) => {
        const active = visibleItems.find((a) => a.id === i.id);
        return !active || fn(active) === active.visible
          ? i
          : changed(i, { visible: !active.visible, hiddenByFeature: false });
      }),
    );
  function copy() {
    copiedJoints.current = doc.document.joints ?? [];
    copied.current = items.filter((i) => ids.includes(i.id));
    copiedLinks.current = doc.document.bindings.filter((b) =>
      ids.includes(b.item),
    );
    setPaste(true);
    message("Copied " + ids.length + " object(s)");
  }
  async function paste() {
    if (doc.document.rollback) throw Error("Roll forward before pasting.");
    const replacements = new Map(
      copied.current.map((i) => [i.id, meta(i.name.slice(0, 150) + " copy")]),
    );
    const mates = duplicateJoints(copiedJoints.current, replacements);
    const group = copied.current.map((i) => ({
      ...i,
      ...replacements.get(i.id)!,
      dependencies: i.dependencies.map((id) => replacements.get(id)?.id ?? id),
      ...(i.type === "Sketch" ? cloneGeometry(i) : {}),
      visible: true,
      position: [
        Math.min(100000, i.position[0] + 10),
        i.position[1],
        i.position[2],
      ] as [number, number, number],
    }));
    const links = copiedLinks.current.map((b) => {
      const index = copied.current.findIndex((i) => i.id === b.item);
      const source = copied.current[index],
        copy = group[index];
      let field = b.field;
      if (source.type === "Sketch" && copy.type === "Sketch") {
        const k = source.rules.findIndex((r) => r.id === field);
        if (k >= 0) field = copy.rules[k].id;
      }
      return { ...b, item: copy.id, field };
    });
    const d = doc.document;
    const variables = {
      parameters: d.parameters,
      bindings: [...d.bindings, ...links],
    };
    const added = await propagate(
      [...items, ...group],
      variables,
      resolveSketch,
      fitWire,
    );
    const proposal = commit(
      current,
      changed(doc, {
        document: changed(d, {
          items: added,
          bindings: variables.bindings,
          ...(mates.length ? { joints: [...(d.joints ?? []), ...mates] } : {}),
        }),
      }),
      group.map((i) => i.id),
    );
    await rebuild(
      stages(proposal.doc.document.items, proposal.doc.document).active,
    );
    fitNext.current = true;
    update(proposal);
    setHit(null);
    message(
      "Pasted " + group.length + " object(s) · " + links.length + " links",
    );
  }
  async function convert(it: Curve) {
    const cad = await fitWire(it);
    commitItems(
      items.map((obj) => (obj.id === it.id ? changed(it, { cad }) : obj)),
    );
    message("OCCT validated " + cad.method + " · " + cad.edges + " edge(s)");
  }
  async function exportCurve(it: Curve) {
    const data = await wireFile(it);
    const saved = await native.save(data, undefined, it.name, true);
    if (saved) message("Exported CAD wire · " + saved.name);
  }
  async function checkItems(next: Item[]) {
    verifyParameters({ ...doc.document, items: next });
    await rebuild(
      stages(solveJoints(next, doc.document.joints), doc.document).active,
    );
  }
  async function recompute(variables: Variables, force = false) {
    const itemsNext = await propagate(
      items,
      variables,
      resolveSketch,
      fitWire,
      force,
    );
    const d = changed(doc.document, {
      items: itemsNext,
      parameters: variables.parameters,
      bindings: variables.bindings,
    });
    const next = commit(current, changed(doc, { document: d }));
    await rebuild(
      stages(next.doc.document.items, next.doc.document).active,
      force,
    );
    fitNext.current = true;
    update(next);
    setHit(null);
    message(
      force
        ? "Recomputed active features"
        : "Applied parameters · geometry rebuilt",
    );
  }
  function act(action: Action | "Recompute") {
    if (designing || busy) return;
    void guarded(async () => {
      if (action === "Recompute") return recompute(doc.document, true);
      const d = changed(
        historyChange(doc.document, action, selected?.id ?? ""),
        {},
      );
      const next = commit(current, changed(doc, { document: d }));
      const stage = stages(d.items, d);
      await rebuild(stage.active);
      fitNext.current = true;
      update(next);
      setHit(null);
      message(
        action +
          " · " +
          stage.active.length +
          " active · " +
          stage.inactive.size +
          " paused",
      );
    });
  }
  function parameters() {
    if (!designing && !busy) showManager(true);
  }
  async function drone() {
    const p = quadcopter();
    await rebuild(p.document.items);
    newTab(p);
    setMotion(false);
    setReview(true);
    configure({ mode: "Object", pan: false });
    message(
      "Opened Kestrel X4 · edit Wheelbase or Prop_Diameter in Parameters",
    );
  }
  async function linked() {
    if (!selected || selected.type !== "Body" || inactive.has(selected.id))
      throw Error("Select an active solid to make a linked copy.");
    if (doc.document.rollback)
      throw Error("Roll forward before inserting a component.");
    const part = solid(
      "Instance",
      selected.name.slice(0, 130) +
        " · linked " +
        (1 +
          items.filter(
            (i) =>
              i.dependencies[0] === selected.id &&
              i.type === "Body" &&
              i.kind === "Instance",
          ).length),
      0,
      selected.color,
    );
    part.position = [...selected.position];
    part.position[0] += 35;
    part.rotation = [...selected.rotation];
    part.dependencies = [selected.id];
    part.component = selected.component;
    if (part.position[0] > 100000)
      throw Error("Move the source nearer the origin.");
    const next = [...items, part];
    await checkItems(next);
    commitItems(next, [part.id]);
    setReview(false);
    setMeasure(false);
    fitNext.current = true;
    message(
      "Linked copy created · edit its position or rotation independently",
    );
  }
  async function reducer() {
    const p = gearbox();
    await rebuild(p.document.items);
    newTab(p);
    configure({ mode: "Object", pan: false });
    setMotion(true);
    setReview(true);
    message(
      "Opened spur reducer · play the input shaft or edit the tooth counts in Parameters",
    );
  }
  function jointsOpen() {
    setMeasure(false);
    setReview(true);
    setMotion(true);
    setHit(null);
    configure({ mode: "Object", pan: false });
  }
  async function changeJoints(joints: Joint[]) {
    if (busy) return;
    setBusy(true);
    try {
      const d = changed(doc.document, { joints });
      const next = commit(current, changed(doc, { document: d }));
      await rebuild(stages(next.doc.document.items, next.doc.document).active);
      update(next);
      setHit(null);
      message("Applied joint changes · " + joints.length + " joints");
    } finally {
      setBusy(false);
    }
  }
  const assemblyCommand = cmd(
    "Assembly review",
    () => {
      setMotion(false);
      setReview(!review);
      setMeasure(false);
      setHit(null);
      configure({ mode: "Object", pan: false });
    },
    "A",
  );
  function theme() {
    localStorage.theme = settings.light ? "dark" : "light";
    configure({ light: !settings.light });
  }
  function search() {
    setDialog("Commands");
  }
  const assistantCommand = cmd(
    "Design assistant",
    () => {
      setReview(false);
      setMeasure(false);
      setMotion(false);
      setAssistant(true);
    },
    "Ctrl+Shift+J",
  );
  const studyCommand = cmd(
    "Engineering analysis",
    () => {
      setReview(false);
      setMotion(false);
      setMeasure(false);
      setStudy(true);
    },
    "F6",
  );
  const armCommand = cmd(
    "Check drone arm",
    () => {
      setGuidedArm("part");
      studyCommand.run();
    },
    "",
    ids.length !== 1 ||
      selected?.type !== "Body" ||
      inactive.has(selected.id) ||
      (doc.document.studies?.length ?? 0) > 22,
  );
  const drawingCommand = cmd(
    "Technical drawing",
    () => {
      setMeasure(false);
      setReview(false);
      setMotion(false);
      setDrawing(true);
    },
    "D",
  );
  const menus: Record<string, Cmd[]> = {
    File: [
      cmd("New project", () => newTab(blankProject()), "Ctrl+N"),
      cmd("Open project", open, "Ctrl+O"),
      cmd("Save", () => save(), "Ctrl+S"),
      cmd("Save as…", () => save(true), "Ctrl+Shift+S"),
      cmd("Import STEP, STL or OBJ", importCAD, "Ctrl+I"),
      cmd("Export STEP · visible bodies", () => save(true, true)),
      cmd("Export STL · visible bodies", () => exportFacets("stl")),
      cmd("Export OBJ · visible bodies", () => exportFacets("obj")),
      cmd("Recover projects", () => recovery.show(true)),
      cmd("Open example", () => newTab(example())),
      cmd("Parametric plate array", async () => {
        const sample = read(parametricSample);
        await rebuild(sample.document.items);
        newTab(sample);
      }),
      cmd("Quadcopter example", drone),
      cmd("Gearbox example", reducer),
      cmd("Controller cooling duct", async () => {
        const sample = read(ductSample);
        await rebuild(sample.document.items);
        newTab(sample);
        setMotion(false);
        setStudy(true);
      }),
      cmd("Drone simulation lab", async () => {
        const sample = read(labSample);
        await rebuild(sample.document.items);
        newTab(sample);
        setMotion(false);
        setStudy(true);
      }),
      cmd("Drone arm study", async () => {
        const sample = read(armSample);
        await rebuild(sample.document.items);
        newTab(sample);
        setMotion(false);
        setStudy(true);
      }),
      cmd("Drone drawings", async () => {
        const sample = read(drawingSample);
        await rebuild(sample.document.items);
        newTab(sample);
        setMotion(false);
        setDrawing(true);
      }),
      cmd("Close project", () => close(index), "Ctrl+W"),
    ],
    Edit: [
      cmd(
        "Undo",
        () => {
          update(travel(current));
          setHit(null);
        },
        "Ctrl+Z",
        !current.past.length,
      ),
      cmd(
        "Redo",
        () => {
          update(travel(current, true));
          setHit(null);
        },
        "Ctrl+Shift+Z",
        !current.future.length,
      ),
      cmd("Copy", copy, "Ctrl+C", !selected),
      cmd("Paste", paste, "Ctrl+V", !canPaste),
      cmd(
        "Delete",
        () =>
          commitItems(
            items.filter((i) => !ids.includes(i.id)),
            [],
          ),
        "Delete",
        !selected,
      ),
    ],
    View: [
      cmd("Fit all", () => view(), "F"),
      cmd("Fit selection", () => view(undefined, ids), "Shift+F", !selected),
      ...cameraViews.map((v, i) => cmd(v, () => view(v), String(i + 1))),
      cmd(
        "Toggle projection",
        () => configure({ perspective: !settings.perspective }),
        "P",
      ),
      cmd("Grid", () => configure({ grid: !settings.grid }), "G"),
      cmd("Axes", () => configure({ axes: !settings.axes })),
      cmd("Edges", () => configure({ edges: !settings.edges })),
      cmd(graphicsTitle, () => setDialog(graphicsTitle)),
    ],
    Insert: [
      cmd("Box", () => add("Box")),
      cmd("Cylinder", () => add("Cylinder")),
      cmd("Sphere", () => add("Sphere")),
      cmd("Equation Designer", () => startDesigner(), "E"),
      cmd("Sketch", () => startSketch(), "S"),
      cmd("Solid tools", () => startFeature(), "B"),
      cmd("Cone", () => add("Cone")),
      cmd("Torus", () => add("Torus")),
      cmd("Prism", () => add("Prism")),
      cmd("Rounded box", () => add("Rounded box")),
      cmd("Frame plate", () => add("Frame plate")),
      cmd("Motor arm", () => add("Motor arm")),
      cmd("Motor", () => add("Motor")),
      cmd("Propeller", () => add("Propeller")),
      cmd("Spur gear", () => add("Spur gear")),
      cmd("Linked copy", linked, "Ctrl+D", selected?.type !== "Body"),
    ],
    Tools: [
      cmd("Measure", () => {
        setReview(false);
        setMeasure(!measure);
        if (!selected)
          message(
            "Select a solid to inspect it, or Shift-select two to check clearance.",
          );
      }),
      cmd("Transform", () => {
        setReview(false);
        setMeasure(false);
        if (!selected)
          message("Select a body, then edit Position or Rotation.");
        else
          document
            .querySelector<HTMLInputElement>('input[aria-label="X"]')
            ?.focus();
      }),
      cmd(
        "Hide selected",
        () => visibility((i) => i.visible && !ids.includes(i.id)),
        "H",
        !selected,
      ),
      cmd(
        "Isolate",
        () => visibility((i) => ids.includes(i.id)),
        "I",
        !selected,
      ),
      cmd("Show all", () => visibility(() => true), "Shift+H"),
      cmd("Find command", search, "Ctrl+K"),
      cmd("Parameters", parameters, "Ctrl+M"),
      cmd("Recompute model", () => recompute(doc.document, true), "F5"),
      assemblyCommand,
      drawingCommand,
      studyCommand,
      armCommand,
      assistantCommand,
      cmd("Joints and motion", jointsOpen, "J"),
    ],
    Window: [
      cmd("Toggle console", () => setConsole(!consoleOpen), "Ctrl+J"),
      cmd("Reset panels", () => {
        setLeft(225);
        setRight(274);
        setConsole(false);
      }),
      cmd("Switch theme", theme),
      cmd("Full screen", () => native.fullscreen(), "F11"),
    ],
    Help: [
      cmd("Start screen", () => setHome("menu"), "Ctrl+Home", designing),
      cmd("Workspace guide", () => setDialog("Workspace guide")),
      cmd("Plate tutorial · 2 min", () => drawProfile(true), "", designing),
      cmd("Keyboard shortcuts", () => setDialog("Keyboard shortcuts")),
      cmd("Software updates", () => native.updates()),
      cmd("About " + productName, () => setDialog("About")),
    ],
  };
  const all = [
    ...Object.values(menus).flat(),
    ...Object.keys(operations).map((k) =>
      cmd(k, () => startFeature(k as Operation), k === "Extrude" ? "X" : ""),
    ),
  ];
  menus.Context = [
    menus.View[1],
    ...menus.Tools.slice(0, 5),
    menus.Edit[2],
    menus.Insert.at(-1)!,
    menus.Edit[4],
  ];
  function run(c: Cmd) {
    setMenu(null);
    setDialog("");
    if (c.disabled || busy) return;
    if (
      designing &&
      !menus.View.includes(c) &&
      !menus.Help.includes(c) &&
      !menus.Window.includes(c)
    ) {
      message("Apply or cancel the preview first.", true);
      return;
    }
    void guarded(c.run);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        home ||
        recovery.visible ||
        draft ||
        manager ||
        drawing ||
        study ||
        assistant
      )
        return;
      if (e.key === "Escape") {
        setMenu(null);
        if (dialog) setDialog("");
        else if (designing && !busy) closeDesigner();
        else if (review) setReview(false);
        else {
          select("");
          configure({ pan: false });
        }
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        (e.target instanceof HTMLSelectElement && !(e.ctrlKey || e.metaKey)) ||
        dialog ||
        busy
      )
        return;
      const shortcut =
        (e.ctrlKey || e.metaKey ? "Ctrl+" : "") +
        (e.shiftKey ? "Shift+" : "") +
        (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      const c =
        all.find((c) => c.shortcut === shortcut) ||
        (shortcut === "Ctrl+Y" ? menus.Edit[1] : null);
      if (c) {
        e.preventDefault();
        run(c);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function resize(e: React.PointerEvent, side: number) {
    const x = e.clientX,
      w = side === 1 ? left : right;
    function move(evt: PointerEvent) {
      (side === 1 ? setLeft : setRight)(
        Math.max(
          side === 1 ? 170 : 236,
          Math.min(window.innerWidth * 0.31, w + side * (evt.clientX - x)),
        ),
      );
    }
    document.addEventListener("pointermove", move);
    document.addEventListener(
      "pointerup",
      () => document.removeEventListener("pointermove", move),
      { once: true },
    );
  }
  const tool = (
    Icon: L.LucideIcon,
    label: string,
    fn: () => unknown,
    active = false,
    disabled = false,
  ) => (
    <button
      title={label}
      aria-label={label}
      className={"tool " + (active ? "on" : "")}
      disabled={disabled || busy}
      onClick={fn}
    >
      <Icon />
      {label}
    </button>
  );
  const icon = (
    Icon: L.LucideIcon,
    label: string,
    fn: () => unknown,
    active = false,
    disabled = false,
  ) => (
    <button
      title={label}
      aria-label={label}
      className={active ? "on" : ""}
      disabled={disabled || busy}
      onClick={fn}
    >
      <Icon />
    </button>
  );
  const list = (cs: Cmd[]) =>
    cs.map((c) => (
      <button key={c.name} disabled={c.disabled || busy} onClick={() => run(c)}>
        {c.name}
        <small>{c.shortcut}</small>
      </button>
    ));
  const last = log.at(-1)!;
  const scaleSize = Math.pow(10, Math.floor(Math.log10(scale * 85)));
  const distance =
    scaleSize *
    ((scale * 85) / scaleSize >= 5 ? 5 : (scale * 85) / scaleSize >= 2 ? 2 : 1);
  return (
    <main
      className={settings.light ? "light" : ""}
      onPointerDown={() => setMenu(null)}
    >
      <header>
        <div className="brand">
          <svg width="26" height="27" viewBox="0 0 32 32">
            <path fill="#77b6ff" d="M2 8 16 0 30 8 16 16Z" />
            <path fill="#387cf2" d="M2 10 15 18 15 32 2 24Z" />
            <path fill="#559afc" d="M17 18 30 10 30 24 17 32Z" />
            <path fill="#142440" d="M8 8 16 4 24 8 16 12Z" />
          </svg>
          {productName}
        </div>
        {Object.keys(menus)
          .slice(0, 7)
          .map((name) => (
            <button
              key={name}
              onClick={(e) =>
                setMenu({ name, x: e.currentTarget.offsetLeft, y: 39 })
              }
            >
              {name}
            </button>
          ))}
        <div className="grow" />
        <button
          className="start-link"
          aria-label="Start screen"
          title="Start screen"
          disabled={busy || designing}
          onClick={() => setHome("menu")}
        >
          <L.LayoutGrid />
          <span>Start</span>
        </button>
        <button
          className="open-assistant"
          title="Design assistant · Ctrl Shift J"
          aria-label="Design assistant"
          disabled={busy || designing}
          onClick={() => run(assistantCommand)}
        >
          <L.Sparkles />
          <span>Assistant</span>
        </button>
        <button className="search" title="Find command" onClick={search}>
          <L.Search />
          Find command <kbd>Ctrl K</kbd>
        </button>
        {icon(settings.light ? L.Moon : L.Sun, "Switch theme", theme)}
      </header>
      <div className="toolbar">
        <div className="files">
          {[L.FilePlus2, L.FolderOpen, L.Save].map((I, i) => (
            <button
              key={i}
              title={menus.File[i].name}
              disabled={busy}
              onClick={() => run(menus.File[i])}
            >
              <I />
            </button>
          ))}
          {icon(L.Import, "Import geometry", () => run(menus.File[4]))}
          <i />
          {icon(
            L.Undo2,
            "Undo",
            () => run(menus.Edit[0]),
            false,
            !current.past.length,
          )}
          {icon(
            L.Redo2,
            "Redo",
            () => run(menus.Edit[1]),
            false,
            !current.future.length,
          )}
        </div>
        <i />
        {tool(
          L.MousePointer2,
          "Select",
          () => {
            configure({ pan: false, mode: "Object" });
            setMeasure(false);
            setReview(false);
          },
          !measure && !review && !designing && !settings.pan,
        )}
        <i />
        {tool(L.Box, "Box", () => run(menus.Insert[0]))}
        {tool(L.Cylinder, "Cylinder", () => run(menus.Insert[1]))}
        {tool(L.Globe, "Sphere", () => run(menus.Insert[2]))}
        <i />
        {tool(L.PencilRuler, "Sketch", () => run(menus.Insert[4]))}
        {tool(
          L.ChartSpline,
          "Equation",
          () => run(menus.Insert[3]),
          designer !== undefined,
        )}
        {tool(L.ArrowUpFromLine, "Extrude", () =>
          run(cmd("Extrude", () => startFeature("Extrude"))),
        )}
        {tool(L.Rotate3d, "Revolve", () =>
          run(cmd("Revolve", () => startFeature("Revolve"))),
        )}
        {tool(L.Layers3, "Solid tools", () => run(menus.Insert[5]), !!feature)}
        {tool(L.Move3d, "Transform", () => run(menus.Tools[1]))}
        {tool(L.Ruler, "Measure", () => run(menus.Tools[0]), measure)}
        {tool(L.Boxes, "Assembly", () => run(assemblyCommand), review)}
        {tool(L.DraftingCompass, "Drawing", () => run(drawingCommand))}
        {tool(L.Activity, "Analysis", () => run(studyCommand))}
        <div className="grow" />
        {tool(L.Scan, "Fit all", () => view())}
        {tool(
          L.Grid3X3,
          "Grid",
          () => configure({ grid: !settings.grid }),
          settings.grid,
        )}
      </div>
      <div className="tabs">
        {tabs.map((t, i) => (
          <div key={i} className={index === i ? "active" : ""}>
            <button disabled={busy || designing} onClick={() => switchTo(i)}>
              <L.Box />
              {t.doc.name}
              {t.doc !== t.saved ? " •" : ""}
            </button>
            <button
              title="Close project"
              disabled={busy || designing}
              onClick={() => guarded(() => close(i))}
            >
              <L.X />
            </button>
          </div>
        ))}
        {icon(L.Plus, "New project", () => run(menus.File[0]))}
      </div>
      <div
        className="workspace"
        style={{
          gridTemplateColumns: left + "px minmax(0,1fr) " + right + "px",
        }}
      >
        <aside>
          <Tree
            key={doc.id}
            groupVisibility={(members, visible) =>
              visibility((i) => (members.includes(i.id) ? visible : i.visible))
            }
            p={doc}
            active={visibleItems}
            inactive={inactive}
            parameters={parameters}
            act={act}
            busy={busy || designing}
            ids={ids}
            select={select}
            toggle={(it) => {
              if (!busy && !designing)
                edit(
                  changed(it, {
                    visible: !visibleItems.find((i) => i.id === it.id)?.visible,
                    hiddenByFeature: false,
                  }),
                );
            }}
            context={(it, x, y) => context(it.id, x, y)}
            design={startDesigner}
            draw={startSketch}
          />
          <div className="treebottom">
            <button title="Show all" onClick={() => run(menus.Tools[4])}>
              <L.Eye />
              Show all
            </button>
            <button
              title="Isolate"
              disabled={!selected}
              onClick={() => run(menus.Tools[3])}
            >
              <L.Focus />
              Isolate
            </button>
          </div>
          <div className="split right" onPointerDown={(e) => resize(e, 1)} />
        </aside>
        <div className="viewport">
          <div
            className="surface"
            ref={host}
            onPointerMove={(e) => {
              if (e.buttons === 1 && !settings.pan) setCameraName("Custom");
            }}
          />
          <div className="viewsettings">
            <select
              aria-label="View"
              value={cameraName}
              onChange={(e) => view(e.target.value as View)}
            >
              {cameraName === "Custom" && <option disabled>Custom</option>}
              {cameraViews.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select
              aria-label="Display style"
              value={settings.style}
              onChange={(e) => configure({ style: e.target.value })}
            >
              {["Shaded", "Solid", "Wireframe", "Transparent"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select
              aria-label="Pick mode"
              value={settings.mode}
              onChange={(e) => {
                setHit(null);
                configure({ mode: e.target.value as Selection, pan: false });
              }}
            >
              {modes.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
          <ViewCube q={orient} view={(v) => view(v)} />
          {pending && <div className="loading">Building geometry…</div>}
          {!visibleItems.length &&
            !designing &&
            !pending &&
            (items.length ? (
              <div className="empty">All features are paused</div>
            ) : (
              <div className="blank-start">
                <strong>Start your first part</strong>
                <div>
                  <button disabled={busy} onClick={() => run(menus.Insert[4])}>
                    <L.PencilRuler />
                    Draw a sketch
                  </button>
                  <button disabled={busy} onClick={() => run(menus.Insert[0])}>
                    <L.Box />
                    Add a box
                  </button>
                  <button disabled={busy} onClick={() => run(menus.File[4])}>
                    <L.Import />
                    Import a model
                  </button>
                </div>
                <small>Drag to orbit · Scroll to zoom · F to fit</small>
              </div>
            ))}
          <div className="dock">
            {icon(L.House, "Reset camera", () => view("Isometric"))}
            {icon(
              L.Hand,
              "Pan",
              () => configure({ pan: !settings.pan }),
              settings.pan,
            )}
            {icon(L.ZoomIn, "Zoom in", () => scene.current?.zoom(1.25))}
            {icon(L.ZoomOut, "Zoom out", () => scene.current?.zoom(0.8))}
            <i />
            {icon(
              L.Box,
              "Perspective",
              () => configure({ perspective: !settings.perspective }),
              settings.perspective,
            )}
            {icon(
              L.Axis3d,
              "Axes",
              () => configure({ axes: !settings.axes }),
              settings.axes,
            )}
            {icon(
              L.Spline,
              "Edges",
              () => configure({ edges: !settings.edges }),
              settings.edges,
            )}
          </div>
          <div className="scale" style={{ width: distance / scale }}>
            {Number(distance.toPrecision(3))} mm
          </div>
        </div>
        <aside className="properties">
          {lesson &&
            !designing &&
            !draft &&
            items.some(
              (it) =>
                it.type === "Body" &&
                it.kind === "Extrude" &&
                it.visible &&
                it.dependencies.includes(lesson),
            ) && (
              <div className="plate-export">
                <strong>4 / 4 · Export your plate</strong>
                <span>
                  Save the solid as STEP. Save the project separately to edit it
                  later.
                </span>
                <button
                  className="action primary"
                  disabled={busy}
                  onClick={() => guarded(() => save(true, true))}
                >
                  Export STEP
                </button>
                <button onClick={() => setLesson(undefined)}>
                  End tutorial
                </button>
              </div>
            )}
          <div className="split left" onPointerDown={(e) => resize(e, -1)} />
          {review && motion && !designing ? (
            <JointPanel
              key={doc.id}
              doc={doc.document}
              active={visibleItems}
              ids={ids}
              busy={busy}
              preview={previewPose}
              trace={traceMotion}
              apply={changeJoints}
              back={() => setMotion(false)}
              close={() => setReview(false)}
            />
          ) : review && !designing ? (
            <AssemblyPanel
              motion={jointsOpen}
              jointCount={doc.document.joints?.length ?? 0}
              example={() => run(cmd("Quadcopter example", drone))}
              items={visibleItems}
              meshes={meshes}
              close={() => setReview(false)}
              show={setReviewOverlay}
              choose={(list) => {
                setReview(false);
                select(list[0]);
              }}
              parameters={parameters}
            />
          ) : feature ? (
            <FeaturePanel
              items={visibleItems}
              ids={ids}
              request={feature}
              startProfile={() => drawProfile()}
              preview={showBody}
              apply={applyFeature}
              cancel={closeDesigner}
            />
          ) : designing ? (
            <Designer
              parameters={doc.document.parameters}
              busy={busy}
              original={designer ?? undefined}
              preview={setPreview}
              apply={applyCurve}
              close={closeDesigner}
            />
          ) : selected && inactive.has(selected.id) ? (
            <div className="inspector">
              <h4>Inactive feature</h4>
              <strong>{selected.name}</strong>
              <p>{inactive.get(selected.id)}</p>
              {doc.document.suppressed.includes(selected.id) && (
                <button className="action" onClick={() => act("Resume")}>
                  Resume feature
                </button>
              )}
              {doc.document.rollback && (
                <button className="action" onClick={() => act("Roll forward")}>
                  Roll forward to end
                </button>
              )}
            </div>
          ) : (
            <Properties
              checkArm={
                busy || designing || armCommand.disabled
                  ? undefined
                  : () => run(armCommand)
              }
              inspection={
                measure && selected?.type === "Body" ? (
                  <InspectionPanel
                    part={selected}
                    items={visibleItems}
                    ids={ids}
                    mesh={meshes.get(keyOf(selected, items))}
                    hit={hit?.id === selected.id ? hit : null}
                    pin={pin}
                    reference={reference}
                    overlay={showOverlay}
                    edit={edit}
                  />
                ) : undefined
              }
              parameters={parameters}
              motion={jointsOpen}
              inactive={inactive}
              feature={(kind) => {
                if (!busy) startFeature(kind);
              }}
              jump={(id) => select(id)}
              key={selected?.id ?? doc.id}
              p={doc}
              it={selected}
              mesh={
                selected?.type === "Body"
                  ? meshes.get(keyOf(selected, items))
                  : undefined
              }
              edit={edit}
              rename={(name) => {
                if (name && name.length <= 100)
                  update(commit(current, changed(doc, { name })));
                else fail("Enter a project name up to 100 characters.");
              }}
              design={startDesigner}
              draw={startSketch}
              exportSketch={(s) =>
                void guarded(async () => {
                  const data = await sketchFile(s);
                  const saved = await native.save(
                    data,
                    undefined,
                    s.name,
                    true,
                  );
                  if (saved) message("Exported sketch · " + saved.name);
                })
              }
              count={ids.length}
              measure={measure}
              convert={(it) => guarded(() => convert(it))}
              exportCurve={(it) => guarded(() => exportCurve(it))}
              hit={hit}
            />
          )}
        </aside>
      </div>
      <button className="console" onClick={() => setConsole(!consoleOpen)}>
        <L.Terminal />
        Console
        <i />
        <span className={last.error ? "error" : ""}>
          {busy ? "Processing…" : last.text}
        </span>
        <div className="grow" />
        {consoleOpen ? <L.ChevronDown /> : <L.ChevronUp />}
      </button>
      {consoleOpen && (
        <div className="logs">
          {log
            .slice()
            .reverse()
            .map((m, i) => (
              <div key={i} className={m.error ? "error" : ""}>
                {m.time}　{m.text}
                {m.details && (
                  <details>
                    <summary>Technical details</summary>
                    {m.details}
                  </details>
                )}
              </div>
            ))}
        </div>
      )}
      <footer>
        <span className={pending || busy ? "waiting" : ""} />
        {pending || busy ? "Working" : "Ready"}
        <i />
        <button
          className={"graphics-switch" + (graphics.problem ? " warn" : "")}
          aria-label={graphicsTitle}
          title={
            graphics.problem
              ? explanations[graphics.problem] + " Open graphics settings."
              : graphicsTitle
          }
          onClick={() => setDialog(graphicsTitle)}
        >
          {graphics.software ? "Software · SVG" : "WebGL 2"}
        </button>
        <i />
        {settings.perspective ? "Perspective" : "Orthographic"}
        <div className="grow" />
        {hit && (
          <code>
            {hit.point.map((v, i) => "XYZ"[i] + " " + v.toFixed(2)).join("　")}
          </code>
        )}
        <i />
        {ids.length} selected
        <i />
        {settings.grid
          ? "Grid " + (scene.current?.gridStep ?? 10) + " mm"
          : "Grid off"}
        <i />
        mm
        <i />
        <RecoveryStatus state={recovery} disabled={busy || designing} />
      </footer>
      {home && (
        <Home
          current={doc.name}
          start={start}
          busy={busy}
          recovery={recovery.entries.length}
        />
      )}
      {recovery.visible && (
        <RecoveryDialog
          state={recovery}
          restore={(id, text) => loadProject(text, undefined, id)}
        />
      )}
      {menu && (
        <div
          className="menu"
          style={{
            top: Math.max(
              4,
              Math.min(
                menu.y,
                window.innerHeight - 36 * menus[menu.name].length - 14,
              ),
            ),
            left: Math.min(menu.x, window.innerWidth - 254),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {list(menus[menu.name])}
        </div>
      )}
      {dialog === graphicsTitle ? (
        <Graphics
          state={graphics}
          choose={chooseGraphics}
          close={() => setDialog("")}
        />
      ) : (
        dialog && (
          <div className="shade" onClick={() => setDialog("")}>
            <div role="dialog" onClick={(e) => e.stopPropagation()}>
              <div className="paneltitle">
                {dialog}
                {icon(L.X, "Close", () => setDialog(""))}
              </div>
              {dialog === "Commands" ? (
                <CommandSearch commands={all} run={run} />
              ) : dialog === "Keyboard shortcuts" ? (
                list(all.filter((c) => c.shortcut))
              ) : dialog === "About" ? (
                <p>
                  {productName} {version}
                  <br />
                  Uses Open CASCADE Technology under LGPL 2.1 with the OCCT
                  exception, via Replicad and OpenCascade.js. See the included
                  notices and source links.
                  <br />
                  Equations retain editable samples. Use the inspector to build
                  and export a CAD wire. File → Export STEP includes visible
                  solids only.
                </p>
              ) : (
                <p>
                  Drag to orbit. Use the middle or right button to pan and
                  scroll to zoom. Shift-click to select several objects. Press F
                  to fit the view or 1 to return to isometric.
                  <br />
                  <br />
                  Choose a solid and edit its dimensions. Press Enter to apply
                  each field. Click empty space to rename the project. Use
                  Measure for kernel volume and area.
                  <br />
                  <br />
                  Press B for solid tools or X for extrusion. Use Insert for
                  cones, tori and prisms. Press S to sketch. Choose a flat face
                  first to draw on it. Check the profile and finish to save it
                  to the model. Select Constraints to link geometry or try
                  Constrained plate in a new sketch.
                  <br />
                  Press A to review an assembly or J for joints and motion.
                  Select a parent and Shift-select a child, then add a joint.
                  Use File to open a gearbox or quadcopter. Apply a pose before
                  saving or exporting it.
                  <br />
                  Press E to plot a curve. Double-click a saved equation in the
                  tree to edit it. Use Ctrl on Windows or Command on Mac with S
                  to save an editable project.
                </p>
              )}
            </div>
          </div>
        )
      )}
      {assistant && (
        <Assistant
          project={doc}
          selected={selected?.id}
          software={graphics.software}
          light={settings.light}
          close={() => setAssistant(false)}
          apply={({ model, ids }, edit) => {
            const next = commit(
              edit ? current : tab(project("Untitled")),
              model,
              ids,
            );
            snapshot(next.doc);
            if (edit) {
              update(next);
              setHit(null);
            } else {
              setTabs([...tabs, next]);
              switchTo(tabs.length);
            }
            fitNext.current = "Isometric";
            setAssistant(false);
            message(
              "Applied design · " + model.name + " · save to keep changes.",
            );
          }}
        />
      )}
      {study && (
        <StudyEditor
          guided={guidedArm}
          project={doc}
          items={visibleItems}
          selected={selected?.id}
          close={() => {
            setStudy(false);
            setGuidedArm(undefined);
          }}
          apply={(studies) => {
            const next = commit(
              current,
              changed(doc, { document: changed(doc.document, { studies }) }),
            );
            snapshot(next.doc);
            update(next);
            setStudy(false);
            setGuidedArm(undefined);
            message("Applied studies. Save the project to keep them.");
          }}
        />
      )}
      {drawing && (
        <DrawingEditor
          project={doc}
          items={visibleItems}
          meshes={meshes}
          close={() => setDrawing(false)}
          apply={(sheets) => {
            const next = commit(
              current,
              changed(doc, { document: changed(doc.document, { sheets }) }),
            );
            snapshot(next.doc);
            update(next);
            setDrawing(false);
            message(
              "Applied " +
                sheets.length +
                " drawing sheets. Save the project to keep them.",
            );
          }}
        />
      )}
      {manager && (
        <ParameterManager
          doc={doc}
          selected={selected?.id}
          apply={recompute}
          close={() => showManager(false)}
        />
      )}
      {draft && (
        <SketchEditor
          initial={draft}
          items={visibleItems.filter(
            (it) =>
              !items.includes(draft) ||
              items.findIndex((v) => v.id === it.id) < items.indexOf(draft),
          )}
          apply={applySketch}
          tutorial={lesson === draft.id}
          endTutorial={() => setLesson(undefined)}
          close={() => {
            extrudeNext.current = undefined;
            setLesson(undefined);
            setDraft(undefined);
          }}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
