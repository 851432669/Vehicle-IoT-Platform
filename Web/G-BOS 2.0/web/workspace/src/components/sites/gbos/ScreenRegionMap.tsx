"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useState } from "react";
import { ArrowLeft, Bus, Globe2, Maximize2, X } from "lucide-react";
import { MonitorMap } from "./MonitorMap";
import type { Vehicle } from "./data";

const headquarters = { longitude: 118.05, latitude: 24.45, zoom: 12 };

/** 大屏内部的地区地图：共用授权车队，但不进入监控中心或改变工作台路由。 */
export function ScreenRegionMap({
  region,
  vehicles,
  date,
  onReturn,
  onFullscreen,
}: {
  region: string;
  vehicles: Vehicle[];
  date: string;
  onReturn: () => void;
  onFullscreen: () => void;
}) {
  useLocale();
  const [selected, setSelected] = useState<Vehicle | null>(null),
    [notice, setNotice] = useState("");
  const scoped =
    region === "headquarters"
      ? vehicles
      : vehicles.filter((vehicle) => vehicle.regionId === region);
  const title =
    region === "headquarters"
      ? "漳州港总部"
      : scoped[0]?.regionName || "区域车队";
  const running = scoped.filter((vehicle) => vehicle.status === "行驶").length;
  return (
    <section className="screen-region-map" aria-label={tr(title + "大屏独立地图")}>
      <MonitorMap
        vehicles={scoped}
        onSelect={setSelected}
        notify={setNotice}
        onZoomOutBeyondMap={onReturn}
        initialView={region === "headquarters" ? headquarters : undefined}
      />
      <header className="screen-map-top">
        <div className="screen-map-brand">
          <img src="/brand/logo-on-dark.svg" alt={tr("威驰腾 Wisdom Motor")} />
          <span>
            <Globe2 size={17} />
            {tr(title)}{tr(" · 区域地图")}</span>
        </div>
        <div className="screen-map-actions">
          <button onClick={onFullscreen} aria-label={tr("大屏地图全屏")}>
            <Maximize2 size={16} />{tr("全屏")}</button>
          <button onClick={onReturn}>
            <ArrowLeft size={16} />{tr("返回地球")}</button>
        </div>
      </header>
      <aside className="screen-map-summary">
        <span>{tr(date)}{tr(" · 模拟快照")}</span>
        <h1>{tr(title)}</h1>
        <div>
          <p>
            <Bus size={16} />
            {tr(region === "headquarters" ? "管理车辆" : "区域车辆")}
            <strong>
              {tr(scoped.length)}
              <small>{tr("辆")}</small>
            </strong>
          </p>
          <p>{tr("行驶车辆")}<strong>
              {tr(running)}
              <small>{tr("辆")}</small>
            </strong>
          </p>
        </div>
        <small>{tr("车辆、状态与坐标和地球大屏保持一致")}</small>
      </aside>
      {selected && (
        <aside className="screen-map-vehicle" aria-label={tr("大屏车辆信息")}>
          <button
            onClick={() => setSelected(null)}
            aria-label={tr("关闭大屏车辆信息")}
          >
            <X size={17} />
          </button>
          <h2>{selected.name}</h2>
          <dl>
            <div>
              <dt>{tr("车辆状态")}</dt>
              <dd>{tr(selected.status)}</dd>
            </div>
            <div>
              <dt>{tr("速度")}</dt>
              <dd>{tr(selected.speed?.toFixed(1) ?? "—")} km/h</dd>
            </div>
            <div>
              <dt>SOC</dt>
              <dd>{tr(selected.soc?.toFixed(1) ?? "—")}%</dd>
            </div>
            <div>
              <dt>{tr("定位时间")}</dt>
              <dd>
                {tr(selected.recordedAt
                  ? new Date(selected.recordedAt).toLocaleString("sv-SE", {
                      timeZone: "Asia/Shanghai",
                    })
                  : "—")}
              </dd>
            </div>
            <div>
              <dt>{tr("经纬度")}</dt>
              <dd>
                {tr(selected.longitude?.toFixed(6))},{tr(" ")}
                {tr(selected.latitude?.toFixed(6))}
              </dd>
            </div>
          </dl>
        </aside>
      )}
      <p className="screen-map-hint">{tr("滚轮持续缩小可返回地球 · 点击车辆查看信息")}</p>
      {notice && (
        <p className="screen-map-notice" role="status">
          {tr(notice)}
        </p>
      )}
    </section>
  );
}
