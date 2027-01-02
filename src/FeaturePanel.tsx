import { useEffect, useState } from "react";
import { Check, X, Box, CircleCheck, CircleAlert } from "lucide-react";
import { solid, type Item, type Solid } from "./model.ts";
import {
  accepts,
  operations,
  roles,
  unitsFor,
  axisIndex,
  validateGraph,
  type Operation,
} from "./operations.ts";
import { getDisplay } from "./service.ts";
import type { Display } from "./kernel.ts";
import "./features.css";
export type FeatureRequest = {
  kind: Operation;
  number?: number;
  target?: string;
  tutorial?: boolean;
};
export type LiveBody = { part: Solid; mesh: Display };
const groups: Record<string, Operation[]> = {
  "Sketch features": [
    "Extrude",
    "Pad",
    "Pocket",
    "Revolve",
    "Groove",
    "Sweep",
    "Loft",
  ],
  "Solid operations": ["Union", "Subtract", "Intersect", "Split", "Combine"],
  "Edge & face tools": ["Fillet", "Chamfer", "Shell", "Offset face", "Draft"],
  "Mechanical features": [
    "Hole",
    "Counterbore",
    "Countersink",
    "Boss",
    "Thread",
    "Rib",
    "Gusset",
  ],
  "Patterns & symmetry": [
    "Instance",
    "Linear pattern",
    "Grid pattern",
    "Circular pattern",
    "Mirror",
  ],
};
const hints: Record<Operation, string> = {
  Instance:
    "Create a linked copy of the source shape. Change its position and rotation independently in Properties.",
  Extrude:
    "Extend a closed planar profile along its normal. Negative depth reverses direction.",
  Pad: "Join an extrusion to the base. The profile must touch or enter the solid.",
  Pocket:
    "Cut with a closed profile. Negative depth cuts inward from a top face.",
  Revolve:
    "Rotate about an axis in the profile plane. Axis is measured from local X. Offset shifts it to the left.",
  Groove:
    "Remove a revolved profile from the base. Axis is measured from local X.",
  Loft: "Join two single, closed sections with a ruled loft. Place them in distinct planes.",
  Sweep:
    "Sweep one closed section along a continuous path. Place the section at the start of the path.",
  Union: "Fuse two touching or overlapping bodies into a single result.",
  Subtract: "Cut the tool body out of the base.",
  Intersect: "Keep the common volume of the two bodies.",
  Split:
    "Separate the solid with a plane normal to the chosen world axis. Both pieces remain in one result.",
  Combine:
    "Group bodies without fusing. Volume includes each body, including any overlap.",
  Fillet:
    "Round the numbered edge. Select an edge in the viewport before opening this tool to use its number.",
  Chamfer: "Bevel the numbered edge with equal setbacks.",
  Shell: "Remove the numbered face and hollow the body inward.",
  "Offset face":
    "Add or remove a prism from a planar face. A positive offset extends it outward.",
  Draft:
    "Taper a side face. Axis sets the pull direction and offset locates the neutral plane.",
  Hole: "Drill inward from a flat face. U and V locate the centre relative to its area centroid.",
  Counterbore:
    "Drill a flat-bottom recess and bore. Recess is its diameter and Sink is its depth.",
  Countersink:
    "Drill a tapered opening. Use the full included angle and the opening diameter.",
  Boss: "Add a cylindrical boss normal to a flat face.",
  Rib: "Add a rectangular rib centred on a flat face. Rotation is measured from the U direction.",
  Gusset: "Add a triangular brace with its tall end at the selected offsets.",
  Thread:
    "Create a right-hand triangular helical stud on the Z axis. This is a geometric thread without a fit class.",
  "Linear pattern":
    "Copy by a world-space step vector. Count includes the original.",
  "Grid pattern": "Array the source along world X and Y. Use nonzero spacing.",
  "Circular pattern":
    "Array around a Z axis through the specified centre. Full turns avoid repeating the start.",
  Mirror:
    "Reflect the body in a plane normal to the selected axis at the specified offset.",
};
function candidate(
  k: Operation,
  items: Item[],
  ids: string[],
  request: FeatureRequest,
) {
  const part = solid(
    k,
    k +
      " " +
      (1 + items.filter((i) => i.type === "Body" && i.kind === k).length),
    0,
    "#89aeda",
  );
  if (request.tutorial && k === "Extrude") part.dims.Depth = 6;
  const picked = ids
    .map((id) => items.find((i) => i.id === id)!)
    .filter(Boolean);
  for (const role of roles(k)) {
    const input = [...picked, ...items.slice().reverse()].find(
      (i) => accepts(i, role) && !part.dependencies.includes(i.id),
    );
    part.dependencies.push(input?.id ?? "");
  }
  if (k === "Instance") {
    const src = items.find((i) => i.id === part.dependencies[0]);
    if (src) {
      part.position = [src.position[0] + 30, src.position[1], src.position[2]];
      part.rotation = [...src.rotation];
      part.color = src.color;
    }
  }
  if (request.target === part.dependencies[0] && request.number) {
    if (part.dims.Face !== undefined && "Face" in operations[request.kind])
      part.dims.Face = request.number;
    if (part.dims.Edge !== undefined && "Edge" in operations[request.kind])
      part.dims.Edge = request.number;
  }
  return part;
}
export function FeaturePanel({
  request,
  startProfile,
  items,
  ids,
  preview,
  apply,
  cancel,
}: {
  request: FeatureRequest;
  startProfile: () => void;
  items: Item[];
  ids: string[];
  preview: (p?: LiveBody) => void;
  apply: (p: Solid) => void;
  cancel: () => void;
}) {
  const [kind, choose] = useState(request.kind);
  const [part, set] = useState(() => candidate(kind, items, ids, request));
  const [state, report] = useState<{
    part: Solid;
    error?: string;
    mesh?: Display;
  }>();
  const [fields, write] = useState<Record<string, string>>({});
  const status = state?.part === part ? state : undefined;
  const inputs = roles(kind);
  const needsSketch = kind === "Extrude" && !part.dependencies[0];
  const labels = inputs.map((role) => items.filter((i) => accepts(i, role)));
  useEffect(() => {
    let live = true;
    preview(undefined);
    if (needsSketch) return;
    const timer = setTimeout(async () => {
      try {
        if (part.dependencies.includes(""))
          throw Error(
            "Choose " +
              inputs.map((r) => r.toLowerCase()).join(" and ") +
              ". Create any missing inputs first.",
          );
        validateGraph([...items, part]);
        const mesh = await getDisplay(part, items);
        if (live) {
          report({ part, mesh });
          preview({ part, mesh });
        }
      } catch (e) {
        if (live)
          report({
            part,
            error: e instanceof Error ? e.message : "Geometry failed.",
          });
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [part, items, preview]);
  function dimension(name: string, text: string) {
    write({ ...fields, [name]: text });
    set({
      ...part,
      dims: { ...part.dims, [name]: text.trim() ? Number(text) : NaN },
    });
  }
  function change(k: Operation) {
    choose(k);
    write({});
    set(candidate(k, items, ids, request));
  }
  const fmt = (v: number) =>
    v.toLocaleString("en-US", { maximumFractionDigits: 3 });
  return (
    <>
      <div className="paneltitle">
        <span>Solid tools</span>
        <button title="Close solid tools" onClick={cancel}>
          <X />
        </button>
      </div>
      <div className="inspector feature-panel">
        <h4>Operation</h4>
        <select
          aria-label="Solid operation"
          value={kind}
          onChange={(e) => change(e.target.value as Operation)}
        >
          {Object.entries(groups).map(([name, list]) => (
            <optgroup label={name} key={name}>
              {list.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </optgroup>
          ))}
        </select>
        {request.tutorial && kind === "Extrude" && (
          <div className="plate-step">
            <strong>3 / 4 · Make it solid</strong>
            <p>
              Depth sets the thickness. Keep 6 mm or try a different value.
              Check the preview, then choose Apply extrude.
            </p>
          </div>
        )}
        {needsSketch ? (
          <div className="plate-step">
            <strong>Draw a closed shape first</strong>
            <p>
              Try a rectangle or a circle. Finish your sketch to return here and
              give it thickness.
            </p>
            <button className="action primary" onClick={startProfile}>
              Start sketch
            </button>
          </div>
        ) : (
          <>
            <p>{hints[kind]}</p>
            {inputs.length > 0 && <h4>Inputs</h4>}
            {inputs.map((role, i) => (
              <label className="feature-input" key={role}>
                {role}
                <select
                  aria-label={role + " input"}
                  value={part.dependencies[i]}
                  onChange={(e) => {
                    const deps = [...part.dependencies];
                    deps[i] = e.target.value;
                    set({ ...part, dependencies: deps });
                  }}
                >
                  <option value="">Choose {role.toLowerCase()}…</option>
                  {labels[i].map((it) => (
                    <option value={it.id} key={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {!!Object.keys(part.dims).length && <h4>Parameters</h4>}
            {Object.entries(part.dims).map(([name, n]) => (
              <label className="field" key={name}>
                <span>{name}</span>
                {axisIndex(kind, name) ? (
                  <select
                    aria-label={"Feature " + name}
                    value={n}
                    onChange={(e) => dimension(name, e.target.value)}
                  >
                    {["X", "Y", "Z"].map((a, i) => (
                      <option value={i} key={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div>
                    <input
                      aria-label={"Feature " + name}
                      type="number"
                      step="any"
                      value={fields[name] ?? String(n)}
                      onChange={(e) => dimension(name, e.target.value)}
                    />
                    <small>{unitsFor(kind, name)}</small>
                  </div>
                )}
              </label>
            ))}
            {part.dims.Face !== undefined && (
              <p>
                Face numbers refer to the source topology. Check the preview
                after changing the source.
              </p>
            )}
            {part.dependencies.length > 0 && part.kind !== "Instance" && (
              <p>
                Applying hides the inputs and keeps them linked to the result.
              </p>
            )}
          </>
        )}
      </div>
      {!needsSketch && (
        <div
          role="status"
          className={"feature-report" + (status?.error ? " problem" : "")}
        >
          {status?.mesh ? (
            <>
              <strong>
                <CircleCheck />
                Valid solid preview
              </strong>
              <div className="stat">
                Volume<b>{fmt(status.mesh.volume)} mm³</b>
              </div>
              <div className="stat">
                Area<b>{fmt(status.mesh.area)} mm²</b>
              </div>
            </>
          ) : status?.error ? (
            <>
              <strong>
                <CircleAlert />
                Cannot build feature
              </strong>
              {status.error}
            </>
          ) : (
            <strong>
              <Box />
              Building preview…
            </strong>
          )}
        </div>
      )}

      <div className="feature-actions">
        <button onClick={cancel}>Cancel</button>
        <button
          className="action primary"
          disabled={!status?.mesh}
          onClick={() => apply(part)}
        >
          <Check />
          Apply {kind.toLowerCase()}
        </button>
      </div>
    </>
  );
}
