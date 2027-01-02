# How closely do two solvers agree on a drone arm?

The [Kestrel rear right arm](pilot/Participant/Rear%20right%20arm.step) has a narrow root and four motor mounting holes. This benchmark repeats the [8 N study](kestrel-stress.txt) at target sizes of 7.2, 5.4 and 4 mm. Open a [Desktop workflow run](https://github.com/PatilPranav13-coder/Engineering-studios/actions/workflows/desktop.yml) to see both solvers side by side in the summary. The **arm-benchmark** artifact includes the comparison, the three CalculiX input decks and their raw output tables.

**Interpret the two comparisons separately.** Agreement between Engineering Studio and CalculiX at a given size checks the numerical implementation. Changes between mesh sizes show sensitivity to discretization. In the saved Windows study the probe moved by just 0.00040 mm between the last two meshes, while the surface peak changed by 44%. Treat the clamp peak as unresolved even if both solvers reproduce it.

## What the test measures

The two solvers share only the straight-sided mesh geometry. Each assembles and solves its own quadratic tetrahedral system. Both use small-strain isotropic elasticity with E = 69,000 MPa and Poisson ratio 0.33. Studio uses the saved face selections. The [comparison script](../tests/compare_arm_ccx.py) separately constrains the nodes at X = 0 and identifies the four 3.2 mm bores by their coordinates. It distributes a total of +8 N in local Z over their meshed walls. Each triangle contributes one third of its force to each midside node, as obtained by integrating the quadratic shape functions.

| Quantity | How to read it |
| --- | --- |
| Probe Z | Signed displacement in mm at local (119, 0, 5), interpolated from the ten element nodes. |
| Loaded mean Z | Mean vertical movement of the loaded walls weighted by area. |
| Top mean σxx | Signed axial stress on the top face, away from supports and holes. The area average uses whole triangles inside X = 35–70 mm. The exact covered area varies by mesh. |
| Surface peak | Largest von Mises stress among all surface triangle corners, with each element evaluated separately. |

The script uses CalculiX's [C3D10 node ordering](https://github.com/Dhondtguido/CalculiX/blob/master/src/shape10tet.f) and [four-point integration rule](https://github.com/Dhondtguido/CalculiX/blob/master/src/gauss.f). On a straight quadratic tetrahedron, each stress component is linear in position. The script recovers the six components at the corners from the integration points before computing von Mises. No averaging across elements is applied.

Each table entry must agree within 0.1% of the corresponding CalculiX value. The test also compares the peak on **every** surface triangle. The largest absolute difference must be at most 0.1% of that mesh's CalculiX surface peak. These are software regression tolerances. They do not bound error against a real arm.

## Reproduce on Ubuntu

Use Python 3.11 in a virtual environment. From the repository root run

```sh
sudo apt-get update
sudo apt-get install calculix-ccx libglu1-mesa
python -m pip install -r desktop/analysis/requirements.txt
python tests/compare_arm_ccx.py
```

Inspect `.artifacts/arm-reference/comparison.md`. To rerun just the finest reference solve, change to that folder and run `ccx -i arm-40`. The [beam benchmark](../tests/compare_ccx.py) uses a separate brick mesh and an analytical comparison. Neither case includes real fasteners, joint compliance, material variation or measured loads.
