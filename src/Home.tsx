import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Box,
  ChevronRight,
  FilePlus2,
  FolderOpen,
  History,
  Import,
  Mouse,
  Sparkles,
  X,
} from "lucide-react";
import drawing from "../examples/Kestrel X4 assembly.svg?raw";
import { version } from "../package.json";
import "./home.css";
import { analysisMessage } from "./analysis/messages.ts";

// Reuse the visible isometric edges of the bundled manufacturing drawing.
const paths = drawing.split('<g id="Isometric"')[1]?.split("</g>")[0] ?? "";
const edges = Array.from(
  paths.matchAll(/<path d="([^"]+)"/g),
  (m) => m[1],
).join(" ");
const choices = [
  ["new", FilePlus2, "New design", "Sketch or start with a solid"],
  ["open", FolderOpen, "Open project", "Continue an .estudio project"],
  ["import", Import, "Import model", "Open STEP, STL or OBJ in a new project"],
  [
    "assistant",
    Sparkles,
    "Design with AI",
    "Describe a part or assembly · Optional",
  ],
] as const;
export type StartAction =
  | (typeof choices)[number][0]
  | "tutorial"
  | "arm"
  | "drone"
  | "return"
  | "recover"
  | "help";
export function Home({
  start,
  current,
  busy,
  recovery,
}: {
  start: (action: StartAction) => Promise<void>;
  current: string;
  busy: boolean;
  recovery: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [remember, setRemember] = useState(localStorage.studioStart !== "off");
  const [error, setError] = useState("");
  const notice = analysisMessage(error);
  const [pending, setPending] = useState<StartAction>();
  const blocked = busy || !!pending;
  const choose = async (action: StartAction) => {
    if (blocked) return;
    setError("");
    setPending(action);
    try {
      localStorage.studioStart = remember ? "on" : "off";
      await start(action);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to open this project. Check the file and try again.",
      );
    } finally {
      setPending(undefined);
    }
  };
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    node.querySelector<HTMLButtonElement>(".start-option")?.focus();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="start-screen"
      ref={ref}
      aria-labelledby="start-title"
      onCancel={(e) => {
        e.preventDefault();
        void choose("return");
      }}
      onKeyDown={(e) => {
        if (
          (e.ctrlKey || e.metaKey) &&
          ["o", "n", "i"].includes(e.key.toLowerCase())
        ) {
          e.preventDefault();
          void choose(
            e.key.toLowerCase() === "n"
              ? "new"
              : e.key.toLowerCase() === "o"
                ? "open"
                : "import",
          );
        }
      }}
    >
      <div className="start-head">
        <Box />
        <strong>Engineering Studio</strong>
        <span>v{version}</span>
        <div className="grow" />
        <button
          disabled={blocked}
          aria-label="Continue to workspace"
          title="Continue to workspace (Esc)"
          onClick={() => choose("return")}
        >
          <X />
        </button>
      </div>
      {recovery > 0 && (
        <button
          className="start-recover"
          disabled={blocked}
          onClick={() => choose("recover")}
        >
          <History />
          Recover unsaved projects ({recovery})<ChevronRight />
        </button>
      )}
      <div className="start-layout">
        <section className="start-actions">
          <h1 id="start-title">Start a project</h1>
          {choices.map(([action, Icon, title, sub]) => (
            <button
              key={action}
              className="start-option"
              disabled={blocked}
              aria-label={title}
              onClick={() => choose(action)}
            >
              <span className="start-icon">
                <Icon />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{sub}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </section>
        <section className="start-example">
          <div className="start-blueprint">
            <svg
              viewBox="227 55 168 94"
              role="img"
              aria-label="Isometric drawing of the Kestrel X4 quadcopter"
            >
              <path
                d={edges}
                fill="none"
                stroke="#98ceff"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth=".42"
              />
            </svg>
          </div>
          <div className="start-copy">
            <small>GUIDED EXAMPLE</small>
            <h2>Test a drone arm</h2>
            <p>
              Start with a motor load and mounting faces already set. Check
              bending and vibration, then export the arm.
            </p>
            <div className="start-buttons">
              <button disabled={blocked} onClick={() => choose("arm")}>
                Try arm check <ArrowRight />
              </button>
              <button disabled={blocked} onClick={() => choose("drone")}>
                Explore assembly
              </button>
            </div>
          </div>
        </section>
      </div>
      {error && (
        <div role="alert" className="start-error">
          {notice.text}
          {notice.details && (
            <details>
              <summary>Technical details</summary>
              {notice.details}
            </details>
          )}
        </div>
      )}
      <div className="start-foot">
        <label>
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          Show on startup
        </label>
        <button
          className="plate-start"
          disabled={blocked}
          onClick={() => choose("tutorial")}
        >
          Plate tutorial · 2 min
        </button>
        <button disabled={blocked} onClick={() => choose("help")}>
          <Mouse />
          Workspace guide
        </button>
        <div className="grow" />
        {pending ? (
          <span role="status">Opening…</span>
        ) : (
          <button
            className="start-back"
            disabled={blocked}
            onClick={() => choose("return")}
          >
            Continue to {current}
            <ArrowRight />
          </button>
        )}
      </div>
    </dialog>
  );
}
