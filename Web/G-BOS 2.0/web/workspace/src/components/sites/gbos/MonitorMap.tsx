"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { Plus, Minus, LocateFixed } from "lucide-react";
import { api, useBackendMode } from "./business-api";
import { OPEN_MAP } from "./map-provider";
import type { Vehicle } from "./data";
type Fence = {
  _id: string;
  kind: string;
  coordinateSystem: string;
  points: { x: number; y: number }[];
};
/** 地图只绘制有效WGS84坐标；同点车辆合并展示，避免标签互相覆盖或人为偏移位置。 */
export function MonitorMap({
  vehicles,
  onSelect,
  onFocusPin,
  notify,
  track,
  fitTrack = true,
  focus,
  initialView,
  onZoomOutBeyondMap,
}: {
  vehicles: Vehicle[];
  onSelect: (v: Vehicle) => void;
  onFocusPin?: (v: Vehicle) => void;
  notify: (s: string) => void;
  track?: { longitude?: number; latitude?: number }[];
  fitTrack?: boolean;
  focus?: { id: string };
  initialView?: { longitude: number; latitude: number; zoom: number };
  onZoomOutBeyondMap?: () => void;
}) {
  useLocale();
  const host = useRef<HTMLDivElement>(null),
    map = useRef<Leaflet.Map | null>(null),
    lib = useRef<typeof Leaflet | null>(null),
    markers = useRef<Leaflet.LayerGroup | null>(null),
    fences = useRef<Leaflet.LayerGroup | null>(null),
    path = useRef<Leaflet.Polyline | null>(null),
    tiles = useRef<Leaflet.TileLayer | null>(null),
    appliedFocus = useRef<typeof focus>(undefined),
    fitted = useRef(false),
    select = useRef(onSelect),
    focusPinRef = useRef(onFocusPin);
  const [ready, setReady] = useState(false),
    [mapZoom, setMapZoom] = useState(11),
    [tileError, setTileError] = useState(false),
    [showFence, setShowFence] = useState(false);
  const backend = useBackendMode();
  const exitMap = useRef(onZoomOutBeyondMap);
  useEffect(() => {
    exitMap.current = onZoomOutBeyondMap;
  }, [onZoomOutBeyondMap]);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    focusPinRef.current = onFocusPin;
  }, [onFocusPin]);
  const located = vehicles.filter(
    (v) =>
      Number.isFinite(v.longitude) &&
      Number.isFinite(v.latitude) &&
      Math.abs(v.latitude!) <= 90 &&
      Math.abs(v.longitude!) <= 180,
  );
  useEffect(() => {
    let cancelled = false;
    let resize: ResizeObserver | undefined;
    let releaseWheel: (() => void) | undefined;
    void import("leaflet")
      .then((L) => {
        if (cancelled || !host.current) return;
        lib.current = L;
        const instance = L.map(host.current, {
          zoomControl: false,
          scrollWheelZoom: true,
          minZoom: 2,
          worldCopyJump: false,
          maxBounds: [
            [-85, -180],
            [85, 180],
          ],
          maxBoundsViscosity: 1,
          // 工作台可在缩放途中切页，关闭延迟动画以免回调访问已卸载的地图。
          zoomAnimation: false,
          markerZoomAnimation: false,
          fadeAnimation: false,
        }).setView([22.54, 114.06], 11);
        map.current = instance;
        // 大屏地图缩到全球尺度后，再向外滚动返回原地球场景，普通监控地图不受影响。
        const element = host.current;
        const beyond = (event: WheelEvent) => {
          if (exitMap.current && event.deltaY > 0 && instance.getZoom() <= 3) {
            event.preventDefault();
            event.stopImmediatePropagation();
            exitMap.current();
          }
        };
        element.addEventListener("wheel", beyond, {
          capture: true,
          passive: false,
        });
        releaseWheel = () => element.removeEventListener("wheel", beyond, true);
        instance.on("zoomend", () => setMapZoom(instance.getZoom()));
        const layer = L.tileLayer(OPEN_MAP.tiles, {
          maxZoom: OPEN_MAP.maxZoom,
          noWrap: true,
          bounds: [
            [-85, -180],
            [85, 180],
          ],
          attribution: OPEN_MAP.attribution,
        });
        layer.on("tileerror", () => setTileError(true));
        layer.addTo(instance);
        tiles.current = layer;
        L.control
          .scale({ imperial: false, position: "bottomleft" })
          .addTo(instance);
        markers.current = L.layerGroup().addTo(instance);
        fences.current = L.layerGroup().addTo(instance);
        resize = new ResizeObserver(() => {
          if (!cancelled) instance.invalidateSize({ pan: false });
        });
        resize.observe(host.current);
        setReady(true);
      })
      .catch(() => setTileError(true));
    return () => {
      cancelled = true;
      resize?.disconnect();
      releaseWheel?.();
      map.current?.stop();
      map.current?.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const L = lib.current,
      layer = markers.current;
    if (!ready || !L || !layer) return;
    layer.clearLayers();
    const groups = new Map<string, Vehicle[]>();
    for (const vehicle of located) {
      // 世界视野按屏幕网格聚合，拉近后恢复真实坐标；车辆自身位置不做偏移。
      const point = map.current!.project(
        [vehicle.latitude!, vehicle.longitude!],
        mapZoom,
      );
      const key =
        vehicle.id === focus?.id ? vehicle.id : mapZoom < 12
          ? Math.floor(point.x / 64) + "," + Math.floor(point.y / 64)
          : vehicle.latitude + "," + vehicle.longitude;
      groups.set(key, [...(groups.get(key) || []), vehicle]);
    }
    for (const group of groups.values()) {
      const first = group[0],
        icon = L.divIcon({
          className: "osm-vehicle-icon" + (first.id === focus?.id ? " osm-vehicle-focused" : ""),
          html:
            "<span>" +
            (group.length > 1
              ? group.length
              : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="3" width="14" height="16" rx="3"/><path d="M5 11h14M9 3v8M15 3v8M8 19v2M16 19v2"/><circle cx="8.5" cy="15.5" r=".7"/><circle cx="15.5" cy="15.5" r=".7"/></svg>') +
            "</span>",
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
      const marker = L.marker([first.latitude!, first.longitude!], {
        icon,
        zIndexOffset: first.id === focus?.id ? 1000 : 0,
        title: group.length > 1 ? tr(`${group.length}辆车，点击展开`) : first.name,
      }).addTo(layer);
      const tip = document.createElement("span");
      tip.textContent =
        group.length > 1 ? tr(`${group.length}辆车，点击展开`) : first.name;
      marker.bindTooltip(tip, {
        direction: "bottom",
        offset: [0, 18],
        permanent: group.length === 1 && mapZoom >= 13,
      });
      if (group.length === 1) marker.on("click", () => select.current(first));
      else {
        const list = document.createElement("div");
        list.className = "osm-vehicle-list";
        const isClusterView = (map.current?.getZoom() ?? mapZoom) < 13;
        for (const vehicle of group) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = isClusterView
            ? `${vehicle.name} · ${vehicle.status}（定位）`
            : `${vehicle.name} · ${vehicle.status}（详情）`;
          button.addEventListener("click", () => {
            marker.closePopup();
            if (isClusterView) {
              map.current?.setView([vehicle.latitude!, vehicle.longitude!], 15, { animate: false });
              setMapZoom(15);
              focusPinRef.current?.(vehicle);
            } else {
              select.current(vehicle);
            }
          });
          list.append(button);
        }
        marker.bindPopup(list);
      }
    }
    if (!fitted.current && initialView) {
      map.current?.setView(
        [initialView.latitude, initialView.longitude],
        initialView.zoom,
        { animate: false },
      );
      fitted.current = true;
    }
    if (!fitted.current && located.length) {
      map.current?.fitBounds(
        L.latLngBounds(located.map((v) => [v.latitude!, v.longitude!])),
        { padding: [40, 40], maxZoom: 15, animate: false },
      );
      fitted.current = true;
    }
  }, [ready, located, mapZoom, initialView, focus]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !focus || !instance || appliedFocus.current === focus) return;
    const target = vehicles.find(vehicle => vehicle.id === focus.id);
    if (target?.latitude == null || target.longitude == null ||
        !Number.isFinite(target.latitude) || !Number.isFinite(target.longitude)) return;
    appliedFocus.current = focus;
    instance.setView([target.latitude, target.longitude], Math.max(instance.getZoom(), 14), { animate: false });
  }, [ready, focus, vehicles]);
  useEffect(() => {
    const instance = map.current,
      L = lib.current;
    if (!ready || !instance || !L) return;
    path.current?.remove();
    path.current = null;
    const points = (track || []).filter(
      (p) => Number.isFinite(p.longitude) && Number.isFinite(p.latitude),
    );
    if (points.length < 2) return;
    // 回放使用同一WGS84事实，折线附着在地理坐标上，不再叠加固定屏幕示意线。
    path.current = L.polyline(
      points.map((p) => [p.latitude!, p.longitude!]),
      { color: "#176a56", weight: 3, opacity: 0.8 },
    ).addTo(instance);
    if (fitTrack) instance.fitBounds(path.current.getBounds(), {
      padding: [40, 40],
      maxZoom: 15,
      animate: false,
    });
  }, [ready, track, fitTrack]);
  useEffect(() => {
    const L = lib.current,
      layer = fences.current;
    if (!ready || !L || !layer) return;
    layer.clearLayers();
    if (!showFence || !backend) return;
    const controller = new AbortController();
    api<{ rows: Fence[] }>(
      "/gbos2/fences/query",
      "POST",
      { page: 1, pageSize: 200, filters: {} },
      controller.signal,
    )
      .then((result) => {
        for (const item of result.rows.filter(
          (r) => r.coordinateSystem === "WGS84",
        )) {
          const points = item.points.map((p) => L.latLng(p.y, p.x));
          if (points.length < 2) continue;
          const style = { color: "#176a56", fillOpacity: 0.15 };
          if (item.kind === "圆形")
            L.circle(points[0], {
              ...style,
              radius: points[0].distanceTo(points[1]),
            }).addTo(layer);
          else if (item.kind === "矩形")
            L.rectangle(L.latLngBounds(points), style).addTo(layer);
          else if (item.kind === "多边形" && points.length >= 3)
            L.polygon(points, style).addTo(layer);
          else L.polyline(points, style).addTo(layer);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          notify(error instanceof Error ? error.message : "围栏加载失败");
      });
    return () => controller.abort();
  }, [ready, showFence, backend, notify]);
  /** 复位恢复有效车辆范围，不改变原始坐标。 */
  function reset() {
    const L = lib.current;
    if (!L || !map.current) return;
    if (initialView) {
      map.current.setView(
        [initialView.latitude, initialView.longitude],
        initialView.zoom,
      );
      return;
    }
    if (located.length)
      map.current.fitBounds(
        L.latLngBounds(located.map((v) => [v.latitude!, v.longitude!])),
        { padding: [40, 40], maxZoom: 15, animate: false },
      );
    else map.current.setView([22.54, 114.06], 11);
  }
  return (
    <div className="monitor-map osm-monitor-map">
      <div
        ref={host}
        className="osm-map-canvas"
        role="region"
        aria-label={tr("OpenStreetMap车辆监控地图")}
      />
      <div className="map-zoom">
        <button aria-label={tr("地图复位")} onClick={reset}>
          <LocateFixed size={15} />
        </button>
        <button aria-label={tr("地图放大")} onClick={() => map.current?.zoomIn()}>
          <Plus size={19} />
        </button>
        <button
          aria-label={tr("地图缩小")}
          onClick={() => {
            if (map.current && map.current.getZoom() <= 3 && exitMap.current)
              exitMap.current();
            else map.current?.zoomOut();
          }}
        >
          <Minus size={19} />
        </button>
      </div>
      <select className="map-provider" aria-label={tr("地图类型")} defaultValue="osm">
        <option value="osm">OpenStreetMap</option>
        <option value={"百度地图（待配置）"} disabled>{tr("百度地图（待配置）")}</option>
      </select>
      <div className="map-options">
        <label>
          <input
            type="checkbox"
            checked={showFence}
            onChange={(e) => setShowFence(e.target.checked)}
          />{tr("电子围栏")}</label>
        <button onClick={() => notify("卫星图层待配置授权服务")}>{tr("卫星")}</button>
      </div>
      {!located.length && (
        <div className="osm-map-notice">{tr("暂无有效车辆定位，当前显示底图")}</div>
      )}
      {tileError && (
        <div className="osm-map-error" role="status">
          {tr("部分地图瓦片未能加载，请检查网络。")}
          <button
            onClick={() => {
              setTileError(false);
              tiles.current?.redraw();
            }}
          >{tr("重试底图")}</button>
        </div>
      )}
    </div>
  );
}
