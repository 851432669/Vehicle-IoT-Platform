const EXE_RE = /^v\d{1,5}\.\d{1,5}\.\d{1,5}\.exe$/;
const PATCH_RE = /^v\d{1,5}\.\d{1,5}\.\d{1,5}-from-[a-f0-9]{12}\.patch$/;

export function isDesktopReleaseAsset(asset: string): boolean {
  return asset === "latest.json" || EXE_RE.test(asset) || PATCH_RE.test(asset);
}

export function isDesktopReleaseManifest(asset: string): boolean {
  return asset === "latest.json";
}

export function desktopReleaseFilename(asset: string): string {
  return PATCH_RE.test(asset) ? asset : `CanHost-Cloud-${asset}`;
}
