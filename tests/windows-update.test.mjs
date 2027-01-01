import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, mkdtemp, writeFile, rm, rename } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  manifest,
  releaseFeed,
  releaseInfo,
  checksum,
} from "../desktop/distribution.mjs";
import { buildHelper } from "../desktop/build-msix-helper.mjs";
import { windowsUpdater, candidate } from "../desktop/update-windows.cjs";
import { releases } from "../desktop/updates.cjs";

const content = Buffer.from("test data");
const digest = createHash("sha256").update(content).digest("hex");
const info = releaseInfo("win32", "x64", "0.14.10", true);
const index = releaseFeed(info, digest, content.length);
const installed = { version: "1.14.9.0" };
const options = {
  url: releases + "/latest/download/Windows-x64.json",
  allowAnyVersion: false,
};
test("Only newer Windows packages at the matching versioned release path are eligible", () => {
  assert.equal(candidate(index, installed.version).url, info.url);
  for (const v of ["1.14.10.0", "1.15.0.0", "2.0.0.0"])
    assert.equal(candidate(index, v), null);
  for (const v of [
    "1.02.0.0",
    "1.1.1.1",
    "0.14.9.0",
    "65536.0.0.0",
    "1.2.3",
    "4.a.1.0",
  ])
    assert.throws(() => candidate(index, v));
  for (const change of [
    { size: 2 ** 31 },
    { size: -1 },
    { size: 2.5 },
    { sha256: "bad" },
    { version: "1.15.0.0" },
    { url: info.url + "?other" },
    { url: "https://example.org/update.msix" },
  ]) {
    const copy = structuredClone(index);
    Object.assign(copy.releases[0].updateTo, change);
    assert.throws(() => candidate(copy, installed.version));
  }
});
test("Redirected GitHub asset is streamed and verified before the deployment handoff", async () => {
  const cdn = "https://release-assets.githubusercontent.com/assets/opaque";
  let path;
  const calls = [];
  const native = windowsUpdater(
    installed,
    async (url, init) => {
      calls.push(url.href);
      assert.equal(init.redirect, "manual");
      assert.equal(init.credentials, "omit");
      if (url.href === options.url)
        return Response.redirect(
          releases + "/download/v0.14.10/Windows-x64.json",
        );
      if (url.href.endsWith(".json")) return Response.json(index);
      if (url.href === info.url) return Response.redirect(cdn);
      assert.equal(url.href, cdn);
      return new Response(content);
    },
    async (file, asset) => {
      path = file;
      assert.deepEqual(await readFile(file), content);
      assert.equal(asset.sha256, digest);
    },
  );
  const events = [];
  for (const event of ["update-available", "update-downloaded"])
    native.on(event, () => events.push(event));
  assert.throws(() => native.setFeedURL({ ...options, allowAnyVersion: true }));
  native.setFeedURL(options);
  await native.checkForUpdates();
  assert.deepEqual(events, ["update-available", "update-downloaded"]);
  assert.equal(calls.length, 4);
  await assert.rejects(readFile(path), /ENOENT/);
});
test("Invalid responses and corrupted or oversized downloads never reach deployment", async () => {
  let handedOff = false;
  for (const response of [
    new Response("tampering"),
    new Response("short"),
    new Response("too many bytes"),
    new Response("", { status: 404 }),
    Response.redirect("http://release-assets.githubusercontent.com/asset"),
    Response.redirect("https://example.org/download"),
    Response.redirect("https://user@objects.githubusercontent.com/file"),
  ]) {
    const native = windowsUpdater(
      installed,
      async (url) =>
        url.href === options.url ? Response.json(index) : response,
      () => {
        handedOff = true;
      },
    );
    await assert.rejects(
      native.checkForUpdates(),
      /verification failed|expected size|unavailable|redirect/,
    );
  }
  const bad = windowsUpdater(
    installed,
    async () => new Response("x".repeat(65537)),
    () => {
      handedOff = true;
    },
  );
  await assert.rejects(bad.checkForUpdates(), /expected size/);
  assert.equal(handedOff, false);
});

test(
  "Compiled Windows verifier checks the local manifest and digest without installing anything",
  { skip: process.platform !== "win32" },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "msix test "));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const helper = join(dir, "DeployMsix.exe"),
      file = join(dir, "test.msix");
    buildHelper(helper);
    const source = manifest(
      "0.14.4",
      "CN=Engineering Studio Packaging Test",
      false,
    );
    const check = async (xml, hash) => {
      await writeFile(join(dir, "AppxManifest.xml"), xml);
      execFileSync(
        join(process.env.SystemRoot, "System32", "tar.exe"),
        ["-a", "-cf", "test.zip", "AppxManifest.xml"],
        { cwd: dir, windowsHide: true },
      );
      await rename(join(dir, "test.zip"), file);
      execFileSync(
        helper,
        ["--verify-test", file, "1.14.4.0", hash ?? (await checksum(file))],
        { stdio: "pipe", windowsHide: true },
      );
    };
    await check(source);
    await assert.rejects(check(source, "0".repeat(64)), /digest mismatch/);
    for (const [from, to] of [
      ["PackagingTest", "Desktop"],
      ["CN=Engineering", "CN=Other"],
      ["x64", "arm64"],
      ["1.14.4.0", "1.14.5.0"],
    ])
      await assert.rejects(
        check(source.replace(from, to)),
        /identity mismatch/,
      );
  },
);
