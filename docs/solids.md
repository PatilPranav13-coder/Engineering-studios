# Solid modelling in Engineering Studio 0.5

![A machined plate in the inspection view](machined.png)

## Build a plate

1. Start a new project, press **S**, choose **Constrained plate**, then **Finish sketch**. Select the sketch and press **X**.
2. Set **Feature Depth** to 8 mm. A valid preview reports volume and area. Choose **Apply extrude**. The input sketch is hidden and remains editable.
3. Double-click the sketch in the browser. Change the width to 120 mm, the height to 70 mm and the hole diameter to 10 mm. Finish the sketch. Editing the width and height also moves the holes to preserve their corner offsets.
4. Choose **Top** and set the viewport pick mode to **Face**. Click the flat top surface. Choose **Drill hole**, set diameter to 30 mm and depth to 12 mm. Keep U and V at zero. Inspect the preview before applying.
5. Choose **Measure**. The result has 15 faces and a volume of 58,784.638 mm³. Save the editable project. For geometry exchange use **File → Export STEP · visible bodies**. Keep intermediate solids hidden when exporting just the finished part.

Open the [editable example](../examples/Machined%20flange%20plate.estudio) or inspect the [STEP file](../examples/Machined%20flange%20plate.step). The screenshot above uses the 60 mm high variant with 8 mm mounting holes.

## Working with features

The **Insert** menu includes Box, Cylinder, Sphere, Cone, Torus and Prism. Edit dimensions in the inspector. Torus Major is the distance to the tube centre and Minor is the tube radius. Prism radius is measured to a vertex. The regular prism accepts 3 to 128 sides.

Press **B** to open **Solid tools** and choose an operation in the right panel. You can also search for an operation with Ctrl+K or Command+K. Selected geometry supplies the initial inputs. Use the input selectors to override them. A picked face or edge supplies the initial number where applicable. The preview isolates the proposed result. Only a successful kernel result enables Apply. Press Esc to cancel.

Select a feature in the model browser to edit its dimensions. Select its source link to inspect the input. The app rebuilds downstream features before accepting a geometry edit. A failed edit retains the previous project. Review error details in the console. Remove dependent features before deleting a source. Undo and redo preserve the links.

## Operations

| Tool | Input and behaviour |
| --- | --- |
| Extrude | A closed sketch with one outer loop and optional holes, or a convertible closed planar equation. Positive depth follows the profile normal. Negative depth reverses it. |
| Pad and Pocket | A base solid and a profile. Pad adds material and Pocket removes it. A pocket on a top face usually needs a negative depth. |
| Revolve and Groove | Sweep around an axis in the local profile plane. Axis is the direction in degrees from local X. Offset is measured to the left of that direction. Angle controls the turn, up to 360°. Groove removes the result from a base. |
| Sweep | A single closed section and a continuous path. Position the section at the path start. The kernel corrects its orientation to the path. |
| Loft | A ruled transition between two single closed wires in separate locations. Sweep and loft do not accept multi-loop profiles. |
| Union, Subtract and Intersect | Fuse touching bodies, remove the tool volume or retain the shared volume. Use the Base and Tool selectors to control order. |
| Split | Cut by a plane normal to X, Y or Z at the specified world coordinate. Retain the pieces in one body group. |
| Combine | Group solids without merging shared volume. Use Union for overlapping material. |
| Fillet and Chamfer | Round one edge or bevel it with equal setbacks. The kernel may propagate along tangent edges. |
| Shell, Draft and Offset face | Open a face and hollow inward, taper a side about a neutral plane, or add or remove a prism from a planar face. Offset face is a local push or pull and does not extend arbitrary neighbouring surfaces. |
| Hole, Counterbore and Countersink | Cylindrical bore or recessed bore on a plane. Recess specifies opening diameter. Sink is counterbore depth. Angle is the full included countersink angle. |
| Boss, Rib and Gusset | Add a cylinder, rectangular reinforcement or triangular brace normal to a flat face. |
| Thread | Build a right-hand triangular helical ridge fused to a cylindrical core along Z. Length must span 2 to 50 pitches. The profile has no standard tolerance class, lead-in or manufacturing allowance. |
| Linear, Grid and Circular pattern | Repeat the source by a 3D translation vector, an XY array or rotation around a Z axis. Count includes the original. A full turn avoids repeating the first angle. Up to 64 occurrences per pattern. |
| Mirror | Reflect in a world plane normal to the chosen axis at the specified offset. Show the source as well to see both. |

Face features use the area centroid as their origin. U follows world X projected onto the face, switching to world Y when nearly parallel to X. V is the outward normal crossed with U. Positive drilling depth points inward. Input placements are applied before feature construction. A result's own rotation and translation are additional world-space transforms.

## Limits to check

- Face and edge numbers follow the kernel topology. A feature can target a different element after an upstream change that reorders faces. Inspect affected features after topology changes. Sketch planes taken from a body remain snapshots.
- A group or pattern contains separate solid occurrences. Its reported volume counts each instance, including overlaps. Avoid overlapping copies if using the sum as material volume.
- The kernel checks shape validity and positive volume. It does not certify tolerances, detect every self-intersection, validate part strength or run physical simulation. In particular, inspect sweeps, thin sections and threads independently.
- Version 0.6 adds [history and parameters](history.md). You can still group features under Bodies with the layers icon.
