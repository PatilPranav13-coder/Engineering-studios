import { useLayoutEffect, useRef } from "react";
import { Monitor, X } from "lucide-react";
import type { GraphicsProblem } from "./scene.ts";
import "./graphics.css";

const launch = new URLSearchParams(location.search);
export const forcedSoftware = launch.has("software");
export const recovering = launch.has("restarted");
export function prefersSoftware() {
  try {
    return localStorage.getItem("studioGraphics") === "software";
  } catch {
    return false;
  }
}
export type GraphicsState = {
  software: boolean;
  preferred: boolean;
  problem?: GraphicsProblem;
  unsaved?: boolean;
};
export const explanations: Record<GraphicsProblem, string> = {
  unavailable:
    "WebGL 2 could not start. The viewport is using software rendering.",
  lost: "The WebGL connection was lost. Software rendering took over. Your project is still open.",
  render:
    "WebGL could not draw the model. Software rendering took over. Your project is still open.",
  restarted:
    "The workspace restarted after an interruption. Check Recover projects for unsaved work. Software rendering is active for this session.",
};
export function Graphics({
  state,
  choose,
  close,
}: {
  state: GraphicsState;
  choose: (software: boolean) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { software, problem, preferred } = state;
  return (
    <dialog
      className="graphics-panel"
      ref={ref}
      aria-labelledby="graphics-title"
      onCancel={close}
    >
      <div className="graphics-title">
        <Monitor />
        <h2 id="graphics-title">Graphics settings</h2>
        <button aria-label="Close graphics settings" onClick={close}>
          <X />
        </button>
      </div>
      <div className="graphics-current" role="status">
        <strong>
          Current viewport · {software ? "Software (SVG)" : "WebGL 2"}
        </strong>
        {problem && <p>{explanations[problem]}</p>}
        {forcedSoftware && (
          <p>
            This launch uses the --software option. Launch normally to use
            WebGL.
          </p>
        )}
        {state.unsaved && (
          <p>
            Could not save the preference. This change applies to the current
            session.
          </p>
        )}
      </div>
      <fieldset disabled={forcedSoftware}>
        <legend>Viewport preference</legend>
        {([false, true] as const).map((cpu) => (
          <label key={String(cpu)}>
            <input
              type="radio"
              name="graphics"
              aria-label={cpu ? "Software" : "Automatic"}
              checked={cpu === preferred}
              onChange={() => choose(cpu)}
            />
            <span>
              <strong>{cpu ? "Software" : "Automatic"}</strong>
              <small>
                {cpu
                  ? "Use SVG if the model flickers or turns blank. Large assemblies may draw more slowly and some edges may look different."
                  : "Try WebGL 2 first. Switch to SVG if WebGL stops working."}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      <p>
        Applies immediately to the viewport and design previews. Geometry,
        exports and solver settings stay the same.
      </p>
      <div className="graphics-actions">
        {software && !preferred && !forcedSoftware && (
          <button onClick={() => choose(false)}>Retry WebGL</button>
        )}
        <button className="graphics-done" onClick={close}>
          Done
        </button>
      </div>
    </dialog>
  );
}
