# Engineering Studio

Engineering-studios is a platform to design models, assemble prototypes and test engineering assumptions on your desktop.

![Start screen with project actions and the Kestrel X4 example](docs/start.png)

## Start a project

**First time using CAD?** Choose **Plate tutorial · 2 min** on the start screen or in **Help**. Follow the blue targets to draw a plate with two holes, give it thickness and export STEP. [See the tutorial](docs/sketch.md#first-plate).

Engineering Studio runs in a desktop window. Opening the HTML file in a browser skips the desktop services. The public download is still the [older Windows preview](#windows-preview-and-crash-recovery). The tutorial and updated arm tools are in 0.15.0. Signed Windows and Mac installers are pending.

- **New design** opens a blank workspace. Choose **Draw a sketch** or **Add a box** to make your first part.
- **Open project** resumes a saved design. **Import model** puts STEP, STL or OBJ geometry in a separate project. To add geometry to the current project, use **File → Import STEP, STL or OBJ**.
- **Design with AI** opens the optional assistant. You can work manually without setting it up.
- **Try arm check** walks through a drone arm test. **Explore assembly** opens the whole editable quadcopter.

Press **Ctrl+K** on Windows or **Cmd+K** on Mac to find a tool by typing a task such as move, stress or 3D print. Use the arrow keys to choose a result, then press **Enter**. To revisit these choices, select **Start** or **Help → Start screen**. Clear **Show on startup** to go straight to the workspace next time.

The application is a local desktop CAD workbench for Windows and macOS. Open the four-part bearing flange example, edit dimensions, create basic solids and plot curves and mathematical surfaces. Convert suitable curves into Open CASCADE wires and export them to STEP. Save editable projects as `.estudio` files. No account, Python service or AI key is needed.

[Parameters and history](docs/history.md) · [Editable array](examples/Parametric%20plate%20array.estudio) · [Solid modelling](docs/solids.md) · [Machined plate](examples/Machined%20flange%20plate.estudio) · [Constraint guide](docs/constraints.md) · [Constrained plate](examples/Constrained%20mounting%20plate.estudio) · [Sketching guide](docs/sketch.md) · [Mounting plate](examples/Mounting%20plate.estudio) · [Workspace screenshot](docs/workspace.png) · [Equation Designer screenshot](docs/equation.png) · [Verification](docs/verification.md) · [Equation Designer guide](docs/equations.md) · [Coil layout](examples/Coil%20layout.estudio)

## If the model flickers or goes blank

Open **View → Graphics settings**, click the graphics mode at the bottom of the window or search for **GPU** with Ctrl+K or Cmd+K. Choose **Software** to switch immediately and remember the choice on this computer. Large assemblies can be slower in software mode, with simpler shading and less precise edge visibility. Geometry, analysis and exports stay the same.

**Automatic** tries WebGL 2 and falls back to software if the connection drops. Your model and camera stay in place. Select **Retry WebGL** to try again. If the entire workspace restarts after a crash, look in **Recover projects** and choose **Open copy** for any unsaved work. The restart uses software for this session.

If you cannot reach the settings, start the app with `--software` to disable Electron hardware acceleration and force the software viewport for that launch. [See the graphics dialog](docs/graphics.png).

## Check a drone arm offline

**For your own STEP arm in 0.14.7**, choose **Import model**, then **Check drone arm** in the properties of the selected solid. The app previews the mesh in a fresh study. Hover over a suggested mount to see the exact faces before choosing them. Select **Review motor load** to check the material, force direction and speed range. See [selecting mounting faces](docs/analysis.md#select-mounting-faces-on-your-own-arm) for limits and manual controls.

![Previewing four motor holes on an imported STEP arm](docs/arm-mount.png)

Open **File → Drone arm study → Arm check**. Confirm the material, motor force and speed range. **Run arm check** compares stress, displacement and the first three natural frequencies on three meshes. Switch between **View vibration** and **View stress** without solving again. Choose **Export study part** to save the arm alone as STEP or STL. The sample's peak stress changes substantially with the mesh. Review the [workflow and limits](docs/analysis.md) before interpreting the results.

[Watch the Kestrel arm check](docs/arm-check.mp4) · [Run the usability pilot](docs/pilot/README.md) · [Contributing](CONTRIBUTING.md)

From version 0.14.5, open **Displacement probe** in the right panel of a static study. Set a location before solving to compare signed motion across meshes. You can record up to three measurements and save the comparison with your project. See [point measurements](docs/analysis.md#compare-a-displacement-measurement).

Choose **Refine here and rerun** to concentrate elements at the marked surface peak and repeat the checks. Hover over a face label to see which area it refers to. The **Advanced** section contains strain and equilibrium details. [See the refinement example](docs/analysis.md#refine-the-marked-peak).

## Read the mesh changes

Version 0.14.8 shows how much each result changed on the first and second mesh refinements. Displacement, peak stress and surface stress each have a separate check. Use **Compare axis** to inspect signed motion at a probe. The [mesh guide](docs/analysis.md#read-the-mesh-changes) explains how to interpret a limit, a direction change or an unavailable percentage.

[Download the 8 N example project](examples/Kestrel%20X4%20-%20probe.estudio) · [Read the 8 N stress report](docs/kestrel-stress.txt) · [See the 10 N guided example](docs/mesh-changes.png)

[Compare the arm with CalculiX](docs/arm-reference.md) on three meshes. The check covers probe motion, motor hole displacement and stress across the surface. The saved arm's peak stress still varies by 44% on the final refinement.

### Check the motor speed range

In **View vibration**, open **Frequencies by mesh** to see how much the predictions move. Engineering Studio 0.14.10 flags a crossing that shifts across either end of the selected speed range, even when each frequency change is small. [See the Kestrel example](docs/analysis.md#check-the-speed-range) or [read the vibration report](docs/kestrel-vibration.txt).

## Static stress update

**Recompute static studies saved before 0.14.1.** Older results sampled stress at element centres and could understate bending stress. Select **Check convergence** to compare three meshes. The [verification guide](docs/analysis.md) explains the corrected method, local refinement, cantilever tests and limitations.

## Windows preview and crash recovery

[Download the unsigned 0.14.1 Windows x64 preview](https://github.com/PatilPranav13-coder/Engineering-studios/releases/tag/v0.14.1-preview.1). That preview includes the stress correction. Recovery requires a build from 0.14.2 or later.

Applied changes in each unsaved tab are copied to the local application profile. **Recovery ready** means the latest changes have been written. If a recovery warning appears, save manually and check disk space and permissions before retrying. Continue to save your own project files. Unapplied previews, undo history and changes still being written can be lost.

After an interruption, choose **File → Recover projects** or the recovery button at the bottom of the workspace. **Open copy** loads the most recent intact snapshot as an unsaved tab. Choose a new filename when saving. If the latest snapshot is damaged, the dialog identifies the earlier copy. Closing the dialog keeps the copies. Saving, undoing to the saved state or confirming a discard clears the associated snapshots. Copies are ordinary, unencrypted project data in the local profile.

## Installer builds and updates

See the [native installer guide](docs/installers.md) for Windows MSIX and macOS PKG verification, certificate requirements and release checks. From 0.14.4, **Help → Software updates** shows the available update options. Automatic downloads require a signed release installation and are off by default.

## Launch from source

This repository contains source, examples and tests. Install Node.js 26, npm and uv, then run the following commands from the project directory.

```sh
npm ci
npm run setup:assistant
npm run setup:analysis
npm start
```

On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`. After setup, `npm run package` builds for the current operating system and CPU. The generated `release` directory is local. To run a built application with software rendering use `npx --no-install electron . --software`.

Linux x86-64 developers can run the numerical solver from source. On Ubuntu install libGLU (package `libglu1-mesa`) and run `npm run setup:analysis` followed by `npm run test:physics`. This uses the Linux Python runtime in a separate cache. Desktop packaging and support target Windows and macOS.

## Local packages

- **Windows x64** — Open `release/0.15.2/Engineering Studio-win32-x64/Engineering Studio.exe`. Keep the directory together. For PCs that fail to initialize a GPU, start the same executable with `--software`.
- **macOS** — Build on the target Mac to produce a native app under `release/0.15.2`. The macOS CI job extracts its ZIP and uses the restored app for desktop tests. Development bundles are unsigned and macOS may block them. Signing, notarization and installation tests on end-user devices are pending.


## Run the drone simulation lab

Open **File → Drone simulation lab** and choose **Solve thermal**. Inspect the surface temperature and heat balance. Choose the vibration case, solve for modes and select **Add speed sweep**. Two further cases test buckling under compression and static bending. The assumptions and numerical checks are in the [simulation guide](docs/physics.md). Open [the saved studies](examples/Kestrel%20simulations%20solved.estudio) or [the two-mesh experimental comparison](examples/Steel%20cantilever.estudio) through **File → Open**.

For pressure-driven flow around a support pin, open **File → Controller cooling duct** and choose **Solve flow**. The [cooling guide](docs/flow.md) covers velocity, pressure, temperature, section export and numerical checks.

Files saved with this build use project version 12. Previous files are upgraded in memory. Use **Save as** to keep an old-format copy.

## Build with optional assistance

[Open the revised drone project](examples/Kestrel%20185.estudio) · [Arm study report](examples/Kestrel%20185%20arm.txt) · [Preview screenshot](docs/assistant.png)

Click **Assistant** or press **Ctrl+Shift+J** (Command+Shift+J on Mac). Choose **Quadcopter**, build the preview and turn on **Sweeps**. Inspect the dimensions before opening it in a new tab. Refine the preview or use **Edit project** later. For supported parts, examples, local image input and limitations see the [assistant guide](docs/assistant.md).

## Test a solid under load

Choose **File → Drone arm study → Solve static**. The bundled example fixes the end of a Kestrel arm and applies a total of 10 N through four mounting holes. Inspect displacement, von Mises stress or principal strain. Select **Report** for a numerical record. These are illustrative load and material assumptions.

Use **Analysis** or **F6** on your own solid. Generate a mesh, select fixed and loaded faces, enter a total force in newtons and run the study. The packaged solver runs locally. **Apply studies** stores settings and run summaries in the project. Save with Ctrl+S or Command+S.

[Analysis guide](docs/analysis.md) · [Kestrel arm study](examples/Kestrel%20arm%20study.estudio) · [Example report](examples/Kestrel%20arm%20report.txt)

## Test a mechanism

Choose **File → Gearbox example → Play motion**. Pause, enter 180° of input travel and check the −90° output. **Check pose** runs interference checks on the preview. **Apply pose** saves it to the model history. Changing **Output_teeth** to 30 in **Parameters** updates the ratio and shaft spacing. Use **J** to create fixed, revolute and slider joints on your own parts. A range scan checks selected positions for overlap.

To track a point, choose **Joints and motion → Motion study**. Enter the local coordinates and stroke duration, run the study and move the time slider to inspect speed and acceleration.

[Joint and motion guide](docs/motion.md) · [Editable reducer](examples/Spur%20reducer.estudio) · [STEP solids](examples/Spur%20reducer.step)

## Create technical drawings

Open **File → Drone drawings** and select **ES-002** for the dimensioned deck. Use **D** or **Drawing** on any project with solids. Choose a view, snap to a feature, add a dimension and export the current sheet to PDF, SVG or DXF. **Apply sheets** keeps them in the project. Save to disk with Ctrl+S or Command+S.

[Drawing guide](docs/drawing.md) · [Four-sheet project](examples/Kestrel%20X4%20drawings.estudio) · [Parts CSV](examples/Kestrel%20parts.csv) · [Lower deck PDF](examples/Kestrel%20lower%20deck.pdf)

## Review assembly drawings

The [two-page A3 proof](examples/Assembly%20review.pdf) contains the [quadcopter](examples/Kestrel%20X4%20assembly.svg) and [gearbox](examples/Spur%20reducer%20assembly.svg) in four views. These sheets come from the development tools. Run `node desktop/sheets.mjs` to regenerate the SVGs from the two example projects and `node desktop/print-sheets.mjs` to print them locally to PDF with installed Edge on Windows or Chrome on Mac.

## Review a drone assembly

Open **File → Quadcopter example**. Try **Check interference**, then set **Prop_Diameter** to `185 mm` in **Edit parameters**. Check again to see eight potential conflicts. Undo and increase **Wheelbase** to `280 mm` to see the arms and motors reposition. The **Assembly** button (**A**) shows an exploded view, mass estimate and centre of mass. Press **J** to preview the coupled rotors. The example covers geometry and kinematics only.

[Drone guide](docs/drone.md) · [Editable assembly](examples/Kestrel%20X4.estudio) · [STEP file](examples/Kestrel%20X4.step) · [Inspection](docs/inspection.md) · [File exchange](docs/exchange.md) · [Feature gaps](MILESTONES.md#drone-workflow-audit)

To start from scratch, use **Insert** to create a frame plate, motor arm, motor, propeller or rounded box. **Ctrl+D** creates a linked copy of the selected part. Place it independently and edit the original dimensions to change them all. Use **Measure** to check a section, set a density or compare two bodies. **File → Import STEP, STL or OBJ** adds solid components to the current project.

## Try parametric modelling

Choose **File → Parametric plate array** and select **Plate array**. Click **Parameters**, change Length to `140 mm` and Copies to `3`, then apply. The sketch, bore and array update together. Click **Measure** for volume and area. Select **Centre bore** and try **Suppress**, then **Resume**. The [history guide](docs/history.md) covers linking dimensions and equation expressions, replacing feature inputs, rollback and recomputing.

## Build a solid

Start a new project. Press **S**, choose **Constrained plate**, then **Finish sketch**. Press **X**, enter a depth of 8 mm and choose **Apply extrude**. Press **B** to access the other solid tools. The [modelling guide](docs/solids.md) covers face and edge picks, adding holes and testing a model after changing its sketch.

After testing the Windows package, run `& .\desktop\shortcut.ps1 -Version 0.15.2` with the corresponding version to install or update the shortcut. The script refuses to replace an unrelated shortcut.

## Try driving dimensions

Create a new project, press **S** and choose **Constrained plate**. Click the width label, type `12 cm` and press Enter. The four holes keep their corner offsets. Select the diameter label and enter `10` to resize all four holes. The top link button toggles the constraint panel and reports remaining degrees of freedom. See the [guide](docs/constraints.md) for supported relationships and limits.

## Try the sketch editor

Create a new project and press **S → Mounting plate → Check profile**. Select the rectangle to edit its width, height and corner radius. Click **Finish sketch** and save. Double-click the sketch in the model browser to reopen it. Use **Export sketch STEP** for curve exchange. To draw on a part, pick a planar face before pressing S. The [sketching guide](docs/sketch.md) walks through creating the same profile by hand.

## Try the design workflow

1. Start in the bearing flange example. Select the housing, change its height in Properties and press Enter. Use Measure to check the exact solid's surface area and volume. Each component has independent dimensions. Adjacent parts do not automatically resize to match.
2. Use **File → New project**. Choose Box, Cylinder or Sphere. Edit dimensions, position, rotation and colour. The tree eye changes visibility. Shift-click selects more objects. Right-click for actions. Undo and redo affect the current document.
3. Drag to orbit, middle or right drag to pan, and scroll to zoom. Press F to fit, Shift+F to fit the selection and 1 to reset. Use the view cube or direction menu for standard views. P switches projection. The scale bar refers to the target plane. Click empty space to edit the project name.
4. Press E for **Equation Designer**. Try `y = x^2` with bounds −4 and 4 and 101 samples. Click **Add curve**. Repeat with `y = sin(x)`. The preview isolates the current curve and uses equal XY scales. Fit all to see the rest of the model. Double-click a curve row to change its expression, bounds or sample count.
5. Save with Ctrl+S or Command+S. Close the tab and reopen the file with Ctrl+O or Command+O. The project stores both definitions and sampled points. The undo stack and camera are session state. Use **File → Export STEP** for precise visible solids only. For curve exchange, select an equation and use **Build CAD wire → Export wire STEP**. Definitions, display colours and editable history stay in the native project.

## Development and checks

| Command | Purpose |
| --- | --- |
| `npm test` | Drone, assembly, exchange, inspection, kernel, modelling, parameter, history, sketch, constraint, equation, validation and document regression tests |
| `npm run build` | Strict type check and production bundle |
| `npm run smoke` | Launch Electron with Playwright and use the real file bridge. Only dialog choices are stubbed. Writes test output in .artifacts |
| `npm run setup:assistant` | Verify the pinned on-device model and compute the language index |
| `npm run smoke -- --assistant` | Build the drone, refine its rotor gap, prepare the arm mesh and undo the changes |
| `npm run setup:analysis` | Download the private analysis runtime and pinned solver wheels with uv |
| `npm run test:physics` | Check heat transfer, vibration modes and buckling against analytical references |
| `npm run smoke -- --physics` | Exercise four study types, field views, speed sweep, reports and project persistence |
| `node tests/experimental.mjs` | Compare steel-beam modes with published measurements and simulation results |
| `node tests/graphics.mjs` | Check graphics fallback, camera, picking, undo and saved preferences across launches |
| `node tests/viewport-recovery.mjs` | Interrupt an isolated test renderer and reopen a saved checkpoint in software mode |
| `node tests/plate-tutorial.mjs` | Draw the plate, check holes and volume after STEP reimport, and test empty Extrude |
| `node tests/arm-help.mjs` | Verify peak refinement, paired results, face highlighting and missing solver guidance |
| `node tests/start.mjs` | Check the start screen, STEP import, suggested faces, undo and guided arm check |
| `npm run smoke -- --arm` | Compare an editable arm with its reimported STEP solid through stress, vibration, measurements and export |
| `npm run test:analysis` | Check axial extension, bending, actual arm geometry, stale selections and cancellation |
| `npm run smoke -- --analysis` | Exercise the study editor, face assignment, report, saved summary and cancellation |
| `npm run smoke -- --trajectory` | Exercise two motion profiles, scrub the 3D path and verify CSV and report exports |
| `npm run smoke -- --motion` | Play the gearbox, resize it, check a slider stroke and create a rigid attachment |
| `npm run smoke -- --drawing` | Create and reopen the four-sheet drone example and export a dimensioned deck to PDF, DXF and SVG |
| `npm run smoke -- --quad` | Exercise the editable quadcopter, interference scan, parameter changes and linked arms |
| `npm run smoke -- --drone-import` | Open the two Kestrel example files and check STEP persistence |
| `npm run test:flow` | Check pressure-driven duct flow on two meshes |
| `npm run smoke -- --flow` | Check cooling sections, export and persistence |
| `npm run smoke -- --software` | Run the same workflow without WebGL |
| `npm run package` | Build the native application for the host OS and CPU in release |
| `npm run format` | Format source and tests |

The desktop checks require a graphical session. Set `STUDIO_EXE` to an absolute packaged executable path to test a release build. The workflow in `.github/workflows/desktop.yml` targets Windows and macOS.

For local macOS archive assembly from Windows, first run `npm run setup:analysis -- --mac` and `npm run package`, then `node desktop/mac_download.mjs` and `python desktop/mac_archives.py` with Python 3.11 or newer. On Windows run `python desktop/windows_archive.py` once after packaging to build the Windows ZIP and generate release checksums. The scripts verify the official Electron archive checksums, preserve symlinks, check each CPU header and compare the packaged app files with the build. These are development archives. Review the [Electron signing guide](https://www.electronjs.org/docs/latest/tutorial/code-signing) and [notices](NOTICES.md) before distribution.

## Limits

The workspace uses millimetres, degrees for rotations and radians for functions. Each project supports 128 entities and 16 MiB. Cartesian curves contain 8–4,096 requested samples, with invalid points dropped and detected gaps split. Sampling can miss narrow discontinuities and rapid oscillations. The viewport displays sampled curves. The CAD wire command creates analytic circles, fitted cubic Bézier wires or implicit contour polylines. Mathematical surfaces are triangle meshes. Face, edge and vertex picks refer to the current tessellation. The software renderer can show faceting and depth artifacts and slow down on large meshes.

The local solvers cover steady heat transfer, linear static elasticity, constrained vibration modes and linear buckling of a single connected solid. Fluid studies cover steady laminar flow with wall heating. Motion studies calculate prescribed rigid-body kinematics. Arbitrary engineering synthesis, flight analysis and manufacturing certification remain outside this release. See [architecture](ARCHITECTURE.md), [milestones](MILESTONES.md) and [runtime notices](NOTICES.md).
