import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { png } from "./icons.mjs";
import {
  windowsVersion,
  checksum,
  manifest,
  releaseFeed,
  releaseInfo,
  verifyTree,
} from "./distribution.mjs";
import updates from "./updates.cjs";
import { buildHelper } from "./build-msix-helper.mjs";

const [mode, ...extra] = process.argv.slice(2);
if (!["--verify", "--signed"].includes(mode) || extra.length)
  throw Error("Choose --verify or --signed.");
const signed = mode === "--signed";
const { platform, arch } = process;
const { version, productName } = JSON.parse(
  await readFile("package.json", "utf8"),
);
const info = releaseInfo(platform, arch, version, signed);
const windows = platform === "win32";
const bundle = productName + ".app";
const packaged = resolve(
  "release",
  version,
  productName + "-" + platform + "-" + arch,
);
const source = windows ? packaged : join(packaged, bundle);
const payload = windows ? "resources/app" : "Contents/Resources/app";
const executable = windows
  ? productName + ".exe"
  : "Contents/MacOS/" + productName;
const python = windows ? "python.exe" : "bin/python3.11";
const out = resolve(
  signed ? "release" : ".artifacts",
  version,
  signed ? "signed" : "installer-check",
  updates.platformKey(platform, arch),
);
const env = (name) => {
  const v = process.env[name]?.trim();
  if (!v) throw Error("Set " + name + " to use the local signing identity.");
  return v;
};
function run(file, ...args) {
  execFileSync(file, args, { windowsHide: true, stdio: "inherit" });
}
const readCommand = (file, ...args) =>
  execFileSync(file, args, { windowsHide: true, encoding: "utf8" }).trim();

async function sdk() {
  const root = join(env("ProgramFiles(x86)"), "Windows Kits", "10", "bin");
  const dirs = existsSync(root) ? await readdir(root) : [];
  const dir = dirs
    .filter((n) => /^10\.0\.\d+\.\d+$/.test(n))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .map((n) => join(root, n, "x64"))
    .find(
      (d) =>
        existsSync(join(d, "makeappx.exe")) &&
        (!signed || existsSync(join(d, "signtool.exe"))),
    );
  if (!dir) throw Error("Install the Windows SDK with x64 packaging tools.");
  return dir;
}

async function windowsIdentity() {
  if (!signed) return { publisher: "CN=Engineering Studio Packaging Test" };
  const fingerprint = env("STUDIO_WIN_CERT_SHA1");
  if (!/^[a-fA-F0-9]{40}$/.test(fingerprint))
    throw Error("Invalid certificate thumbprint.");
  const publisher = readCommand(
    "powershell.exe",
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $ErrorActionPreference="Stop"; $cert=Get-Item -LiteralPath "Cert:\\CurrentUser\\My\\' +
      fingerprint +
      '"; if(!$cert.HasPrivateKey -or !$cert.Verify()){throw "A trusted signing identity with a private key is required"}; $cert.Subject',
  );
  return { publisher, fingerprint };
}

async function buildWindows(temp, artifact) {
  const { publisher, fingerprint } = await windowsIdentity();
  const tools = await sdk();
  const make = join(tools, "makeappx.exe"),
    sign = join(tools, "signtool.exe");
  const root = join(temp, "app");
  await cp(source, root, { recursive: true });
  const signFile = (file) => {
    run(
      sign,
      "sign",
      "/fd",
      "SHA256",
      "/sha1",
      fingerprint,
      "/tr",
      "http://timestamp.digicert.com",
      "/td",
      "SHA256",
      file,
    );
    run(sign, "verify", "/pa", "/all", "/tw", file);
  };
  const helper = join(root, payload, "desktop/DeployMsix.exe");
  buildHelper(helper);
  if (signed) {
    await tag(root);
    signFile(join(root, executable));
    signFile(helper);
  }
  await mkdir(join(root, "Assets"));
  for (const [name, size] of [
    ["Small", 44],
    ["StoreLogo", 50],
    ["Tile", 150],
  ])
    await writeFile(join(root, "Assets", name + ".png"), png(size));
  await writeFile(
    join(root, "AppxManifest.xml"),
    manifest(version, publisher, signed),
  );
  run(make, "pack", "/d", root, "/p", artifact, "/o");
  if (signed) signFile(artifact);
  else
    run(
      helper,
      "--verify-test",
      artifact,
      windowsVersion(version),
      await checksum(artifact),
    );
  const extracted = join(temp, "expanded");
  run(make, "unpack", "/p", artifact, "/d", extracted, "/o");
  if (!existsSync(join(extracted, "AppxManifest.xml")))
    throw Error("Missing MSIX manifest.");
  // MakeAppx may reserialize the manifest. The application bytes must be identical.
  const count = await verifyTree(root, extracted, { skipManifest: true });
  if (signed)
    run(sign, "verify", "/pa", "/all", "/tw", join(extracted, executable));
  console.log("Verified MSIX payload files", count);
}

async function tag(app) {
  const file = join(app, payload, "package.json");
  const data = JSON.parse(await readFile(file, "utf8"));
  await writeFile(
    file,
    JSON.stringify({ ...data, updateChannel: updates.stable }),
  );
}

async function buildMac(temp, artifact) {
  const root = join(temp, "applications");
  const app = join(root, bundle);
  const expanded = join(temp, "expanded");
  await mkdir(root);
  run("ditto", source, app);
  let installerIdentity, profile;
  function notarize(file) {
    run(
      "xcrun",
      "notarytool",
      "submit",
      file,
      "--keychain-profile",
      profile,
      "--wait",
    );
  }
  function staple(file) {
    run("xcrun", "stapler", "staple", file);
    run("xcrun", "stapler", "validate", file);
  }
  if (signed) {
    const identity = env("STUDIO_MAC_APPLICATION");
    installerIdentity = env("STUDIO_MAC_INSTALLER");
    profile = env("STUDIO_NOTARY_PROFILE");
    const team = identity.match(
      /^Developer ID Application: .+ \(([A-Z0-9]{10})\)$/,
    )?.[1];
    if (
      !team ||
      !installerIdentity.startsWith("Developer ID Installer: ") ||
      !installerIdentity.endsWith("(" + team + ")")
    )
      throw Error(
        "Provide Developer ID Application and Installer identities from the same team.",
      );
    await tag(app);
    const { sign } = await import("@electron/osx-sign");
    await sign({
      app,
      identity,
      platform: "darwin",
      type: "distribution",
      hardenedRuntime: true,
      preEmbedProvisioningProfile: false,
      preAutoEntitlements: false,
      ignore: (file) =>
        file.includes("/Contents/Resources/app/") &&
        !/\.(so|dylib)$|\/python3\.11$/.test(file),
    });
    run("codesign", "--verify", "--deep", "--strict", "--verbose=2", app);
    const submission = join(temp, "submission.zip");
    run("ditto", "-c", "-k", "--keepParent", app, submission);
    notarize(submission);
    staple(app);
    run("spctl", "--assess", "--type", "execute", app);
    run(
      "ditto",
      "-c",
      "-k",
      "--keepParent",
      app,
      join(dirname(artifact), info.asset),
    );
  }
  run(
    "pkgbuild",
    "--root",
    root,
    "--identifier",
    "studio.engineering.desktop.pkg",
    "--install-location",
    "/Applications",
    "--version",
    version,
    ...(signed ? ["--sign", installerIdentity, "--timestamp"] : []),
    artifact,
  );
  if (signed) {
    notarize(artifact);
    staple(artifact);
    run("pkgutil", "--check-signature", artifact);
    run("spctl", "--assess", "--type", "install", artifact);
  }
  run("pkgutil", "--expand-full", artifact, expanded);
  const extracted = join(expanded, "Payload", bundle);
  console.log(
    "Verified PKG payload files",
    await verifyTree(signed ? app : source, extracted),
  );
  if (signed) run("codesign", "--verify", "--deep", "--strict", extracted);
}

async function build() {
  const manifestFile = join(source, payload, "package.json");
  if (!existsSync(manifestFile))
    throw Error("Run npm run package on this host first.");
  const built = JSON.parse(await readFile(manifestFile, "utf8"));
  if (
    built.version !== version ||
    built.productName !== productName ||
    built.updateChannel
  )
    throw Error("Use a fresh, matching native package.");
  for (const file of [
    executable,
    ...[
      "dist/index.html",
      "desktop/updates.cjs",
      "desktop/recovery.cjs",
      "desktop/analysis/solver.py",
      "desktop/analysis/python/" + python,
    ].map((f) => join(payload, f)),
  ]) {
    if (!(await stat(join(source, file))).size)
      throw Error("Empty payload file: " + file);
  }
  if (signed && existsSync(out))
    throw Error("A signed output already exists for this version.");
  const temp = await mkdtemp(join(tmpdir(), "studio-install-"));
  try {
    const candidate = join(temp, "candidate");
    await mkdir(candidate);
    const artifact = join(candidate, info.installer);
    await (windows ? buildWindows : buildMac)(temp, artifact);
    if (signed) {
      const file = join(candidate, info.asset);
      const index = releaseFeed(
        info,
        await checksum(file),
        (await stat(file)).size,
      );
      await writeFile(
        join(candidate, info.index),
        JSON.stringify(index, null, 2) + "\n",
      );
    }
    const hashes = [];
    for (const file of (await readdir(candidate)).sort())
      hashes.push((await checksum(join(candidate, file))) + "  " + file);
    await writeFile(
      join(candidate, updates.platformKey(platform, arch) + "-SHA256SUMS.txt"),
      hashes.join("\n") + "\n",
    );
    await mkdir(dirname(out), { recursive: true });
    await cp(candidate, out, {
      recursive: true,
      force: !signed,
      errorOnExist: signed,
    });
    for (const row of hashes) {
      const [digest, name] = row.split("  ");
      if ((await checksum(join(out, name))) !== digest)
        throw Error("Copy failed verification.");
    }
    console.log(
      signed ? "Verified signed files" : "Unsigned packaging test only",
      out,
    );
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
await build();
