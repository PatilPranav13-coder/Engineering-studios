const { EventEmitter } = require("node:events");
const { createHash } = require("node:crypto");
const { createWriteStream } = require("node:fs");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { pipeline } = require("node:stream/promises");
const { promisify } = require("node:util");
const run = promisify(require("node:child_process").execFile);
const { releases } = require("./updates.cjs");

const index = releases + "/latest/download/Windows-x64.json";
const cdn = new Set([
  "release-assets.githubusercontent.com",
  "objects.githubusercontent.com",
]);
const quad = (value) => {
  if (
    typeof value !== "string" ||
    !/^[1-9]\d{0,4}\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.0$/.test(value)
  )
    throw Error("Invalid MSIX version.");
  const parts = value.split(".").map(Number);
  if (parts.some((n) => n > 65535)) throw Error("Invalid MSIX version.");
  return parts;
};

function candidate(data, installed) {
  const next = quad(data.currentRelease);
  const current = quad(installed);
  const i = next.findIndex((n, i) => n !== current[i]);
  if (i < 0 || next[i] < current[i]) return null;
  const version = [next[0] - 1, next[1], next[2]].join(".");
  const url =
    releases +
    "/download/v" +
    version +
    "/Engineering-Studio-" +
    version +
    "-Windows-x64.msix";
  const entry =
    Array.isArray(data.releases) &&
    data.releases.find((r) => r.version === data.currentRelease);
  const asset = entry?.updateTo;
  if (
    !asset ||
    asset.version !== data.currentRelease ||
    asset.url !== url ||
    typeof asset.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(asset.sha256) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > 1024 ** 3
  )
    throw Error("Invalid Windows update metadata.");
  return asset;
}

// GitHub redirects release assets to temporary CDN links without .msix suffixes.
// Never forward credentials, follow arbitrary redirects or buffer an installer.
async function* download(request, source, limit) {
  let url = new URL(source);
  const signal = AbortSignal.timeout(source === index ? 30000 : 15 * 60 * 1000);
  for (let n = 0; n < 5; n++) {
    const res = await request(url, {
      signal,
      redirect: "manual",
      credentials: "omit",
    });
    if (res.status === 200 && res.body) {
      let size = 0;
      for await (const bytes of res.body) {
        size += bytes.length;
        if (size > limit) throw Error("Download exceeds expected size.");
        yield bytes;
      }
      return;
    }
    await res.body?.cancel();
    const location = res.headers.get("location");
    if (![301, 302, 303, 307, 308].includes(res.status) || !location)
      throw Error("Release unavailable.");
    url = new URL(location, url);
    const releaseIndex =
      source === index &&
      url.href.startsWith(releases + "/download/") &&
      /^v\d+\.\d+\.\d+\/Windows-x64\.json$/.test(
        url.href.slice((releases + "/download/").length),
      );
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      (!releaseIndex && !cdn.has(url.hostname))
    )
      throw Error("Unexpected release redirect.");
  }
  throw Error("Too many release redirects.");
}

async function deploy(file, asset) {
  await run(
    join(__dirname, "DeployMsix.exe"),
    ["--update", file, asset.version, asset.sha256],
    { windowsHide: true },
  );
}

function windowsUpdater(msix, request = globalThis.fetch, install = deploy) {
  return Object.assign(new EventEmitter(), {
    setFeedURL(options) {
      if (options.url !== index || options.allowAnyVersion !== false)
        throw Error("Unexpected update source.");
    },
    async checkForUpdates() {
      const chunks = [];
      for await (const chunk of download(request, index, 64 * 1024))
        chunks.push(chunk);
      const asset = candidate(
        JSON.parse(Buffer.concat(chunks).toString("utf8")),
        msix.version,
      );
      if (!asset) return this.emit("update-not-available");
      this.emit("update-available");
      const dir = await mkdtemp(join(tmpdir(), "studio-msix-"));
      const file = join(dir, "update.msix");
      try {
        const hash = createHash("sha256");
        let size = 0;
        await pipeline(
          download(request, asset.url, asset.size),
          async function* (source) {
            for await (const bytes of source) {
              size += bytes.length;
              hash.update(bytes);
              yield bytes;
            }
          },
          createWriteStream(file, { flags: "wx" }),
        );
        if (size !== asset.size || hash.digest("hex") !== asset.sha256)
          throw Error("Windows update verification failed.");
        await install(file, asset);
        this.emit("update-downloaded");
      } finally {
        await rm(dir, { recursive: true, force: true, maxRetries: 3 });
      }
    },
  });
}

module.exports = { windowsUpdater, candidate };
