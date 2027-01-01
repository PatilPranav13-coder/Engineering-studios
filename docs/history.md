# Parametric modelling

Open **File → Parametric plate array**. This built-in example opens as a new project. Save a copy with **Ctrl+S** or **Command+S**. The same [editable example](../examples/Parametric%20plate%20array.estudio) is also in the source folder.

1. Select **Plate array**, then **Measure**. The two plates have a combined solid volume of 117,569.276 mm³.
2. Open **Parameters** in the model browser or press **Ctrl+M** on Windows or **Command+M** on Mac.
3. Set **Length** to `140 mm`, **Thickness** to `9 mm` and **Copies** to `3`. Width changes to 80 mm, Bore to 35 mm and Pitch to 155 mm. The right side shows the proposed results for the selected feature.
4. Choose **Apply parameters**. Check that you see three plates. Their combined volume should now be 267,106.284 mm³. Undo restores the two plates in one step.
5. Select **Centre bore** and click **Suppress** in the lower left. The array depends on the bore, so it pauses too. The base extrusion becomes visible. **Resume** brings the bore and its dependents back.
6. Choose **Base extrusion** and **Roll back here**. Save and reopen to revisit that exact stage. **Roll forward** restores the rest of the history, respecting any independent suppressions.

![Rebuilt plate array](history.png)

## Create a link

Create a cylinder, open **Parameters** and select **Add parameter**. Enter `Shaft` as the name, `2 cm` as the formula and mm as the unit. In the right pane, select the cylinder and type `Shaft / 2` beside Radius. Apply. The resulting radius is 10 mm. Change Shaft to 3 cm and the radius follows it to 15 mm.

![Project parameters and dimension links](parameters.png)

- You can link body dimensions, translations, rotations, counts and numbered driving constraints. Sketch constraints use stable internal IDs. Choose a sketch from the feature list to see its numbered dimensions. A linked field rejects inconsistent manual edits. Clear its formula or choose the unlink icon and apply to keep its last value.
- Use Latin letters, digits and underscores in names, starting with a letter. Names ignore case. Unit symbols, built-in functions, constants and coordinate variables are reserved. Pick **1** for counts and ratios. Use only whole numbers for counts.
- Use `+`, `-`, `*`, `/`, `^`, parentheses, `sqrt`, `abs`, `pi` and `e`. Bare numeric expressions take the destination unit. Terms with units or named references follow dimensional arithmetic. For example, use `Length + 5 mm` to add an offset. Supported suffixes are mm, cm, m, in, deg, ° and rad.
- Type names directly in Equation Designer expressions, for example `Bore * cos(t)` and `Bore * sin(t)`. Lengths convert to the selected equation unit and angles to radians. Coordinate expressions evaluate numerically. Equation range fields remain independent numbers.
- Update dependent formulas when changing names. A missing or circular reference prevents applying the change. Edit an equation to release a reference before deleting the parameter. Limits are 128 names, 2,048 links and 160 characters per formula.

## Edit history

The left pane lists features in build order. Each row includes the feature type and the numbers of its inputs. Click a row to inspect or rename it. Double-click an equation or sketch to edit it. In the feature inspector, use the input selector to choose a different compatible earlier feature. The adjacent arrow jumps to that source. Use the layers icon to group by type.

**Move earlier** and **Move later** swap adjacent features when all dependencies remain valid. **Recompute** or **F5** solves the sketches again, samples equations, refreshes retained CAD wires and rebuilds the active solids. If validation fails, the previous document stays intact. An invalid operation identifies the problem in the console or parameter window. Use **Delete** to remove an unreferenced feature. Remove dependents first or switch their inputs. Copies keep dimension formulas and require compatible parameters in the destination project.

**Hide** only changes visibility. **Suppress** pauses a branch until resumed. **Roll back here** pauses everything later in the history. Add and reorder features after rolling forward. Hidden sources automatically exposed by a pause can be hidden manually. The project stores its complete history even when paused. STEP exports only active visible solids. Paused solid geometry is checked when resumed.

After a substantial shape change, inspect faces and edges used by later features. The kernel can renumber these elements, and a valid rebuild alone cannot guarantee the original design intent. Sketches attached to faces still use a captured plane. Pattern volume sums occurrences including any overlaps.
