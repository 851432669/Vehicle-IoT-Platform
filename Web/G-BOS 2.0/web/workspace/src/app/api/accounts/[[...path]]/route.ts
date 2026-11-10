import { NextRequest, NextResponse } from "next/server";
import { requestIdentity } from "@/server/auth/access";
import { accountService } from "@/server/accounts/service";
import { BackendError } from "@/server/accounts/repository";
export const runtime = "nodejs";
/** 账号控制器仅解析请求并调用服务，不直接访问数据库或持有管理员凭据。 */
async function accounts(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
) {
  if (
    request.method !== "GET" &&
    request.headers.get("origin") &&
    request.headers.get("origin") !==
      request.nextUrl.protocol + "//" + request.headers.get("host")
  )
    return new NextResponse(null, { status: 403 });
  try {
    const service = accountService(request, await requestIdentity(request)),
      path = (await context.params).path || [];
    let data: unknown;
    if (request.method === "GET")
      data = path[0]
        ? await service.detail(path[0])
        : await service.list(request.nextUrl.searchParams);
    else if (request.method === "DELETE" && path.length === 1)
      await service.remove(path[0]);
    else {
      if (Number(request.headers.get("content-length") || 0) > 16384)
        return NextResponse.json(
          { code: 413, message: "账号表单最多16KB" },
          { status: 413 },
        );
      const input = await request.json();
      if (request.method === "PUT" && !path.length && !input.userId)
        throw new BackendError("请选择需要修改的账号", 400);
      if (
        request.method === "PUT" &&
        path.length === 2 &&
        path[1] === "password"
      )
        await service.reset(path[0], input.password);
      else if (!path.length && ["PUT", "POST"].includes(request.method))
        await service.save({
          ...input,
          userId:
            request.method === "PUT" ? String(input.userId || "") : undefined,
        });
      else return new NextResponse(null, { status: 404 });
    }
    return NextResponse.json(
      { code: 200, data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof BackendError) {
      const result = NextResponse.json(
        { code: error.status, message: error.message },
        { status: error.status },
      );
      if (error.status === 401) result.cookies.delete("gbos2-session");
      return result;
    }
    if (error instanceof SyntaxError)
      return NextResponse.json(
        { code: 400, message: "账号表单格式错误" },
        { status: 400 },
      );
    return NextResponse.json(
      { code: 503, message: "账号服务暂时不可用，请稍后重试" },
      { status: 503 },
    );
  }
}
export {
  accounts as GET,
  accounts as POST,
  accounts as PUT,
  accounts as DELETE,
};
