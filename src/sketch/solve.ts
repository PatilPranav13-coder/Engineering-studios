import {
  Algorithm,
  DebugMode,
  SolveStatus,
  type GcsWrapper,
  type Constraint,
  type SketchPrimitive,
} from "@salusoft89/planegcs";
import {
  checkRules,
  circle,
  freeCount,
  key,
  lookup,
  ref,
  round,
  segments,
  vertices,
  verifyRules,
  type Rule,
  type Geometry,
  type Diagnosis,
  type Reference,
} from "./constraints.ts";
import { dist, validate, rad, type Entity, type P } from "./geometry.ts";

export type Solved = Geometry & Diagnosis;
type Equation = Constraint extends infer T
  ? T extends Constraint
    ? Omit<T, "id">
    : never
  : never;
function mapRule(r: Rule, es: Map<string, Entity>): Equation[] {
  const [a, b, c] = r.refs,
    [x, y, z] = r.refs.map(key);
  const pair = { p1_id: x, p2_id: y },
    lines = { l1_id: x, l2_id: y },
    circles = { c1_id: x, c2_id: y };
  const center = (a: Reference) => {
    const e = es.get(a.entity)!;
    return key(ref(e, "point", e.kind === "Arc" ? 3 : 0));
  };
  switch (r.kind) {
    case "Fixed":
      return [
        { type: "coordinate_x", p_id: x, x: r.anchor![0] },
        { type: "coordinate_y", p_id: x, y: r.anchor![1] },
      ];
    case "Coincident":
      return [{ type: "p2p_coincident", ...pair }];
    case "Horizontal":
      return [{ type: "horizontal_l", l_id: x }];
    case "Vertical":
      return [{ type: "vertical_l", l_id: x }];
    case "Parallel":
      return [{ type: "parallel", ...lines }];
    case "Perpendicular":
      return [{ type: "perpendicular_ll", ...lines }];
    case "Angle":
      return [{ type: "l2l_angle_ll", ...lines, angle: r.value! * rad }];
    case "Distance":
      return [{ type: "p2p_distance", ...pair, distance: r.value! }];
    case "X distance":
    case "Y distance": {
      const prop = r.kind === "X distance" ? "x" : "y";
      return [
        {
          type: "difference",
          param1: { o_id: x, prop },
          param2: { o_id: y, prop },
          difference: r.value!,
        },
      ];
    }
    case "Radius":
      return [{ type: "circle_radius", c_id: x, radius: r.value! }];
    case "Diameter":
      return [{ type: "circle_diameter", c_id: x, diameter: r.value! }];
    case "Concentric":
      return [{ type: "p2p_coincident", p1_id: center(a), p2_id: center(b) }];
    case "Equal":
      return [
        a.role === "line"
          ? { type: "equal_length", ...lines }
          : { type: "equal_radius_cc", ...circles },
      ];
    case "Tangent":
      return [
        a.role === "line"
          ? { type: "tangent_lc", l_id: x, c_id: y }
          : { type: "tangent_cc", ...circles },
      ];
    case "Symmetry":
      return [{ type: "p2p_symmetric_ppl", ...pair, l_id: z }];
    case "Midpoint": {
      const e = es.get(b.entity)!,
        [i, j] = segments(e)[b.index];
      return [
        {
          type: "p2p_symmetric_ppp",
          p1_id: key(ref(e, "point", i)),
          p2_id: key(ref(e, "point", j)),
          p_id: x,
        },
      ];
    }
  }
}
function compile(g: Geometry) {
  const es = lookup(g.entities),
    active = new Set(g.rules.flatMap((r) => r.refs.map((a) => a.entity)));
  const primitives: SketchPrimitive[] = [],
    owners = new Map<string, Rule>();
  let free = 0;
  for (const e of g.entities) {
    if (!active.has(e.id)) {
      free += freeCount(e);
      continue;
    }
    const id = (i: number) => key(ref(e, "point", i));
    vertices(e).forEach(([x, y], i) =>
      primitives.push({ type: "point", id: id(i), x, y, fixed: false }),
    );
    segments(e).forEach(([a, b], i) =>
      primitives.push({
        type: "line",
        id: key(ref(e, "line", i)),
        p1_id: id(a),
        p2_id: id(b),
      }),
    );
    if (e.kind === "Rectangle" || e.kind === "Ellipse") {
      const sides =
        e.kind === "Rectangle"
          ? segments(e)
          : [
              [0, 1],
              [0, 2],
            ];
      sides.forEach(([a, b], i) =>
        primitives.push({
          type: "p2p_angle",
          id: e.id + "-axis" + i,
          p1_id: id(a),
          p2_id: id(b),
          angle: (e.angle ?? 0) * rad + (i * Math.PI) / 2,
        }),
      );
    }
    const role = round(e);
    if (role) {
      const rr = ref(e, role),
        name = key(rr);
      primitives.push({
        type: "circle",
        id: name,
        c_id: id(e.kind === "Arc" ? 3 : 0),
        radius: circle(es, rr).r,
      });
      if (e.kind === "Arc")
        for (let i = 0; i < 3; i++)
          primitives.push({
            type: "point_on_circle",
            id: e.id + "-arc" + i,
            c_id: name,
            p_id: id(i),
          });
    }
  }
  if (primitives.length > 1200)
    throw Error(
      "Solver limit reached. Split the constrained geometry into smaller sketches.",
    );
  for (const rule of g.rules) {
    mapRule(rule, es).forEach((eq, i) => {
      const id = rule.id + "-" + i;
      owners.set(id, rule);
      primitives.push({ ...eq, id });
    });
  }
  return { primitives, owners, active, free };
}
function pull(gcs: GcsWrapper, e: Entity) {
  const read = (i: number): P => {
    const { x, y } = gcs.sketch_index.get_sketch_point(key(ref(e, "point", i)));
    return [x, y];
  };
  const v = { ...e, points: e.points.map((_, i) => read(i)) };
  if (e.kind === "Rectangle" || e.kind === "Ellipse") {
    v.width = dist(read(0), read(1));
    v.height = dist(read(0), read(e.kind === "Ellipse" ? 2 : 3));
  }
  const role = round(e);
  if (role && e.kind !== "Arc")
    v.radius = gcs.sketch_index.get_sketch_circle(key(ref(e, role))).radius;
  validate(v);
  if (vertices(v).some((p, i) => !(dist(p, read(i)) <= 1e-6)))
    throw Error("The solution would reverse or distort a sketch element.");
  return v;
}
export function solve(gcs: GcsWrapper, g: Geometry): Solved {
  checkRules(g);
  g.entities.forEach(validate);
  const { primitives, owners, active, free } = compile(g);
  if (!primitives.length) return { ...g, dof: free, redundant: [] };
  const constraints = (names: string[]) => [
    ...new Set(
      names.map((name) => owners.get(name)).filter((r): r is Rule => !!r),
    ),
  ];
  let error = "Solver failed to converge.";
  for (const algorithm of [Algorithm.DogLeg, Algorithm.LevenbergMarquardt]) {
    gcs.clear_data();
    gcs.debug_mode = DebugMode.NoDebug;
    gcs.set_max_iterations(150);
    gcs.set_convergence_threshold(1e-10);
    gcs.push_primitives_and_params(structuredClone(primitives));
    const status = gcs.solve(algorithm);
    const conflicts = constraints(gcs.get_gcs_conflicting_constraints());
    if (conflicts.length) {
      error =
        "Conflicting constraints · " +
        conflicts
          .map((r) => "#" + (g.rules.indexOf(r) + 1) + " " + r.kind)
          .join(", ");
      continue;
    }
    if (status !== SolveStatus.Success && status !== SolveStatus.Converged)
      continue;
    const redundant = constraints([
      ...gcs.get_gcs_redundant_constraints(),
      ...gcs.get_gcs_partially_redundant_constraints(),
    ]).map((r) => r.id);
    try {
      gcs.apply_solution();
      const entities = g.entities.map((e) =>
        active.has(e.id) ? pull(gcs, e) : e,
      );
      const result = {
        entities,
        rules: g.rules,
        dof: free + gcs.gcs.dof(),
        redundant,
      };
      if (gcs.gcs.dof() < 0)
        throw Error(
          "Over-constrained geometry. Remove a dependent constraint.",
        );
      verifyRules(result);
      return result;
    } catch (e) {
      error =
        "Solver rejected this edit. " +
        (e instanceof Error ? e.message : "Invalid geometry.");
    }
  }
  throw Error(error);
}
