# Equation Designer

Open a project, press **E** and choose the equation type. The preview isolates the draft. The camera starts normal to a planar curve or in an isometric view for 3D. Scroll to zoom. Use the view controls to inspect the result.

| Mode | Input example | Domain |
| --- | --- | --- |
| Cartesian | `y = x^2` or `sin(x)` | X from −5 to 5 |
| Implicit | `x^2/25 + y^2/9 = 1` | X and Y from −6 to 6 |
| Parametric 2D | `10*cos(t)`, `10*sin(t)` | t from 0 to 2*pi |
| Parametric 3D | `10*cos(t)`, `10*sin(t)`, `t` | t from 0 to 6*pi |
| Polar | `3 + 2*cos(theta)` | θ from 0 to 2*pi |
| Surface | `sin(sqrt(x^2 + y^2))` | X and Y from −6 to 6 |
| Parametric surface | `(8+2*cos(v))*cos(u)`, `(8+2*cos(v))*sin(u)`, `2*sin(v)` | U and V from 0 to 2*pi |

Use one component per field. Coordinate labels such as `x(t) =` and `z(u,v) =` are optional. Bounds can use constant expressions. The expression language accepts numbers, pi, e, parentheses, arithmetic, powers, sin, cos, tan, asin, acos, atan, exp, log, abs and sqrt. Angles use radians. Units scale the resulting coordinates to mm. Changing the unit reinterprets the numbers.

## Precision and editing

- Curves use 8 to 4,096 samples. **Refine to** subdivides where a midpoint differs from the chord midpoint by more than the chosen tolerance in mm. Refinement is limited to 16,384 points and nine levels. Set a line width from 1 to 6 pixels.
- Implicit contours use 8 to 181 samples per axis. Marching squares uses shared bisection roots and a cell centre test. It can miss tangencies, small loops and branches finer than the grid.
- Surfaces use 8 to 101 samples per axis. The app skips invalid cells and detects some asymptotes. Increase resolution and check the shape before use. The surfaces are display meshes.
- No finite sampler proves continuity or catches every oscillation or singularity. Check more than one resolution. Coordinates beyond ±1,000,000 mm are omitted.
- Press **Add curve** or **Add surface** to store a definition and its generated coordinates. Double-click the tree row to edit. **History** recalls up to 12 previous definitions for that entity. Press **Update** to apply a recalled revision. Undo and redo also work within the session.

## CAD wires

Choose a saved curve and select **Build CAD wire**. This runs Open CASCADE on the definition. The command requires one continuous, nondegenerate path. Closed planar wires must also produce a valid face. Length and area come from the kernel.

- Complete origin-centred circles written in recognized forms use an analytic circle. Examples include `x^2+y^2=25`, polar `5`, or the default equal-radius cosine and sine pair over a full turn.
- Other explicit curves use cubic Bézier segments. Each interpolates four points. Fifteen uniform interior probes and two additional probes check deviation from the equation. The default tolerance is 0.01 mm. A **Refine to** value overrides it. Error is a sampled estimate, not a global bound. The fit stops at 256 edges or depth 12.
- Other implicit contours use straight OCCT edges between solved grid crossings. A coarser grid may be needed to stay within 512 edges.

The viewport continues to draw the equation samples. The inspector reports the CAD result. **Export wire STEP** exports that wire with the current rotation and position. The File menu's STEP command separately exports visible solids. A failed edit of a converted equation leaves the previous wire intact. Reopening a native project regenerates the wire and measurements.

## Example project

Open [Coil layout](../examples/Coil%20layout.estudio). Its centreline makes five turns with radius 14 mm and pitch 8 mm around a 12 mm radius reference cylinder. The independent 1.5 mm radius circle marks the starting wire section. The example contains a path and reference geometry. It does not calculate spring loads or create a swept solid.

The analytic path length is √((140π)² + 40²) ≈ 441.63814 mm. Reimporting the [fitted STEP path](../examples/Coil%20centreline.step) gives 441.64702 mm. The length difference is approximately 0.00888 mm. The sampled position error of the fit is approximately 0.00096 mm. Run `node desktop/examples.mjs` to regenerate and check the example.