"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bot,
  Bus,
  Check,
  Clock,
  Copy,
  FileBarChart2,
  Gauge,
  History,
  MapPin,
  ShieldCheck,
  Star,
  Tag,
  X,
} from "lucide-react";
import { t as tr, tv } from "@/lib/i18n/react";
import { api, type BusinessPage } from "./business-api";
import { beijingDate, beijingTime } from "./beijing-time";
import { fleetRegion } from "./fleet-regions";
import type { Vehicle } from "./data";

interface EnrichedVehicleState {
  loading: boolean;
  vin?: string;
  selfNo?: string;
  productionNo?: string;
  vehicleType?: string;
  recentAlarms: {
    id: string;
    type: string;
    level: string;
    time: string;
    status: string;
  }[];
  alarmTotal: number;
  unprocessedCount: number;
  mileage7d?: number;
}

interface Props {
  vehicle: Vehicle;
  backend: boolean;
  writable: boolean;
  favorited: boolean;
  onClose: () => void;
  onSavePreference: (vehicle: Vehicle, favorite: boolean, group: string) => Promise<void>;
  onFocusMap: (vehicle: Vehicle) => void;
  onOpenReport: (vehicleId: string) => void;
  onAskAi: (prompt: string) => void;
  onNavigate: (path: string) => void;
  notify?: (message: string) => void;
}

const QUICK_GROUPS = ["重点关注", "维保待检", "运营主力", "故障排查"];

function statusTone(status: string): "online" | "moving" | "acc" | "offline" {
  if (status === "行驶") return "moving";
  if (status === "在线") return "online";
  if (status === "ACC开") return "acc";
  return "offline";
}

function shiftDate(offsetDays: number): string {
  return beijingDate(new Date(Date.now() + offsetDays * 86_400_000));
}

/** 监控中心选中车辆的全景详情工作台：整合实时遥测、完整档案、近期报警、分组收藏与一键联动入口。 */
export function VehicleDetailModal({
  vehicle,
  backend,
  writable,
  favorited,
  onClose,
  onSavePreference,
  onFocusMap,
  onOpenReport,
  onAskAi,
  onNavigate,
  notify,
}: Props) {
  const [groupDraft, setGroupDraft] = useState(vehicle.customGroup || "");
  const [savingPref, setSavingPref] = useState(false);
  const [copiedCoord, setCopiedCoord] = useState(false);
  const [enriched, setEnriched] = useState<EnrichedVehicleState>({
    loading: backend,
    vin: vehicle.vin,
    selfNo: vehicle.selfNo,
    productionNo: vehicle.productionNo,
    recentAlarms: [],
    alarmTotal: 0,
    unprocessedCount: 0,
  });

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [onClose]);

  useEffect(() => {
    if (!backend) return;
    const controller = new AbortController();
    const from = shiftDate(-6);
    const to = shiftDate(0);

    Promise.allSettled([
      api<BusinessPage>(
        "/gbos2/assets/vehicles/query",
        "POST",
        { page: 1, pageSize: 10, filters: { keyword: vehicle.name } },
        controller.signal,
      ),
      api<BusinessPage>(
        "/gbos2/events/query",
        "POST",
        { page: 1, pageSize: 8, filters: { vehicleId: vehicle.id, from, to } },
        controller.signal,
      ),
      api<BusinessPage>(
        "/gbos2/reports/running/query",
        "POST",
        { page: 1, pageSize: 20, filters: { vehicleId: vehicle.id, from, to } },
        controller.signal,
      ),
    ])
      .then(([assetRes, eventRes, runRes]) => {
        if (controller.signal.aborted) return;

        let assetRow: Record<string, unknown> | undefined;
        if (assetRes.status === "fulfilled") {
          assetRow = (assetRes.value.rows || []).find(
            r => String(r.id || r._id || "") === vehicle.id || String(r.name || r.车牌号 || "") === vehicle.name,
          );
        }

        const alarmRows = eventRes.status === "fulfilled" ? eventRes.value.rows || [] : [];
        const alarmTotal = eventRes.status === "fulfilled" ? Number(eventRes.value.total || alarmRows.length) : 0;
        const unprocessedCount = alarmRows.filter(r =>
          ["UNPROCESSED", "PROCESSING"].includes(String(r.处理状态 || r.status || "")),
        ).length;

        let mileage7d: number | undefined;
        if (runRes.status === "fulfilled" && runRes.value.rows?.length) {
          mileage7d = Number(
            runRes.value.rows.reduce((sum, r) => sum + Number(r["行驶里程(km)"] || r.mileage || 0), 0).toFixed(1),
          );
        }

        setEnriched({
          loading: false,
          vin: String(assetRow?.vin || assetRow?.VIN || vehicle.vin || "").trim() || undefined,
          selfNo: String(assetRow?.selfNo || assetRow?.自编号 || vehicle.selfNo || "").trim() || undefined,
          productionNo:
            String(assetRow?.productionNo || assetRow?.出厂编号 || vehicle.productionNo || "").trim() || undefined,
          vehicleType: String(assetRow?.vehicleType || assetRow?.车型 || "").trim() || undefined,
          recentAlarms: alarmRows.slice(0, 3).map((r, i) => ({
            id: String(r._id || r.id || i),
            type: String(r.报警类型 || r.eventType || "异常报警"),
            level: String(r.报警等级 || r.eventLevel || "—"),
            time: String(r.报警开始时间 || r.occurredAt || r.发生时间 || "—"),
            status: String(r.处理状态 || r.status || "UNPROCESSED"),
          })),
          alarmTotal,
          unprocessedCount,
          mileage7d,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEnriched(prev => ({ ...prev, loading: false }));
        }
      });

    return () => controller.abort();
  }, [backend, vehicle.id, vehicle.name, vehicle.vin, vehicle.selfNo, vehicle.productionNo]);

  const tone = statusTone(vehicle.status);
  const regionLabel =
    vehicle.regionName || fleetRegion(vehicle.longitude, vehicle.latitude)?.name || "未识别区域";
  const hasCoord = Number.isFinite(vehicle.longitude) && Number.isFinite(vehicle.latitude);
  const coordText = hasCoord ? `${vehicle.longitude!.toFixed(6)}, ${vehicle.latitude!.toFixed(6)}` : "暂无有效定位";
  const socPct = vehicle.soc != null ? Math.max(0, Math.min(100, vehicle.soc)) : null;
  const socColor = socPct == null ? "#94a3b8" : socPct <= 20 ? "#dc2626" : socPct <= 45 ? "#d97706" : "#176a56";
  const groupChanged = groupDraft.trim() !== (vehicle.customGroup || "").trim();

  async function handleToggleFavorite() {
    if (!writable || savingPref) return;
    setSavingPref(true);
    try {
      await onSavePreference(vehicle, !favorited, groupDraft.trim());
    } finally {
      setSavingPref(false);
    }
  }

  async function handleSaveGroup(nextGroup?: string) {
    if (!writable || savingPref) return;
    const finalGroup = (nextGroup ?? groupDraft).trim();
    setGroupDraft(finalGroup);
    setSavingPref(true);
    try {
      await onSavePreference(vehicle, favorited, finalGroup);
    } finally {
      setSavingPref(false);
    }
  }

  function handleCopyCoord() {
    if (!hasCoord) return;
    void navigator.clipboard?.writeText(coordText).then(() => {
      setCopiedCoord(true);
      notify?.(`已复制坐标 ${coordText}`);
      setTimeout(() => setCopiedCoord(false), 1800);
    });
  }

  const modalContent = (
    <div className="vd-backdrop" onClick={onClose}>
      <section
        className="vd-modal"
        role="dialog"
        aria-modal="true"
        aria-label={tr("车辆详情")}
        onClick={e => e.stopPropagation()}
      >
        {/* 顶部车辆识别与状态横幅 */}
        <header className="vd-header">
          <div className="vd-title-wrap">
            <div className={`vd-avatar is-${tone}`}>
              <Bus size={20} />
            </div>
            <div>
              <div className="vd-title-row">
                <h3>{vehicle.name}</h3>
                <span className={`vd-status-pill is-${tone}`}>{tv(vehicle.status)}</span>
                <span className="vd-storage-pill">{tr(backend ? "已入库车辆" : "本地演示车辆")}</span>
              </div>
              <p className="vd-subtitle">
                <span>终端：{vehicle.terminal || "—"}</span>
                <span>·</span>
                <span>组织：{tr(vehicle.group || "未分组")}</span>
                <span>·</span>
                <span>片区：{tr(regionLabel)}</span>
                {enriched.vehicleType && (
                  <>
                    <span>·</span>
                    <span>车型：{enriched.vehicleType}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button type="button" className="vd-close" aria-label={tr("关闭详情")} onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="vd-body">
          {/* 核心遥测 4 宫格 */}
          <section className="vd-kpi-grid">
            <article className="vd-kpi-card">
              <div className="vd-kpi-label">
                <BatteryCharging size={14} />
                <span>SOC 剩余电量</span>
              </div>
              <strong style={{ color: socColor }}>{socPct != null ? `${socPct}%` : "—"}</strong>
              <div className="vd-soc-bar">
                <i style={{ width: `${socPct ?? 0}%`, background: socColor }} />
              </div>
            </article>

            <article className="vd-kpi-card">
              <div className="vd-kpi-label">
                <Gauge size={14} />
                <span>实时车速 / 7日里程</span>
              </div>
              <strong>{vehicle.speed != null ? `${vehicle.speed.toFixed(1)} km/h` : "—"}</strong>
              <small>
                {vehicle.speed != null && vehicle.speed > 0 ? "行驶中" : "静止"}
                {enriched.mileage7d != null ? ` · 近7日 ${enriched.mileage7d} km` : ""}
              </small>
            </article>

            <article className="vd-kpi-card">
              <div className="vd-kpi-label">
                <MapPin size={14} />
                <span>最新定位坐标</span>
              </div>
              <strong className="vd-coord-val">{coordText}</strong>
              <div className="vd-coord-ops">
                <small>{tr(regionLabel)}</small>
                {hasCoord && (
                  <button type="button" onClick={handleCopyCoord}>
                    {copiedCoord ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedCoord ? "已复制" : "复制"}</span>
                  </button>
                )}
              </div>
            </article>

            <article className="vd-kpi-card">
              <div className="vd-kpi-label">
                <Clock size={14} />
                <span>最近接收 / 采集时间</span>
              </div>
              <strong className="vd-time-val">
                {vehicle.lastReceivedAt ? beijingTime(vehicle.lastReceivedAt) : vehicle.recordedAt ? beijingTime(vehicle.recordedAt) : "—"}
              </strong>
              <small>
                采集：
                {vehicle.recordedAt ? beijingTime(vehicle.recordedAt) : backend ? "待同步" : "演示快照"}
              </small>
            </article>
          </section>

          {/* 双栏详情：完整技术档案 + 近期异常报警 */}
          <section className="vd-two-col">
            <div className="vd-panel">
              <h4>
                <Activity size={14} />
                <span>完整车辆档案与通信标识</span>
              </h4>
              <dl className="vd-dl">
                <dt>车牌 / 自编号</dt>
                <dd>{vehicle.name}{enriched.selfNo ? ` (${enriched.selfNo})` : ""}</dd>
                <dt>VIN 车架号</dt>
                <dd>{enriched.vin || "—"}</dd>
                <dt>终端序列号</dt>
                <dd>{vehicle.terminal || "—"}</dd>
                <dt>出厂编号</dt>
                <dd>{enriched.productionNo || "—"}</dd>
                <dt>接收信道</dt>
                <dd>{vehicle.receptionSource || vehicle.source || (backend ? "在线采集" : "本地演示")}</dd>
                <dt>数据来源</dt>
                <dd>{backend ? vehicle.source || "尚无遥测" : "本地演示，非实时数据"}</dd>
              </dl>
            </div>

            <div className="vd-panel">
              <div className="vd-panel-head">
                <h4>
                  <AlertTriangle size={14} />
                  <span>近 7 天异常报警快览</span>
                </h4>
                {enriched.alarmTotal > 0 && (
                  <span className={`vd-alarm-count${enriched.unprocessedCount > 0 ? " is-warn" : ""}`}>
                    共 {enriched.alarmTotal} 条{enriched.unprocessedCount > 0 ? ` · 待闭环 ${enriched.unprocessedCount}` : ""}
                  </span>
                )}
              </div>
              {enriched.loading ? (
                <p className="vd-empty-hint">正在检索近期报警与里程明细…</p>
              ) : enriched.recentAlarms.length > 0 ? (
                <ul className="vd-alarm-list">
                  {enriched.recentAlarms.map(al => (
                    <li key={al.id}>
                      <div>
                        <strong>{al.type}</strong>
                        <span className={al.status === "HANDLED" ? "is-ok" : "is-pending"}>
                          {al.status === "HANDLED" ? "已闭环" : al.status === "PROCESSING" ? "处理中" : "待处理"}
                        </span>
                      </div>
                      <small>等级 {al.level} · {al.time}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="vd-safe-box">
                  <ShieldCheck size={16} />
                  <span>{backend ? "近 7 天暂无异常报警记录，运行平稳" : "本地演示模式，无历史告警流"}</span>
                </div>
              )}
            </div>
          </section>

          {/* 收藏与个人分组设置（规整排版 + 明确保存反馈） */}
          {writable && (
            <section className="vd-pref-bar">
              <button
                type="button"
                className={`vd-fav-btn${favorited ? " is-active" : ""}`}
                onClick={() => void handleToggleFavorite()}
                disabled={savingPref}
              >
                <Star size={15} fill={favorited ? "currentColor" : "none"} />
                <span>{favorited ? tr("已收藏") : tr("收藏车辆")}</span>
              </button>

              <div className="vd-group-box">
                <Tag size={14} />
                <span className="vd-group-label">{tr("个人分组")}</span>
                <input
                  value={groupDraft}
                  maxLength={64}
                  placeholder="输入自定义分组名（如：华东测试车）"
                  onChange={e => setGroupDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveGroup();
                    }
                  }}
                />
                <button
                  type="button"
                  className="vd-save-group"
                  disabled={savingPref || !groupChanged}
                  onClick={() => void handleSaveGroup()}
                >
                  {savingPref ? "保存中…" : "保存分组"}
                </button>
              </div>

              <div className="vd-quick-chips">
                {QUICK_GROUPS.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    className={groupDraft.trim() === chip ? "is-picked" : ""}
                    disabled={savingPref}
                    onClick={() => void handleSaveGroup(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* 底部全链路工作台一键联动 */}
        <footer className="vd-footer">
          <button
            type="button"
            onClick={() => {
              onFocusMap(vehicle);
              onClose();
            }}
          >
            <MapPin size={14} />
            <span>地图居中定位</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onFocusMap(vehicle);
              onNavigate("/history/playline");
              onClose();
            }}
          >
            <History size={14} />
            <span>历史轨迹回放</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenReport(vehicle.id);
              onClose();
            }}
          >
            <FileBarChart2 size={14} />
            <span>单车图文体检报告</span>
          </button>
          <button
            type="button"
            className="is-primary"
            onClick={() => {
              onAskAi(`请结合当前选中车辆 ${vehicle.name} 的实时状态、故障冻结帧和近期报警做一次深度诊断。`);
              onClose();
            }}
          >
            <Bot size={14} />
            <span>AI 故障排查</span>
          </button>
        </footer>
      </section>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : null;
}
