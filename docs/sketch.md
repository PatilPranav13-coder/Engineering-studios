# Sketching in Engineering Studio

![Editable mounting plate](sketch.png)

## First plate

Choose **Plate tutorial · 2 min** on the start screen or in **Help**. It opens a new practice project. The time is an estimate.

1. **Rectangle** is ready. Click the two blue targets to draw an 80 × 40 mm outline. You can also use the coordinate button in the guide.
2. Choose **Circle**, click the hole centre, then click the rim. Repeat for the other hole. Each circle has a radius of 4 mm. These closed loops inside the outline create the holes.
3. Choose **Finish sketch**. The preview sets **Depth** to 6 mm. Choose **Apply extrude**.
4. Choose **Export STEP** and save the file. To keep an editable project too, press Ctrl+S on Windows or Cmd+S on Mac.

![Practice plate with two through holes and the export step](first-plate.png)

Outside the tutorial, a new sketch starts with Rectangle and an existing sketch opens with Select. Press Esc to return to Select. If you choose **Extrude** before drawing a profile, choose **Start sketch**. Finishing the sketch returns to the extrusion preview.

## Draw a mounting plate

1. Start a new project. Press **S** and choose **Mounting plate** to load an editable example, or use the following steps to draw it yourself.
2. Choose **Rectangle**. Enter X = −50 and Y = −30 and click **Place point**. Enter X = 50 and Y = 30 and place the other corner. For negative coordinates, use the minus key. The selected rectangle should show 100 × 60 mm.
3. Set **Fillet radius** to 6. The four corners update together. Switch to Chamfer for straight bevels.
4. Choose **Circle** and place its centre at (−40, −20) and a point on its rim at (−36, −20). Its radius is 4 mm.
5. With the circle selected, choose **Copy**. Set Δ X to 80 and Δ Y to 0. Click **Apply copy**. The new circle is selected. Repeat with offsets (0, 40), then (−80, 0).
6. **Check profile** should find five closed wires and no open wires. The expected area is 100 × 60 − (4 − π) × 6² − 4π × 4² = 5,768.035406 mm². The length of all boundaries totals 410.230077 mm.
7. **Finish sketch** adds the sketch to the model. Save with Ctrl+S or Command+S. Double-click the sketch in the model browser to edit it again. Use **Export sketch STEP** in Properties for the wire geometry.

The [editable example](../examples/Mounting%20plate.estudio) includes two construction centre lines. The [STEP file](../examples/Mounting%20plate.step) contains the five boundaries. The plate remains a 2D profile at this milestone.

## Planes and references

Choose XY, XZ or YZ in the editor. To draw on a flat solid face, set the main workspace pick mode to Face, click the face and press S. The editor records a snapshot of the local frame and boundary from the displayed triangles. The origin is at the centre of the projected bounding box. Edits to the solid do not move the sketch. Use the main inspector to translate or rotate a saved sketch.

Select a curve equation before starting a sketch to use it as a guide. The **Equation guide** selector also allows linking or unlinking an existing curve. It projects the current sampled points onto the sketch plane. Equation edits update the guide but leave drawn geometry where you placed it. Remove the link before deleting a referenced equation.

## Drawing and editing

- Click on the canvas or enter absolute coordinates, including combined entries such as `0.5 in`. Decimal lengths accept mm, cm, m, in and ft. Stored coordinates use millimetres. Rotations use degrees.
- For polylines and interpolating splines press Enter or Complete, or close back on the starting point. A three-point arc uses start, a point along the arc, then end. A slot uses two end centres and an editable radius. Ellipse X and Y values are radii. Text is an annotation.
- Toggle **Construction** before drawing or convert a selected entity. Pick from the list when several entities overlap. The right inspector edits point coordinates and dimensions. Press Enter or leave a field to apply it.
- Scroll to zoom, Shift-drag or right-drag to pan and press F to fit. Snapping uses visible grid spacing, axes, endpoints, midpoints, centres, intersections and tangent points from the previous point. Hold Alt to bypass it. Intersections on splines and ellipses use display segments.
- Drag a selection or enter move and copy offsets. Rotate and scale about the first defining point. Mirror reflects geometry across the specified vertical X coordinate. Offset produces a new line, circle, slot, polygon or rectangle. The positive direction is left of a directed line or outward on a closed shape.
- Trim, Extend and Split operate on straight line entities. Click the unwanted section, the end to extend or the split location. To round or bevel a shared endpoint, select a line and choose the second line and size under Joined corner. Both must be profile lines or both construction lines.
- Use Ctrl+Z or Command+Z to undo sketch edits. Esc cancels the active tool. **Discard** abandons this editing session. Finish sketch commits the entire session as a single project undo step.

## What the check covers

The worker constructs Open CASCADE edges and assembles matching endpoints. Each closed wire must bound a valid planar face. For multiple loops the worker tries the largest as the outside and the others as holes. It reports combined area only when that face passes topology and area checks. Separate islands, nested holes and branching networks require additional profile selection logic. Open wires contribute to length only. A successful check says nothing about material strength, manufacturability or load capacity.

Sketches support up to 512 entities, 512 points per path and 4,096 defining points in total. CAD checks and export accept up to 2,048 non-construction edges. The screen shows sampled curves. CAD files use analytic line, circle, arc and ellipse edges plus cubic Bézier spans for splines. Points, text, construction geometry and reference guides stay out of STEP. For persistent relationships, open the [constraint panel](constraints.md) and add them explicitly.
