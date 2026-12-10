import { open } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { requestIdentity } from "@/server/auth/access";
import { BackendError } from "@/server/accounts/repository";

export const runtime = "nodejs";

const binary = /^v\d{1,5}\.\d{1,5}\.\d{1,5}\.exe$/;
const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  const manifest = asset === "latest.json";
  if (!manifest && !binary.test(asset)) return new NextResponse(null, { status: 404, headers: noStore });
  try {
    await requestIdentity(request);
  } catch (error) {
    if (error instanceof BackendError) return new NextResponse(null, { status: error.status, headers: noStore });
    throw error;
  }

  const directory = process.env.GBOS2_DESKTOP_RELEASE_DIR || "/app/data/desktop-releases/cloud";
  const file = await open(join(directory, asset), "r").catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!file) return new NextResponse(null, { status: 404, headers: noStore });
  try {
    const stats = await file.stat();
    if (!stats.isFile() || !stats.size || stats.size > (manifest ? 32 * 1024 : 512 * 1024 * 1024)) {
      await file.close();
      return new NextResponse(null, { status: 404, headers: noStore });
    }
    const headers: Record<string, string> = {
      ...noStore,
      "Content-Type": manifest ? "application/json" : "application/octet-stream",
      "Content-Length": String(stats.size),
    };
    if (!manifest) headers["Content-Disposition"] = `attachment; filename="CanHost-Cloud-${asset}"`;
    return new NextResponse(Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>, { headers });
  } catch (error) {
    await file.close();
    throw error;
  }
}
