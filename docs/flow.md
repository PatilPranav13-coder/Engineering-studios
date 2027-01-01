# Controller cooling duct

Open **File → Controller cooling duct**. Select **Solve flow** to compute a steady pressure-driven flow around a cylindrical support. The study uses the air volume, including the cutout for the support. The channel walls and pin are separate editable CAD parts.

![Controller duct velocity and in-plane vectors](flow.png)

## Inspect a solution

- Switch between speed, gauge pressure and temperature. The color range follows the current section. Arrows show velocity projected onto that plane. A flow perpendicular to the plane may have high speed and no arrows.
- Choose XY, XZ or YZ, move the slider and point at the section to read local coordinates and field values. The pin and areas outside the fluid have no samples.
- **Export CSV** saves section coordinates in millimetres, the three velocity components and speed in m/s, pressure in Pa and temperature in °C when heating is enabled. Large sections are subsampled.
- **Report** saves the input conditions, face IDs, mesh statistics, convergence history and balances. **Apply studies** then save the project to retain settings and summary results. Solve again to regenerate fields.

[Editable example](../examples/Controller%20cooling%20duct.estudio) · [Saved summary](../examples/Controller%20cooling%20solved.estudio) · [Text report](../examples/Controller%20flow.txt)

## Set up another channel

Choose one connected solid representing the fluid space. Open **Analysis**, choose **Laminar flow** and select the material properties and pressure drop. Generate a quadratic mesh. Assign one planar inlet and one planar outlet. All remaining faces are stationary no-slip walls. Optionally choose heated faces and enter the total wall power. Removing a port or changing the geometry may require selecting faces again.

The solver uses steady incompressible Navier–Stokes equations, quadratic velocity and linear pressure on tetrahedra. Pressure traction uses the velocity-gradient form. Keep ports away from disturbances. The temperature calculation uses constant properties, a prescribed inlet temperature, wall heat flux and no conductive outlet flux. It uses [streamline stabilization](https://aspect-documentation.readthedocs.io/en/v3.0.0/user/methods/advection-stabilization/supg.html) and may introduce additional diffusion to control undershoot. Check sensitivity to mesh size, especially near a heated wall.

This small-model solver limits studies to 3,500 tetrahedra, 13,500 free flow unknowns and an inlet Reynolds number of 1,500. It excludes turbulence, rotating propellers, buoyancy and conduction through the solid structure. These calculations cannot establish drone flight performance or actual electronics temperatures.

## Numerical checks

Run `npm run test:flow` after solver setup. A 40 mm long channel with a 6 mm square cross-section uses a 0.05 Pa pressure drop. The [fully developed square duct benchmark](https://docs.clew.tech/en/products/boreas/validation-square-duct-laminar-flow/) provides a reference for the pressure-driven velocity profile. The test evaluates the rectangular-duct series for mean speed, checks centre and peak speeds, and checks mass and heat balances. The outlet temperature check is a regression test.

| Target mesh size | Centre speed (m/s) | Bulk outlet (°C) |
| --- | ---: | ---: |
| 1.8 mm | 0.18237 | 21.023 |
| 1.4 mm | 0.18289 | 21.022 |

The predicted centre speed for fully developed flow is approximately 0.18314 m/s. The pin channel is a separate demonstration. Its saved 2.5 mm mesh predicts about 0.0945 L/min at 0.012 Pa and a bulk outlet of 20.99 °C with 2 mW of heating. Validate input data and refine the mesh before using the result in a design.
