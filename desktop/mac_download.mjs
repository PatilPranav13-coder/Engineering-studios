// Development-only cross-packaging input for mac_archives.py.
import { downloadArtifact } from "@electron/get";
import { mkdir, writeFile, readFile } from "node:fs/promises";
const version = JSON.parse(await readFile("package.json", "utf8"))
  .devDependencies.electron;
const checksums = JSON.parse(
  await readFile("node_modules/electron/checksums.json", "utf8"),
);
await mkdir(".artifacts", { recursive: true });
for (const arch of ["arm64", "x64"]) {
  const zip = await downloadArtifact({
    version,
    artifactName: "electron",
    platform: "darwin",
    arch,
    checksums,
  });
  await writeFile(".artifacts/" + arch + ".txt", zip);
}
