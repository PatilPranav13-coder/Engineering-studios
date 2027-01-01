import { gear } from "./gears.ts";
import {
  makeBox,
  makeCylinder,
  makePolygon,
  loft,
  type Shape3D,
} from "replicad";
import type { Dimensions, Kind, Vector } from "./dimensions.ts";
function mounting(s: Shape3D, x: number, d: Dimensions, depth: number) {
  for (let n = 0; n < 4; n++) {
    const a = (n * Math.PI) / 2,
      r = d.BoltCircle / 2;
    s = s.cut(
      makeCylinder(d.Mount / 2, depth + 1, [
        x + r * Math.cos(a),
        r * Math.sin(a),
        -1,
      ]),
    );
  }
  return s;
}
// The root and tip use the same perimeter indexing to prevent loft twists.
export function bladeSections(d: Dimensions) {
  const radius = d.Diameter / 2;
  return [
    [4, 0, 0.38, 1.35],
    [0.23 * radius, 0.085, 0.94, 1.12],
    [0.46 * radius, 0.17, 1, 0.82],
    [0.71 * radius, 0.13, 0.81, 0.57],
    [0.88 * radius, 0.01, 0.6, 0.39],
    [0.965 * radius, -0.08, 0.36, 0.29],
    [0.993 * radius, -0.1, 0.13, 0.22],
  ].map(([x, sweep, factor, pitch]) => {
    const a = (d.Twist * pitch * Math.PI) / 180,
      c = d.Chord * factor;
    return Array.from({ length: 12 }, (_, i): Vector => {
      const t = (2 * Math.PI * i) / 12,
        u = (Math.cos(t) * c) / 2,
        v = Math.sin(t) * c * 0.084;
      const y =
        sweep * d.Chord * Math.sign(d.Twist) +
        u * Math.cos(a) -
        v * Math.sin(a);
      return [
        Math.min(x, Math.sqrt(radius * radius - y * y)),
        y,
        u * Math.sin(a) + v * Math.cos(a),
      ];
    });
  });
}
export function hardware(kind: Kind, d: Dimensions): Shape3D {
  const { Width: w, Depth: depth, Height: h, Thickness: t, Length: l } = d;
  if (kind === "Spur gear") return gear(d);
  if (kind === "Rounded box")
    return makeBox([-w / 2, -depth / 2, 0], [w / 2, depth / 2, h]).fillet(
      d.Radius,
    );
  if (kind === "Frame plate") {
    let s = makeBox([-w / 2, -depth / 2, 0], [w / 2, depth / 2, t]).fillet(
      Math.min(w, depth) * 0.19,
      (e) => e.inDirection("Z"),
    );
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        s = s.cut(
          makeCylinder(d.Mount / 2, t + 2, [
            (x * d.Spacing) / 2,
            (y * d.Spacing) / 2,
            -1,
          ]),
        );
    return s;
  }
  if (kind === "Motor arm") {
    let s = makeBox([0, -w / 2, 0], [l, w / 2, t]).fillet(
      Math.min(w * 0.32, 5),
      (e) => e.inDirection("Z"),
    );
    s = s.fuse(makeCylinder(d.Pad / 2, t, [l, 0, 0]));
    s = s
      .cut(makeCylinder(1.6, t + 2, [10, 0, -1]))
      .cut(makeCylinder(3.25, t + 2, [l, 0, -1]));
    return mounting(s, l, d, t + 1);
  }
  if (kind === "Motor") {
    const r = d.Diameter / 2;
    let bell = makeCylinder(r, h).chamfer(1.2, (e) => e.inPlane("XY", h));
    const groove = makeCylinder(r + 1, 1.4, [0, 0, h * 0.33]).cut(
      makeCylinder(r - 1.4, 3, [0, 0, h * 0.33 - 0.5]),
    );
    bell = bell.cut(groove);
    const collar = makeCylinder(d.Shaft * 0.95, 1, [0, 0, h]);
    const stud = makeCylinder(d.Shaft / 2, 6, [0, 0, h + 1]);
    return mounting(bell.fuse(collar).fuse(stud), 0, d, 4.5);
  }
  if (kind === "Propeller") {
    const sections = bladeSections(d);
    const blade = loft(
      sections.map((pts) => makePolygon(pts).outerWire()),
      { ruled: true },
    );
    let s: Shape3D = makeCylinder(7, 6, [0, 0, -3]);
    for (let i = 0; i < d.Blades; i++) {
      const next = s.fuse(
        blade.clone().rotate((i * 360) / d.Blades, [0, 0, 0], "Z"),
      );
      s.delete();
      s = next;
    }
    blade.delete();
    const bored = s.cut(makeCylinder(d.Bore / 2, 10, [0, 0, -5]));
    const solids = bored.solids;
    solids.forEach((part) => part.delete());
    if (solids.length !== 1) throw Error("Blades must join the rotor hub.");
    return bored;
  }
  throw Error("Unknown mechanical component.");
}
