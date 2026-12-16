import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import SignalDesk from "@/components/sites/gbos/SignalDesk";

export const metadata = { title: "信号分析工作台 · G-BOS" };
export default async function SignalAnalysisPage() {
  if (!(await cookies()).get("gbos2-session")) redirect("/login");
  return <SignalDesk/>;
}
