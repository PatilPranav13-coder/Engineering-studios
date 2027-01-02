# Desktop verification

## Engineering Studio 0.15.1 first-use checks

`node tests/plate-tutorial.mjs` drives the drawing tools at 1024 × 700, reimports the STEP solid and checks its volume and two cylindrical faces. It also starts from empty Extrude, returns to preview and opens both plate examples directly from Rectangle mode. `node tests/arm-help.mjs` checks the face highlight, Advanced section, paired refinement, and recovery instructions for a simulated missing solver in an isolated process. These are automated tests. The [observation sheet](pilot/Plate-observations.csv) is reserved for actual participants.

## Engineering Studio 0.14.10 frequency comparison

Run `npm run test:physics` to compare the two lowest beam frequencies with analytical references at each of three mesh sizes. Run `node --test tests/arm.test.mjs` for speed limits, mesh growth, invalid results and interruption at each solve. After building, `npm run smoke -- --arm` checks the numerical [Kestrel case](analysis.md#check-the-speed-range), narrows and restores the speed range, and compares exported frequencies with the saved and reopened study.

In the packaged Windows check for the 100 × 10 × 5 mm cantilever, the first two bending frequencies were within 0.65% of the beam references on all three meshes. This is a numerical benchmark of an idealised beam. The mesh-change percentages in the app compare successive finite element solutions.

| Target | Elements | Weak axis (Hz) | Strong axis (Hz) |
| --- | ---: | ---: | ---: |
| 7.2 mm | 283 | 408.467 | 812.792 |
| 5.4 mm | 381 | 408.415 | 812.751 |
| 4 mm | 658 | 408.399 | 812.701 |
| Beam reference | — | 408.995 | 817.990 |

## Engineering Studio 0.14.9 graphics and recovery

After building, run `node tests/graphics.mjs`. With WebGL 2 available the test drops a live context using the browser extension, checks the camera and zoom in SVG, denies a retry, then restores WebGL. The test also checks editing in software, saving and reopening, the remembered preference and forced software mode. [View the recovery dialog](graphics.png).

Run `node tests/viewport-recovery.mjs` to interrupt the renderer of a separate test application after a 73 mm edit reaches its recovery checkpoint. The test opens the copy from the restarted workspace and checks that the normal graphics preference was preserved. A checkpoint can miss changes made immediately before an interruption. Driver faults and performance still need testing across physical devices.

## Engineering Studio 0.14.5 displacement probe

Run `npm run test:analysis` for axial surface and interior displacement, bending sign and an out-of-mesh rejection. Run `node --test tests/arm.test.mjs` for coordinate mapping, historical readings and invalid project data. After a build, `npm run smoke -- --arm` exercises the probe using the [Kestrel case](analysis.md#compare-a-displacement-measurement), synthetic readings, report export and project reopening. The [demo video](arm-check.mp4) was captured on 0.14.3 before the probe was added. The [usability pilot](pilot/README.md) is for actual observed sessions.

## Engineering Studio 0.14.3 arm check

Run `node --test tests/arm.test.mjs` and, after building, `npm run smoke -- --arm`. Set `STUDIO_EXE` to exercise a packaged executable. The desktop test edits a material, runs a custom 8 N case, switches result fields, exports STEP and STL, reopens the studies, cancels a rerun and imports the STEP into a blank project. It checks single-solid volume and compares displacement and the first natural frequency after reimport. This tests consistency through export and import. The independent solver comparison and physical measurements are separate verification tasks.

## Engineering Studio 0.14.2 recovery

Run `node --test tests/recovery.test.mjs` for storage tests and `node tests/recovery.mjs` after building for the desktop test. Set `STUDIO_EXE` to a packaged executable to check that installation. The desktop test uses a new temporary profile, saves a box, exercises undo, edits its width twice and creates a second unsaved project. It interrupts only that instance and truncates the latest snapshot. After restart it checks that both projects appear, the 91 mm fallback opens, Save prompts for a separate file, and the original bytes remain unchanged. A final restart checks cleanup after explicit discard. These checks do not simulate disk failure or a power cut during a filesystem flush.

## Engineering Studio 0.14.1 stress

See the [static stress benchmarks](analysis.md) and [Windows, macOS and independent solver checks](https://github.com/PatilPranav13-coder/Engineering-studios/actions/runs/53119752503).

## Engineering Studio 0.12 verification

The build passed type checking, production bundling and 137 automated tests. Study tests cover old file migration, all four study records, rejected inputs and cross-type results, speed intersections, report content, units and combined assistant requests. The [simulation guide](physics.md) includes the reference geometry, numbers, units, assumptions, experimental source and reproduction commands.

**Numerical checks.** The local CAD-to-STEP pipeline produced the reference bar. End heating, internal power and a convection boundary reproduced the respective analytical end temperatures. Static preload reaction and buckling factor scaling passed. The two first bending modes differed from their beam references by less than 0.7%. The first column buckling load differed by 0.16%. The published steel-beam comparison is independent of those checks. The fine mesh differed from the measured frequencies by up to 13.04%. No experimental data were fitted to the model.

**Drone example.** For the 282.85 mm-wheelbase arm the thermal solution balanced 1.5 W input within 10⁻⁶ W. The first three constrained modes and buckling factors passed relative residual checks below 10⁻⁵. Mode animation shows slow, normalised motion. A real installed motor, fastening system and airframe can substantially change the results.

**Release verification.** The packaged Windows executable exercised the four study cases in both WebGL 2 and forced software rendering. Both runs verified boundary reassignment, thermal and flux fields, shape selection and animation, speed crossings, report export, saved summaries, reopening and cancellation. The WebGL run also used the bundled assistant to prepare three new studies and checked them in the saved file. Both application consoles were clean. The desktop shortcut and icon point to the new release. All 2,144 Windows ZIP entries matched the unpacked files. The Apple silicon and Intel bundles passed archive, architecture, permission and asset checks. Neither unsigned Mac archive has been launched here. Other GPUs and drivers still require testing. See [release hashes](../release/0.12.0/SHA256SUMS.txt).

## Engineering Studio 0.11 verification

Type checking, bundling and **131 automated tests** passed. New tests cover mixed units, independent wheelbase and propeller diameter, clearance sizing, selection edits, absolute placement, mathematical surfaces, transmission ratio, bus packaging and kernel volumes for a tube, bracket and engine block. Rejection tests cover invalid plan fields and invalid part references. The Ollama bridge used mocked responses. No live local generative or vision model was available.

**Windows assistant.** The release executable loaded the bundled MiniLM model and generated 47 solids with a four-view drawing. A 280 mm diagonal wheelbase and 127 mm propellers gave a 70.99 mm nominal gap. The test then used a 250 mm wheelbase, 185 mm propellers, 150 g extra payload and 5 N assumed thrust per motor. It detected swept-volume conflicts. Sizing for a 15 mm gap increased the diagonal to 282.85 mm. The resulting nominal gap was 15.01 mm. The test inspected the saved parameter values, study faces and total force, then undid the whole edit and verified that saving restored the original wheelbase.

**Solver check.** A separate test reloaded the [edited project](../examples/Kestrel%20185.estudio), regenerated the arm STEP and solved with the packaged solver. It retained the face signature, fixed one root plane and distributed 12 N across four bore walls. On 3,341 quadratic tetrahedra the predicted peak displacement was 0.97235 mm. Reaction along local Z was −12.0000000025 N. See [the full report](../examples/Kestrel%20185%20arm.txt). This isolated, homogeneous aluminium model assumes a fully restrained root. Fastener contact, fatigue, dynamics and flight qualification are outside the calculation.

**Distribution.** The packaged assistant workflow completed with clean consoles on Windows in WebGL 2 and forced software mode, including cancellation. The desktop shortcut and icon target were verified. The archive check matched all 2,144 Windows files against the unpacked build. Both unsigned Mac archives passed architecture, permissions, symlink, bundled asset and integrity checks. Native Mac launches and a wider GPU matrix remain untested. See [checksums](../release/0.11.0/SHA256SUMS.txt).

## Engineering Studio 0.10 verification

The build passed type checking, bundling and all 125 automated tests. The independent solver checks also passed. See the [study guide](analysis.md) for benchmark dimensions, assumptions, mesh sensitivity and limits.

- The axial bar matched the expected extension, stress, strain energy and support reaction. The two bending meshes matched the slender-beam reference within 1%.
- The Kestrel study used the actual CAD motor arm. Mesh refinement from 6 mm to 3 mm changed peak displacement by less than 1%. The peak equivalent stress varied between 58.98 MPa and 77.87 MPa. It is sensitive to restraints and discretisation.
- Halving the 10 N load halved peak displacement in the 4 mm model within the regression tolerance. The solver rejected incompatible selections and stale face signatures. Cancellation stopped the worker.
- The desktop workflow assigned faces, solved, switched result fields, exported a report, saved a numerical summary, reopened the study and cancelled another job. A missing transitive NumPy dependency surfaced in the initial packaged launch. The packager now preserves that module and runs an isolated numerical import check.

**Distribution.** The packaged 0.10.0 Windows x64 study test passed under both the default renderer and forced software rendering with clean application consoles. The desktop shortcut and its icon were verified. All 2,136 files in the Windows ZIP matched the unpacked build. The two unsigned macOS archives passed binary architecture, executable mode, dependency and archive integrity checks. The checks covered 2,621 entries per Mac ZIP. Native launch and numerical tests on Mac remain outstanding. See [release hashes](../release/0.10.0/SHA256SUMS.txt).

## Engineering Studio 0.9.1 verification

Type checking, production bundling, 120 automated tests and two additional callout tests passed. The Windows desktop shortcut points to the packaged 0.9.1 executable. The distribution [checksums](../release/0.9.1/SHA256SUMS.txt) cover all three platform ZIPs. All 92 files in the Windows ZIP matched the unpacked distribution. Both unsigned macOS archives passed metadata, executable mode, Mach-O architecture, symlink, CRC and bundled application file checks. Mac launch and a representative set of GPU and driver combinations remain untested.

- **[Assembly drawing](drawing.png)** — Open CASCADE projected all 47 Kestrel bodies into four views. Separate kernel runs also generated a section and an exploded view.
- **[Deck](drawing-part.png)** — The desktop workflow duplicated a sheet, changed its source, snapped to circular geometry, edited and removed annotations, exercised undo and redo, exported PDF, SVG and DXF and reopened the four-sheet project. The round trip retained two 40 mm dimensions, a Ø3.20 mm hole and a note. The packaged File menu example also reopened with the same diameter annotation.
- **[Parts list](drawing-list.png)** — [CSV](../examples/Kestrel%20parts.csv) totals 47 parts across 28 rows with an estimated mass of 394.788 g using the example densities. The A3 layout spans two pages.
- **Export checks** — The [deck PDF](../examples/Kestrel%20lower%20deck.pdf) rendered as one landscape A3 sheet. An independent ezdxf read and audit of the packaged [DXF](../examples/Kestrel%20lower%20deck.dxf) found 63 polylines, 19 text entities, millimetre units, zero errors and zero repairs.

**Windows runtime checks.** The 0.9.0 package completed the full desktop suite under WebGL 2 and forced software rendering. The 0.9.1 package repeated the drawing workflow under both renderers with CSV export, extended annotation checks and the revised DXF tables. Both runs finished with clean application consoles.

## Engineering Studio 0.8 verification

Type checking and production bundling passed. All 113 release tests and two additional drawing tests passed. Both packaged Windows workflows completed with clean application consoles using WebGL 2 and forced software rendering. The Engineering Studio desktop shortcut was updated and checked against the 0.8.0 executable and icon.

- **[Rotor motion](rotors.png)** — Four jointed rotors and four fixed caps follow the editable 47-body drone. A 45° command showed −45°, 45° and −45° on the other rotors. Both runs applied the pose, checked larger propellers, resized the frame and reopened the project. The STEP example retained 47 solids and 200,484.149785 mm³ within 0.000001 mm³.
- **[Reducer](gearbox.png)** — The desktop tests played and paused the 11-part reducer, validated −90° output at 180° input, checked the pose and exercised undo, redo and persistence. Changing the driven gear to 30 teeth produced −120° at the same input with no detected volume overlaps. The STEP example retained 11 solids and 206,572.060591 mm³ within 0.000001 mm³.
- **Geometry** — Open CASCADE found no overlap at 0°, 4.5°, 9°, 13.5° and 18° input on the default pair and detected a deliberately misaligned gear. Tests also cover an odd tooth count, frame units, cyclic references, nested movement, limits, copy and paste remapping, rotor height and stale saved transforms.
- **Rendering** — The initial spline model produced 283,866 and 1,230,970 triangles and the software run stalled. The replacement Bézier flanks reduced the two gear meshes to 4,840 and 9,560 triangles. The flank comparison sampled 1,001 points per side at seven tooth counts with a 0.00001 mm test threshold against the involute portion. It excludes the simplified roots and is independent of the coarser screen tessellation.
- **Range scan** — A new box and cylinder, joined with an X slider, flagged two of five samples. The desktop test previewed the −12.5 mm sample, checked overlap at −20 mm, changed to a fixed mate and moved the parent before detaching. Samples cannot establish continuous clearance.
- **Drawing proof** — `tests/projection.test.mjs` checks axes, projected extents, hidden bore edges and isometric visibility. The SVG generator compared projected spans against kernel bounds. The static drone measured 296.958 × 289.950 × 67.600 mm and the reducer 150 × 98 × 42 mm. The [two A3 pages](../examples/Assembly%20review.pdf) were rendered and visually checked. The drawing scripts remain outside the desktop package.
- **Distribution** — All 90 Windows ZIP files matched the unpacked distribution by SHA-256. Mac archives for Intel and Apple silicon passed architecture, runtime, symlink and asset checks. Digests are in `release/0.8.0/SHA256SUMS.txt`. Native Mac launch, signing and broader GPU coverage remain unverified.

# Engineering Studio 0.7 verification

Strict TypeScript checking, production bundling and 100 Node tests passed. The version 6 plate test explicitly checks that the reader upgrades only the version number and preserves the entire model. Both full Windows runs passed, using WebGL 2 and [forced software rendering](quad-software.png) with clean application consoles. The Windows desktop shortcut was updated and checked against the 0.7.0 executable and blue cube icon. Desktop tests use the packaged executable, isolated profiles and real disk writes. The test harness supplies file choices.

- **Assembly** — The [editable drone](quad.png) has 47 bodies in eight groups and 80 bindings. Both the manual creation of a linked arm and a parametric resize of the complete example are covered in `tests/quad.mjs`. The test exercises the [exploded view](exploded.png), checks the 36.777 mm gap, increases the propeller diameter to 185 mm, checks for [interference](conflict.png), undoes the edit, changes the wheelbase to 280 mm and verifies 57.99 mm after save and reopen. In the oversized case the app reported eight possible conflicts. This is a geometric check only.
- **Inspection** — `tests/inspection.mjs` measures a 30 mm edge and vertex separation, 600 and 750 mm² faces and 90° between normals. Two boxes go from an 8 mm gap to 5,000 mm³ overlap. The [plate section](section.png) has 14,696.159 mm² area. Additional tests exercise transformed solids, curved features, centroidal inertia and mass with inherited density.
- **Exchange** — `tests/fileio.mjs` imports a [STEP plate](imported.png) of 58,784.638 mm³, assigns 2,500 kg/m³ and confirms 0.1469616 kg after reopening. Both STL and OBJ returned a box of 15,000 mm³. A malformed STL was rejected without changing the model. `desktop/quad.mjs` regenerated the example and measured 200,484.149785 mm³ across 47 solids with less than 0.000001 mm³ change after STEP reimport. The separate `--drone-import` test opened the native example, switched from assembly review to the original arm's properties, then imported the STEP example through File, saved a 1,245,573-byte project and [reopened all 47 bodies](drone-import.png).
- **Packages** — All 90 files in the Windows ZIP matched the unpacked distribution by SHA-256. Both macOS 13+ development archives passed runtime checksum, asset, architecture and symlink checks. Digests are in `release/0.7.0/SHA256SUMS.txt`. Mac execution, signing and notarization remain pending. The Windows renderer tests cannot establish support for every graphics card.

# Engineering Studio 0.6 verification

Strict TypeScript checking, production bundling and all 75 Node tests passed. Both packaged Windows desktop runs passed with clean application consoles, using WebGL 2 and forced SVG software rendering. The Windows desktop shortcut points to the 0.6.0 executable and retains its blue cube icon.

- `tests/parameters.test.mjs` covers unit arithmetic, cycles, malformed links, stale samples, all seven equation modes, CAD wire refitting, shape rebuilding, ID migration, undo and dependency ordering. It uses PlaneGCS and Open CASCADE.
- `tests/history.mjs` opens a copy of the [plate array](../examples/Parametric%20plate%20array.estudio). Two 120 × 70 × 8 mm plates measured 117,569.276 mm³. A [parameter edit](parameters.png) to 140 mm length, 9 mm thickness and three instances produced a width of 80 mm, bore of 35 mm and spacing of 155 mm. The [result](history.png) measured 267,106.284 mm³. Both values agree with the analytical volumes including four mounting holes and rounded corners on each plate.
- The packaged app rejected a cyclic formula, fractional count, invalid reorder and direct overwrite of a driven dimension. It tested independent reordering, replacing a pattern source with a box, undo, redo, suppression, automatic branch pausing, rollback, save, reopen, roll forward, recompute, equation symbols and linked copies. It also created a parameter and linked it to a cylinder from a blank project.
- All 88 files in the Windows ZIP matched their unpacked copies by SHA-256. Both macOS 13+ archives passed runtime, architecture, archive, symlink and asset checks. The three digests are in `release/0.6.0/SHA256SUMS.txt`. The Mac builds remain unsigned and untested on a Mac. GPU coverage is limited to the available Windows workstation and its software fallback.

# Engineering Studio 0.5 verification

The production bundle, strict TypeScript check and 66 Node tests passed. The packaged Windows x64 application passed the desktop suite in WebGL 2 and forced SVG software mode with no application console errors. The Engineering Studio desktop shortcut was read back after saving to verify the executable and custom icon.

- `tests/modelling.test.mjs` exercises the modelling families with Open CASCADE. Tests cover profile handling, geometry checks, dependency errors and STEP round trips. The primitive tests include cone, torus and prism meshes.
- `tests/features.mjs` uses the real desktop app with file dialogs directed to test paths. It rejected zero depth, showed a live [extrusion preview](extrusion.png), extruded a plate by 8 mm and resized the original sketch to 120 × 60 mm. The test then selected a face and drilled a 30 mm bore. Four 8 mm holes and 6 mm corner radii gave the expected [finished volume](machined.png) of 50,089.416 mm³. Undo, redo, save, reopen, STEP export and protection against deleting a required input passed.
- The separate [editable example](../examples/Machined%20flange%20plate.estudio) measures 120 × 70 × 8 mm with 6 mm corner radii, four 10 mm mounting holes and a 30 mm bore. The calculated volume and the volume after reimporting its [STEP file](../examples/Machined%20flange%20plate.step) both round to 58,784.638 mm³. The solid has 15 faces.
- `release/0.5.0/SHA256SUMS.txt` contains the three archive digests. The macOS 13+ Intel and Apple silicon bundles passed archive integrity, runtime checksum, architecture, symlink and packaged asset checks. They remain unsigned and untested on native Mac hardware. The two graphics paths were exercised on one Windows workstation. Broader driver coverage remains unverified.

# Engineering Studio 0.4 verification

The packaged Windows x64 build passed the full desktop workflow in WebGL 2 and forced SVG software mode with no application console errors. TypeScript and all 53 Node tests passed. The release archives and SHA-256 digests are in `release/0.4.0`.

- The solver tests run the installed PlaneGCS WASM binary. They cover all 15 required constraint families, signed X and Y distances, mixed systems, redundant and conflicting dimensions, DOF, solver recovery, driving dimensions, temporary edit constraints, copy remapping, validation and project migration.
- In the desktop app, an unconstrained circle started with 3 DOF. Fixing its centre left 1. A radius of 7.5 mm reduced this to zero. A conflicting 8 mm diameter was rejected. A 15 mm diameter was flagged as redundant. Removing it, undoing and redoing restored the expected states.
- The packaged application changed the plate width via a clickable canvas dimension, changed the diameter through the constraints list and changed the height in the regular inspector. The file check verified all four radii and the upper right hole centre. Closing the project and reopening it retained 15 constraints and zero DOF.
- The [example generator](../desktop/driven.mjs) solved a 120 × 70 mm plate with four equal 10 mm bores and checked five closed wires and 8,054.938070 mm² of net area with Open CASCADE.
- Both Mac archives passed the package builder's runtime checksum, CPU architecture, permission, symlink and content checks. No native macOS launch or graphics card matrix was available. See [solver limits](constraints.md) and [notices](../NOTICES.md).

[Constraint editor](constraints.png) · [Editable example](../examples/Constrained%20mounting%20plate.estudio)

# Engineering Studio 0.3 verification

Strict TypeScript checks and 40 automated tests passed. The packaged Windows x64 build passed the full Electron test in WebGL 2 and forced SVG software rendering with no application console errors.

- The desktop workflow creates a face sketch on a translated box, enters 0.2 in and verifies a 5.08 mm radius. It checks the example, edits 100 mm to 11 cm, undoes the edit, draws and deletes a snapped line, exports STEP, writes the project, closes it, reopens it and repeats the profile check.
- The plate generator in `desktop/plate.mjs` verified 5 closed wires, 0 open wires, 410.230077 mm of boundary length and 5,768.035406 mm² of net area. The reimported STEP file contained 12 edges. Another test verified the rotated profile on a translated YZ plane. The importer and exporter both use Open CASCADE.
- Geometry tests cover disconnected input order, self-intersections, invalid dimensions, analytic curves, interpolated splines, line operations, snaps, joined corners, planar face frames and equation projection. Referenced equations cannot be deleted while linked.
- Both macOS archives passed runtime checksum, binary architecture, executable mode, symlink, integrity and application file checks. Mac execution, signing, notarization and wider graphics testing are outstanding. Release archives and hashes are in `release/0.3.0`.

[Sketch editor screenshot](sketch.png) · [Editable example](../examples/Mounting%20plate.estudio) · [STEP profile](../examples/Mounting%20plate.step)

# Engineering Studio 0.2 verification

The production build passed strict TypeScript checking and all 30 tests. The final packaged Windows x64 application passed the extended Playwright workflow in both WebGL 2 and forced SVG software mode. Both final runs completed without application console errors. The earlier cache warning came from opening another instance with the same Electron profile. Desktop tests now use independent profiles.

## New checks

- All seven equation modes create, render and reopen. The suite checks implicit circle and ellipse residuals, contour separation, domain gaps, units, reference planes, adaptive refinement, equation history, triangle coordinates and migration of an earlier Cartesian document.
- The desktop workflow builds an analytic circle, exports STEP, edits its radius from 10 to 12 mm and checks the resulting 452.389 mm² area. A disconnected replacement fails and preserves the prior model. The test also verifies a 3D wire, all remaining equation modes, history recall and reopening the [coil example](../examples/Coil%20layout.estudio).
- A duplicate save target across two tabs is rejected before writing. The test reopens the original file to verify it still contains all five objects, then saves the six-equation document at a distinct path.
- The kernel tests check independent positions on a fitted helix, the length of its reimported STEP geometry, the plane and radius of a rotated analytic circle and a planar face made from an implicit ellipse.
- The example generator compared the length of its exported and reimported coil path with the analytic result. The difference was 0.008885 mm over 441.63814 mm. Its peak sampled position error was 0.000955 mm. Details and sampling caveats appear in the [Equation Designer guide](equations.md).
- Both Mac archives passed runtime checksum, binary architecture, executable permission, symlink, archive integrity and app file comparisons. A native Mac run, signing, notarization and a wider graphics hardware matrix remain pending. Release files and digests are in release/0.2.0.

[Coil inspector](coil.png) · [Helix preview](helix.png) · [Parametric surface](surface.png)

# Engineering Studio 0.1 verification

The local Windows x64 production build passed strict TypeScript checking and 16 Node tests. Dependency audit reported zero known vulnerabilities in the installed dependency tree.

Both the packaged executable with WebGL 2 and the same executable with `--software` passed the expanded Playwright workflow. The application console and Electron process log showed no application errors in the final runs. STEP transfer statistics were expected. There is no HTTP backend to start or inspect.

The tests created and measured geometry, edited dimensions, exercised undo and redo, translated a box, picked its face, edge and vertex, changed camera and display settings, created three primitives, isolated a multi-selection and restored visibility. They stored y = x^2 on [−4, 4] with 101 samples and y = sin(x) with 301 samples. They saved, closed and reopened a real file, checked its contents, reopened the equation editor and exported STEP. Only the operating system dialog responses were replaced with deterministic test paths.

The initial runs exposed ambiguous field labels, an obscured equation preview and a stale transform during vertex selection. The current screenshots and regression tests reflect those fixes.

The Windows executable was also started outside the test harness and reported a responsive bearing flange window. The Mac arm64 and x64 ZIPs passed archive CRC checks, CPU header, symlink and executable-mode checks, and app file comparisons. The current macOS workflow extracts and runs the packaged application. The Windows-assembled ZIPs need separate on-device checks. These unsigned builds are intended for local development. For current stress checks, see the [analysis benchmarks](analysis.md). Broad graphics hardware compatibility remains unverified.

Release archive digests are recorded in `release/SHA256SUMS.txt`.
