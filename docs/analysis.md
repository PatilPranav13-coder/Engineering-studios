# Linear static analysis

For temperature fields, heat flow, natural frequencies, rotor speed screening and linear stability see the [drone simulation lab](physics.md).

## Try the guided example

In 0.14.6, choose **Start → Try arm check**. Let the preview load. It opens in **Inspect** so you can rotate the arm without changing which faces are fixed or loaded.

1. Find the green support and four orange motor holes. Choose **Review motor load**, check the sample force and material, then **Run arm check**.
2. Review bending. The calculated motion is useful for comparing meshes. The peak stress is unresolved in this example. Do not use that peak to size a part.
3. Choose **Review vibration**. The shape illustrates a mode of motion at an exaggerated scale. Choose **Return to stress** to export the arm. Choose **Apply studies** and save the project to keep the results.

## Select mounting faces on your own arm

1. Choose **Import model** on the start screen and open a STEP file. Select a single active solid. Choose **Check drone arm** in Properties for an imported STEP solid or a motor arm. For any modelled solid use **Tools → Check drone arm**. This starts a fresh study for that part and leaves existing studies in place. The command needs room for two studies within the 24-study limit.
2. The mesh opens in **Inspect**. Hover over a suggestion or focus it with the keyboard. Yellow previews the faces. Check these against the actual mounting arrangement before choosing **Fix flat end** or **Load four holes**. Green indicates a fixed support and orange indicates a motor load. Click an accepted suggestion again to undo it.
3. For different fixtures or a missing suggestion, choose **Fix** or **Load**, then pick individual faces on the part or in the face list. Clicking a selected face in the same mode removes it. Suggestions leave manual selections alone.
4. Choose **Review motor load**. The initial force for a new part is −10 N in local Z. Verify all three components, including the sign. The load is shared over the chosen surfaces and the hole pattern does not determine thrust direction. Check material, blade count and speed before running the analysis.

The picker looks for one rectangular group of four equal cylindrical bore walls in the same plane. It requires complete, parallel holes of equal depth, with a spacing ratio up to 2 to 1. It skips ambiguous layouts and parts with more than 48 complete bores. Split faces, triangulated imports and irregular patterns may need manual selection. A distant flat end is suggested only when the geometry provides a unique candidate. The app cannot tell how the part is actually held or loaded. Clamping a flat end and spreading force over the bores are modelling assumptions.

## Check a drone arm from import to export

1. Open **File → Drone arm study** for the Kestrel example. For your own part, use **Import geometry** or model a solid, select it and press **F6**. If the project already has studies, choose a static study or add one and confirm the **Part** selection.
2. Select **Arm check**. On a new part, use **Set up faces**, then select the clamped faces with **Fix** and the motor mounting faces with **Load**. Return to **Arm check**. Inspect saved selections before reusing them on changed geometry.
3. Choose a preset or enter measured Young's modulus, Poisson ratio and density. To reuse these values, name the material and choose **Save locally**. The local profile holds up to 60 custom entries. Select a saved entry and open **Manage local material** to remove it. Project files carry the numerical values, independent of the local library. The analysis material does not change the mass assigned to the assembly.
4. Review all three components of the **total** motor force in part-local coordinates. The Kestrel sample applies +10 N along local Z over four bore walls. A fresh generic study starts with −10 N along local Z. Check the sign, force, blade count and operating range for your own design.
5. **Run arm check** runs a static and a modal calculation at each of three mesh sizes with quadratic elements. Both share geometry, supports, elastic properties and any local refinement. The modal study omits motor force, motor mass and damping. The speed sweep flags frequency intersections. A crossing alone predicts neither amplitude nor a safe speed. Cancellation or failure leaves the prior studies intact.
6. Use **View vibration** and **View stress** to inspect the live results. Check convergence and the individual reports. The bundled case has a mesh-sensitive stress peak at the clamp. Its displacement changes much less. Peak stress remains unreliable for sizing.
7. **Export study part** writes only the active part in its original, undeformed local geometry. Use **STEP** for CAD solids or **STL** for a triangulated surface. Set the slicer to millimetres. The export excludes the surrounding assembly and the simulated displacement. Check tolerances, interfaces and process requirements separately.
8. **Apply studies**, then save the project. Reopening shows the recorded summaries. Rerun **Arm check** to regenerate plots. It updates the paired vibration study when available. Editing its material, mesh, support or name separately detaches it so a later check leaves those changes alone.

## Read the mesh changes

After **Check convergence** or **Run arm check**, the results show two columns. **1 → 2** compares the coarse and middle meshes. **2 → 3** compares the middle and final meshes. Each number is the absolute change divided by the magnitude of the finer result. Check both columns. A small final change alone can hide an earlier large change.

- **Within 2%** for maximum displacement means that both changes were within the displacement limit. It says nothing about stress.
- **Above 5%** on either peak stress row means that at least one step exceeded the stress limit. Check where the peak occurs, review the supports and refine locally before using the value.
- **Inconclusive** appears when either mesh step adds less than 10% more elements or a relative change cannot be evaluated. Check the element counts and refine the part.
- **Compare axis** checks each signed displacement component at a probe against the 2% limit independently of maximum displacement. **Direction changed** flags opposite signs. A zero finer component has no meaningful relative comparison. The panel displays the absolute change in mm even when the percentage is unavailable. Compare small changes against the resolution of your measurement.

These limits are numerical checks. They do not certify strength or validate a physical test. **Report** includes the individual checks and all three probe axes. Reopened projects use the stored mesh values and show these checks as historical until you solve again.

## Refine the marked peak

Read **Deflection**, **Stress** and **Can I trust this?** first. The stress view marks the highest sampled surface stress. The global maximum can occur elsewhere. Hover over a face label or focus it with the keyboard to highlight that face on the mesh.

**Refine here and rerun** targets half-size elements on the indicated CAD face. It reruns the three static meshes. If you are viewing a live arm check, it also reruns the paired vibration comparison with the same refinement. Cancel a run to keep the previous results. A face can only be marked once. If the peak is still moving, review the support and reduce the global size where practical.

![Surface peak and refinement on the 10 N example](arm-refine.png)

On Windows, the guided 10 N Kestrel example marked F7. The final stress change decreased from 44.02% to 17.6% after local refinement. This still exceeded 5%. A clamp edge can remain sensitive even on a finer mesh. Use **Advanced** for strain, residuals, strain energy, mesh counts and reactions.

If the calculation fails, follow the suggestion above the bottom toolbar. **Technical details** contains the original diagnostic. For a missing solver in a source checkout, run `npm run setup:analysis` and restart the desktop app.

## Check the speed range

Choose **View vibration** after an arm check. For a standalone **Modal vibration** study choose **Check convergence**. The ordinary **Solve modal** button uses a single mesh. In the results, expand **Frequencies by mesh** to see all three sets of frequencies and the element counts.

The table compares frequencies in ascending order. **Within 2%** means both changes relative to the finer result were at most 2%, with at least 10% more elements each time. This is a screening rule. Two nearby frequencies can exchange mode shapes. Inspect the shapes and review the constraints before relying on a frequency.

The speed chart uses the final mesh. The warning also checks shaft and blade-pass crossings on the two coarser meshes. If a crossing moves across the lower or upper rpm limit, review the speed range and refine the mesh. A crossing exactly at a limit counts as inside. Editing the range or blade count updates this check immediately.

For example, set two blades and an upper limit of 6,640 rpm on the [8 N Kestrel case](kestrel-vibration.txt). On Windows the predicted first blade-pass crossing fell outside the selected range on the coarse mesh and inside on the other two.

| Target | First frequency | Blade-pass crossing |
| --- | ---: | ---: |
| 7.2 mm | 221.73 Hz | 6,651.8 rpm |
| 5.4 mm | 220.96 Hz | 6,628.9 rpm |
| 4 mm | 220.83 Hz | 6,625.0 rpm |

![The Kestrel speed warning with an upper limit between the coarse and fine predictions](arm-frequencies.png)

The saved example uses 0 to 10,000 rpm. All three crossings fall inside that wider interval. The calculation omits the motor mass, frame compliance and damping. A small change in frequency does not establish a safe operating speed or resolve the stress peak at the clamp.

## Compare a displacement measurement

Open **Displacement probe** on the right of a static study. Enter X, Y and Z in part-local mm and choose **Set point**, or preview the mesh and choose **Pick point**. Click the surface to place the amber marker. The click maps to the original part even when deformation is exaggerated. The marker can be visible through the part. Check the coordinates. A point exactly on a curved CAD face may be outside a straight-sided approximation on another mesh. Choose a common point inside the solid or on a flat face. The solver rejects an outside point.

**Solve static** gives signed X, Y and Z displacement. **Check convergence** and **Run arm check** evaluate the same location at three resolutions. The solver interpolates the displacement using the full element basis, including the six additional edge nodes of a quadratic tetrahedron. The viewport colour and hover estimate use the display mesh. The probe evaluates the solution directly. Its selected component can differ from the largest nodal displacement magnitude.

[Open the solved 8 N example](../examples/Kestrel%20X4%20-%20probe.estudio) · [Static report](kestrel-stress.txt) · [Vibration report](kestrel-vibration.txt) · [Corresponding STEP arm](pilot/Participant/Rear%20right%20arm.step)

For the Kestrel example, set the probe to **119, 0, 5 mm**. Choose **Arm check**, aluminium, a total force of **0, 0, 8 N** and the example supports. The final target size is 4 mm. A Windows run produced these values.

| Target size | Probe Z | Maximum nodal motion | Peak stress |
| --- | --- | --- | --- |
| 7.2 mm | 0.42166 mm | 0.43515 mm | 57.93 MPa |
| 5.4 mm | 0.42297 mm | 0.43632 mm | 67.95 MPa |
| 4 mm | 0.42337 mm | 0.43691 mm | 47.18 MPa |

The final change in probe Z was about 0.095%. Probe Y reversed sign close to zero. Its final absolute change was only 0.0000185 mm. A percentage alone is misleading for this component. The peak stress changed by about 44%. The point result does not resolve the stress concentration. These are predictions. There are no physical measurements in this table.

After solving, choose **Compare axis**. Enter one to three signed displacements relative to the unloaded part, in mm, from the same setup. Unused fields stay blank. Zero is a valid reading. Include the specimen, equipment, resolution and setup differences. **Record readings** calculates the arithmetic mean and subtracts the corresponding predicted component from it. A study stores one set. **Replace readings** overwrites that set. Use **Report** before rerunning to keep a separate copy. Rerunning marks previous readings as historical and excludes them from the new comparison. Changing study type or part clears the probe and readings.

Choose **Apply studies**, then save. On reopening, the saved values are historical. The **Report** button requires a live result. Keep the original file when opening in older releases, which may not handle the probe fields.

## Try the drone arm

Open **File → Drone arm study**, then **Solve static**. The sample is an [editable Kestrel X4 assembly](../examples/Kestrel%20arm%20study.estudio). The study isolates the rear right arm. Green marks a fully restrained face and orange marks the load area. Choose **Faces** to toggle these colours. Select a result to colour the solid, rotate it with the pointer and hover over a surface triangle to read its value.

![Displacement of the Kestrel arm](arm.png)

The study assumes a homogeneous material with Young's modulus 69,000 MPa and Poisson ratio 0.33. This is an illustrative aluminium model. The effective densities used for assembly mass are independent of these properties. The flat end at local X = 0 is fully clamped. The four cylindrical motor mounting holes receive a combined +10 N in local Z. The uniform vector traction is calculated over their combined mesh area. These assumptions simplify both the root attachment and the motor load.

The [example report](../examples/Kestrel%20arm%20report.txt) records the inputs and numerical results. For the 4 mm mesh the calculated peak displacement is about 0.546 mm. The resultant support reaction is approximately −10 N in Z. No flight, strength or fatigue rating follows from this example.

## Study a different part

1. Select a solid and press **F6**, or open **Analysis**. Add a study with **+** if another one is active. Select a single body, including an imported solid or linked instance. The preview uses its local axes. A compound containing several disconnected solids is rejected.
2. Enter a descriptive name. Choose an illustrative preset or enter measured Young's modulus in MPa and Poisson ratio. Confirm both properties for your material. Isotropic elasticity cannot represent a directional laminate.
3. Enter the target mesh size in mm. Choose quadratic or linear tetrahedral elements. Quadratic elements cost more memory and are a better starting point for bending. Choose **Generate mesh**. The part can take a moment to load, particularly on the first run.
4. Choose **Fix**. Click one or more faces on the mesh or select them from the face list. Each selected face has zero displacement in all three directions. Use the face list for internal holes. The tooltip gives the face centre in part coordinates.
5. Choose **Load**, then select the faces carrying the force. Selecting a face in the other group moves it. Selecting it again in its current group removes it. Enter X, Y and Z components in newtons. Values specify the combined force across all loaded faces. The direction is constant throughout the load area.
6. Choose **Solve static**. You can cancel a job. If the solver reports a changed face signature, regenerate the mesh and inspect the selections before solving again.
7. Use **Report** to save a text record. Choose **Apply studies**, then save the project with Ctrl+S or Command+S. The document keeps the settings and latest numerical summary for each study. Changing the setup clears its previous summary. Reopen and solve to generate fresh results. The saved record is historical and may predate model edits.

![Selected boundary faces](arm-mesh.png)

## Interpret the plot

- **Displacement** shows nodal displacement magnitude in mm. The numerical peak includes midside interpolation nodes for quadratic elements. The displayed surface uses corner nodes. Deformation scale affects the drawing only. Use Original for the undeformed surface.
- **von Mises** shows equivalent stress in MPa. **Principal strain** shows the largest absolute principal strain in microstrain. For quadratic elements the solver evaluates each element at all four corners. The surface uses the adjacent element's own strain tensor, with no averaging across discontinuities. The viewer interpolates tensor components before computing the invariants. Linear tetrahedra have constant strain. The summary reports both the whole-mesh maximum and the peak on boundary triangles. Locations are in undeformed local coordinates.
- **Mesh** toggles triangle edges. The colours show the range from zero to the reported peak. Drag to orbit, Shift-drag or right-drag to pan and scroll to zoom. **Fit** resets the camera.
- **Equilibrium** gives the summed support reactions and relative residual on free degrees of freedom. The report also includes loaded area, strain energy and mesh quality. An equilibrated solution can still have an inappropriate material, boundary condition or mesh.

**Export surface CSV** records each surface triangle corner with its face, vertex, local position, von Mises stress and absolute principal strain. A shared vertex can have several values from different elements. Earlier saved summaries are marked as legacy samples. Recompute them before use.

**Local refinement** halves the target size near up to 24 selected faces. Generate the mesh, choose a face under Local refinement and generate again. Gmsh uses a distance field with a transition back to global size over two target lengths. Actual sizes depend on geometry and meshing constraints. A changed face signature invalidates selections.

**Check convergence** runs three static solves at 1.8, 1.35 and 1 times the selected size. Both successive changes must increase the element count by at least 10%, change peak displacement by at most 2% and change both global and surface peak stress by at most 5%. Relative differences use the finer result as denominator. These are screening tolerances. Three similar answers cannot establish that the loads, constraints or discretisation represent a real part. Review peak locations, singularities and independent references. A single solve is labelled unchecked.

![Surface stress](arm-stress.png)

## Verification

The numerical adapter uses [Gmsh](https://gmsh.info/doc/texinfo/gmsh.html) to mesh the Open CASCADE STEP solid, [scikit-fem](https://scikit-fem.readthedocs.io/en/latest/listofexamples.html) to assemble the linear elasticity problem and SciPy to solve the constrained sparse system. The worker rejects singular systems, inconsistent surface mappings, inverted elements, nonfinite outputs and failed force or residual checks.

Run `npm run test:analysis` in a prepared source checkout. The 100 × 10 × 5 mm rectangular benchmark uses a 200,000 MPa modulus. Under 100 N axial force with zero Poisson ratio, the expected stress is 2 MPa and extension is 0.001 mm. The quadratic-element solution agrees to within the test's relative tolerance of 1e−7. For a 10 N transverse force and Poisson ratio 0.3, the slender-beam formula FL³/(3EI) gives 0.160 mm. Loaded-face mean deflection was 0.15868 mm at 5 mm and 0.15895 mm at 3 mm. A solid with a fully clamped face and distributed load differs from the ideal beam assumptions.

For the [cantilever bending reference](https://wp.optics.arizona.edu/optomech/wp-content/uploads/sites/53/2016/08/14-deflections-under-loading-1.pdf#page=10), nominal root stress is 6FL/(bh²) = 24 MPa. With zero Poisson ratio and 5 mm elements the new surface peak was 24.13 MPa. A fully fixed three-dimensional end restrains lateral contraction for nonzero Poisson ratio. Its corner peak can differ from the nominal root value and vary with mesh density. [Sharp elastic corners](https://doc.comsol.com/6.0/doc/com.comsol.help.comsol/COMSOL_ReferenceManual.pdf#page=517) need special scrutiny.

Windows measurements below use Poisson ratio 0.3, a 10 N end-face load and quadratic elements. Mean absolute percentage errors compare top and bottom triangle centroids 15–75 mm from the support to 6F(L−x)/(bh²). The old code assigned the adjacent solid element centre to each surface triangle.

| Target | Samples | Former peak | New peak | Former mean error | New mean error |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 mm | 100 | 17.21 MPa | 25.81 MPa | 24.95% | 0.25% |
| 3 mm | 328 | 18.07 MPa | 26.09 MPa | 24.96% | 0.12% |
| 2 mm | 730 | 20.53 MPa | 26.66 MPa | 21.04% | 0.04% |

The [independent benchmark](../tests/compare_ccx.py) uses a second mesh and [CalculiX incompatible-mode bricks](https://web.mit.edu/calculix_v2.7/CalculiX/ccx_2.7/doc/ccx/node28.html). Its CI summary records both predictions and the beam reference. The comparison uses tip displacement and mean absolute axial stress in a 10 mm midspan band. It does not validate clamp peaks. On Ubuntu 24.04, install calculix-ccx and libglu1-mesa, install the Python packages from desktop/analysis/requirements.txt and run `python tests/compare_ccx.py`.

Run `node tests/arm-refinement.mjs` for the drone example. Windows results on the same nominal geometry and boundary conditions were as follows.

| Target size | Tetrahedra | Degrees of freedom | Peak displacement | Peak von Mises |
| --- | ---: | ---: | ---: | ---: |
| 6 mm | 2,060 | 12,792 | 0.54425 mm | 77.87 MPa |
| 4 mm | 3,267 | 19,650 | 0.54614 mm | 58.98 MPa |
| 3 mm | 5,471 | 31,920 | 0.54818 mm | 63.51 MPa |

Deflection changes by under 1% across this range. Peak stress is sensitive to the mesh near the ideal clamp. This comparison does not establish stress convergence. Check real support conditions, select a suitable local mesh and validate the load case independently before using results for design decisions.

## Limits

One connected solid, one fixed face group and one distributed force vector per study. The mesh uses straight-sided tetrahedra. Loads are static. Contact, bolt preload, gravity, thermal loads, plasticity, large deformation and dynamics are omitted. A project supports 24 studies. Current job limits include 600 faces, 22,000 linear or 8,000 quadratic tetrahedra, 38,000 degrees of freedom and a 180-second solver timeout. Reduce model complexity or increase target element size when necessary. Larger elements can underresolve thin sections and curved features. Mesh sensitivity checks do not estimate the error against a physical part.
