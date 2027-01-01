# Thermal, vibration and buckling studies

Choose **File → Drone simulation lab**. The 47-part assembly opens with four independent studies on one rear arm. Choose a study at the upper left and use **Solve**. Each study runs locally. Use **Report** for a text record, then **Apply studies** and save to retain the inputs and numerical summaries. Full fields are regenerated when you solve. The [editable lab](../examples/Kestrel%20simulation%20lab.estudio) and [solved example](../examples/Kestrel%20simulations%20solved.estudio) use the 282.85 mm frame.

Download the numerical examples for [cooling](../examples/Kestrel%20thermal.txt), [vibration and speed crossings](../examples/Kestrel%20modal.txt) and [buckling](../examples/Kestrel%20buckling.txt).

To test your own design, select a solid, press **F6**, add a study with **+** and choose the analysis type. Enter material properties and a mesh size, then **Generate mesh**. Pick faces by clicking the model or using the face list. Selecting a face twice clears it. Assigning a different condition moves it between groups. Changes to the underlying part may require remeshing and assigning the faces again. Check the actual positions of your conditions after any model edit.

The example treats the arm as a single aluminium part with idealised restraints. Its material differs from the effective density in the assembly mass estimate. The motor, bolts, joints and frame are absent from the isolated solve. Use measured properties for your design. The lab illustrates independent questions, with different load cases and mesh sizes. It does not validate a flight vehicle.

## Steady heat transfer

![Kestrel temperature distribution](thermal.png)

1. Choose **Steady thermal**. Set the isotropic thermal conductivity in W/(m·K).
2. Assign a **Temperature** face, a **Convection** face with a positive film coefficient, or both. Supply a prescribed temperature, ambient temperature and film coefficient in W/(m²·K) where relevant.
3. **Heat** applies the total surface power in watts uniformly across the combined selected area. **Internal** specifies total power spread uniformly through the mesh volume. Positive values add heat. Negative values remove heat. Use **Cool remaining faces** to assign convection to all faces outside the fixed-temperature and heat groups. Other unassigned faces are insulated.
4. Choose **Solve thermal**. Toggle temperature and heat flux. The heat balance distinguishes heat leaving through the prescribed-temperature faces from heat removed by convection. A negative loss indicates heat entering that boundary.

The lab puts 1.5 W into four bore walls, fixes the root at 25 °C and cools the remaining surfaces to 20 °C with a coefficient of 15 W/(m²·K). Conductivity is 205 W/(m·K). The 4 mm quadratic mesh produced 25.00–32.82 °C, with 0.6543 W removed at the root and 0.8457 W by convection. This idealisation omits radiation, thermal contact resistance and time dependence. A velocity field is not computed.

Temperature extrema use interpolation nodes, including midside nodes for quadratic elements. The viewport interpolates corner values over surface triangles. Heat flux magnitude uses the temperature gradient at volume element centres. Each surface triangle displays its adjacent element. Peaks near discontinuous boundary conditions can be mesh-sensitive.

## Natural frequencies

![Kestrel vibration mode](modal.png)

Choose **Modal vibration**. Select firmly attached faces with **Fix**. Set Young’s modulus in MPa, Poisson ratio, density in kg/m³ and one to eight modes. **Solve modal** finds the lowest fixed-support natural frequencies. Click a mode, adjust the shape scale and choose **Animate shape**. Shapes are normalised. The animation uses a slow display speed. No forced response, damping or physical amplitude is inferred.

The arm example uses 69,000 MPa, 0.33 and 2,700 kg/m³. Its first three isolated frequencies are approximately 174.71, 390.35 and 1,222.02 Hz. Adding real hardware changes the mass, stiffness and restraints.

**Check convergence** compares frequency ranks on three meshes, with optional local face refinement. Use the [frequency and speed guide](analysis.md#check-the-speed-range) to check crossings near the limits. The separate arm-check example uses a different arm geometry from the lab example above. Compare the CAD volumes of 9,583.8 and 10,734 mm³ in the two reports before comparing their frequencies.

### Compare with rotor speed

Choose **Add speed sweep**. Check the blade count, taken initially from the first visible propeller if available, and enter the minimum and maximum RPM. The chart shows the solved frequencies as horizontal lines. The shaft line is RPM / 60 and the blade-pass line is blade count × RPM / 60, consistent with the [NASA blade-pass definition](https://ntrs.nasa.gov/api/citations/20080045533/downloads/20080045533.pdf#page=15). Select a crossing to view its mode.

![Rotor speed crossings](speed-sweep.png)

With three blades the first isolated arm mode intersects the blade-pass line near 3,494 rpm and the shaft line near 10,482 rpm. The second mode intersects the blade-pass line near 7,807 rpm. The 0–12,000 rpm interval is an editable illustration. A crossing only identifies a frequency coincidence. The screen ignores speed-dependent stiffness, aerodynamic forcing, harmonics other than shaft and blade pass, mounted equipment and damping. It cannot establish a safe operating range.

## Linear buckling

Choose **Linear buckling**. Fix one or more faces and distribute a reference force over a separate load group. Use local coordinates. **Solve buckling** first solves static equilibrium, then calculates the lowest positive proportional load factors using the stress from the reference load. A factor multiplies the *whole* reference vector. The displayed load magnitude is the factor times the reference force magnitude. A factor below one indicates a theoretical bifurcation below the applied reference. An absent positive mode or convergence failure is not a strength result.

The example applies −100 N along local X at the motor bores, with the root clamped. The first factor is approximately 15.18. This ideal elastic bifurcation result excludes material yielding, geometric imperfections, contact, follower loads and post-buckling behaviour. It is not a safety factor or an allowable load. See the [3D initial-stress formulation](https://bleyerj.github.io/comet-fenicsx/tours/eigenvalue_problems/buckling_3d_solid/buckling_3d_solid.html).

For the fourth case, **Static structural**, see the [static analysis guide](analysis.md). The longer arm in this lab uses a different wheelbase and a separate 12 N bending load.

## Numerical verification and comparison with measurements

Run `npm run test:physics` after solver setup. The tests generate actual CAD solids, export STEP, mesh them and check separate physical relationships. They also reject stale signatures, overlapping face conditions and missing temperature references.

| Case | Reference | Computed |
|---|---:|---:|
| 100 × 10 × 5 mm bar, 5 W input, k = 200 W/(m·K), one end held at 20 °C | 70 °C hot end | 70 °C |
| Same bar, 5 W distributed internally | 45 °C hot end | 45 °C |
| 5 W surface input, end convection at 1,000 W/(m²·K) to 15 °C | 115–165 °C | 115–165 °C |
| Cantilever weak-axis first bending mode | 408.995 Hz | 408.399 Hz |
| Cantilever strong-axis first bending mode | 817.990 Hz | 812.701 Hz |
| Euler clamped-free axial column | 5,140.42 N | 5,132.44 N |

For the mechanical checks the bar has E = 200,000 MPa, Poisson ratio zero and density 7,800 kg/m³. The bending reference uses [Euler–Bernoulli cantilever frequencies](https://comet-fenics.readthedocs.io/en/latest/demo/modal_analysis_dynamics/cantilever_modal.html). Quadrupling density halved the first frequency. Doubling the reference compression halved the buckling factor and preserved the critical load.

### Independent experimental comparison

Run `node tests/experimental.mjs` or inspect the [two-mesh steel beam](../examples/Steel%20cantilever.estudio). The geometry, material data, experimental values and published numerical predictions come from Tables 1, 5 and 6 of [Effect of the Cross-Sectional Shape on the Dynamic Response of a Cantilever Steel Beam Using Three Modal Analysis Methods](https://www.iieta.org/download/file/fid/124341). The rectangular beam is 500 × 50 × 4 mm with E = 200 GPa and density 7,850 kg/m³. Poisson ratio 0.3 follows from the reported shear modulus under isotropy.

| Mode | 16 mm mesh | 10 mm mesh | Published FEA | Measured | 10 mm vs measured |
|---|---:|---:|---:|---:|---:|
| 1 | 13.170 Hz | 13.149 Hz | 13.141 Hz | 15.12 Hz | −13.04% |
| 2 | 82.565 Hz | 82.375 Hz | 82.309 Hz | 89.53 Hz | −7.99% |
| 3 | 162.233 Hz | 162.153 Hz | 162.06 Hz | 153.2 Hz | +5.84% |

Mesh refinement changed each frequency by less than 0.25%. The finer mesh agreed with the published numerical model within 0.1% for these modes. Disagreement with measurements reached 13.04%. Its cause was not identified. Mesh convergence alone does not establish experimental validity. No physical test of the drone has been performed.

## Limits and reproducibility

The solver checks for one connected volume, positive element quality, mesh-volume agreement, nonempty free degrees of freedom and matching geometry signatures. It enforces size and time limits and rejects failed heat balance, mechanical equilibrium or eigenpair residuals. Use smaller elements and compare meshes, particularly for thin or curved parts. A coarse mesh can pass internal checks while giving inaccurate predictions.

Projects use version 11. Older supported files are upgraded when opened and written in the new format when saved. Use **Save as** to retain an original for earlier releases. Saved summaries are historical. Recompute after changing geometry or material assumptions. Each report includes the local faces, CAD signature, settings, integrated loads or heat flow, mesh metrics and numerical results.
