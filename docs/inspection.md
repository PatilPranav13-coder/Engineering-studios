# Inspect a prototype

Choose a solid in the browser and press **Measure**. If the assembly overview is open, select the part first. The measurements use placed geometry and world coordinates in millimetres.

## Part

**Part** shows surface area, solid volume, topology counts, the volume centroid and the axis-aligned bounding box. Set **Density** in kg/m³ to obtain mass in kilograms and expand **Centroidal inertia** for the three axial moments in kg·mm². Axes pass through the centroid and are parallel to world X, Y and Z. The model assumes uniform density. A machined part with a single source and a linked copy inherit the source density unless overridden. A subtraction can inherit its first body's density. Assign density explicitly for mixed inputs.

Set the pick mode to **Face**, **Edge** or **Vertex**. Use **Set reference**, then click another feature. Two vertex picks give the point distance and coordinate differences. Face and edge pick locations come from display triangles and lines, so their point distances are approximate. The kernel calculates area, length, supported radii and diameters from the underlying geometry. For two planes or two straight edges, the inspector reports the angle between normals or directions and the smaller unsigned angle.

## Compare

Choose **Compare** and a second body to see the minimum distance and common volume. Alternatively Shift-select two solids in the tree. The viewport shows the nearest points for a gap or the overlapping material for interference. Coincident contact has zero gap and no significant common volume. Check which bodies you chose, especially when including hidden feature inputs. A compound with overlapping members may count material twice.

## Section

Choose **Section**, select a world axis and enter a plane offset or drag the slider. **Centre** resets to the middle of the bounding box. **Reverse section** swaps the retained side. The preview displays the cut, profile area, perimeter, region count and volume remaining. Return to **Part** to exit. This view leaves model geometry and exports unchanged.

## Checks and limits

Try a box 20 × 10 × 8 mm with its base at Z = 0. At 2,700 kg/m³ it weighs 4.32 g. A section halfway up has area 200 mm², perimeter 60 mm and retained volume 800 mm³. Compare a second non-overlapping box and move it into the first to see interference.

The kernel checks topology and positive volume. Numerical tolerances apply near tangent surfaces, coincident faces and tiny features. The display is tessellated. A valid solid can still be unsuitable for fabrication. See the [drone guide](drone.md) for checking all visible bodies at once.
