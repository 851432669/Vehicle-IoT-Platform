import assert from "node:assert/strict";
import test from "node:test";
import { desktopReleaseFilename, isDesktopReleaseAsset } from "../src/lib/desktop-release-assets.ts";

test("desktop release assets allow manifest, full exe, and CANPATCH1 delta patches", () => {
  assert.equal(isDesktopReleaseAsset("latest.json"), true);
  assert.equal(isDesktopReleaseAsset("v1.6.3.exe"), true);
  assert.equal(isDesktopReleaseAsset("v1.6.3-from-da037aeccde7.patch"), true);
  assert.equal(desktopReleaseFilename("v1.6.3.exe"), "CanHost-Cloud-v1.6.3.exe");
  assert.equal(desktopReleaseFilename("v1.6.3-from-da037aeccde7.patch"), "v1.6.3-from-da037aeccde7.patch");

  for (const bad of [
    "../latest.json",
    "cloud-ed25519.dpapi",
    "v1.6.3.exe.part",
    "v1.6.3-from-nothex123456.patch",
    "v1.6.3-from-1234.patch",
    "sub/v1.6.3.exe",
  ]) {
    assert.equal(isDesktopReleaseAsset(bad), false, bad);
  }
});
