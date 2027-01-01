"""Bundle the isolated analysis runtime for local development releases."""
from pathlib import Path
from zipfile import ZipInfo, ZIP_DEFLATED
import os
import shutil
import stat
import struct
import sys

def files(target, cpu):
    runtime = Path(".cache/solver-cpython") / f"cpython-3.11.17-{target}-{cpu}-none"
    site = Path(".cache") / ("solver-win" if target == "windows" else f"solver-{cpu}") / "site"
    exe = "python.exe" if target == "windows" else "bin/python3.11"
    library = "lib/gmsh-4.13.dll" if target == "windows" else "lib/libgmsh.4.13.dylib"
    for f in (runtime/exe,site/library,site/"gmsh.py",site/"skfem/__init__.py",site/"scipy/__init__.py",site/"numpy/__init__.py"):
        if not f.is_file():
            raise FileNotFoundError(f"{f} missing. Run npm run setup:analysis.")
    for root, folder in [(runtime, "python"),(site, "site")]:
        for f in root.rglob("*"):
            rel = f.relative_to(root)
            if not f.is_file() or f.suffix in {".pyc",".whl",".lock",".a",".lib",".h",".jl"}:
                continue
            # scipy._lib.array_api_compat imports numpy.testing at runtime.
            if rel.as_posix()!="numpy/_core/tests/_natype.py" and any(p in {"test","tests","__pycache__","site-packages","ensurepip","idlelib","tkinter","turtledemo"} for p in rel.parts):
                continue
            if root == runtime:
                if rel.as_posix() != exe and rel.parts[0] not in {"Lib","lib","DLLs","python3.dll","python311.dll","LICENSE.txt","vcruntime140_1.dll","vcruntime140.dll"}:
                    continue
                if target=="macos" and rel.parts[0]=="lib" and rel.parts[1] not in {"python3.11","libpython3.11.dylib"}:
                    continue
            elif rel.parts[0] in {"bin","include"} or rel.parts[0]=="share" and f.suffix!=".txt":
                continue
            yield f,folder+"/"+rel.as_posix()

def native(directory):
    import platform
    target = "windows" if os.name=="nt" else "macos"
    cpu = "aarch64" if platform.machine()=="arm64" else "x86_64"
    count = 0
    for source, name in files(target,cpu):
        dest = directory/name
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(source,dest)
        count+=1
    print(f"Staged {count} analysis files",flush=True)
    import subprocess
    binpath = "python.exe" if target=="windows" else "bin/python3.11"
    subprocess.run([str(directory/"python"/binpath),"-I","-B","-c",
        "import sys;sys.path.insert(0,sys.argv[1]);import numpy,scipy,skfem,gmsh;from scipy.sparse.linalg import spsolve",
        str(directory/"site")],check=True)

def mac(bundle, prefix, arch, expected):
    cpu = "aarch64" if arch=="arm64" else "x86_64"
    names=[]
    for source, name in files("macos",cpu):
        info = ZipInfo(prefix+"desktop/analysis/"+name)
        info.create_system=3
        binary=name.endswith((".so",".dylib","/python3.11"))
        info.external_attr = (stat.S_IFREG | (0o755 if binary else 0o644)) << 16
        data=source.read_bytes()
        if binary:
            magic, cputype = struct.unpack("<II",data[:8])
            if magic==0xfeedfacf:
                assert cputype==expected,name
            else:
                magic,n=struct.unpack(">II",data[:8])
                assert magic==0xcafebabe and expected in [struct.unpack_from(">I",data,8+20*i)[0] for i in range(n)],name
        bundle.writestr(info,data,compress_type=ZIP_DEFLATED,compresslevel=1)
        names.append(info.filename)
    return names

if __name__=="__main__":
    native(Path(sys.argv[1]))
