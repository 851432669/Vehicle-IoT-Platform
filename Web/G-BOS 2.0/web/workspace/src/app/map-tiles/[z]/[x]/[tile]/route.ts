import { NextRequest, NextResponse } from "next/server";
import { getMapTile, tileHeaders, tileKey } from "@/server/maps/tiles";

export const runtime = "nodejs";

/** 公开底图与业务数据分离；所有用户共用相同瓦片，坐标之外不接收代理参数。 */
export async function GET(request: NextRequest, context: { params: Promise<{ z: string; x: string; tile: string }> }) {
  const { z, x, tile } = await context.params;
  const key = tileKey(z, x, tile);
  if (!key) return new NextResponse(null, { status: 404 });
  try {
    const origin = new URL(process.env.GBOS2_PUBLIC_URL || request.url).origin;
    const result = await getMapTile(key, origin);
    const headers = tileHeaders(result);
    if (result.headers.etag && request.headers.get("if-none-match") === result.headers.etag)
      return new NextResponse(null, { status: 304, headers });
    return new NextResponse(new Uint8Array(result.body), { headers });
  } catch (error) {
    console.warn("Map tile unavailable:", error instanceof Error ? error.message : error);
    return new NextResponse("地图底图暂时不可用", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
