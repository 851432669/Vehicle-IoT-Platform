"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useCallback, useEffect, useRef, useState } from "react";
import { ScreenRegionMap } from "./ScreenRegionMap";
import { getLocale, setLocale, isLocale } from "@/lib/i18n/core";
import type { Vehicle } from "./data";
import { api } from "./business-api";
import { Waiting } from "./Waiting";
import { fleetRegion } from "./fleet-regions";
type FleetData = { vehicles: Vehicle[]; metrics: Record<string, unknown> };
/** 大屏与监控中心共用业务接口；只向指定子窗口发送当前授权快照。 */
export function GlobeScreen() {
  const locale = useLocale();
  const [initialLocale] = useState(getLocale);
  const frame = useRef<HTMLIFrameElement>(null),
    host = useRef<HTMLElement>(null),
    snapshot = useRef<FleetData | null>(null);
  const [error, setError] = useState(""),
    [sceneState, setSceneState] = useState<"loading" | "ready" | "failed">("loading"),
    [sceneError, setSceneError] = useState(""),
    [slow, setSlow] = useState(false),
    [attempt, setAttempt] = useState(0),
    [data, setData] = useState<FleetData | null>(null),
    [mapRegion, setMapRegion] = useState<string | null>(null);
  /** 就绪通知可重查，避免热更新或缓存命中时遗漏一次性消息。 */
  const requestSceneState = useCallback(() => frame.current?.contentWindow?.postMessage({ channel: "gbos2:scene-status" }, "*"), []);
  /** 下载慢时保留等待动画与重试入口，不用定时器伪装加载完成。 */
  useEffect(() => {
    if (sceneState !== "loading") return;
    const timer = setTimeout(() => setSlow(true), 30000);
    return () => clearTimeout(timer);
  }, [sceneState, attempt]);
  /** 仅重新创建失败的大屏，不影响宿主登录与车队快照。 */
  const retry = () => {
    setSceneState("loading");
    setSceneError("");
    setSlow(false);
    setAttempt(value => value + 1);
  };
  /** 缩出地图只恢复原iframe场景，不跳转路由或重新加载地球资源。 */
  const returnToGlobe = useCallback(() => {
    setMapRegion(null);
    frame.current?.contentWindow?.postMessage(
      { channel: "traffic-workspace:command", action: "reset-globe" },
      "*",
    );
  }, []);
  /** 地图与地球共享大屏容器的全屏状态。 */
  const fullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await host.current?.requestFullscreen();
    } catch {
      setError("当前浏览器暂不支持全屏");
    }
  }, []);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage(
      {
        channel: "traffic-workspace:command",
        action: "map-active",
        value: mapRegion !== null,
      },
      "*",
    );
  }, [mapRegion]);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ channel: "gbos2:locale", locale }, "*");
  }, [locale, sceneState]);
  useEffect(() => {
    const controller = new AbortController();
    /** 受限iframe不访问宿主会话，以消息接收同一车队。 */
    const deliver = () => {
      frame.current?.contentWindow?.postMessage({ channel: "gbos2:locale", locale: getLocale() }, "*");
      if (snapshot.current)
        frame.current?.contentWindow?.postMessage(
          { channel: "gbos2:fleet", ...snapshot.current },
          "*",
        );
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.channel === "gbos2:locale-change" && isLocale(event.data.locale)) { setLocale(event.data.locale); return; }
      if (event.data?.channel === "gbos2:ready") {
        deliver();
        requestSceneState();
        return;
      }
      if (event.data?.channel === "gbos2:scene") {
        if (event.data.state === "ready") setSceneState("ready");
        if (event.data.state === "failed") {
          setSceneState("failed");
          setSceneError(String(event.data.message || "地球场景加载失败"));
        }
        return;
      }
      if (event.data?.channel !== "traffic-workspace:navigate") return;
      if (event.data.target === "flow") window.location.hash = "/index";
      if (event.data.target === "demo-map") {
        const region = String(event.data.node || "");
        if (
          region === "headquarters" ||
          snapshot.current?.vehicles.some(
            (vehicle) => vehicle.regionId === region,
          )
        ) {
          setMapRegion(region);
          setError("");
        } else setError("该地区暂无可见车辆定位");
      }
      if (event.data.target === "fullscreen")
        void host.current
          ?.requestFullscreen()
          .catch(() => setError("当前浏览器暂不支持全屏"));
    };
    /** 数据刷新不改变镜头与用户自转状态。 */
    let timer: ReturnType<typeof setTimeout>;
    let nextMetrics = 0;
    const load = async () => {
      try {
        const fleet = await api<{ rows: Vehicle[] }>(
            "/gbos2/monitor/query",
            "POST",
            { page: 1, pageSize: 200, filters: {} },
            controller.signal,
          );
        if (controller.signal.aborted) return;
        const vehicles = fleet.rows.map(vehicle => {
          const region = fleetRegion(vehicle.longitude, vehicle.latitude);
          return region ? { ...vehicle, regionId: region.id, regionName: region.name } : vehicle;
        });
        const latest = vehicles.reduce((time, vehicle) => Math.max(time, Date.parse(vehicle.recordedAt ?? "") || 0), 0);
        snapshot.current = { vehicles, metrics: { ...snapshot.current?.metrics, ...(latest ? { at: new Date(latest).toISOString() } : {}) } };
        setData(snapshot.current);
        deliver();
        setError("");
        if (Date.now() >= nextMetrics && !document.hidden) {
          nextMetrics = Date.now() + 30_000;
          void api<Record<string, unknown>>("/gbos2/reports/screen", "POST", { page: 1, pageSize: 200, filters: {} }, controller.signal)
            .then(metrics => {
              if (controller.signal.aborted || !snapshot.current) return;
              const current = snapshot.current;
              snapshot.current = { ...current, metrics: { ...metrics, at: current.metrics.at ?? metrics.at } };
              setData(snapshot.current);
              deliver();
            }).catch(() => {});
        }
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error ? failure.message : "车队数据读取失败",
          );
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => { void load(); }, document.hidden ? 10_000 : 2_000);
      }
    };
    window.addEventListener("message", receive);
    requestSceneState();
    void load();
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("message", receive);
    };
  }, [requestSceneState]);
  return (
    <main
      ref={host}
      className={"gbos-globe-screen" + (mapRegion ? " is-map" : "")}
      aria-busy={sceneState === "loading"}
    >
      <iframe
        ref={frame}
        key={attempt}
        title={tr("地球星环车队大屏")}
        src={"/globe/globe.html?lang=" + initialLocale}
        onLoad={requestSceneState}
        sandbox="allow-scripts"
        allow="fullscreen"
      />
      {sceneState !== "ready" && (
        <div className="globe-screen-loader">
          {sceneState === "loading" && <Waiting label="正在载入地球场景" immediate />}
          <div className="globe-screen-load-message" role={sceneState === "failed" ? "alert" : "status"}>
            <p>{tr(sceneError || (slow ? "资源加载较慢，请稍候或重试" : "正在载入地球场景"))}</p>
            {(slow || sceneState === "failed") && <button onClick={retry}>{tr("重新加载")}</button>}
          </div>
        </div>
      )}
      {error && (
        <p className="globe-data-error" role="alert">
          {tr(error)}
        </p>
      )}
      {mapRegion && data && (
        <ScreenRegionMap
          region={mapRegion}
          vehicles={data.vehicles}
          date={String(data.metrics.snapshotDate || "")}
          onReturn={returnToGlobe}
          onFullscreen={fullscreen}
        />
      )}
    </main>
  );
}
