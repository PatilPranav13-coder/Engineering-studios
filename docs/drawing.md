# Technical drawings

Open **File → Drone drawings** for the four-sheet [Kestrel example](../examples/Kestrel%20X4%20drawings.estudio). Choose **ES-002** to see the 62 × 74 mm lower deck, the horizontal and vertical hole spacing and the diameter of a mounting hole. The last two sheets list the visible parts.

[All parts CSV](../examples/Kestrel%20parts.csv) · [Lower deck PDF](../examples/Kestrel%20lower%20deck.pdf) · [SVG](../examples/Kestrel%20lower%20deck.svg) · [DXF](../examples/Kestrel%20lower%20deck.dxf)

![Kestrel drawing editor](drawing.png)

## Create a sheet

1. Open a model and finish any active feature or motion preview. Use **Drawing** or press **D**.
2. Choose **Visible assembly** or a single active solid under **Source**. A part uses its current placement in the model. The four-view layout uses third-angle projection with top above front and right to its right.
3. Select A4, A3 or A2 landscape. **Auto** fits the model to the available space. A scale of 0.5 makes 1 mm on the sheet represent 2 mm in the model. The zoom buttons only change the preview.
4. Set the title, drawing number, revision, author and general notes. Use **New** or **Duplicate sheet** to build a set. Keep each drawing number unique. There are up to 32 sheets per project and up to 256 annotations per sheet.
5. Choose **Apply sheets**, then save the project with Ctrl+S on Windows or Command+S on macOS. Applying creates one undo step in the main model. **Discard** exits without applying changes. The drawing editor has its own undo and redo buttons.

## Choose a view

| Layout | Controls and interpretation |
| --- | --- |
| Front, Top, Right | Orthographic views with optional hidden edges, centre crosses and overall dimensions from the solid bounds |
| Isometric | Pictorial projection with visible edges |
| Section | Cut perpendicular to X, Y or Z. Enter a world coordinate in mm or clear it for midspan. Hatching shows the cut material. The caption gives the cut area. |
| Detail | Choose a base projection and enter a rectangular window in its model coordinates. Use the coordinate readout in the base view to locate its centre. Empty coordinates centre the window on the projection. |
| Auxiliary | Enter azimuth about Z and elevation from the XY plane in degrees |
| Exploded | Spread component origins relative to the world origin for illustration. Coincident origins can stay together. |
| Parts list | Visible bodies grouped by source and density. Duplicate a sheet and set **List page** to include further rows. Missing densities or pending geometry give incomplete mass totals. |

## Add a dimension or callout

Use the orange snap indicator to locate projected endpoints, straight-edge midpoints or circle centres. Hold Shift for free point placement. Right-click or press Escape to stop an unfinished annotation.

| Tool | Pick sequence |
| --- | --- |
| Linear, Horizontal, Vertical | Two points, then an offset for the dimension line |
| Angle | First point, vertex, second point, then arc radius |
| Diameter, Radius | A visible circular edge, then a label position. Find a view facing the circle if it projects to an ellipse. |
| Centre line | Two endpoints |
| Note, Finish | Anchor, then label position. Edit the text in the right panel. |
| GD&T | Anchor, then frame position. Separate cells with a vertical bar. The first cell accepts Position, Flatness or Perpendicular for symbol rendering. |

Select a mark in the preview or the list to edit its text or tolerance, move the label or remove the mark. Dimensions measure projected distances. An angled feature can appear shorter. The callout tools draw symbols and text without validating a tolerance scheme. The title block and notes require a visual review before issue.

Saved sheets retain the view settings and manual picks. The engine recomputes the projection on reopening. If the visible paths change, remove and replace the flagged annotations before exporting. Automatic dimensions regenerate from the current model.

## Export

PDF, SVG and DXF export the active sheet. For the complete parts list, use **Export all rows · CSV** on any parts page. Blank mass cells indicate missing density or pending geometry. The preview selection highlight and snap markers stay out of the export. PDF uses the requested page size. Print at actual size and verify a known dimension. SVG specifies dimensions in millimetres. DXF contains scaled paper graphics in millimetres, layered polylines and text. For full-size solid geometry use **File → Export STEP**. Curved drawing paths are sampled, so verify critical sizes against the solid.

These drawings support review of a concept. They do not certify fit, strength or flight performance.
