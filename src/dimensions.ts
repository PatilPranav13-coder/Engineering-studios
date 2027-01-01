export const sizes = {
  "Spur gear": {
    Teeth: 20,
    Module: 2,
    Bore: 10,
    Thickness: 10,
    Backlash: 0.12,
  },
  "Rounded box": { Width: 40, Depth: 70, Height: 20, Radius: 3 },
  "Frame plate": {
    Width: 62,
    Depth: 74,
    Thickness: 3,
    Spacing: 40,
    Mount: 3.2,
  },
  "Motor arm": {
    Length: 107,
    Width: 14,
    Thickness: 5,
    Pad: 30,
    BoltCircle: 16,
    Mount: 3.2,
  },
  Motor: { Diameter: 26, Height: 18, Shaft: 5, BoltCircle: 16, Mount: 3.2 },
  Propeller: { Diameter: 140, Chord: 15, Twist: 22, Blades: 2, Bore: 5 },
  Box: { Width: 30, Depth: 25, Height: 20 },
  Cylinder: { Radius: 12, Height: 28 },
  Sphere: { Radius: 15 },
  Cone: { Radius: 15, Height: 28 },
  Torus: { Major: 18, Minor: 5 },
  Prism: { Sides: 6, Radius: 15, Height: 20 },
  Flange: { Width: 110, Thickness: 14, Bore: 56, Mount: 11 },
  Housing: { Diameter: 86, Height: 28, Bore: 56 },
  Ring: { Diameter: 56, Bore: 43, Height: 28 },
  Sleeve: { Diameter: 43, Bore: 30, Height: 35 },
};
export type Kind = keyof typeof sizes;
export type Dimensions = Record<string, number>;
export type Vector = [number, number, number];
export function validateSize(kind: Kind, p: Dimensions) {
  if (
    typeof kind !== "string" ||
    !Object.hasOwn(sizes, kind) ||
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).length !== Object.keys(sizes[kind]).length ||
    Object.keys(sizes[kind]).some(
      (k) =>
        !Number.isFinite(p[k]) ||
        (k === "Twist" ? Math.abs(p[k]) < 0.01 : p[k] < 0.01) ||
        Math.abs(p[k]) > 10000,
    )
  )
    throw Error("Dimensions must be between 0.01 and 10,000 mm.");
  if (
    kind === "Spur gear" &&
    (!Number.isInteger(p.Teeth) ||
      p.Teeth < 18 ||
      p.Teeth > 80 ||
      p.Module < 0.3 ||
      p.Module > 20 ||
      p.Backlash > 0.3 * p.Module ||
      p.Bore >= (p.Teeth - 4) * p.Module)
  )
    throw Error(
      "Use 18–80 teeth, 0.3–20 mm module, backlash up to 0.3 module and a smaller bore.",
    );
  if (
    kind === "Rounded box" &&
    p.Radius * 2 >= Math.min(p.Width, p.Depth, p.Height)
  )
    throw Error("Use a corner radius below half the smallest dimension.");
  if (
    kind === "Frame plate" &&
    (p.Spacing < 10 ||
      p.Mount >= p.Spacing / 2 ||
      p.Spacing + p.Mount + 8 >= Math.min(p.Width, p.Depth))
  )
    throw Error("Leave at least 4 mm outside the bolt holes.");
  if (
    kind === "Motor arm" &&
    (p.Width <= 6 ||
      p.Pad <= p.Width ||
      p.Length <= p.Pad + 20 ||
      p.BoltCircle + p.Mount + 2 >= p.Pad ||
      p.BoltCircle - p.Mount <= 7)
  )
    throw Error(
      "The arm needs room for its motor pad, shaft and mounting holes.",
    );
  if (
    kind === "Motor" &&
    (p.Diameter < 16 ||
      p.Height < 10 ||
      p.Shaft >= p.Diameter * 0.45 ||
      p.BoltCircle + p.Mount + 2 >= p.Diameter ||
      p.BoltCircle - p.Mount <= p.Shaft)
  )
    throw Error(
      "Allow space for a shaft, four mounting holes and a motor housing.",
    );
  if (
    kind === "Propeller" &&
    (!Number.isInteger(p.Blades) ||
      p.Blades < 2 ||
      p.Blades > 4 ||
      Math.abs(p.Twist) > 42 ||
      p.Diameter < 70 ||
      p.Chord < 5 ||
      p.Chord > Math.min(18, p.Diameter / 5) ||
      p.Bore >= 7)
  )
    throw Error(
      "Use 2–4 blades, up to 42° twist, a diameter of at least 70 mm, a 5–18 mm chord under one fifth of diameter and a bore below 7 mm.",
    );
  if (
    kind === "Prism" &&
    (!Number.isInteger(p.Sides) || p.Sides < 3 || p.Sides > 128)
  )
    throw Error("Choose 3 to 128 prism sides.");
  if (kind === "Torus" && p.Minor >= p.Major)
    throw Error("The tube radius must be smaller than the major radius.");
  if (
    kind === "Flange" &&
    (p.Width < 90 || p.Mount > 13 || p.Thickness < 8 || p.Bore > p.Width * 0.65)
  )
    throw Error(
      "Flange needs width ≥ 90, thickness ≥ 8, mount ≤ 13, bore ≤ 65% of width.",
    );
  if (
    kind === "Housing" &&
    (p.Diameter - p.Bore < 26 || p.Height < 16 || p.Diameter < 60)
  )
    throw Error("Housing needs a 13 mm wall, diameter ≥ 60 and height ≥ 16.");
  if (
    (kind === "Ring" || kind === "Sleeve") &&
    (p.Diameter - p.Bore < 4 || p.Height < 4)
  )
    throw Error("Allow 2 mm walls and 4 mm height for chamfers.");
}
