import { execFileSync } from "node:child_process";
const linux = process.platform === "linux" && !process.argv.includes("--mac");
if (linux && process.arch !== "x64")
  throw Error(
    "The Linux development solver requires x86-64. Desktop packages are available for Windows and macOS.",
  );
const platforms = process.argv.includes("--mac")
  ? ["aarch64", "x86_64"]
  : [
      linux
        ? "linux-x86_64"
        : process.platform === "win32"
          ? "win"
          : process.arch === "arm64"
            ? "aarch64"
            : "x86_64",
    ];
for (const cpu of platforms) {
  const target = linux
    ? "linux-x86_64"
    : cpu === "win"
      ? "windows-x86_64"
      : "macos-" + cpu;
  const launch = (...args) =>
    execFileSync("uv", args, {
      stdio: "inherit",
      windowsHide: true,
      env: linux
        ? process.env
        : { ...process.env, MACOSX_DEPLOYMENT_TARGET: "13.0" },
    });
  launch(
    "python",
    "install",
    "--no-bin",
    ...(process.platform === "win32" ? ["--no-registry"] : []),
    "--install-dir",
    ".cache/solver-cpython",
    "cpython-3.11.17-" + target + (linux ? "-gnu" : "-none"),
  );
  launch(
    "pip",
    "install",
    "--target",
    ".cache/solver-" + cpu + "/site",
    "--link-mode",
    "copy",
    "--python",
    "3.11",
    "--only-binary",
    ":all:",
    ...(linux
      ? []
      : [
          "--python-platform",
          cpu === "win" ? "x86_64-pc-windows-msvc" : cpu + "-apple-darwin",
        ]),
    "-r",
    "desktop/analysis/requirements.txt",
  );
}
