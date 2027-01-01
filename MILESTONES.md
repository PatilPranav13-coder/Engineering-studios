# Desktop milestone tracker

Version 0.1 delivered the initial desktop foundation. Version 0.2 extends phase 3 with seven equation modes, curve conversion, CAD wire exchange and editable history. Version 0.3 adds the 2D sketch editor and checked wire export. Version 0.4 adds a dedicated constraint solver. Version 0.5 adds kernel solid features and linked inputs. Version 0.6 introduces parameter formulas and editable feature history. Version 0.7 adds solid inspection, file exchange and assembly review with an editable quadcopter. Version 0.8 adds jointed motion, sampled collision checks and a parameter-driven gearbox. Version 0.9 adds interactive drawing sheets and parts lists. Version 0.10 adds local static structural studies. Version 0.11 adds optional on-device language matching, checked CAD proposals, editable assembly starters, rotor clearance sizing and motor arm study preparation. Version 0.12 adds steady thermal, modal and linear buckling studies, rotor speed screening and a published cantilever comparison.

| Phase | Implemented | Verification and limits |
| --- | --- | --- |
| 0 · Engineering foundation | Local Git repository, typed document and worker contracts, OCCT integration, automated tests and CI definition | Analytic volumes, through-cut, union, fillet, invalid geometry, transformations and STEP round trip tested. No remote repository or hosted CI run. |
| 1 · Workspace | Desktop menus, toolbars, project tabs, resizable panels, themes, shortcuts, console, command search, context menus, editable properties and undo/redo | Native save and reopen tested with actual files. Solid tools are accessible from the toolbar and command search. |
| 2 · Viewport | Orbit, pan, zoom, fit, reset, projections, six standard directions and isometric, view cube, grid, axes, shading, solid, transparency and wireframe, selection and visibility | Windows desktop tests exercise transformed face, edge and vertex picks, multi-selection and isolation. Software fallback has visual limitations. Broad driver testing and native Mac runs are pending. |
| 3 · Equation Designer | Cartesian, implicit, parametric 2D/3D, polar and two surface modes. Live preview, ranges, adaptive curve refinement, units, planes, width, visibility and equation revisions. CAD conversion and wire STEP export. | Analytic circles, fitted cubic Bézier wires and interpolated contour polylines are checked by OCCT. Area and length verified for representative profiles. Surface meshes remain sampled. See [guide](docs/equations.md). |
| 4 · Sketch environment | Planar sketching, face snapshots, live projected equation guide, 11 drawing tools and construction geometry, numeric placement and editing, transforms, snapping, profile checks, file persistence and STEP wires. | Verified the mounting plate and its net profile area. Trim, extend and split target lines. Corners work on rectangles and joined lines. Some snap calculations use display samples. See [guide](docs/sketch.md). |
| 5 · Constraint engine | PlaneGCS worker, 15 relation types plus signed X and Y offsets, driving dimensions, degrees of freedom, redundancy, conflict handling, save and reopen. | Verified plate resizing, equal diameters, corner offsets, solver recovery and direct dimension edits. Arc tangency uses supporting circles. Local counts exclude explicit shape parameters such as rectangle orientation. See [guide](docs/constraints.md). |
| 6 · Solid modelling | Six primitives, profile-based operations, solid Booleans, split and combine, edge blends, shell, draft, planar face offsets, drilling, thread stud, reinforcements and patterns. | Verified representative analytic volumes, rebuilds, preview gating, face selection and STEP round trips. Indexed topology can change after edits. Patterns remain groups. See [guide](docs/solids.md) for operation-specific limits. |
| 7 · Parametric history | Editable ordered features, typed parameter formulas, equation symbols, linked constraints, dependency checks, input replacement, suppression, rollback, reorder and recompute. | Tested plate array resizing, graph validation, restore, undo, parameter-linked copying, input replacement and persistence. Face and edge IDs are still positional. See [guide](docs/history.md). |
| 8 · Inspection | Point, edge and face measures, angles, radii, diameters, surface and volume, density, mass, inertia, bounds, sections, body gaps and overlap. | Checked transformed solids, curved features and sections. Free picks are approximate. Geometry validation cannot establish manufacturability. See [inspection](docs/inspection.md). |
| 9 · File exchange · partial | Native format v10, STEP, STL and OBJ solid import and export. | STEP round trip preserved all 47 drone solids. Mesh inputs require closed shells. See [limits](docs/exchange.md). |
| 10 · Assemblies · partial | Groups, instances, hierarchical fixed, revolute and slider joints, frame alignment, coupled motion, exploded views, visible mass and pose and range checks. | [Quadcopter](docs/drone.md) and [gearbox](docs/motion.md) exercise moving assemblies. Frame offsets use numbers or formulas. Closed kinematic loops, face-based mates and continuous collision checks remain open. |
| 11 · Drawings | [Editable sheets](docs/drawing.md), standard projections, sections, details, auxiliary and exploded views, dimensions, annotations, parts lists, title blocks and PDF, DXF, SVG and CSV output. | Projected picks need review after geometry changes. Drawing symbols have no tolerance semantics. Batch printing and associative reattachment remain open. |
| 12 · Simulation · partial | [Single-solid static analysis](docs/analysis.md), automatic volume meshing, face supports and distributed forces, displacement, stress and strain fields, study histories and reports. [Thermal, modal and buckling](docs/physics.md) studies with rotor frequency screening. | Analytical tests and a published vibration comparison. Contact, transient heat, nonlinear, fluid and fatigue solvers remain open. |
| 13 · Specialist tools · early example | Editable frame plates, arms, motors, rounded boxes and propellers. | Simplified mechanical geometry only. No flight analysis. |

## Drone workflow audit

| Design task | What got in the way | Available in 0.12 | Remaining work |
| --- | --- | --- | --- |
| Reuse an arm | After a length edit from 105 to 108 mm, a pasted arm stayed at 105 mm. | Linked copies share the source geometry while keeping separate placements. | External assembly files and independent subassembly documents |
| Change the frame size | Moving each motor and rotor individually introduced alignment risks. | The example uses 14 parameters and 80 links to coordinate the layout. | Face-based alignment and closed-loop constraints |
| Check moving blades | Stationary blades can look clear even when their paths intersect. | Four linked revolute joints drive the rotors. The clearance scan flags eight potential conflicts at 185 mm diameter. | Tilted sweeps and continuous collision detection |
| Estimate balance | Volume alone could not locate the assembled centre of mass. | Visible parts contribute mass using assigned densities and transformed centroids. | Supplier data, point masses and uncertainty bounds |
| Document the prototype | The initial static proof could only show two predefined models. | Drawings now support any active solid or assembly. The Kestrel file includes two parts-list pages and a dimensioned lower deck. | Stable attachment through topology changes, multi-sheet print jobs |
| Fit supplier parts | The native project reader could not open neutral solids. | STEP and closed STL or OBJ imports, body comparison and sections. | More formats, named hierarchy, units for mesh import and broader mesh repair |
| Evaluate a prototype | Mechanical fit addresses only one reason a design can fail. | Geometry checks, arm cooling, vibration, buckling and static studies. | Electrical, propulsion, physical drone measurements and flight benchmarks |

## Next milestone

Introduce steady-state conduction on a solid with assigned conductivity, fixed temperatures and heat input. Verify temperature and heat balance against analytical slab solutions before using it on a real part.

## Remaining roadmap

- Follow-up work on equation geometry includes rigorous interval checks, more analytic forms and fitted surfaces.
- Phases 9–11 still need IGES, 3MF, GLB and glTF, more import formats, deeper assembly support and associative drawing references.
- Phases 12–13 add benchmarked simulation and specialist workbenches.
- Phase 14 includes [optional assisted modelling](docs/assistant.md) using validated operations. Broader assembly synthesis and live local vision tests remain open.
- Phase 15 adds accounts, collaboration, cloud storage and remote jobs.

## Release checks remaining

Test on real Intel and Apple silicon Macs and additional integrated, discrete and legacy graphics configurations. Validate performance and numerical behaviour on larger models. Complete third-party licensing review, release signing and macOS notarization before public distribution.