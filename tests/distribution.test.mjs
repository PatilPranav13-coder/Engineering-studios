import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { png } from "../desktop/icons.mjs";
import {
  verifyTree,
  releaseFeed,
  releaseInfo,
  manifest,
  windowsVersion,
} from "../desktop/distribution.mjs";
import updates from "../desktop/updates.cjs";

const win = {
  platform: "win32",
  arch: "x64",
  packaged: true,
  channel: "signed-stable",
  msix: {
    signatureKind: "developer",
    developmentMode: false,
    familyName: "EngineeringStudio.Desktop_abcdefghijklm",
    version: "1.14.3.0",
  },
};
const mac = {
  platform: "darwin",
  arch: "arm64",
  packaged: true,
  channel: "signed-stable",
};
async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), "studio-package-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
test("Development, portable, unsigned, externally managed and Store builds do not use a release feed", async (t) => {
  for (const options of [
    { ...mac, packaged: false },
    { ...mac, channel: undefined },
    { ...win, channel: "preview" },
    { ...win, msix: null },
    ...[
      { ...win.msix, signatureKind: "none" },
      { ...win.msix, signatureKind: "store" },
      { ...win.msix, familyName: "Other.Desktop_abcdefghijklm" },
      { ...win.msix, appInstallerUri: "https://example.org/feed" },
      { ...win.msix, developmentMode: true },
    ].map((msix) => ({ ...win, msix })),
  ]) {
    assert.equal(updates.feed(options), null);
  }
  const u = updates.makeUpdater({}, null, await temporary(t));
  await u.start();
  u.check();
  await assert.rejects(u.setAutomatic(true), /unavailable/);
  assert.equal(u.status().state, "unavailable");
});
test("MSIX versions are monotonic, publisher is escaped, verification has a separate identity", () => {
  assert.equal(windowsVersion("0.14.4"), "1.14.4.0");
  assert.equal(windowsVersion("1.0.0"), "2.0.0.0");
  for (const bad of [
    "1.0.0-alpha",
    "65535.0.0",
    "0.00.4",
    "1.0.65536",
    "0.1",
    "../0.1.2",
  ])
    assert.throws(() => windowsVersion(bad));
  assert.match(
    manifest("0.14.4", 'CN="A & B"', true),
    /Publisher="CN=&quot;A &amp; B&quot;"/,
  );
  assert.match(
    manifest("0.14.4", "CN=Fixture", false),
    /EngineeringStudio.PackagingTest/,
  );
  assert.throws(() => manifest("0.14.4", "", true));
  for (const n of [44, 50, 150]) {
    const image = png(n);
    assert.equal(image.readUInt32BE(16), n);
    assert.equal(image.readUInt32BE(20), n);
  }
});
test("Stable feeds address matching versioned release assets on Windows and both Mac architectures", () => {
  for (const target of [win, mac, { ...mac, arch: "x64" }]) {
    const platform = target.platform;
    const options = updates.feed(target);
    const info = releaseInfo(platform, target.arch, "0.14.4", true);
    const index = releaseFeed(info, "a".repeat(64), 100);
    assert.equal(
      options.url,
      updates.releases + "/latest/download/" + info.index,
    );
    assert.equal(
      index.currentRelease,
      platform === "win32" ? "1.14.4.0" : "0.14.4",
    );
    assert.equal(index.releases[0].version, index.currentRelease);
    assert.equal(
      index.releases[0].updateTo.url,
      updates.releases + "/download/v0.14.4/" + info.asset,
    );
    if (platform === "win32") {
      assert.equal(options.allowAnyVersion, false);
      assert.match(info.asset, /Windows-x64\.msix$/);
    } else {
      assert.equal(options.serverType, "json");
      assert.match(info.installer, /\.pkg$/);
      assert.match(info.asset, /\.zip$/);
    }
    const preview = releaseInfo(platform, target.arch, "0.14.4", false);
    assert.match(preview.installer, /UNSIGNED-TEST/);
    assert.throws(() => releaseFeed(preview, "a".repeat(64), 100));
    assert.throws(() => releaseFeed(info, "", 0));
  }
});
test("Update checks require consent, do not overlap, survive network failures and never force quit", async (t) => {
  const profile = await temporary(t);
  const calls = [];
  const fake = () =>
    Object.assign(new EventEmitter(), {
      setFeedURL(data) {
        calls.push(data);
      },
      checkForUpdates() {},
      quitAndInstall() {
        assert.fail("Unexpected forced exit");
      },
    });
  const options = updates.feed(win);
  const native = fake();
  const u = updates.makeUpdater(native, options, profile);
  await u.start();
  assert.equal(calls.length, 0);
  await u.setAutomatic(true);
  u.check();
  assert.equal(calls.length, 1);
  native.emit("error", Error("offline"));
  assert.equal(u.status().state, "error");
  u.check();
  native.emit("update-not-available");
  assert.equal(u.status().state, "current");
  const next = fake();
  const reopened = updates.makeUpdater(next, options, profile);
  await reopened.start();
  assert.equal(calls.length, 3);
  next.emit("update-available");
  reopened.check();
  assert.equal(reopened.status().state, "downloading");
  next.emit("update-downloaded");
  reopened.check();
  assert.equal(reopened.status().state, "ready");
  await reopened.setAutomatic(false);
  await updates.makeUpdater(fake(), options, profile).start();
  assert.deepEqual(calls, [options, options, options]);
});
test("Extracted installer contents must match the original even for same-length changes", async (t) => {
  const root = await temporary(t);
  for (const dir of ["source", "expanded"]) {
    await mkdir(join(root, dir, "solver"), { recursive: true });
    await writeFile(join(root, dir, "solver", "example"), "correct");
  }
  const a = join(root, "source"),
    b = join(root, "expanded");
  assert.equal(await verifyTree(a, b), 1);
  await writeFile(join(b, "solver", "example"), "changed");
  await assert.rejects(verifyTree(a, b), /mismatch/);
  await rm(join(b, "solver", "example"));
  await assert.rejects(verifyTree(a, b), /ENOENT/);
});
