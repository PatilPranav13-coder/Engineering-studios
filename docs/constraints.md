# Driving a sketch with constraints

![Constrained plate with width, height and four linked bores](constraints.png)

## Resize a plate

1. Create a new project, press **S** and choose **Constrained plate**. You can also open the [saved example](../examples/Constrained%20mounting%20plate.estudio) and double-click its sketch.
2. Click the width label on the canvas. Type `12 cm` and press Enter. Press **F** to fit. The two holes on the right follow the right edge. The lower left corner stays fixed.
3. Enter `70` for height and `10` for diameter. All four holes now have 5 mm radii and their centres remain 10 mm from the nearest horizontal and vertical sides.
4. Click the status button in the top bar to return to the geometry inspector. Choose **Check profile**. This 120 × 70 mm example with 6 mm corner fillets should yield five closed wires and 8,054.938070 mm² of net area.
5. Finish and save. The project stores constraints and dimensions. The sketch STEP export contains the resulting wire geometry only.

## Create your own relationships

Draw a line or circle, then click the link icon with the degrees of freedom in the top bar. Choose **New constraint** if the form is collapsed. Choose a relation and its references. Each reference identifies an entity and a specific point, edge or circular feature. The selected entity is used as a starting choice. Review the names before clicking **Add constraint**. Hover over a saved row to locate its geometry. Use the trash icon to remove that relation.

To anchor a rectangle, add **Fixed** to its origin. Add **Distance** from origin to base end and a second **Distance** from origin to top left. Their values appear as width and height. The four free variables reduce to zero. Rectangle orientation is an explicit angle property.

| Relation | Reference choices and effect |
| --- | --- |
| Fixed | Holds a point's two coordinates. Fixing a centre still allows a free radius. |
| Coincident | Keeps two points together. |
| Horizontal, Vertical | Align a segment to a sketch axis. |
| Parallel, Perpendicular | Set the direction relationship between two segments. |
| Tangent | Makes a line and circle or two circles tangent. Arcs use their supporting circle and lines extend indefinitely for this test. Check whether the contact lies on your actual segments. |
| Equal | Matches segment lengths or the radii of circles and arcs. |
| Concentric | Gives circles or arcs a common centre. |
| Symmetry | Reflects two points across a line. |
| Distance | Specifies positive point-to-point length. |
| X distance, Y distance | Set the signed second coordinate minus first coordinate along one axis. |
| Angle | Drives the directed angle in degrees from the first segment to the second. |
| Radius, Diameter | Drive an arc, circle, slot end or polygon circumcircle. |
| Midpoint | Places a point at the middle of a segment. |

## Reading the result

- **Under-constrained** means some variables can still change. DOF counts independent local degrees of freedom. A line starts with four, a circle with three.
- **Fully constrained** means zero remaining degrees of freedom in the solver variables. It does not guarantee a unique global solution or a valid engineering design.
- **Over-constrained** marks redundant relationships. Review the marked rows. Removing the duplicate often restores the desired status.
- **Conflicting constraints** means the proposed restrictions cannot be reconciled. The last accepted sketch remains in place. A solver error or timeout also leaves it intact. Try smaller changes or a starting shape closer to the intended result.
- **Undo** and **Redo** include relation edits. Remove references before deleting or cutting a constrained entity. Snaps aid positioning without automatically creating permanent constraints.

## Scope and tolerances

The solver operates on points, straight segments, virtual rectangle corners, ellipse axis tips, circles and arc supports. You can constrain spline fit points and polyline vertices. Trimmed rectangle corners use their original sharp intersections for dimensions. Slot axes and their end radius are separate controls. Explicit orientation of rectangles, ellipses and polygons, corner treatment, polygon side count, font and annotation size stay outside the variable count. Label anchors and construction geometry are counted. Input dimensions and solver coordinates use mm internally.

The editor checks each returned relationship against the result before accepting it. The residual threshold is 0.000001 in millimetres, radians or normalized direction components according to the check. Degenerate entities and invalid solver results are rejected. Sketches allow up to 256 constraints and 1,200 generated solver primitives before user constraints. Direct edits may require temporary extra constraints. Solves run locally in a dedicated worker with a 12 second timeout. Large or singular systems can fail. A separate profile check uses Open CASCADE to examine the wire geometry.
