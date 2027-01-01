const fs = require("node:fs/promises");
const path = require("node:path");

const releases =
  "https://github.com/PatilPranav13-coder/Engineering-studios/releases";
const stable = "signed-stable";
function platformKey(platform, arch) {
  if (platform === "win32" && arch === "x64") return "Windows-x64";
  if (platform === "darwin" && ["arm64", "x64"].includes(arch))
    return "macOS-" + arch;
  throw Error("Unsupported update target.");
}

function feed({ platform, arch, packaged, channel, msix }) {
  if (!packaged || channel !== stable) return null;
  if (platform === "win32") {
    if (
      !msix ||
      msix.appInstallerUri ||
      msix.developmentMode !== false ||
      !/^EngineeringStudio\.Desktop_[a-z0-9]{13}$/.test(msix.familyName) ||
      !msix.version ||
      !["developer", "enterprise"].includes(msix.signatureKind)
    )
      return null;
  } else if (platform !== "darwin") return null;
  const url =
    releases + "/latest/download/" + platformKey(platform, arch) + ".json";
  return platform === "darwin"
    ? { url, serverType: "json" }
    : { url, allowAnyVersion: false };
}

function makeUpdater(native, options, profile) {
  const preference = path.join(profile, "automatic-updates");
  let state = options ? "idle" : "unavailable";
  let automatic = false;
  const status = () => ({ state, automatic });
  const fail = () => {
    state = "error";
  };
  if (options) {
    native.on("error", fail);
    native.on("update-not-available", () => {
      state = "current";
    });
    native.on("update-available", () => {
      state = "downloading";
    });
    native.on("update-downloaded", () => {
      state = "ready";
    });
  }
  function check() {
    if (!options || !["idle", "current", "error"].includes(state)) return;
    state = "checking";
    try {
      native.setFeedURL(options);
      Promise.resolve(native.checkForUpdates()).catch(fail);
    } catch {
      fail();
    }
  }
  async function start() {
    if (!options) return;
    try {
      automatic = (await fs.readFile(preference, "utf8")) === "enabled";
      if (automatic) check();
    } catch (e) {
      if (e.code !== "ENOENT") fail();
    }
  }
  async function setAutomatic(value) {
    if (!options || typeof value !== "boolean")
      throw Error("Updates are unavailable.");
    if (value) {
      await fs.writeFile(preference, "enabled", { mode: 0o600, flush: true });
    } else {
      await fs.rm(preference, { force: true });
    }
    automatic = value;
    if (value) check();
  }
  return { check, start, setAutomatic, status };
}

function desktopUpdater({ app, autoUpdater, dialog, shell }, channel) {
  let msix;
  if (process.platform === "win32" && process.windowsStore) {
    try {
      msix = autoUpdater.getPackageInfo();
    } catch {
      /* Disable on unknown package identity. */
    }
  }
  const options = feed({
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
    channel,
    msix,
  });
  const native =
    options && process.platform === "win32"
      ? require("./update-windows.cjs").windowsUpdater(msix)
      : autoUpdater;
  const updater = makeUpdater(native, options, app.getPath("userData"));
  const messages = {
    idle: "Check for a stable release when you are ready.",
    checking: "Checking for a newer release…",
    downloading: "Downloading the update. You can keep working.",
    current: "You have the current stable version.",
    ready:
      "Update ready. Save your projects, then quit normally and reopen Engineering Studio to finish updating.",
    error:
      "Update check failed. Check your connection or retry later. Your installed version is still available.",
    unavailable:
      "Automatic updates require a signed release installation. This build will not download or install updates.",
  };
  async function show(win) {
    const { state, automatic } = updater.status();
    const actions = ["Close", "Release page"];
    const checkable = ["idle", "current", "error"].includes(state);
    if (checkable) actions.push("Check and download");
    if (["checking", "downloading"].includes(state))
      actions.push("Refresh status");
    if (options)
      actions.push(
        automatic ? "Disable automatic checks" : "Enable automatic checks",
      );
    const { response } = await dialog.showMessageBox(win, {
      type: "info",
      title: "Software updates",
      message: "Engineering Studio " + app.getVersion(),
      detail:
        messages[state] +
        (options
          ? "\n\nAutomatic checks are " +
            (automatic ? "on" : "off") +
            ". Checks contact GitHub and download newer stable versions when available. Automatic checks run at launch."
          : ""),
      buttons: actions,
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response === 0) return;
    if (response === 1) return shell.openExternal(releases);
    if (actions[response] === "Check and download") updater.check();
    else if (actions[response] !== "Refresh status")
      await updater.setAutomatic(!automatic);
    if (!win.isDestroyed()) return show(win);
  }
  return { start: updater.start, show };
}
module.exports = {
  desktopUpdater,
  makeUpdater,
  feed,
  releases,
  platformKey,
  stable,
};
