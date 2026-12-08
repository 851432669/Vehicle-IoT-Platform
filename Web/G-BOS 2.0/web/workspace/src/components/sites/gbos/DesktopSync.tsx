"use client";

import { useEffect, useState } from "react";
import { accessLevel, type AccountIdentity } from "@/lib/access-policy";
import { api, BusinessApiError } from "./business-api";
import { OriginalSyncPage } from "./OriginalSyncPage";
import { useVehicleOrganizationDirectory, VehicleOrganizationContext } from "./vehicle-organizations";

type SessionStatus = "checking" | "sign-in" | "viewer" | "admin" | "unavailable";

export function DesktopSync() {
  const [status, setStatus] = useState<SessionStatus>("checking");
  const [check, setCheck] = useState(0);
  const [collectorRevision, setCollectorRevision] = useState(0);
  const organizations = useVehicleOrganizationDirectory(status === "admin");

  useEffect(() => {
    const controller = new AbortController();
    const expired = () => setStatus("sign-in");
    const receive = (event: MessageEvent) => {
      if (event.source === window.parent &&
          event.origin === `http://${window.location.hostname}:8809` &&
          event.data === "gbos:collector-session-changed") {
        setCollectorRevision(revision => revision + 1);
      }
    };
    window.addEventListener("gbos2:expired", expired);
    window.addEventListener("message", receive);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    api<AccountIdentity>("/system/user/getInfo", "GET", undefined, signal).then(identity => {
      if (!controller.signal.aborted) setStatus(accessLevel(identity));
    }).catch(error => {
      if (!controller.signal.aborted) setStatus(
        error instanceof BusinessApiError && error.status === 401 ? "sign-in" : "unavailable"
      );
    });
    return () => {
      controller.abort();
      window.removeEventListener("gbos2:expired", expired);
      window.removeEventListener("message", receive);
    };
  }, [check]);

  return <div className="gbos-app desktop-sync-view">
    {status === "admin" ? <VehicleOrganizationContext.Provider value={organizations}>
      <OriginalSyncPage embedded collectorRevision={collectorRevision} />
    </VehicleOrganizationContext.Provider> : <main className="data-page">
      <section className="data-card desktop-sync-sign-in">
        <div className="data-card-head"><h2>本地同步管理</h2></div>
        <p className="data-note" role="status">{{
          checking: "正在检查本地工作台登录状态…",
          "sign-in": "请先登录本地 G-BOS 2.0 管理员账号，登录后回到工具重新检查。",
          viewer: "当前工作台账号没有同步权限，请切换到管理员账号。",
          unavailable: "本地工作台暂时无法验证登录状态，请稍后重试。",
        }[status]}</p>
        {status !== "checking" && <div className="desktop-sync-actions">
          {(status === "sign-in" || status === "viewer") &&
            <a href="/login" target="_blank" rel="noreferrer">打开本地工作台登录</a>}
          <button type="button" onClick={() => { setStatus("checking"); setCheck(value => value + 1); }}>重新检查</button>
        </div>}
      </section>
    </main>}
  </div>;
}
