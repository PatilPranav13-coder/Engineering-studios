import { useLayoutEffect, useRef, useState } from "react";
import { Activity, ArrowRight, Boxes, X } from "lucide-react";
import { armStudies, type ArmInputs } from "./arm.ts";
import {
  faceList,
  materials,
  presets,
  type Study,
  type Vector,
} from "./study.ts";
import type { SpeedBand } from "./rotor.ts";
import "./arm.css";

type Stock = Pick<ArmInputs, "young" | "poisson" | "density"> & {
  name: string;
};
const key = "studio.arm.materials";
function valid(row: Stock) {
  return (
    row &&
    typeof row.name === "string" &&
    row.name.trim() &&
    row.name.length <= 45 &&
    Number.isFinite(row.young) &&
    row.young >= 0.001 &&
    row.young <= 1e9 &&
    Number.isFinite(row.poisson) &&
    row.poisson >= -0.95 &&
    row.poisson <= 0.49 &&
    Number.isFinite(row.density) &&
    row.density >= 0.01 &&
    row.density <= 1e6
  );
}
function library(): Stock[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(value)) return value.filter(valid).slice(0, 60);
  } catch {
    /* The built-in presets can be used without profile storage. */
  }
  return [];
}

export function ArmCheck({
  s,
  part,
  blades,
  band,
  density,
  full,
  close,
  preview,
  submit,
}: {
  s: Study;
  part: string;
  blades: number;
  band?: SpeedBand;
  density?: number;
  full: boolean;
  close: () => void;
  preview: () => void;
  submit: (inputs: ArmInputs) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [rows, setRows] = useState(library);
  const savedIndex = rows.findIndex(
    (row) =>
      row.young === s.young &&
      row.poisson === s.poisson &&
      row.density === density,
  );
  const [material, select] = useState(
    s.material === "Custom" && savedIndex >= 0
      ? String(savedIndex)
      : s.material,
  );
  const [props, setProps] = useState([
    String(s.young),
    String(s.poisson),
    String(density ?? materials[s.material]?.[1] ?? ""),
  ]);
  const [label, name] = useState("");
  const [message, say] = useState("");
  const ready = !!s.key && !!s.fixed.length && !!s.loaded.length;
  const [young, poisson, rho] = props.map(Number);
  function choose(value: string) {
    select(value);
    say("");
    name("");
    const row = rows[Number(value)];
    if (row) setProps([row.young, row.poisson, row.density].map(String));
    else if (value !== "Custom")
      setProps([...presets[value], materials[value][1]].map(String));
  }
  function save() {
    const row = { name: label.trim(), young, poisson, density: rho };
    if (!props.every((x) => x.trim()) || !valid(row))
      return say("Enter a name and valid material properties.");
    if (rows.length >= 60)
      return say("The local library holds 60 user materials.");
    if (
      [...Object.keys(presets), "Custom", ...rows.map((x) => x.name)].some(
        (x) => x.toLowerCase() === row.name.toLowerCase(),
      )
    )
      return say("This material name is already in use.");
    try {
      const next = [...rows, row];
      localStorage.setItem(key, JSON.stringify(next));
      setRows(next);
      select(String(rows.length));
      name("");
      say("Saved on this device.");
    } catch {
      say("Could not save to this profile. You can still run the check.");
    }
  }
  function removeMaterial() {
    const next = rows.filter((_, i) => String(i) !== material);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setRows(next);
      select("Custom");
      say("Removed from this device. The entered values are unchanged.");
    } catch {
      say("Could not update the local library.");
    }
  }
  return (
    <dialog
      className="arm-dialog"
      ref={ref}
      aria-labelledby="arm-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="arm-title">
        <Activity />
        <h2 id="arm-title">Drone arm check</h2>
        <button aria-label="Close arm check" onClick={close}>
          <X />
        </button>
      </div>
      <div className="arm-part">
        <strong>{part}</strong>
        <span>{s.size} mm · Quadratic mesh</span>
      </div>
      {!ready ? (
        <>
          <p>Assign the faces once. Both studies will use the same support.</p>
          <ol>
            <li>Generate a mesh to see the faces of this part.</li>
            <li>
              Choose <b>Fix</b> and select the faces clamped to the frame.
            </li>
            <li>
              Choose <b>Load</b> and select the motor mounting faces. If the
              suggested faces match your setup, you can select them as a group.
              Then choose <b>Review motor load</b>.
            </li>
          </ol>
          <div className="arm-buttons">
            <button onClick={close}>Back</button>
            <button className="fea-primary" onClick={preview}>
              <Boxes />
              Set up faces
            </button>
          </div>
        </>
      ) : (
        <form
          onInput={() => say("")}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const number = (field: string) => Number(data.get(field));
            const inputs: ArmInputs = {
              material: Object.hasOwn(presets, material) ? material : "Custom",
              young,
              poisson,
              density: rho,
              force: ["X", "Y", "Z"].map(number) as Vector,
              rotor: {
                blades: number("Blades"),
                low: number("Min rpm"),
                high: number("Max rpm"),
              },
            };
            try {
              armStudies(s, inputs);
              submit(inputs);
            } catch (err) {
              say(err instanceof Error ? err.message : "Review the inputs.");
            }
          }}
        >
          <div className="arm-fields">
            <section>
              <h3>Material library</h3>
              <select
                aria-label="Arm material"
                value={material}
                onChange={(e) => choose(e.target.value)}
              >
                {Object.keys(presets).map((k) => (
                  <option key={k}>{k}</option>
                ))}
                {rows.map((row, i) => (
                  <option key={row.name} value={i}>
                    {row.name}
                  </option>
                ))}
                <option>Custom</option>
              </select>
              {rows[Number(material)] && (
                <details>
                  <summary>Manage local material</summary>
                  <button type="button" onClick={removeMaterial}>
                    Remove from library
                  </button>
                </details>
              )}
              {[
                "Young's modulus (MPa)",
                "Poisson ratio",
                "Density (kg/m³)",
              ].map((k, i) => (
                <label key={k}>
                  {k}
                  <input
                    aria-label={k}
                    type="number"
                    min={[0.001, -0.95, 0.01][i]}
                    max={[1e9, 0.49, 1e6][i]}
                    step="any"
                    required
                    value={props[i]}
                    onChange={(e) => {
                      select("Custom");
                      say("");
                      setProps(
                        props.map((v, j) => (i === j ? e.target.value : v)),
                      );
                    }}
                  />
                </label>
              ))}
              {material === "Custom" && (
                <div className="arm-save">
                  <input
                    aria-label="Material name"
                    placeholder="Material name"
                    value={label}
                    maxLength={45}
                    onChange={(e) => name(e.target.value)}
                  />
                  <button type="button" className="on" onClick={save}>
                    Save locally
                  </button>
                </div>
              )}
              <p>
                Verify these isotropic properties for your stock. Layered prints
                and composites can behave differently along each axis.
              </p>
            </section>
            <section>
              <h3>Motor force · N</h3>
              <div className="arm-inputs">
                {["X", "Y", "Z"].map((axis, i) => (
                  <label key={axis}>
                    {axis}
                    <input
                      aria-label={"Motor force " + axis}
                      name={axis}
                      type="number"
                      required
                      step="any"
                      min={-1e9}
                      max={1e9}
                      defaultValue={s.force[i]}
                    />
                  </label>
                ))}
              </div>
              <p>
                Total force along local axes, shared across {faceList(s.loaded)}
                . Fixed on {faceList(s.fixed)}.
              </p>
              <h3>Speed sweep</h3>
              <div className="arm-inputs">
                {["Blades", "Min rpm", "Max rpm"].map((key, i) => (
                  <label key={key}>
                    {key}
                    <input
                      aria-label={key}
                      name={key}
                      type="number"
                      min={i === 0 ? 1 : 0}
                      max={i === 0 ? 100 : 1e6}
                      step={i === 0 ? 1 : "any"}
                      required
                      defaultValue={
                        [
                          band?.blades ?? blades,
                          band?.low ?? 0,
                          band?.high ?? 12000,
                        ][i]
                      }
                    />
                  </label>
                ))}
              </div>
              <p>
                Check the operating range. Vibration uses the arm alone, without
                motor mass or damping.
              </p>
            </section>
          </div>
          <p className="arm-note">
            Checks stress and three vibration modes on each of three meshes.
            Updates this static study and{" "}
            {band ? "its paired vibration study" : "adds a vibration study"}{" "}
            after all solves finish.
          </p>
          {full && (
            <p role="alert">
              The project has 24 studies. Remove one to add a vibration study.
            </p>
          )}
          {message && <p role="status">{message}</p>}
          <div className="arm-buttons">
            <button type="button" onClick={close}>
              Back
            </button>
            <button disabled={full} className="fea-primary">
              Run arm check <ArrowRight />
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
