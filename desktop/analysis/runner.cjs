const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");

function runtime() {
  const windows = process.platform === "win32";
  const cpu = process.arch === "arm64" ? "aarch64" : "x86_64";
  const target = windows
    ? "windows"
    : process.platform === "linux"
      ? "linux"
      : "macos";
  const bin = windows ? "python.exe" : "bin/python3.11";
  const portable = path.resolve(__dirname, "python", bin);
  if (existsSync(portable)) return portable;
  const development = path.resolve(
    __dirname,
    "../../.cache/solver-cpython/cpython-3.11.17-" +
      target +
      "-" +
      cpu +
      (target === "linux" ? "-gnu" : "-none"),
    bin,
  );
  if (existsSync(development)) return development;
  throw Error(
    "Local analysis runtime is missing. Install the complete application bundle.",
  );
}
async function solve(step, settings, progress, signal) {
  if (
    typeof step !== "string" ||
    !step.startsWith("ISO-10303-21;") ||
    Buffer.byteLength(step) > 16 * 1024 * 1024
  )
    throw Error("Use a generated solid up to 16 MiB.");
  const input = JSON.stringify(settings);
  if (
    !input ||
    input.length > 32000 ||
    !["mesh", "static", "thermal", "modal", "buckling", "flow"].includes(
      settings.mode,
    )
  )
    throw Error("Invalid analysis settings.");
  const python = runtime();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "engineering-study-"));
  const part = path.join(dir, "part.step");
  try {
    await fs.writeFile(part, step, { flag: "wx" });
    signal?.throwIfAborted();
    return await new Promise((resolve, reject) => {
      // The renderer never supplies a filename, interpreter argument or command.
      const child = spawn(
        python,
        ["-I", "-B", "-X", "utf8", path.join(__dirname, "solver.py")],
        {
          cwd: dir,
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      let data = "",
        n = 0,
        problem = "",
        value,
        diagnostic = "";
      const stop = (message) => {
        problem = message;
        child.kill("SIGKILL");
      };
      const cancel = () => stop("Analysis cancelled.");
      const timer = setTimeout(
        () => stop("Analysis timed out. Try a coarser mesh."),
        180000,
      );
      signal?.addEventListener("abort", cancel, { once: true });
      child.once("error", (e) => {
        problem = e.message;
      });
      child.stdin.on("error", () => {});
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk) => {
        diagnostic = (diagnostic + chunk).slice(-650);
      });
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        n += chunk.length;
        if (n > 18 * 1024 * 1024)
          return stop("Result exceeds 18 MiB. Use larger elements.");
        data += chunk;
        let i;
        while ((i = data.indexOf("\n")) !== -1) {
          const line = data.slice(0, i);
          data = data.slice(i + 1);
          if (!line.startsWith("@studio ")) continue;
          try {
            const event = JSON.parse(line.slice(8));
            if (event.error) problem = String(event.error);
            if (event.progress) progress?.(event.progress);
            if (event.result) value = event.result;
          } catch {
            stop("Malformed solver response.");
          }
        }
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        if (problem || code || !value)
          reject(
            Error(
              problem ||
                diagnostic.trim() ||
                "The local solver stopped. Use a coarser mesh.",
            ),
          );
        else resolve(value);
      });
      child.stdin.end(input);
    });
  } finally {
    await fs.unlink(part).catch(() => {});
    await fs.rmdir(dir).catch(() => {});
  }
}
module.exports = { solve };
