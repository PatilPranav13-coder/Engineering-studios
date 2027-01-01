"""Pressure-driven steady incompressible flow and optional passive thermal transport.
The CAD mesh is in mm. All assembled operators and fluid properties use SI units.
"""
import warnings
import numpy as np
import skfem as fem
from scipy.sparse import bmat
from scipy.sparse.linalg import spsolve, MatrixRankWarning
from skfem.models.poisson import laplace, unit_load


def linear(system, rhs):
    with warnings.catch_warnings():
        warnings.simplefilter("error", MatrixRankWarning)
        return spsolve(system.tocsc(), rhs)


def solve_flow(a, result, mesh, boundary, labels, number, require, selection, emit):
    rho = number(a["rho"], .001, 1e5)
    mu = number(a["viscosity"], 1e-8, 1e3)
    drop = number(a["drop"], 1e-8, 1e7)
    power = number(a["watts"], 0, 1e7)
    k = number(a["conductivity"], 1e-5, 1e5)
    cp = number(a["capacity"], 1, 1e7)
    inlet_temp = number(a["inletTemp"], -273.14, 1e4)
    iterations = a["iterations"]
    require(type(iterations) is int and 2 <= iterations <= 30, "Choose 2 to 30 flow iterations.")
    require(a["order"] == 2, "Flow requires quadratic velocity and linear pressure.")
    require(len(a["fixed"]) == 1 and len(a["loaded"]) == 1, "Select one inlet and one outlet.")
    inlet = selection(a["fixed"], labels)
    outlet = selection(a["loaded"], labels)
    heated = selection(a["heated"], labels) if a["heated"] != [] else np.zeros_like(inlet)
    require(not (inlet & outlet).any() and not (heated & (inlet | outlet)).any(), "Ports and heated walls must be distinct.")
    require(not power or heated.any(), "Choose heated walls or set wall power to zero.")
    wall = ~(inlet | outlet)
    require(wall.any(), "Assign at least one no-slip wall.")
    require(all(result["faces"][i]["kind"] == "Plane" for i in a["fixed"]+a["loaded"]), "Inlet and outlet must be planar end faces.")
    m = fem.MeshTet(mesh.p * .001, mesh.t, sort_t=False)
    require(np.array_equal(m.facets, mesh.facets), "Inconsistent port mesh.")
    vin = m.facets[:, boundary[inlet]]
    vout = m.facets[:, boundary[outlet]]
    require(not np.intersect1d(vin,vout).size, "Ports may not touch. Extend the duct before solving.")
    edges = np.vstack([vin[[i,j]].T for i,j in [(0,1),(1,2),(2,0)]])
    edges, multiplicity = np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
    rim = edges[multiplicity==1]
    perimeter = float(np.linalg.norm(m.p[:,rim[:,0]]-m.p[:,rim[:,1]],axis=0).sum())
    require(perimeter>0, "Inlet has no perimeter.")
    require(m.nelements<=3500, "Flow mesh exceeds 3,500 tetrahedra. Increase the element size.")
    emit("progress","Assembling Taylor–Hood velocity and pressure spaces")
    e2,e1 = fem.ElementTetP2(),fem.ElementTetP1()
    V = fem.Basis(m,e2,intorder=5)
    P = fem.Basis(m,e1,quadrature=V.quadrature)
    port = lambda mask: fem.FacetBasis(m,e2,facets=boundary[mask],intorder=4)
    fin, fout = port(inlet), port(outlet)
    area = float(fin.dx.sum())
    diameter = 4*area/perimeter
    fixed = V.get_dofs(facets=boundary[wall]).all()
    free = V.complement_dofs(fixed)
    n = len(free)
    dofs = 3*n+P.N
    require(0<n and dofs <= 13500,"Flow needs fewer than 13,500 free unknowns. Use a coarser mesh.")
    require(all(np.intersect1d(free,V.get_dofs(facets=boundary[mask]).all()).size for mask in (inlet,outlet)),
            "A port has no free nodes. Refine the mesh.")
    stiffness = fem.asm(laplace,V)[free,:][:,free]*mu
    coupling, forcing = [],[]
    for axis in range(3):
        @fem.BilinearForm
        def divergence(u,q,w):
            return -u.grad[axis]*q
        @fem.LinearForm
        def pressure(v,w):
            return -drop*w.n[axis]*v
        coupling.append(fem.asm(divergence,V,P)[:,free])
        forcing.append(fem.asm(pressure,fin)[free])
    rhs = np.concatenate([*forcing,np.zeros(P.N)])
    norm = np.linalg.norm(rhs)
    require(norm>0, "No pressure load reaches free nodes.")
    def matrix(u):
        K = stiffness
        if u is not None:
            velocity = np.array([V.interpolate(component) for component in u])
            @fem.BilinearForm
            def transport(x,y,w):
                return rho*np.einsum("i...,i...->...",velocity,x.grad)*y
            K = K + fem.asm(transport,V)[free,:][:,free]
        x,y,z = coupling
        return bmat([[K,None,None,x.T],[None,K,None,y.T],[None,None,K,z.T],[x,y,z,None]],format="csc")
    def velocities(x):
        values = np.zeros((3,V.N))
        values[:,free] = x[:3*n].reshape(3,n)
        return values
    def flux(b,u):
        v = np.array([b.interpolate(component) for component in u])
        return np.einsum("i...,i...->...",v,b.normals)
    # Natural pressure ports impose (mu grad(u) - p I)n = -p_port n.
    # Wall velocity is zero. A specified outflow traction fixes the gauge.
    def tangent(u,system):
        # Newton correction for the change in the advecting velocity.
        rows = []
        for component in u:
            grad = V.interpolate(component).grad
            row = []
            for j in range(3):
                @fem.BilinearForm
                def derivative(x,y,w):
                    return rho*grad[j]*x*y
                row.append(fem.asm(derivative,V)[free,:][:,free])
            rows.append(row)
        jac = system.copy()
        extra = bmat(rows,format="csc")
        extra.resize(jac.shape)
        return jac+extra
    solution = linear(matrix(None),rhs)
    history = []
    for i in range(iterations):
        emit("progress",f"Steady flow · iteration {i+1} of {iterations} · {dofs:,} unknowns")
        require(np.isfinite(solution).all(),"Flow solve failed. Check the fluid region and port locations.")
        u = velocities(solution)
        incoming = -flux(fin,u)
        rate = float((incoming*fin.dx).sum())
        reynolds = rho*abs(rate)*diameter/(area*mu)
        require(reynolds<=1500,"Inlet Reynolds number exceeds the laminar study limit of 1,500. Reduce the pressure drop or use a smaller passage.")
        system = matrix(u)
        defect = rhs-system@solution
        residual = float(np.linalg.norm(defect)/norm)
        emit("progress",f"Relative momentum residual {residual:.2e}")
        history.append(residual)
        if residual<1e-6:
            break
        require(np.isfinite(residual) and residual<1e4,"Flow iteration diverged. Reduce the pressure difference or refine the passage.")
        if i+1<iterations:
            solution += linear(tangent(u,system),defect)
    require(history[-1]<1e-6,"Steady flow did not converge. Lower the pressure difference, increase iterations or revise the mesh.")
    outgoing = flux(fout,u)
    out_rate = float((outgoing*fout.dx).sum())
    require(rate>0 and out_rate>0, "No forward flow. Check the passage and pressure faces.")
    imbalance = abs(out_rate-rate)/rate
    require(imbalance<1e-5,"Flow conservation failed. Refine the mesh.")
    reverse = float(max(-(np.minimum(0,incoming)*fin.dx).sum(),-(np.minimum(0,outgoing)*fout.dx).sum())/rate)
    require(reverse<.01,"Port backflow exceeds 1%. Extend the straight ends or lower the pressure difference.")
    speeds = np.linalg.norm(u,axis=0)
    peak = int(speeds.argmax())
    p = solution[3*n:]
    require(np.isfinite(speeds).all() and speeds[peak]>0,"Invalid speed field.")
    if a.get("fluid")=="Air":
        require(speeds[peak]<90 and drop<5000,"Use a lower pressure difference for incompressible air.")
    summary = dict(dofs=int(dofs),rate=rate,outRate=out_rate,imbalance=imbalance,reverse=reverse,
                   mean=rate/area,maximum=float(speeds[peak]),atPeak=(1000*V.doflocs[:,peak]).tolist(),
                   minimumPressure=float(p.min()),maximumPressure=float(p.max()),reynolds=reynolds,
                   diameter=diameter*1000,area=area*1e6,outArea=float(fout.dx.sum())*1e6,history=history)
    # Preserve all midside velocities. The viewer evaluates quadratic shapes on each cut.
    pairs = [(0,1),(0,2),(0,3),(1,2),(1,3),(2,3)]
    edge_map = {tuple(sorted(pair)):int(idx) for pair,idx in zip(m.edges.T,V.edge_dofs[0])}
    midpoints = [[edge_map[tuple(sorted((tet[i],tet[j])))] for i,j in pairs] for tet in m.t.T]
    cells = np.column_stack([m.t.T,np.array(midpoints)])
    require(np.array_equal(V.nodal_dofs[0],np.arange(m.nvertices)), "Unexpected velocity basis numbering.")
    result.update(flow=summary,velocity=u.T.ravel().tolist(),pressure=p[P.nodal_dofs[0]].tolist(),
                  cells=cells.ravel().tolist())
    if power:
        emit("progress","Solving heat transport in the flowing fluid")
        # Conservative weak advection with streamline-upwind stabilisation and
        # uniform wall power. P1 temperature has zero element-interior Laplacian.
        velocity = np.array([V.interpolate(component) for component in u])
        speed = np.linalg.norm(velocity,axis=0)
        capacity = rho*cp
        alpha = k/capacity
        @fem.BilinearForm
        def advect(x,y,w):
            tau = 1/np.sqrt((2*speed/w.h)**2+(4*alpha/w.h**2)**2)
            tx = np.einsum("i...,i...->...",velocity,x.grad)
            ty = np.einsum("i...,i...->...",velocity,y.grad)
            return capacity*(tau*tx-x)*ty
        exit_port = fem.FacetBasis(m,e1,facets=boundary[outlet],quadrature=fout.quadrature)
        @fem.BilinearForm
        def exiting(x,y,w):
            return capacity*outgoing*x*y
        film = fem.FacetBasis(m,e1,facets=boundary[heated],intorder=2)
        wall_area = float(film.dx.sum())
        F = fem.asm(unit_load,film)*(power/wall_area)
        H = k*fem.asm(laplace,P)+fem.asm(advect,P)+fem.asm(exiting,exit_port)
        D = P.get_dofs(facets=boundary[inlet]).all()
        I = P.complement_dofs(D)
        rise = np.zeros(P.N)
        rise[I] = linear(H[I,:][:,I],F[I])
        stabilised = bool(rise.min() < -1e-8)
        if stabilised:
            # Preserve the integrated energy equation. Cancel positive off-diagonal
            # couplings by a symmetric graph diffusion with zero column sums.
            from scipy.sparse import diags
            emit("progress","Temperature undershoot · resolving with conservative edge diffusion")
            positive = H.maximum(H.T).maximum(0).tocsr()
            positive.setdiag(0)
            H = H + diags(np.asarray(positive.sum(axis=1)).ravel()) - positive
            rise[I] = linear(H[I,:][:,I],F[I])
        require(np.isfinite(rise).all(), "Heat transport failed. Check the coolant properties.")
        heat = float((exit_port.interpolate(rise)*outgoing*exit_port.dx).sum()*capacity)
        residual = H@rise-F
        loss = float(-residual[D].sum())
        balance = abs(power-loss-heat)/power
        require(balance<1e-6 and np.linalg.norm(residual[I])<1e-6*power,"Energy conservation failed. Refine the flow mesh.")
        require(rise.min()>=-1e-8 and heat>=0,"Temperature undershoot. Reduce flow or refine the heated wall mesh.")
        temp = rise+inlet_temp
        require(temp.min()>=-273.15,"Invalid temperature.")
        result["fluidTemp"]=temp[P.nodal_dofs[0]].tolist()
        summary["transport"]=dict(minimum=float(temp.min()),maximum=float(temp.max()),atHot=(1000*P.doflocs[:,temp.argmax()]).tolist(),
                                  outlet=inlet_temp+heat/(capacity*out_rate),advected=heat,toInlet=loss,
                                  imbalance=balance,heatedArea=wall_area*1e6,stabilised=stabilised)
    return result
