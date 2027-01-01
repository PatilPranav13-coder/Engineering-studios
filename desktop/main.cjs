const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  protocol,
  net,
  Menu,
} = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { productName, updateChannel } = require("../package.json");
app.setName(productName);
const software = process.argv.includes("--software");
if (software) app.disableHardwareAcceleration();
protocol.registerSchemesAsPrivileged([
  {
    scheme: "studio",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);
const root = path.resolve(__dirname, "../dist");
const files = new Map();
const max = 16 * 1024 * 1024;
const filters = [{ name: "Engineering project", extensions: ["estudio"] }];
function sameFile(a, b) {
  return a.toLowerCase() === b.toLowerCase();
}
function remember(file) {
  for (const [key, known] of files)
    if (sameFile(known, file)) return { key, name: path.basename(file) };
  const key = randomUUID();
  files.set(key, file);
  return { key, name: path.basename(file) };
}
const assistant = require("./assistant.cjs");
const recovery = require("./recovery.cjs")(
  path.join(app.getPath("userData"), "Recovery"),
);
let win, analysisJob, aiJob;
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});
function create() {
  win = new BrowserWindow({
    width: 1460,
    height: 940,
    minWidth: 930,
    minHeight: 650,
    backgroundColor: "#141820",
    title: productName,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, cb) =>
    cb(false),
  );
  win.webContents.on("console-message", (details) => {
    if (["error", "warning"].includes(details.level))
      console.error(details.message);
  });
  let lastCrash = 0;
  win.webContents.on("render-process-gone", (_, details) => {
    analysisJob?.abort();
    aiJob?.abort();
    files.clear();
    void recovery.endSession(false);
    if (details.reason === "clean-exit" || !win || win.isDestroyed()) return;
    if (Date.now() - lastCrash < 30000) {
      dialog.showErrorBox(
        productName,
        "The workspace stopped twice. Restart Engineering Studio to recover saved edits.",
      );
      win.destroy();
      return;
    }
    lastCrash = Date.now();
    // Start with the SVG viewport after a renderer crash. Do not persist
    // this override or change the user's normal graphics preference.
    void win.loadURL(
      "studio://local/index.html?restarted" + (software ? "&software" : ""),
    );
  });
  win.on("closed", () => {
    void recovery.endSession(false);
    analysisJob?.abort();
    aiJob?.abort();
    win = null;
    files.clear();
  });
  win.loadURL("studio://local/index.html" + (software ? "?software" : ""));
}
function handle(channel, fn) {
  ipcMain.handle(channel, (e, ...args) => {
    if (e.sender !== win?.webContents || e.senderFrame !== e.sender.mainFrame)
      throw Error("Unexpected IPC request");
    return fn(...args);
  });
}
app.whenReady().then(() => {
  protocol.handle("studio", (request) => {
    const url = new URL(request.url);
    const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
    if (url.host !== "local" || !file.startsWith(root + path.sep))
      return new Response(null, { status: 403 });
    return net.fetch(pathToFileURL(file).href);
  });
  if (process.platform === "darwin")
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: "appMenu" },
        { role: "editMenu" },
        { role: "windowMenu" },
      ]),
    );
  else Menu.setApplicationMenu(null);
  const updates = require("./updates.cjs").desktopUpdater(
    require("electron"),
    updateChannel,
  );
  void updates.start();
  handle("updates", () => updates.show(win));
  handle("recovery-list", recovery.list);
  handle("recovery-read", recovery.read);
  handle("recovery-write", recovery.write);
  handle("recovery-forget", recovery.forget);
  handle("ai-models", () => assistant.models());
  handle("ai-cancel", () => aiJob?.abort());
  handle("ai-generate", async (input) => {
    if (aiJob) throw Error("Wait for the previous request to stop.");
    aiJob = new AbortController();
    try {
      return await assistant.generate(
        input,
        AbortSignal.any([aiJob.signal, AbortSignal.timeout(180000)]),
      );
    } finally {
      aiJob = undefined;
    }
  });
  handle("open", async () => {
    const { filePaths, canceled } = await dialog.showOpenDialog(win, {
      filters,
      properties: ["openFile"],
    });
    if (canceled) return null;
    const file = filePaths[0];
    if (
      path.extname(file).toLowerCase() !== ".estudio" ||
      (await fs.stat(file)).size > max
    )
      throw Error("Choose an .estudio project up to 16 MiB.");
    return { ...remember(file), text: await fs.readFile(file, "utf8") };
  });
  handle("geometry", async () => {
    const extensions = ["step", "stp", "stl", "obj"];
    const { filePaths, canceled } = await dialog.showOpenDialog(win, {
      title: "Import solid geometry",
      filters: [{ name: "CAD solids and meshes", extensions }],
      properties: ["openFile"],
    });
    if (canceled || !filePaths.length) return null;
    const file = filePaths[0];
    if (
      !extensions.includes(path.extname(file).toLowerCase().slice(1)) ||
      (await fs.stat(file)).size > max
    )
      throw Error("Select a STEP, STL or OBJ file up to 16 MiB.");
    return {
      name: path.basename(file),
      bytes: new Uint8Array(await fs.readFile(file)),
    };
  });
  handle("save", async (data, key, label, step, occupied = []) => {
    if (
      ![false, true, "stl", "obj", "pdf", "svg", "dxf", "csv", "txt"].includes(
        step,
      )
    )
      throw Error("Unknown output format.");
    const mesh = step === "stl" || step === "obj";
    if (
      (mesh ? !(data instanceof Uint8Array) : typeof data !== "string") ||
      Buffer.byteLength(data) > (step ? 64 : 16) * 1024 * 1024
    )
      throw Error("File exceeds size limit.");
    let file = step ? null : files.get(key);
    const ext = typeof step === "string" ? step : step ? "step" : "estudio";
    if (!file) {
      const safe = String(label)
        .replace(/[^a-z0-9 _-]/gi, "_")
        .slice(0, 70);
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        defaultPath: safe + "." + ext,
        filters: step
          ? [
              {
                name:
                  ext.toUpperCase() +
                  (mesh
                    ? " mesh"
                    : step === true
                      ? " solids"
                      : step === "txt"
                        ? " analysis report"
                        : step === "csv"
                          ? " parts list"
                          : " drawing"),
                extensions: [ext],
              },
            ]
          : filters,
      });
      if (canceled || !filePath) return null;
      if (path.extname(filePath).toLowerCase() !== "." + ext)
        throw Error("Use the ." + ext + " extension.");
      file = filePath;
    }
    if (
      !step &&
      occupied.some((k) => files.has(k) && sameFile(files.get(k), file))
    )
      return {
        error:
          "That file is already open in another tab. Choose a different filename.",
      };
    if (step === "pdf") {
      data = await win.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, left: 0, bottom: 0, right: 0 },
        pageRanges: "1",
      });
      if (!data.length || data.length > 64 * 1024 * 1024)
        throw Error("Invalid PDF size.");
    }
    const tmp = file + "." + randomUUID() + ".tmp";
    try {
      await fs.writeFile(tmp, data, { flag: "wx", flush: true });
      await fs.rename(tmp, file);
    } catch (err) {
      await fs.unlink(tmp).catch(() => {});
      throw err;
    }
    return step ? { name: path.basename(file) } : remember(file);
  });
  handle("study", async (step, settings) => {
    if (analysisJob) throw Error("Another analysis is still finishing.");
    const controller = new AbortController();
    analysisJob = controller;
    try {
      return await require("./analysis/runner.cjs").solve(
        step,
        settings,
        (text) => {
          if (!win?.isDestroyed()) win?.webContents.send("study-status", text);
        },
        controller.signal,
      );
    } finally {
      analysisJob = undefined;
    }
  });
  handle("cancel-study", () => analysisJob?.abort());
  handle("fullscreen", () => win.setFullScreen(!win.isFullScreen()));
  handle(
    "discard",
    () =>
      dialog.showMessageBoxSync(win, {
        type: "warning",
        buttons: ["Keep editing", "Discard changes"],
        defaultId: 0,
        cancelId: 0,
        message: "Discard unsaved project changes?",
      }) === 1,
  );
  create();
  app.on("activate", () => {
    if (!win) create();
  });
});
app.on("web-contents-created", (_event, contents) => {
  contents.on("will-prevent-unload", (event) => {
    if (
      dialog.showMessageBoxSync(win, {
        type: "warning",
        buttons: ["Keep editing", "Discard changes"],
        cancelId: 0,
        message: "Close without saving changes?",
      }) === 1
    ) {
      void recovery.endSession(true);
      event.preventDefault();
    }
  });
});
let drained = false;
app.on("will-quit", (event) => {
  if (drained) return;
  event.preventDefault();
  recovery.drain().then(() => {
    drained = true;
    setImmediate(() => app.quit());
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
