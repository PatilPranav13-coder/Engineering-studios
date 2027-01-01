"""Create and verify a private Windows development bundle and release hashes."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import file_digest
import json

manifest = json.loads(Path("package.json").read_text(encoding="utf-8"))
release = Path("release") / manifest["version"]
name = manifest["productName"]
windows = release / (name + "-win32-x64")
archive = release / (name + "-Windows-x64.zip")
required = [windows / (name+".exe"), windows/"resources/app/desktop/analysis/python/python.exe",
            windows/"resources/app/desktop/analysis/site/lib/gmsh-4.13.dll",
            windows/"resources/app/desktop/analysis/site/skfem/__init__.py"]
if not all(path.is_file() for path in required):
    raise FileNotFoundError("Incomplete desktop build")
files = {p.relative_to(release).as_posix():p for p in windows.rglob("*") if p.is_file()}
with ZipFile(archive, "x", compression=ZIP_DEFLATED, compresslevel=1) as bundle:
    for key,path in files.items():
        bundle.write(path,key)
with ZipFile(archive) as check:
    assert set(check.namelist())==files.keys()
    for key,path in files.items():
        with check.open(key) as a,path.open("rb") as b:
            if file_digest(a,"sha256").digest()!=file_digest(b,"sha256").digest():
                raise ValueError(key+" differs from release")
print(f"Verified {len(files)} Windows files",flush=True)
hashes=[]
for file in sorted(release.glob("*.zip")):
    with file.open("rb") as stream:
        hashes.append(file_digest(stream,"sha256").hexdigest().upper()+"  "+file.name)
print(*hashes,sep="\n")
(release/"SHA256SUMS.txt").write_text("\n".join(hashes)+"\n",encoding="ascii")
