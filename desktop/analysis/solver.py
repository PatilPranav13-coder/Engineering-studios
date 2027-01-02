"""Local single-solid jobs. Input is a JSON study and a generated STEP file in a private job directory."""
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import warnings

for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ[name] = "1"

def emit(kind, data):
    print("@studio " + json.dumps({kind: data}, allow_nan=False, separators=(",", ":")), flush=True)

def require(value, message):
    if not value:
        raise ValueError(message)

def number(v, low, high):
    require(type(v) in (float, int) and math.isfinite(v) and low <= v <= high, "Numeric setting outside supported range.")
    return float(v)

def signature(faces):
    features = [[f["kind"], *[round(float(v),7) for v in [*f["center"], f["area"]]]] for f in faces]
    return hashlib.sha256(json.dumps(features).replace("-0.0,", "0.0,").encode()).hexdigest()

def describe_face(model, dim, tag):
    geo = model.occ
    face = dict(kind=model.getType(dim, tag), center=list(geo.getCenterOfMass(dim, tag)),
                area=geo.getMass(dim, tag))
    # Optional picking aids only. Never infer study inputs or change the CAD key.
    if face["kind"] not in ("Plane", "Cylinder"):
        return face
    try:
        lo, hi = model.getParametrizationBounds(dim, tag)
        uv = (lo + hi) / 2
        normal = model.getNormal(tag, uv)
        if not np.isclose(np.linalg.norm(normal), 1):
            return face
        if face["kind"] == "Plane":
            face["normal"] = normal.tolist()
            return face
        # Require a complete bore wall. Reject fillets, bosses, split or
        # trimmed cylinders and non-rectangular parameter domains.
        if abs(hi[0] - lo[0] - 2*math.pi) > 1e-6:
            return face
        axis = model.getDerivative(dim, tag, uv)[3:6]
        length = (hi[1] - lo[1]) * np.linalg.norm(axis)
        radial = np.array(face["center"]) - model.getValue(dim, tag, uv)
        radius = np.linalg.norm(radial)
        if (length > 0 and radius > 0 and np.dot(normal, radial) > radius*(1-1e-7)
                and math.isclose(face["area"], 2*math.pi*radius*length, rel_tol=1e-6)):
            face["bore"] = dict(diameter=float(2*radius), length=float(length),
                                axis=(axis / np.linalg.norm(axis)).tolist())
    except Exception:
        # Gmsh raises a plain Exception for unsupported surface queries.
        return face
    return face

def tessellate(path, h, settings):
    import gmsh
    gmsh.initialize([], readConfigFiles=False)
    try:
        option = gmsh.option.setNumber
        option("General.Terminal", 0)
        option("General.NumThreads", 1)
        option("Mesh.MaxNumThreads3D", 1)
        option("Geometry.OCCImportLabels", 0)
        gmsh.option.setString("Geometry.OCCTargetUnit", "MM")
        geo = gmsh.model.occ
        geo.importShapes(str(path), format="step")
        geo.synchronize()
        bodies = gmsh.model.getEntities(3)
        require(len(bodies) == 1, "Select exactly one connected solid for this study.")
        volume = geo.getMass(*bodies[0])
        bounds = np.array(gmsh.model.getBoundingBox(*bodies[0]))
        span = np.max(bounds[3:] - bounds[:3])
        require(span > 0 and volume > 0, "Invalid solid bounds or volume.")
        faces = gmsh.model.getEntities(2)
        require(1 <= len(faces) <= 600, "Simplify the part to at most 600 faces.")
        area = sum(geo.getMass(*f) for f in faces)
        require(h >= span/250 and area/h**2 < 12000 and volume/h**3 < 4400,
                "Mesh too fine for this part. Increase the target element size.")
        emit("progress", "Generating tetrahedra")
        option("Mesh.MeshSizeMax", h)
        option("Mesh.MeshSizeMin", h/4)
        option("Mesh.MeshSizeFromPoints", 0)
        option("Mesh.MeshSizeFromCurvature", 14)
        option("Mesh.MeshSizeExtendFromBoundary", 0)
        option("Mesh.MinimumCirclePoints", 10)
        option("Mesh.Optimize", 1)
        m = gmsh.model.mesh
        descriptions = [describe_face(gmsh.model, dim, tag) for dim, tag in faces]
        refinement = settings.get("refine", [])
        require(isinstance(refinement,list) and len(refinement)<=24,
                "Select up to 24 faces for local refinement.")
        if refinement and signature(descriptions)==settings.get("key"):
            require(all(type(i) is int and 0<=i<len(faces) for i in refinement) and
                    len(set(refinement))==len(refinement),"Invalid local mesh faces.")
            require(sum(descriptions[i]["area"] for i in refinement)/h**2 < 1700,
                    "Refinement covers too much area. Select fewer faces or increase size.")
            emit("progress", "Refining selected faces to half the global size")
            field = m.field
            dist = field.add("Distance")
            field.setNumbers(dist,"SurfacesList",[faces[i][1] for i in refinement])
            field.setNumber(dist,"Sampling",40)
            ramp = field.add("Threshold")
            for name, value in (("InField",dist),("SizeMin",h/2),("SizeMax",h),
                                ("DistMin",h/2),("DistMax",2*h)):
                field.setNumber(ramp,name,value)
            field.setAsBackgroundMesh(ramp)
        m.generate(3)
        ids, coords, _ = m.getNodes()
        order = np.argsort(ids)
        sorted_ids = ids[order]
        p = coords.reshape(-1,3)[order]
        def indices(tags, n):
            a = np.searchsorted(sorted_ids, tags)
            require(np.array_equal(sorted_ids[a], tags), "Unresolved mesh vertices.")
            return a.reshape(-1,n)
        tet_ids, nodes = m.getElementsByType(4)
        require(0 < len(tet_ids) <= 22000, "Use a coarser mesh. Expected 1–22,000 tetrahedra.")
        t = indices(nodes,4)
        require(np.unique(t).size == len(p), "Mesh contains disconnected vertices.")
        quality = m.getElementQualities(tet_ids, "minSICN")
        require(np.min(quality)>1e-6, "Degenerate or inverted elements. Adjust mesh size or geometry.")
        patches = []
        for dim, tag in faces:
            triangles = indices(m.getElementsByType(2,tag)[1], 3)
            require(len(triangles)>0, "Missing boundary triangles.")
            patches.append((descriptions[len(patches)],triangles))
        return p,t,patches,volume,float(np.min(quality))
    finally:
        gmsh.finalize()

def facet_map(m, triangles):
    # Unique, order-independent keys for unordered vertex triples.
    n = np.int64(m.p.shape[1])
    def key(a):
        v = np.sort(a.astype(np.int64),axis=1)
        return (v[:,0]*n+v[:,1])*n+v[:,2]
    keys = key(m.facets.T)
    order = np.argsort(keys)
    ids = order[np.searchsorted(keys[order],key(triangles))]
    require(np.array_equal(keys[ids],key(triangles)) and
            np.array_equal(np.sort(ids),m.boundary_facets()), "Inconsistent boundary mesh.")
    return ids

def selection(values, labels):
    require(isinstance(values,list) and 0<len(values)<=600 and all(type(i) is int and 0<=i<=int(labels.max()) for i in values)
            and len(set(values))==len(values), "Select one or more distinct boundary faces.")
    return np.isin(labels,values)

def thermal(a, result, m, boundary, labels):
    import skfem as fem
    from skfem.models.poisson import laplace, mass, unit_load
    from scipy.sparse.linalg import spsolve, MatrixRankWarning
    # Coordinates are in mm. k [W/(m K)] and h [W/(m² K)] are converted once.
    k = number(a["conductivity"],1e-5,1e6)
    h = number(a["film"],0,1e7)
    target = number(a["temperature"],-273.15,1e5)
    ambient = number(a["ambient"],-273.15,1e5)
    power = number(a["power"],-1e9,1e9)
    internal = number(a["internal"],-1e9,1e9)
    fixed, heated, cooled = [selection(a[key],labels) if a[key]!=[] else
                           np.zeros(labels.shape,dtype=bool) for key in ("fixed","loaded","cooled")]
    require(not ((fixed & heated)|(fixed & cooled)|(heated & cooled)).any(),"Use separate temperature, heat and convection faces.")
    require(fixed.any() or (cooled.any() and h>0),"Set a temperature or a positive convection boundary.")
    require(not cooled.any() or h>0,"Convection requires a positive film coefficient.")
    require(heated.any() or power==0,"Select heat faces or set surface power to zero.")
    require(a["order"] in (1,2),"Choose linear or quadratic elements.")
    element = fem.ElementTetP2() if a["order"]==2 else fem.ElementTetP1()
    basis = fem.Basis(m,element,intorder=2)
    require(basis.N<=38000,"Use a coarser mesh or linear elements.")
    emit("progress",f"Assembling thermal system with {basis.N:,} unknowns")
    K = fem.asm(laplace,basis)*(k/1000)
    rhs = fem.asm(unit_load,basis)*(internal/basis.dx.sum())
    load_area = film_area = 0.
    if heated.any():
        b = fem.FacetBasis(m,element,facets=boundary[heated],intorder=2)
        load_area = float(b.dx.sum())
        rhs += fem.asm(unit_load,b)*(power/load_area)
    # Solve for temperature rise relative to the ambient reference.
    if cooled.any():
        b = fem.FacetBasis(m,element,facets=boundary[cooled],intorder=4)
        film_area = float(b.dx.sum())
        convection = fem.asm(mass,b)*(h/1e6)
        K = K + convection
    D = basis.get_dofs(facets=boundary[fixed]).all() if fixed.any() else np.array([],dtype=int)
    free = basis.complement_dofs(D)
    require(len(free)>0,"All temperatures prescribed. Refine the mesh or release a face.")
    theta = np.zeros(basis.N)
    theta[D] = target-ambient
    emit("progress","Solving steady heat flow")
    with warnings.catch_warnings():
        warnings.simplefilter("error",MatrixRankWarning)
        theta[free] = spsolve(K[free,:][:,free].tocsc(), (rhs-K@theta)[free])
    T = theta+ambient
    require(np.isfinite(T).all() and T.min()>=-273.150001,"Invalid temperature. Check sink and source values.")
    residual = K@theta-rhs
    through = float(-residual[D].sum())
    film = float((convection@theta).sum()) if cooled.any() else 0.
    balance = power+internal-through-film
    scale = max(1.,abs(power)+abs(internal),abs(through)+abs(film))
    err = float(np.linalg.norm(residual[free])/scale)
    require(err<1e-6 and abs(balance)<1e-6*scale,"Heat balance check failed. Review the boundary conditions.")
    emit("progress","Computing temperature and heat flux")
    gradient = basis.interpolate(theta).grad.mean(axis=-1)
    flux = np.linalg.norm(gradient,axis=0)*k*1000
    hot, cold = int(T.argmax()), int(T.argmin())
    peak = int(flux.argmax())
    q = dict(dofs=int(basis.N),minimum=float(T[cold]),maximum=float(T[hot]),
             hot=basis.doflocs[:,hot].tolist(),cold=basis.doflocs[:,cold].tolist(),
             peak=float(flux[peak]),atFlux=m.p[:,m.t[:,peak]].mean(axis=1).tolist(),
             loadArea=load_area,filmArea=film_area,removed=through,convected=film,
             imbalance=balance,residual=err)
    result.update(thermal=q,temperatures=T[basis.nodal_dofs[0]].tolist(),
                  flux=flux[m.f2t[0,boundary]].tolist())
    return result

def spectrum(a, result, basis, free, K, u=None):
    import skfem as fem
    from skfem.models.elasticity import linear_stress, lame_parameters
    from scipy.sparse.linalg import eigsh, ArpackNoConvergence
    count = a["count"]
    require(type(count) is int and 1<=count<=8 and count+1<len(free),"Choose 1–8 modes and leave enough free degrees of freedom.")
    modal = a["mode"]=="modal"
    # Integrate quadratic mass products and initial-stress gradients with fourth-order quadrature.
    b = fem.Basis(basis.mesh,basis.elem,intorder=4)
    if modal:
        emit("progress","Assembling consistent mass")
        density = number(a["density"],.01,1e6)*1e-12  # kg/m³ to tonne/mm³ for N, mm, s
        @fem.BilinearForm
        def form(x,y,w):
            return density*np.einsum("i...,i...->...",x,y)
    else:
        emit("progress","Assembling geometric stiffness from the reference stress")
        grad = b.interpolate(u).grad
        sigma = linear_stress(*lame_parameters(a["young"],a["poisson"]))((grad+grad.swapaxes(0,1))/2)
        @fem.BilinearForm
        def form(x,y,w):
            return -np.einsum("ij...,jk...,ik...->...",x.grad,sigma,y.grad,optimize=True)
    A = fem.asm(form,b)[free,:][:,free].tocsc()
    B = K[free,:][:,free].tocsc()
    # Solve the reciprocal problem using positive definite elastic stiffness as metric.
    # Largest positive reciprocals give lowest frequencies / positive load factors.
    emit("progress","Solving for vibration modes" if modal else "Solving for positive buckling factors")
    try:
        vals, modes = eigsh(A,k=count,M=B,which="LA",tol=1e-9,maxiter=500,
                            v0=np.random.default_rng(42).normal(size=len(free)))
    except ArpackNoConvergence:
        raise ValueError("Mode solver did not converge. Check supports or request fewer modes.")
    require(np.isfinite(vals).all() and vals.min()>0,"No complete set of positive modes. Check restraints and compression.")
    peaks, vectors, relative, locations = [],[],[],[]
    for j in np.argsort(-vals):
        v = modes[:,j]
        lhs = A@v
        rhs = vals[j]*(B@v)
        residual = float(np.linalg.norm(lhs-rhs)/max(np.linalg.norm(lhs),1e-30))
        require(residual<1e-5,"Eigenpair residual too large. Check restraints and refine the mesh.")
        relative.append(residual)
        value = 1/math.sqrt(vals[j])/(2*math.pi) if modal else 1/vals[j]
        peaks.append(float(value))
        full = np.zeros(basis.N)
        full[free] = v
        magnitudes = np.linalg.norm(full.reshape(-1,3),axis=1)
        locations.append(basis.doflocs[:,int(magnitudes.argmax())*3].tolist())
        vectors.append((full[basis.nodal_dofs].T/magnitudes.max()).ravel().tolist())
    result.update(spectrum=dict(kind=a["mode"],dofs=int(basis.N),values=peaks,
                                residuals=relative,locations=locations),vectors=vectors)
    return result

def run(a, path):
    import skfem as fem
    from skfem.models.elasticity import linear_elasticity, lame_parameters, linear_stress
    from scipy.sparse.linalg import spsolve, MatrixRankWarning
    from scipy.sparse.csgraph import connected_components
    from scipy.sparse import coo_matrix
    emit("progress", "Reading STEP solid in mm")
    p,t,patches,volume,quality = tessellate(path, number(a["size"],.0001,1e6),a)
    faces = [f for f,_ in patches]
    triangles = np.concatenate([tri for _,tri in patches])
    labels = np.repeat(np.arange(len(patches)),[len(tri) for _,tri in patches])
    m = fem.MeshTet(p.T.copy(), t.T.copy(), sort_t=False)
    require(np.array_equal(m.t.T,t), "Unexpected element order.")
    boundary = facet_map(m,triangles)
    adj = m.f2t[:,m.f2t[1]>=0]
    graph = coo_matrix((np.ones(adj.shape[1]),adj), shape=(len(t),len(t)))
    require(connected_components(graph,directed=False,return_labels=False)==1,"Independent volumes need separate studies.")
    tet = p[t]
    mesh_volume = float(np.abs(np.linalg.det(tet[:,1:]-tet[:,:1])).sum()/6)
    error = abs(mesh_volume/volume-1)
    require(error < .10, "Mesh volume differs by at least 10%. Refine the mesh.")
    key = signature(faces)
    result = dict(vertices=p.ravel().tolist(),triangles=triangles.ravel().tolist(),faceIds=labels.tolist(),
                  faces=faces,key=key,volume=volume,meshVolume=mesh_volume,quality=quality,elements=len(t),nodes=len(p))
    if a["mode"]=="mesh":
        return result
    require(a["mode"] in ("static","thermal","modal","buckling","flow") and a["key"]==key,"Geometry changed. Generate a mesh and select the faces again.")
    if a["mode"]=="flow":
        from flow import solve_flow
        return solve_flow(a,result,m,boundary,labels,number,require,selection,emit)
    if a["mode"]=="thermal":
        return thermal(a,result,m,boundary,labels)
    fixed = selection(a["fixed"],labels)
    E = number(a["young"],.001,1e9)
    nu = number(a["poisson"],-.95,.49)
    require(a["order"] in (1,2), "Use first or second order elements.")
    high = a["order"]==2
    dofs = 3*(len(p)+(m.edges.shape[1] if high else 0))
    require(dofs <= 38000 and (not high or len(t)<=8000),
            f"Mesh requires {dofs:,} degrees of freedom. Increase element size or choose linear elements.")
    emit("progress", f"Assembling {dofs:,} degrees of freedom")
    element = fem.ElementVector(fem.ElementTetP2() if high else fem.ElementTetP1())
    basis = fem.Basis(m,element,intorder=2)
    D = basis.get_dofs(facets=boundary[fixed]).all()
    free = basis.complement_dofs(D)
    require(len(free)>0, "All degrees of freedom are fixed.")
    lam,mu = lame_parameters(E,nu)
    K = fem.asm(linear_elasticity(lam,mu),basis)
    if a["mode"]=="modal":
        return spectrum(a,result,basis,free,K)
    loaded = selection(a["loaded"],labels)
    require(not (fixed & loaded).any(), "A face cannot be both fixed and loaded.")
    require(isinstance(a["force"],list) and len(a["force"])==3, "Enter three force components.")
    force = np.array([number(f,-1e9,1e9) for f in a["force"]])
    require(np.linalg.norm(force)>1e-10, "Apply a nonzero total force.")
    boundary_basis = fem.FacetBasis(m,element,facets=boundary[loaded],intorder=2)
    load_area = float(boundary_basis.dx.sum())
    require(load_area>0,"Load area is empty.")
    @fem.LinearForm
    def traction(v, w):
        return np.einsum("i,i...->...",force/load_area,v)
    rhs = fem.asm(traction,boundary_basis)
    require(np.allclose(rhs.reshape(-1,3).sum(0),force,atol=1e-8,rtol=1e-9), "Load integration failed.")
    require(np.linalg.norm(rhs[free])>1e-12,"No load reaches unconstrained nodes.")
    emit("progress","Solving static equilibrium")
    u = np.zeros(basis.N)
    with warnings.catch_warnings():
        warnings.simplefilter("error",MatrixRankWarning)
        u[free] = spsolve(K[free,:][:,free].tocsc(),rhs[free])
    require(np.isfinite(u).all(), "Solver returned non-finite displacements.")
    residual = K@u-rhs
    balance = float(np.linalg.norm(residual[free])/np.linalg.norm(rhs[free]))
    react = np.zeros(basis.N)
    react[D] = residual[D]
    reaction = react.reshape(-1,3).sum(0)
    require(balance<1e-5 and np.linalg.norm(reaction+force)<np.linalg.norm(force)*1e-5,
            "Equilibrium check failed. Check supports and mesh.")
    if a["mode"]=="buckling":
        result["preload"] = dict(residual=balance,reaction=reaction.tolist(),area=load_area)
        return spectrum(a,result,basis,free,K,u)
    emit("progress","Evaluating displacement, strain and stress")
    # P2 displacement has an affine gradient on these straight tetrahedra.
    # Evaluate each element at its own four corners (without nodal averaging).
    # Both the deviatoric norm and the strain spectral norm are convex, so
    # their element maxima are attained at corners. P1 gradients are constant.
    if high:
        vertices = fem.ElementTetP1().doflocs.T.copy()
        sampling = fem.Basis(m,element,quadrature=(vertices,np.full(4,0.25)))
        require(np.array_equal(sampling.element_dofs,basis.element_dofs),
                "Inconsistent displacement degree ordering.")
        require(np.allclose(sampling.global_coordinates().transpose(1,2,0),tet),
                "Inconsistent tetrahedron corner ordering.")
        grad = sampling.interpolate(u).grad
    else:
        grad = basis.interpolate(u).grad[:,:,:,:1]
    strain = (grad + grad.swapaxes(0,1))/2
    stress = linear_stress(lam,mu)(strain)
    deviator = stress - np.eye(3)[:,:,None,None]*np.trace(stress)/3
    mises = np.sqrt(1.5*(deviator**2).sum(axis=(0,1)))
    principal = np.max(np.abs(np.linalg.eigvalsh(strain.transpose(2,3,0,1))),axis=-1)
    require(np.isfinite(mises).all() and np.isfinite(principal).all(),
            "Nonfinite stress or strain in the solved mesh.")
    displacement = u[basis.nodal_dofs].T
    magnitudes = np.linalg.norm(u.reshape(-1,3),axis=1)
    def location(field):
        cell,corner = np.unravel_index(field.argmax(),field.shape)
        return (tet[cell,corner] if high else tet[cell].mean(axis=0)).tolist()
    outer = m.f2t[0,boundary]
    if high:
        # A boundary facet may have different winding from its parent tetrahedron.
        # Retain the three local strain tensors in the exact display triangle order.
        indices = (t[outer,None,:] == triangles[:,:,None])
        require((indices.sum(axis=2)==1).all(),"Inconsistent surface corner ordering.")
        corner = indices.argmax(axis=2)
        tensors = strain[[0,1,2,0,1,2],[0,1,2,1,2,0]].transpose(1,2,0)
        result.update(surfaceTensors=tensors[outer[:,None],corner].ravel().tolist(),
                      shearModulus=float(mu))
        face_mises = mises[outer[:,None],corner]
        face_principal = principal[outer[:,None],corner]
    else:
        face_mises = mises[outer]
        face_principal = principal[outer]
    tri,local = np.unravel_index(face_mises.argmax(),face_mises.shape)
    peak = p[triangles[tri,local]] if high else p[triangles[tri]].mean(axis=0)
    summary = dict(dofs=int(basis.N),loadArea=load_area,displacement=float(magnitudes.max()),
                   atDeflection=basis.doflocs[:,int(magnitudes.argmax())*3].tolist(),
                   stress=float(mises.max()),strain=float(principal.max()),atStress=location(mises),
                   atStrain=location(principal),sampling="corners" if high else "constant",
                   surfaceStress=float(face_mises.max()),atSurfaceStress=peak.tolist(),
                   surfaceFace=int(labels[tri]),
                   reaction=reaction.tolist(),residual=balance,energy=float(.5*u@rhs),
                   meanLoaded=(np.dot(u,rhs)/np.linalg.norm(force)).item())
    if "probe" in a:
        probe = a["probe"]
        require(isinstance(probe, list) and len(probe) == 3, "Enter three local probe coordinates in mm.")
        point = np.array([number(v, -1e9, 1e9) for v in probe], dtype=float)
        # Evaluate the full displacement basis, including the six edge nodes of
        # each quadratic tet. A nearby vertex can move by a different amount.
        try:
            offset = [float((b.probes(point[:, None]) @ dofs)[0]) for dofs, b in basis.split(u)]
        except ValueError as exc:
            raise ValueError("Probe outside the " + str(a["size"]) +
                             " mm mesh. Move it inside the solid or onto a flat face.") from exc
        require(np.isfinite(offset).all(), "Probe displacement is not finite.")
        summary["probe"] = dict(point=point.tolist(), offset=offset)
    result.update(summary=summary,offsets=displacement.ravel().tolist(),mises=face_mises.max(axis=1).tolist(),
                  strain=face_principal.max(axis=1).tolist())
    return result

if __name__=="__main__":
    try:
        lib = Path(__file__).resolve().parent/"site"
        if not lib.is_dir():
            import platform
            target="win" if os.name=="nt" else ("aarch64" if platform.machine()=="arm64" else "x86_64")
            if sys.platform == "linux":
                target = "linux-x86_64"
            lib=lib.parents[2]/".cache"/("solver-"+target)/"site"
        sys.path.insert(0,str(lib))
        sys.path.insert(0,str(Path(__file__).resolve().parent))
        emit("progress","Starting local analysis")
        import numpy as np
        emit("result",run(json.load(sys.stdin),Path.cwd()/"part.step"))
    except Exception as e:
        emit("error",(str(e) or type(e).__name__)[:500])
        sys.exit(1)
