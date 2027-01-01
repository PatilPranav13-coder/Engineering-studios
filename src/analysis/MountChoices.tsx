import { Check, Lock, ArrowDown } from "lucide-react";
import type { Mount } from "./mounts.ts";
import { faceList, fmt, type Study } from "./study.ts";

type Role = "fixed" | "loaded";
export function MountChoices({
  mount,
  study,
  light,
  choose,
}: {
  mount: Mount;
  study: Study;
  light: (faces: number | number[]) => void;
  choose: (faces: number[], role: Role) => void;
}) {
  function option(role: Role, faces: number[], name: string) {
    const fixed = role === "fixed";
    const current = study[role];
    const active =
      current.length === faces.length &&
      current.every((i) => faces.includes(i));
    const conflict = study[fixed ? "loaded" : "fixed"].some((i) =>
      faces.includes(i),
    );
    const Icon = active ? Check : fixed ? Lock : ArrowDown;
    // Keep manual choices intact, including partially selected patterns.
    if (current.length && !active)
      return (
        <p>
          {fixed ? "Fixed" : "Loaded"} manually · {faceList(current)}
        </p>
      );
    return (
      <>
        <button
          disabled={conflict}
          aria-pressed={active}
          aria-label={name}
          onFocus={() => light(faces)}
          onBlur={() => light(-1)}
          onMouseEnter={() => light(faces)}
          onMouseLeave={() => light(-1)}
          onClick={() => choose(active ? [] : faces, role)}
        >
          <Icon />
          <span>
            {active ? (fixed ? "Undo support" : "Undo hole load") : name}
            <small>{faceList(faces)}</small>
          </span>
        </button>
        {conflict && (
          <p>Remove the overlapping faces from the other selection first.</p>
        )}
      </>
    );
  }
  return (
    <div className="arm-choices">
      <h3>Suggested faces</h3>
      <p>
        Four Ø{fmt(mount.diameter)} mm holes on a {fmt(mount.span)} mm bolt
        circle. Confirm these match your setup.
      </p>
      {mount.end !== undefined ? (
        option("fixed", [mount.end], "Fix flat end")
      ) : (
        <p>Use Fix to select the clamped faces.</p>
      )}
      {option("loaded", mount.holes, "Load four holes")}
    </div>
  );
}
