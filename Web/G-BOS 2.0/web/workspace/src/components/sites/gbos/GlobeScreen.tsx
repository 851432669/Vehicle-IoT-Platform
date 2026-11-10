"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScreenRegionMap } from "./ScreenRegionMap";
import type { Vehicle } from "./data";
import { api } from "./business-api";
type FleetData = { vehicles: Vehicle[]; metrics: Record<string, unknown> };
/** 大屏与监控中心共用业务接口；只向指定子窗口发送当前授权快照。 */
export function GlobeScreen() {
  const frame = useRef<HTMLIFrameElement>(null),
    host = useRef<HTMLElement>(null),
    snapshot = useRef<FleetData | null>(null);
  const [error, setError] = useState(""),
    [data, setData] = useState<FleetData | null>(null),
    [mapRegion, setMapRegion] = useState<string | null>(null);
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
    const controller = new AbortController();
    /** 受限iframe不访问宿主会话，以消息接收同一车队。 */
    const deliver = () => {
      if (snapshot.current)
        frame.current?.contentWindow?.postMessage(
          { channel: "gbos2:fleet", ...snapshot.current },
          "*",
        );
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.channel === "gbos2:ready") {
        deliver();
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
    const load = async () => {
      try {
        const [fleet, metrics] = await Promise.all([
          api<{ rows: Vehicle[] }>(
            "/gbos2/monitor/query",
            "POST",
            { page: 1, pageSize: 200, filters: {} },
            controller.signal,
          ),
          api<Record<string, unknown>>(
            "/gbos2/reports/screen",
            "POST",
            { page: 1, pageSize: 200, filters: {} },
            controller.signal,
          ),
        ]);
        if (controller.signal.aborted) return;
        snapshot.current = { vehicles: fleet.rows, metrics };
        setData(snapshot.current);
        deliver();
        setError("");
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error ? failure.message : "车队数据读取失败",
          );
      }
    };
    window.addEventListener("message", receive);
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("message", receive);
    };
  }, []);
  return (
    <main
      ref={host}
      className={"gbos-globe-screen" + (mapRegion ? " is-map" : "")}
    >
      <iframe
        ref={frame}
        title="地球星环车队大屏"
        src={process.env.NEXT_PUBLIC_GBOS2_GLOBE_ASSET || "/globe/globe.html"}
        sandbox="allow-scripts"
        allow="fullscreen"
      />
      {error && (
        <p className="globe-data-error" role="alert">
          {error}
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
