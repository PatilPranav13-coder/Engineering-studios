import { execFileSync } from "node:child_process";
import { join } from "node:path";

export function buildHelper(output) {
  const windows = process.env.SystemRoot;
  const fx = join(windows, "Microsoft.NET", "Framework64", "v4.0.30319");
  const metadata = join(windows, "System32", "WinMetadata");
  execFileSync(
    join(fx, "csc.exe"),
    [
      "/nologo",
      "/platform:x64",
      "/optimize+",
      "/target:exe",
      "/out:" + output,
      ...[
        "System.IO.Compression",
        "System.Runtime",
        "System.Runtime.WindowsRuntime",
        "System.Runtime.InteropServices.WindowsRuntime",
      ].map((name) => "/reference:" + join(fx, name + ".dll")),
      ...[
        "Windows.ApplicationModel",
        "Windows.Foundation",
        "Windows.Management",
        "Windows.Storage",
        "Windows.System",
      ].map((name) => "/reference:" + join(metadata, name + ".winmd")),
      join(process.cwd(), "desktop", "DeployMsix.cs"),
    ],
    { windowsHide: true, stdio: "inherit" },
  );
}
