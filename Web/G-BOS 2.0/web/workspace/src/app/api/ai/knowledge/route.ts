import { canManageAiKnowledge } from "@/lib/ai-action-policy";
import { NextRequest, NextResponse } from "next/server";
import { requestIdentity } from "@/server/auth/access";
import {
  sourceContext,
  addCustomKnowledgeDoc,
  deleteCustomKnowledgeDoc,
  knowledgeStats,
  listCustomKnowledgeDocs,
  type KnowledgeCategory,
} from "@/server/ai/rag";

export const runtime = "nodejs";
const COOKIE_NAME = "gbos2-session";

/** 查看当前知识库统计及本租户上传的自定义知识手册列表。 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  try {
    const identity = await requestIdentity(request);
    const tenantId = String(identity.user.tenantId);
    const id=request.nextUrl.searchParams.get("part");
    if(id){
      const data=sourceContext(tenantId,id);
      return NextResponse.json({data},{status:data?200:404,headers:{"Cache-Control":"private, no-store"}});
    }
    return NextResponse.json(
      {
        code: 200,
        data: {
          writable: canManageAiKnowledge(identity),
          stats: knowledgeStats(tenantId),
          customDocs: listCustomKnowledgeDocs(tenantId).slice(0, 60),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效" }, { status: 401 });
  }
}

/** 上传或粘贴文本/CSV/Markdown 维保手册、故障表，自动切片入库供 Hybrid RAG 检索。 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) return new NextResponse(null, { status: 403 });

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });

  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效" }, { status: 401 });
  }

  if (!canManageAiKnowledge(identity)) {
    return NextResponse.json({ code: 403, message: "当前账号没有管理共享知识库权限" }, { status: 403 });
  }

  let body: { fit?: import("@/server/ai/protocol-tree").Fit; title?: string; source?: string; category?: KnowledgeCategory; content?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ code: 400, message: "请求格式错误" }, { status: 400 });
  }

  if(typeof body?.content!=="string"||body.content.length>120000)return NextResponse.json({message:"正文需要在 12 万字符以内"},{status:400});
  const content = body.content;
  if (!content.trim()) {
    return NextResponse.json({ code: 400, message: "请填写或选择要入库的文档文本" }, { status: 400 });
  }

  const tenantId = String(identity.user.tenantId);
  try {
    const res = addCustomKnowledgeDoc(tenantId, {
      title: body.title || "自定义资料",
      source: body.source || "用户上传知识",
      category: body.category || "custom",
      fit:body.fit,
      content,
    });
    return NextResponse.json({
      code: 200,
      data: {
        ...res,
        stats: knowledgeStats(tenantId),
        customDocs: listCustomKnowledgeDocs(tenantId).slice(0, 60),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { code: 400, message: err instanceof Error ? err.message : "知识入库失败" },
      { status: 400 },
    );
  }
}

/** 删除一条自定义知识切片或整份自定义文档。 */
export async function DELETE(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) return new NextResponse(null, { status: 403 });

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });

  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效" }, { status: 401 });
  }

  if (!canManageAiKnowledge(identity)) {
    return NextResponse.json({ code: 403, message: "当前账号没有管理共享知识库权限" }, { status: 403 });
  }

  const key = request.nextUrl.searchParams.get("id") || "";
  if (!key) return NextResponse.json({ code: 400, message: "缺少 id 参数" }, { status: 400 });

  const tenantId = String(identity.user.tenantId);
  const removed = deleteCustomKnowledgeDoc(tenantId, key);
  return NextResponse.json({
    code: 200,
    data: {
      removed,
      stats: knowledgeStats(tenantId),
      customDocs: listCustomKnowledgeDocs(tenantId).slice(0, 60),
    },
  });
}
