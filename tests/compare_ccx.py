"""Independent beam check for the Windows preview. Uses the system CalculiX executable."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import gmsh
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"desktop"/"analysis"))
import solver
solver.np=np

def studio(folder):
    step=folder/"beam.step"
    gmsh.initialize([],readConfigFiles=False)
    try:
        gmsh.option.setNumber("General.Terminal",0)
        gmsh.model.occ.addBox(-50,-5,0,100,10,5)
        gmsh.model.occ.synchronize()
        gmsh.write(str(step))
    finally:
        gmsh.finalize()
    mesh=solver.run(dict(mode="mesh",size=3),step)
    def end(x):
        return [i for i,f in enumerate(mesh["faces"]) if abs(f["center"][0]-x)<1e-7]
    r=solver.run(dict(mode="static",size=3,key=mesh["key"],fixed=end(-50),loaded=end(50),
                 order=2,young=200000,poisson=0.3,force=[0,0,-10]),step)
    # Compare *mean absolute axial stress* in the central 10 mm, not the support peak.
    # Use both long free side faces. At these stations simple beam theory predicts
    # an almost linear through-thickness variation, with mean magnitude 6 MPa.
    tri=np.array(r["vertices"]).reshape(-1,3)[np.array(r["triangles"]).reshape(-1,3)]
    centers=tri.mean(axis=1)
    mask=np.abs(np.abs(centers[:,1])-5)<1e-7
    e=np.array(r["surfaceTensors"]).reshape(-1,3,6)
    mu=r["shearModulus"]
    sigma=2*mu*(e[:,:,0]+0.3/(1-2*0.3)*e[:,:,:3].sum(axis=2))
    # Clip at both station boundaries and at zero axial stress. Integrating
    # a linear function over each remaining subtriangle is then exact.
    def clip(poly,axis,sign,offset):
        out=[]
        for j,b in enumerate(poly):
            a=poly[j-1]
            da=sign*a[axis]+offset
            db=sign*b[axis]+offset
            if (da<0)!=(db<0):
                out.append(a+(b-a)*(da/(da-db)))
            if db>=0:
                out.append(b)
        return out
    area=total=0.
    for xyz,s in zip(tri[mask],sigma[mask]):
        poly=np.column_stack((xyz[:,0],xyz[:,2],s))
        band=clip(clip(poly,0,1,5),0,-1,5)
        for sign in (-1,1):
            part=clip(band,2,sign,0)
            for i in range(2,len(part)):
                a,b,c=part[0],part[i-1],part[i]
                u,v=b-a,c-a
                weight=abs(u[0]*v[1]-u[1]*v[0])/2
                area+=weight
                total+=weight*abs(a[2]+b[2]+c[2])/3
    if abs(area-100)>1e-6:
        raise AssertionError(f"Incorrect midspan area {area}")
    return r["summary"]["meanLoaded"],float(total/area)

def calculix(folder):
    # Independent structured incompatible-mode bricks with tributary area loads.
    nx,ny,nz=80,8,4
    def node(i,j,k):
        return 1+(i*(ny+1)+j)*(nz+1)+k
    lines=["*HEADING","Cantilever in mm, N, MPa","*NODE"]
    for i in range(nx+1):
        for j in range(ny+1):
            for k in range(nz+1):
                lines.append(f"{node(i,j,k)}, {i*100/nx-50}, {j*10/ny-5}, {k*5/nz}")
    lines.append("*ELEMENT,TYPE=C3D8I,ELSET=SOLID")
    for i in range(nx):
        for j in range(ny):
            for k in range(nz):
                elt=1+(i*ny+j)*nz+k
                corners=[node(a,b,c) for c in (k,k+1) for a,b in ((i,j),(i+1,j),(i+1,j+1),(i,j+1))]
                lines.append(",".join(map(str,[elt,*corners])))
    lines.extend(["*NSET,NSET=ROOT,GENERATE",f"1,{node(0,ny,nz)},1",
                  "*NSET,NSET=TIP,GENERATE",f"{node(nx,0,0)},{node(nx,ny,nz)},1",
                  "*ELSET,ELSET=GAUGE,GENERATE",f"{36*ny*nz+1},{44*ny*nz},1",
                  "*MATERIAL,NAME=ISOTROPIC","*ELASTIC","200000.,0.3",
                  "*SOLID SECTION,ELSET=SOLID,MATERIAL=ISOTROPIC",
                  "*BOUNDARY","ROOT,1,3","*STEP","*STATIC","*CLOAD"])
    weights={}
    for j in range(ny+1):
        for k in range(nz+1):
            n=node(nx,j,k)
            weights[n]=(1 if j in (0,ny) else 2)*(1 if k in (0,nz) else 2)/(4*ny*nz)
            lines.append(f"{n},3,{-10*weights[n]}")
    lines.extend(["*NODE PRINT,NSET=TIP","U","*EL PRINT,ELSET=GAUGE","S","*END STEP",""])
    (folder/"beam.inp").write_text("\n".join(lines))
    subprocess.run(["ccx","-i","beam"],cwd=folder,check=True,timeout=180)
    displacements={}
    stress=[]
    for line in (folder/"beam.dat").read_text().splitlines():
        row=line.split()
        if not row or not row[0].isdigit():
            continue
        if len(row)==4 and int(row[0]) in weights:
            displacements[int(row[0])]=float(row[3])
        if len(row)>=8 and row[1].isdigit() and 36*ny*nz<int(row[0])<=44*ny*nz:
            stress.append(abs(float(row[2])))
    if len(stress)!=8*8*ny*nz or set(displacements)!=set(weights):
        raise AssertionError(f"Unrecognized CalculiX output ({len(stress)} stresses, {len(displacements)} tip displacements)")
    return -sum(displacements[i]*w for i,w in weights.items()),float(np.mean(stress))

def main():
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        app=studio(folder)
        ccx=calculix(folder)
    reference=(0.16,6.)
    rows=["## Cantilever comparison","",
          "100 × 10 × 5 mm, E = 200,000 MPa, Poisson ratio 0.3, fixed root, 10 N downward over the tip face.","",
          "| Method | Loaded face mean deflection (mm) | Midspan mean absolute axial stress (MPa) |",
          "| --- | ---: | ---: |"]
    for name,(d,s) in [("Euler–Bernoulli",reference),("Engineering Studio P2",app),("CalculiX C3D8I",ccx)]:
        rows.append(f"| {name} | {d:.7f} | {s:.6f} |")
    rows.extend(["","The stress comparison covers a central 10 mm band. Studio integrates over the two side faces and CalculiX averages volume integration points in equal bricks. These approach the same slender-beam reference. This check excludes the clamp peak and does not validate a real drone arm.",""])
    report="\n".join(rows)
    print(report)
    Path("beam-comparison.md").write_text(report,encoding="utf8")
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a",encoding="utf8") as stream:
            stream.write(report)
    for actual,target in [(app,reference),(ccx,reference),(app,ccx)]:
        if not all(abs(x/y-1)<tol for x,y,tol in zip(actual,target,(0.03,0.06))):
            raise AssertionError((actual,target))

if __name__=="__main__":
    main()
