"""Cross-check the saved Kestrel arm on three shared meshes with CalculiX."""
from itertools import combinations
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "desktop" / "analysis"))
import solver
solver.np = np

ARM = ROOT / "docs/pilot/Participant/Rear right arm.step"
OUTPUT = ROOT / ".artifacts/arm-reference"
PROBE = [119., 0., 5.]
EDGES = [(0, 1), (1, 2), (2, 0), (0, 3), (1, 3), (2, 3)]
HOLES = np.array([[0, -8], [-8, 0], [8, 0], [0, 8]]) + [106.71572875253, 0]


def studio(h):
    case = dict(mode="static", order=2, size=h, fixed=[7], loaded=[8, 10, 12, 13],
                force=[0, 0, 8], young=69000, poisson=0.33, probe=PROBE)
    mesh = solver.tessellate(ARM, h, case)
    case["key"] = solver.signature([f for f, _ in mesh[2]])
    # Freeze only the geometry. Studio still assembles its own constraints and loads.
    with patch.object(solver, "tessellate", return_value=mesh):
        result = solver.run(case, ARM)
    return mesh[0], mesh[1], result


def areas(xyz):
    return np.linalg.norm(np.cross(xyz[:, 1]-xyz[:, 0], xyz[:, 2]-xyz[:, 0]), axis=1)/2


def deck(path, p, t, faces, summary):
    if np.min(np.linalg.det(p[t[:, 1:]] - p[t[:, :1]])) <= 0:
        raise ValueError("Expected positively oriented tetrahedra")
    mid = {}
    cells = []
    for tet in t:
        edges = [tuple(sorted((tet[i], tet[j]))) for i, j in EDGES]
        cells.append([*tet, *(mid.setdefault(e, len(p)+len(mid)) for e in edges)])
    nodes = np.vstack((p, p[list(mid)].mean(axis=1)))
    np.testing.assert_equal(3*len(nodes), summary["dofs"])
    root = np.flatnonzero(abs(nodes[:, 0]) < 1e-7)
    xyz = p[faces]
    clamp = np.all(abs(xyz[:, :, 0]) < 1e-7, axis=1)
    np.testing.assert_allclose(areas(xyz[clamp]).sum(), 25.2, atol=1e-6)

    # Identify bore walls by their CAD dimensions, independently of Studio face IDs.
    # The integral of each quadratic triangle basis function is zero at a
    # vertex and area/3 at a midside node.
    weights = np.zeros(len(nodes))
    for center in HOLES:
        radii = np.linalg.norm(xyz[:, :, :2]-center, axis=2)
        wall = np.all(abs(radii-1.6) < 1e-6, axis=1)
        area = areas(xyz[wall])
        # Coarse planar facets underestimate the true cylindrical area by up to 3%.
        np.testing.assert_allclose(area.sum(), 2*np.pi*1.6*5, rtol=.04)
        for tri, a in zip(faces[wall], area):
            for edge in combinations(sorted(tri), 2):
                weights[mid[edge]] += a/3
    np.testing.assert_allclose(weights.sum(), summary["loadArea"], rtol=1e-9)
    weights /= weights.sum()
    np.testing.assert_allclose(weights @ nodes, [106.71572875253, 0, 2.5], atol=.02)

    lines = ["*HEADING", "Kestrel arm, N mm MPa", "*NODE,NSET=ALLNODES"]
    lines.extend(f"{i},{x:.14g},{y:.14g},{z:.14g}" for i, (x,y,z) in enumerate(nodes, 1))
    lines.append("*ELEMENT,TYPE=C3D10,ELSET=SOLID")
    lines.extend(",".join(map(str, [i, *(n+1 for n in cell)]))
                 for i, cell in enumerate(cells, 1))
    lines.extend(["*NSET,NSET=ROOT", *(str(i+1) for i in root),
                  "*MATERIAL,NAME=ALUMINIUM", "*ELASTIC", "69000.,0.33",
                  "*SOLID SECTION,ELSET=SOLID,MATERIAL=ALUMINIUM",
                  "*BOUNDARY", "ROOT,1,3", "*STEP", "*STATIC", "*CLOAD"])
    lines.extend(f"{i+1},3,{8*weights[i]:.14g}" for i in np.flatnonzero(weights))
    lines.extend(["*NODE PRINT,NSET=ALLNODES", "U", "*EL PRINT,ELSET=SOLID",
                  "S", "*END STEP", ""])
    path.write_text("\n".join(lines), encoding="ascii")
    return np.array(cells), weights


def read_dat(path, n, m):
    displacement = np.full((n, 3), np.nan)
    stress = np.full((m, 4, 6), np.nan)
    for line in path.read_text().splitlines():
        row = line.replace("D", "E").split()
        if not row or not row[0].isdigit():
            continue
        i = int(row[0])-1
        if len(row) == 4 and 0 <= i < n:
            target, data = displacement[i], row[1:]
        elif len(row) >= 8 and 0 <= i < m and row[1] in ("1", "2", "3", "4"):
            target, data = stress[i, int(row[1])-1], row[2:8]
        else:
            raise ValueError(f"Unexpected CalculiX record {line}")
        if np.isfinite(target).any():
            raise ValueError(f"Duplicate CalculiX record {line}")
        target[:] = data
    if not (np.isfinite(displacement).all() and np.isfinite(stress).all()):
        raise ValueError("Missing or nonfinite displacements or integration point stresses")
    return displacement, stress


def probe_z(p, cells, u):
    # Barycentric point location followed by all ten shape functions.
    tet = p[cells[:, :4]]
    basis = np.concatenate((tet, np.ones((*tet.shape[:2], 1))), axis=2)
    coords = np.linalg.solve(basis.transpose(0, 2, 1), np.array([*PROBE, 1.]))
    i = coords.min(axis=1).argmax()
    c = coords[i]
    if min(c) < -1e-8:
        raise ValueError("Probe outside the reference mesh")
    shape = np.r_[c*(2*c-1), [4*c[a]*c[b] for a, b in EDGES]]
    return shape @ u[cells[i], 2]


def surface(t, faces, gauss):
    # Invert the C3D10 four-point integration rule for each linear stress
    # component before taking von Mises. Keep each element's own corner values.
    b = (1-1/np.sqrt(5))/4
    corners = (gauss - b*gauss.sum(axis=1, keepdims=True))/(1-4*b)
    owner = {tuple(sorted(tri)): i for i, tet in enumerate(t)
             for tri in combinations(tet, 3)}
    parent = np.array([owner[tuple(sorted(tri))] for tri in faces])
    local = (t[parent, None, :] == faces[:, :, None]).argmax(axis=2)
    s = corners[parent[:, None], local]
    x, y, z = s[:, :, :3].transpose(2, 0, 1)
    vm = np.sqrt(((x-y)**2 + (y-z)**2 + (z-x)**2)/2 + 3*(s[:, :, 3:]**2).sum(axis=2))
    return vm.max(axis=1), x


def compare(folder, h):
    p, t, result = studio(h)
    summary = result["summary"]
    faces = np.array(result["triangles"]).reshape(-1, 3)
    name = f"arm-{round(h*10)}"
    cells, weights = deck(folder/f"{name}.inp", p, t, faces, summary)
    subprocess.run(["ccx", "-i", name], cwd=folder, check=True, timeout=180)
    u, gauss = read_dat(folder/f"{name}.dat", len(weights), len(t))
    peaks, sxx = surface(t, faces, gauss)
    # A second stress measure on the flat top, clear of the clamp and bores.
    xyz = p[faces]
    top = np.all(abs(xyz[:, :, 2]-5) < 1e-7, axis=1)
    band = top & (xyz[:, :, 0].min(axis=1) >= 35) & (xyz[:, :, 0].max(axis=1) <= 70)
    def mean(field):
        return np.average(field[band].mean(axis=1), weights=areas(xyz[band]))
    strain = np.array(result["surfaceTensors"]).reshape(-1, 3, 6)
    axial = 2*result["shearModulus"]*(strain[:, :, 0] + .33/.34*strain[:, :, :3].sum(axis=2))
    app = [summary["probe"]["offset"][2], summary["meanLoaded"], mean(axial), summary["surfaceStress"]]
    ref = [probe_z(p, cells, u), weights @ u[:, 2], mean(sxx), peaks.max()]
    delta = np.max(abs(peaks-result["mises"]))
    return len(t), app, ref, delta


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    lines = ["## Kestrel rear right arm · 8 N along local Z", "",
             "| Target mm | Tets | Solver | Probe Z mm | Loaded mean Z mm | Top mean σxx MPa | Surface peak MPa |",
             "| ---: | ---: | --- | ---: | ---: | ---: | ---: |"]
    checks = []
    for h in (7.2, 5.4, 4.0):
        n, app, ref, delta = compare(OUTPUT, h)
        for label, values in [("Studio", app), ("CalculiX", ref)]:
            lines.append(f"| {h} | {n} | {label} | " + " | ".join(f"{x:.7f}" for x in values) + " |")
        checks.append((app, ref, delta))
    change = abs(checks[1][0][-1]/checks[2][0][-1]-1)
    lines.extend(["", f"Largest difference in any surface triangle peak across all three meshes "
                  f"was {max(c[2] for c in checks):.6g} MPa.",
                  "", f"Studio surface peak changed by {change:.2%} on the final refinement. "
                  "Shared meshes isolate solver differences. Agreement does not establish "
                  "mesh convergence, physical accuracy or flight readiness.", ""])
    report = "\n".join(lines)
    print(report)
    (OUTPUT/"comparison.md").write_text(report, encoding="utf8")
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as f:
            f.write("\n"+report)
    for app, ref, delta in checks:
        np.testing.assert_allclose(app, ref, rtol=.001, atol=0, equal_nan=False)
        if not delta <= .001*ref[-1]:
            raise AssertionError(f"Surface stress mismatch of {delta:g} MPa")


if __name__ == "__main__":
    main()
