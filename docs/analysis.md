# Linear static analysis

For temperature fields, heat flow, natural frequencies, rotor speed screening and linear stability see the [drone simulation lab](physics.md).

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
- **von Mises** shows equivalent stress in MPa. **Principal strain** shows the largest absolute principal strain in microstrain. Both use the centre of the tetrahedron adjacent to each displayed triangle. The summary includes interior tetrahedra. A surface plot can omit the global maximum.
- **Mesh** toggles triangle edges. The colours show the range from zero to the reported peak. Drag to orbit, Shift-drag or right-drag to pan and scroll to zoom. **Fit** resets the camera.
- **Equilibrium** gives the summed support reactions and relative residual on free degrees of freedom. The report also includes loaded area, strain energy and mesh quality. An equilibrated solution can still have an inappropriate material, boundary condition or mesh.

![Element-centre stress](arm-stress.png)

## Verification

The numerical adapter uses [Gmsh](https://gmsh.info/doc/texinfo/gmsh.html) to mesh the Open CASCADE STEP solid, [scikit-fem](https://scikit-fem.readthedocs.io/en/latest/listofexamples.html) to assemble the linear elasticity problem and SciPy to solve the constrained sparse system. The worker rejects singular systems, inconsistent surface mappings, inverted elements, nonfinite outputs and failed force or residual checks.

Run `npm run test:analysis` in a prepared source checkout. The 100 × 10 × 5 mm rectangular benchmark uses a 200,000 MPa modulus. Under 100 N axial force with zero Poisson ratio, the expected stress is 2 MPa and extension is 0.001 mm. The quadratic-element solution agrees to within the test's relative tolerance of 1e−7. For a 10 N transverse force and Poisson ratio 0.3, the slender-beam formula FL³/(3EI) gives 0.160 mm. Loaded-face mean deflection was 0.15868 mm at 5 mm and 0.15895 mm at 3 mm. A solid with a fully clamped face and distributed load differs from the ideal beam assumptions.

Run `node tests/arm-refinement.mjs` for the drone example. Windows results on the same nominal geometry and boundary conditions were as follows.

| Target size | Tetrahedra | Degrees of freedom | Peak displacement | Peak von Mises |
| --- | ---: | ---: | ---: | ---: |
| 6 mm | 2,060 | 12,792 | 0.54425 mm | 36.48 MPa |
| 4 mm | 3,267 | 19,650 | 0.54614 mm | 31.99 MPa |
| 3 mm | 5,471 | 31,920 | 0.54818 mm | 33.26 MPa |

Deflection changes by under 1% across this range. Peak stress is sensitive to the mesh near the ideal clamp. This comparison does not establish stress convergence. Check real support conditions, select a suitable local mesh and validate the load case independently before using results for design decisions.

## Limits

One connected solid, one fixed face group and one distributed force vector per study. The mesh uses straight-sided tetrahedra. Loads are static. Contact, bolt preload, gravity, thermal loads, plasticity, large deformation and dynamics are omitted. A project supports 24 studies. Current job limits include 600 faces, 22,000 linear or 8,000 quadratic tetrahedra, 38,000 degrees of freedom and a 180-second solver timeout. Reduce model complexity or increase target element size when necessary. Larger elements can underresolve thin sections and curved features. The solver does not automatically establish convergence.
