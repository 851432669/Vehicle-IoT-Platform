import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GbosApp } from "@/components/sites/gbos/GbosApp";

export const metadata = { title: "G-BOS · AI 对话" };

/** 独立对话窗口沿用工作台会话及服务端权限。 */
export default async function AiAssistantPage() {
  if (!(await cookies()).get("gbos2-session")) redirect("/login");
  return <GbosApp standaloneAssistant />;
}
