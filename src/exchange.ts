import {
  getOC,
  castAndDelete,
  importSTEP,
  isShape3D,
  Shell,
  Solid as KernelSolid,
  makeCompound,
  type Shape3D,
} from "replicad";
import { solid, type Solid, type Item } from "./model.ts";
import { buildPart } from "./modelling.ts";
import { check, type Vector } from "./kernel.ts";
import { bounds } from "./inspect.ts";
import { difference } from "./metrology.ts";
export type GeometryFile = { name: string; bytes: Uint8Array };
export type MeshFormat = "stl" | "obj";
const limit = 25000;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function point(numbers: string[]): Vector {
  const values = numbers.map(Number);
  if (
    numbers.length !== 3 ||
    values.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6)
  )
    throw Error("Invalid or out-of-range mesh vertex.");
  return values as Vector;
}
function triangulate(bytes: Uint8Array, format: MeshFormat) {
  const raw = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rows: Vector[] = [];
  if (
    format === "stl" &&
    bytes.length >= 84 &&
    raw.getUint32(80, true) * 50 + 84 === bytes.length
  ) {
    if (raw.getUint32(80, true) > limit)
      throw Error("Use at most 25,000 triangles per mesh.");
    for (let i = 84; i < bytes.length; i += 50)
      for (let j = i + 12; j < i + 48; j += 12)
        rows.push([
          raw.getFloat32(j, true),
          raw.getFloat32(j + 4, true),
          raw.getFloat32(j + 8, true),
        ]);
  } else {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (
      format === "stl" &&
      (!/^\s*solid\b/i.test(text) || !/(?:^|\n)\s*endsolid\b/i.test(text))
    )
      throw Error("Malformed or truncated STL.");
    const vertices: Vector[] = [];
    let facets = 0,
      ends = 0;
    for (const source of text.split(/\r?\n/)) {
      const line = source.replace(/#.*/, "").trim();
      if (!line) continue;
      const [tag, ...args] = line.split(/\s+/);
      if (format === "stl") {
        if (tag.toLowerCase() === "vertex") rows.push(point(args));
        if (tag.toLowerCase() === "facet") facets++;
        if (tag.toLowerCase() === "endfacet") {
          ends++;
          if (rows.length !== ends * 3)
            throw Error("Each STL facet needs three vertices.");
        }
      } else if (tag === "v") {
        vertices.push(point(args.slice(0, 3)));
        if (vertices.length > limit * 3) throw Error("Too many OBJ vertices.");
      } else if (tag === "f") {
        if (args.length < 3 || args.length > 1024)
          throw Error("Use triangulated OBJ faces or small convex polygons.");
        const polygon = args.map((t) => {
          const i = Number(t.split("/")[0]),
            v = vertices[i < 0 ? vertices.length + i : i - 1];
          if (!Number.isInteger(i) || !v)
            throw Error("Invalid OBJ vertex reference.");
          return v;
        });
        const [a, b, c] = polygon,
          normal = cross(difference(a, b), difference(a, c)),
          den = Math.hypot(...normal);
        for (let i = 0; i < polygon.length; i++) {
          const u = polygon[i],
            v = polygon[(i + 1) % polygon.length],
            w = polygon[(i + 2) % polygon.length];
          if (
            !den ||
            Math.abs(dot(difference(a, u), normal)) > 1e-6 * den ||
            dot(cross(difference(u, v), difference(u, w)), normal) < 0
          )
            throw Error(
              "Triangulate concave or non-planar OBJ faces before importing.",
            );
        }
        for (let i = 1; i + 1 < polygon.length; i++)
          rows.push(a, polygon[i], polygon[i + 1]);
      }
      if (rows.length > 3 * limit)
        throw Error("Use at most 25,000 triangles per mesh.");
    }
    if (format === "stl" && (facets !== ends || rows.length !== 3 * facets))
      throw Error("Incomplete STL facet list.");
  }
  if (rows.length < 12 || rows.length % 3)
    throw Error("A closed solid needs at least four triangular faces.");
  // Normalize both file encodings before sending triangles to OCCT.
  const buffer = new ArrayBuffer(84 + (50 * rows.length) / 3),
    out = new DataView(buffer);
  out.setUint32(80, rows.length / 3, true);
  for (let i = 0; i < rows.length; i += 3) {
    const [a, b, c] = rows
        .slice(i, i + 3)
        .map((p) => p.map(Math.fround) as Vector),
      n = cross(difference(a, b), difference(a, c)),
      norm = Math.hypot(...n);
    if (
      !Number.isFinite(norm) ||
      norm < 1e-12 ||
      [...a, ...b, ...c].some((x) => Math.abs(x) > 1e6)
    )
      throw Error("Invalid, oversized or degenerate mesh triangle.");
    [...n.map((x) => x / norm), ...a, ...b, ...c].forEach((v, j) =>
      out.setFloat32(84 + (i / 3) * 50 + j * 4, v, true),
    );
  }
  return new Uint8Array(buffer);
}
function meshSolids(bytes: Uint8Array, format: MeshFormat) {
  const buffer = triangulate(bytes, format);
  const oc = getOC(),
    file = "mesh-" + crypto.randomUUID() + ".stl";
  const reader = new oc.StlAPI_Reader(),
    dest = new oc.TopoDS_Shape();
  const sewing = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
  const results: KernelSolid[] = [];
  oc.FS.writeFile("/" + file, buffer);
  try {
    if (!reader.Read(dest, file)) throw Error("Cannot read mesh facets.");
    sewing.Add(dest);
    sewing.Perform();
    if (sewing.NbFreeEdges() || sewing.NbMultipleEdges())
      throw Error("Open or non-manifold mesh. Repair edges and try again.");
    const sewn = sewing.SewedShape(),
      exp = new oc.TopExp_Explorer(sewn, oc.TopAbs_ShapeEnum.TopAbs_SHELL);
    try {
      while (exp.More()) {
        if (results.length >= 128)
          throw Error("Import contains more than 128 shells.");
        const shell = castAndDelete(exp.Current()),
          fix = new oc.ShapeFix_Solid();
        try {
          if (!(shell instanceof Shell))
            throw Error("Unable to assemble a closed shell.");
          const s = castAndDelete(fix.SolidFromShell(shell.wrapped));
          const unify = new oc.ShapeUpgrade_UnifySameDomain(
            s.wrapped,
            true,
            true,
            false,
          );
          try {
            unify.Build();
            const result = castAndDelete(unify.Shape());
            if (!(result instanceof KernelSolid)) {
              result.delete();
              throw Error("Mesh did not produce a solid.");
            }
            results.push(result);
            check(result);
          } finally {
            unify.delete();
            s.delete();
          }
        } finally {
          fix.delete();
          shell.delete();
        }
        exp.Next();
      }
    } finally {
      exp.delete();
      sewn.delete();
    }
    // Independent nested shells are ambiguous in mesh exchange. Do not fill cavities.
    const boxes = results.map(bounds);
    for (let i = 0; i < results.length; i++)
      for (let j = 0; j < results.length; j++) {
        if (i === j) continue;
        const a = boxes[i],
          b = boxes[j];
        if (a.min.every((n, k) => n <= b.min[k] && a.max[k] >= b.max[k])) {
          const common = results[i].intersect(results[j]);
          try {
            if (
              common.faces.length &&
              Math.abs(check(common) - check(results[j])) <=
                Math.max(1e-7, check(results[j]) * 1e-7)
            )
              throw Error(
                "Nested mesh shells are ambiguous. Use a STEP solid with explicit cavities.",
              );
          } finally {
            common.delete();
          }
        }
      }
    return results;
  } catch (e) {
    results.forEach((r) => r.delete());
    throw e;
  } finally {
    oc.FS.unlink("/" + file);
    sewing.delete();
    dest.delete();
    reader.delete();
  }
}
export async function importGeometry({
  name,
  bytes,
}: GeometryFile): Promise<Solid[]> {
  if (!bytes.length || bytes.length > 16 * 1024 * 1024)
    throw Error("Import a nonempty geometry file up to 16 MiB.");
  const ext = name.toLowerCase().split(".").pop();
  const format =
    ext === "step" || ext === "stp"
      ? "STEP"
      : ext === "stl"
        ? "STL"
        : ext === "obj"
          ? "OBJ"
          : null;
  if (!format) throw Error("Choose a STEP, STP, STL or OBJ file.");
  let shapes: Shape3D[] = [];
  try {
    if (format === "STEP") {
      const header = new TextDecoder().decode(bytes.subarray(0, 2048));
      const tail = new TextDecoder().decode(
        bytes.subarray(Math.max(0, bytes.length - 2048)),
      );
      if (
        !/ISO-10303-21\s*;/i.test(header) ||
        !/END-ISO-10303-21\s*;/i.test(tail)
      )
        throw Error("Incomplete STEP file.");
      const model = await importSTEP(new Blob([bytes.slice()]));
      try {
        if (!isShape3D(model))
          throw Error("Choose a STEP model containing closed solid bodies.");
        shapes = model.solids;
        const surfaces = model.faces;
        const total = shapes.reduce((sum, s) => {
          const faces = s.faces;
          faces.forEach((f) => f.delete());
          return sum + faces.length;
        }, 0);
        surfaces.forEach((f) => f.delete());
        if (total !== surfaces.length)
          throw Error(
            "STEP includes loose surfaces. Export solid bodies only.",
          );
      } finally {
        model.delete();
      }
    } else shapes = meshSolids(bytes, format === "STL" ? "stl" : "obj");
    if (!shapes.length || shapes.length > 128)
      throw Error("Import 1–128 closed solids.");
    const label =
      name
        .replace(/\.[^.]+$/, "")
        .trim()
        .slice(0, 120) || format;
    const output = shapes.map((s, i) => {
      check(s);
      const box = bounds(s);
      if ([...box.min, ...box.max].some((n) => Math.abs(n) > 1e6))
        throw Error("Move the imported geometry closer to the origin.");
      const part = solid(
        "Imported",
        label + (shapes.length > 1 ? " " + (i + 1) : ""),
      );
      part.imported = { format, brep: s.serialize() };
      return part;
    });
    if (JSON.stringify(output).length > 16 * 1024 * 1024)
      throw Error(
        "Imported solid data exceeds the project size limit. Simplify the model.",
      );
    return output;
  } catch (e) {
    throw Error(
      e instanceof Error
        ? e.message
        : "The CAD kernel could not import this geometry. Check the file and solid topology.",
    );
  } finally {
    shapes.forEach((s) => s.delete());
  }
}
export async function exportMesh(
  parts: Solid[],
  items: Item[],
  format: MeshFormat,
) {
  if (!parts.length) throw Error("Show at least one solid to export.");
  const opts = { tolerance: 0.045, angularTolerance: 0.18 };
  const solids: Shape3D[] = [];
  try {
    for (const p of parts) solids.push(buildPart(p, items, true));
    if (format === "stl") {
      const compound = makeCompound(solids);
      solids.length = 0;
      try {
        return new Uint8Array(
          await compound.blobSTL({ ...opts, binary: true }).arrayBuffer(),
        );
      } finally {
        compound.delete();
      }
    }
    const lines = ["# Engineering Studio · millimetres · Z up"];
    let n = 0;
    for (const [i, s] of solids.entries()) {
      const { vertices, triangles } = s.mesh(opts);
      lines.push("o " + parts[i].name.replace(/[^a-zA-Z0-9_.-]/g, "_"));
      const index = new Map<string, number>(),
        ids: number[] = [];
      for (let k = 0; k < vertices.length; k += 3) {
        const position = vertices
          .slice(k, k + 3)
          .map((x) => Number(x.toFixed(7)))
          .join(" ");
        if (!index.has(position)) {
          index.set(position, ++n);
          lines.push("v " + position);
        }
        ids.push(index.get(position)!);
      }
      for (let j = 0; j < triangles.length; j += 3)
        lines.push(
          "f " +
            triangles
              .slice(j, j + 3)
              .map((t) => ids[t])
              .join(" "),
        );
    }
    return new TextEncoder().encode(lines.join("\n") + "\n");
  } finally {
    solids.forEach((s) => s.delete());
  }
}
