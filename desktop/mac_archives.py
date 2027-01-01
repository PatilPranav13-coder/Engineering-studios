"""Build unsigned macOS development bundles from checked Electron ZIPs on Windows.

Preserve Unix symlinks, executable permissions and Mach-O binaries in the ZIP.
Native signing, notarization and launch testing still need macOS.
"""
from copy import copy
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import plistlib
import stat
import struct
from bundle_analysis import mac

stage = Path(Path(".cache/current-stage").read_text())
manifest = json.loads((stage / "package.json").read_text())
name = manifest["productName"]
checksums = json.loads(Path("node_modules/electron/checksums.json").read_text())
version = json.loads(Path("package.json").read_text())["devDependencies"]["electron"]
app = f"{name}.app/Contents/"
resources = app + "Resources/app/"


def package(arch, cpu):
    source = Path(Path(f".artifacts/{arch}.txt").read_text())
    expected = checksums[f"electron-v{version}-darwin-{arch}.zip"]
    if sha256(source.read_bytes()).hexdigest() != expected:
        raise ValueError(f"Unverified Electron runtime for {arch}")
    output = Path("release") / manifest["version"] / f"{name}-macOS-{arch}.zip"
    with ZipFile(source) as original, ZipFile(output, "w", ZIP_DEFLATED, compresslevel=2) as bundle:
        for entry in original.infolist():
            if entry.filename == "Electron.app/Contents/Resources/default_app.asar":
                continue
            info = copy(entry)
            info.filename = info.filename.replace("Electron.app/", name + ".app/", 1)
            content = original.read(entry)
            if info.filename == app + "Info.plist":
                config = plistlib.loads(content)
                config.update(CFBundleName=name, CFBundleDisplayName=name,
                              CFBundleIconFile="studio.icns",
                              CFBundleIdentifier="studio.engineering.desktop",
                              CFBundleShortVersionString=manifest["version"],
                              CFBundleVersion=manifest["version"])
                content = plistlib.dumps(config)
            bundle.writestr(info, content, compresslevel=2)
        bundle.write("desktop/studio.icns", app+"Resources/studio.icns")
        for file in stage.rglob("*"):
            if file.is_file():
                bundle.write(file, resources + file.relative_to(stage).as_posix())
        analysis = mac(bundle,resources,arch,cpu)
    with ZipFile(output) as result:
        assert all(f in result.NameToInfo for f in analysis)
        assert resources+"desktop/analysis/site/numpy/_core/tests/_natype.py" in result.NameToInfo
        runtime = resources + "desktop/analysis/python/bin/python3.11"
        assert result.getinfo(runtime).external_attr >> 16 & stat.S_IXUSR
        assert result.testzip() is None
        info = plistlib.loads(result.read(app + "Info.plist"))
        assert result.read(app + "Resources/" + info["CFBundleIconFile"]) == Path("desktop/studio.icns").read_bytes()
        binary = result.getinfo(app + "MacOS/" + info["CFBundleExecutable"])
        assert binary.external_attr >> 16 & stat.S_IXUSR
        with result.open(binary) as stream:
            assert struct.unpack("<II", stream.read(8)) == (0xFEEDFACF, cpu)
        assert any(stat.S_ISLNK(e.external_attr >> 16) for e in result.infolist())
        for file in stage.rglob("*"):
            if file.is_file():
                assert file.read_bytes() == result.read(resources + file.relative_to(stage).as_posix())
        print(output, "verified", info["LSMinimumSystemVersion"], flush=True)


if __name__ == "__main__":
    package("arm64", 0x0100000C)
    package("x64", 0x01000007)
