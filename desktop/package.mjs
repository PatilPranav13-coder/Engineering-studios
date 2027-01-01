import { execFileSync } from "node:child_process";
import { packager } from "@electron/packager";
import {
  mkdtemp,
  mkdir,
  cp,
  readFile,
  writeFile,
  copyFile,
} from "node:fs/promises";
import { resolve } from "node:path";
const manifest = JSON.parse(await readFile("package.json", "utf8"));
const { name, version, productName, main } = manifest;
await mkdir(".cache", { recursive: true });
const dir = await mkdtemp(resolve(".cache/stage-"));
await writeFile(".cache/current-stage", dir);
await mkdir(dir + "/desktop", { recursive: true });
for (const f of [
  "main.cjs",
  "updates.cjs",
  "update-windows.cjs",
  "recovery.cjs",
  "preload.cjs",
  "assistant.cjs",
])
  await copyFile("desktop/" + f, dir + "/desktop/" + f);
await mkdir(dir + "/desktop/analysis", { recursive: true });
for (const f of ["runner.cjs", "solver.py", "flow.py", "requirements.txt"])
  await copyFile("desktop/analysis/" + f, dir + "/desktop/analysis/" + f);
await cp("dist", dir + "/dist", { recursive: true });
await copyFile(
  "node_modules/@salusoft89/planegcs/LICENSE",
  dir + "/PlaneGCS-LGPL-2.1.txt",
);
await copyFile("NOTICES.md", dir + "/NOTICES.md");
await copyFile("node_modules/typescript/LICENSE", dir + "/Apache-2.0.txt");
await copyFile(
  "node_modules/replicad-opencascadejs/LICENSE",
  dir + "/LGPL-2.1.txt",
);
await writeFile(
  dir + "/package.json",
  JSON.stringify({ name, version, productName, main }),
);
const outputs = await packager({
  dir,
  out: resolve("release", version),
  platform: process.platform,
  icon: resolve("desktop/studio"),
  arch: process.arch,
  electronVersion: manifest.devDependencies.electron,
  name: productName,
  appBundleId: "studio.engineering.desktop",
  overwrite: true,
  prune: false,
  asar: false,
});
const windows = process.platform === "win32";
const cpu = process.arch === "arm64" ? "aarch64" : "x86_64";
const target = windows ? "windows" : "macos";
const python = resolve(
  ".cache/solver-cpython/cpython-3.11.17-" + target + "-" + cpu + "-none",
  windows ? "python.exe" : "bin/python3.11",
);
for (const output of outputs) {
  const dest = resolve(
    output,
    windows ? "resources" : productName + ".app/Contents/Resources",
    "app/desktop/analysis",
  );
  execFileSync(python, ["-I", "-B", "desktop/bundle_analysis.py", dest], {
    stdio: "inherit",
    windowsHide: true,
  });
}
console.log(outputs);
