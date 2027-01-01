import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readlink } from "node:fs/promises";
import { join } from "node:path";
import updates from "./updates.cjs";

export function windowsVersion(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw Error("Expected a stable major.minor.patch version.");
  const parts = version.split(".").map(Number);
  // MSIX major must be positive, including during the 0.x series.
  parts[0]++;
  if (parts.some((n) => n > 65535)) throw Error("Version exceeds MSIX limits.");
  return [...parts, 0].join(".");
}

function attribute(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    /[\u0000-\u001f]/.test(value)
  )
    throw Error("Invalid publisher.");
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function manifest(version, publisher, signed) {
  const id = signed
    ? "EngineeringStudio.Desktop"
    : "EngineeringStudio.PackagingTest";
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap rescap">
 <Identity Name="${id}" ProcessorArchitecture="x64" Publisher="${attribute(publisher)}" Version="${windowsVersion(version)}" />
 <Properties>
  <DisplayName>Engineering Studio</DisplayName>
  <PublisherDisplayName>Engineering Studio</PublisherDisplayName>
  <Logo>Assets\\StoreLogo.png</Logo>
 </Properties>
 <Resources><Resource Language="en-us" /></Resources>
 <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" /></Dependencies>
 <Applications>
  <Application Id="EngineeringStudio" Executable="Engineering Studio.exe" EntryPoint="Windows.FullTrustApplication">
   <uap:VisualElements DisplayName="Engineering Studio" Description="Offline CAD and engineering analysis"
    BackgroundColor="transparent" Square44x44Logo="Assets\\Small.png" Square150x150Logo="Assets\\Tile.png" />
  </Application>
 </Applications>
 <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>\n`;
}

export function releaseInfo(platform, arch, version, signed) {
  const key = updates.platformKey(platform, arch);
  const msix = windowsVersion(version);
  const windows = platform === "win32";
  const base = "Engineering-Studio-" + version + "-" + key;
  const installer =
    base + (signed ? "" : "-UNSIGNED-TEST") + (windows ? ".msix" : ".pkg");
  if (!signed) return { installer };
  const asset = windows ? installer : base + ".zip";
  const release = windows ? msix : version;
  return {
    installer,
    asset,
    index: key + ".json",
    release,
    url: updates.releases + "/download/v" + version + "/" + asset,
  };
}

export function releaseFeed(info, hash, bytes) {
  if (
    !info.index ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    !Number.isSafeInteger(bytes) ||
    bytes <= 0
  )
    throw Error("A verified signed update is required.");
  const version = info.release;
  const updateTo = {
    version,
    name: "Engineering Studio " + version,
    url: info.url,
    sha256: hash,
    size: bytes,
  };
  return { currentRelease: version, releases: [{ version, updateTo }] };
}

export async function checksum(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

// Compare every packaged file and link. The installer may add format metadata.
export async function verifyTree(
  original,
  unpacked,
  { skipManifest = false } = {},
) {
  let count = 0;
  async function compare(rel) {
    if (skipManifest && rel === "AppxManifest.xml") return;
    const a = join(original, rel),
      b = join(unpacked, rel);
    const left = await lstat(a),
      right = await lstat(b);
    if (left.isDirectory() && right.isDirectory()) {
      for (const item of await readdir(a)) await compare(join(rel, item));
      return;
    }
    if (
      left.isSymbolicLink() &&
      right.isSymbolicLink() &&
      (await readlink(a)) === (await readlink(b))
    )
      return;
    if (
      !left.isFile() ||
      !right.isFile() ||
      left.size !== right.size ||
      (left.mode & 0o111 && !(right.mode & 0o111)) ||
      (await checksum(a)) !== (await checksum(b))
    )
      throw Error("Installer payload mismatch: " + rel);
    count++;
  }
  await compare("");
  if (!count) throw Error("Empty installer payload.");
  return count;
}
