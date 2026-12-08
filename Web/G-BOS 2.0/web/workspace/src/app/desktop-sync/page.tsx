import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { DesktopSync } from "@/components/sites/gbos/DesktopSync";

export default async function DesktopSyncPage() {
  const host = (await headers()).get("host");
  if (!host || !/^(127\.0\.0\.1|localhost):5175$/.test(host)) notFound();
  return <DesktopSync />;
}
