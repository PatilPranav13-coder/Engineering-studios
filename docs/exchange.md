# Exchange geometry

Save the editable master as **.estudio**. Use **File → Import STEP, STL or OBJ** (Ctrl+I or Command+I) to add geometry to the current project. First create a blank tab if the new model should stand alone. Each imported solid is embedded in the project. It can be placed, measured and used as an input for further modelling after the source file is moved.

| Format | What survives | What changes |
| --- | --- | --- |
| .estudio | Dimensions, sketch constraints, equations, parameters, feature order, linked copies, density, groups and imported shapes | Camera, selection and undo history are local to the session. Version 10 includes joint frames, motion links, applied travel, editable sheets, structural study settings and saved numerical summaries. It reads earlier versions. Save a copy if you still use an older app. |
| PDF, SVG and DXF | Active [drawing sheet](drawing.md) in paper millimetres | Output only. The DXF contains layered polylines and text at the drawing scale. Keep the native project for editable dimensions. |
| STEP / STP | Solid boundary geometry and assembled placements | Imports become independent base solids. Source feature history, joint relationships, group names, appearances and parameter formulas are lost. Open wires and surface-only models cannot be imported as solids. |
| STL | Binary or ASCII triangles in millimetres, Z up | Export writes binary facets. Units are assumed on import. Curved surfaces become flat triangles. |
| OBJ | Vertex positions and faces in millimetres, Z up | Export writes indexed triangles. Materials, textures and scene hierarchy are discarded. Triangulate concave polygons before import. |

Use **File → Export STEP**, **Export STL** or **Export OBJ** to write the visible active bodies. Hide unwanted items first. Unapplied motion, exploded offsets and temporary section previews have no effect on the saved model. Sketch and equation wire STEP export are separate operations.

Imports accept files up to 16 MiB and projects hold up to 128 entities within a 16 MiB native file. The stored boundary data can exceed the input size. Mesh imports accept at most 25,000 triangles. Use closed, manifold shells with no self-intersections. Open or non-manifold edges and nested shells may be rejected. Sewing does not provide comprehensive mesh repair or self-intersection detection. Dense exported meshes can exceed the import limit. Prefer STEP for precise geometry.

Try the [Kestrel X4 STEP](../examples/Kestrel%20X4.step) and compare it with the [editable project](../examples/Kestrel%20X4.estudio). Only the editable file includes the driven wheelbase and recognises propellers for swept checks.
