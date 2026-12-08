"use client";

import { useVehicleOrganizations, vehicleOrganizationPaths } from "./vehicle-organizations";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { api } from "./business-api";
import { subsystemPathByName } from "@/lib/original-signal-systems";
import { runSignalQueue } from "./signal-sync-queue";
import { beijingDate, recentBeijingDays } from "./beijing-time";

const datasets = [
  { kind: "running", coverageKind: "source-running", label: "运行统计", source: "#/statement/mileage/mile", archive: "#/statement/mileage/mile", xlsx: true },
  { kind: "alarm-events", coverageKind: "source-alarm-events", label: "报警明细", source: "#/base/Irregular", archive: "#/base/Irregular", xlsx: true },
  { kind: "offline", coverageKind: "source-offline", label: "在离线快照", source: "#/statement/position/offline", archive: "#/statement/position/offline", xlsx: true },
  { kind: "energy", coverageKind: "energy", label: "车辆能耗", source: "#/statement/energy/energyList", archive: "#/base/energyManage/energyConsume", xlsx: false },
  { kind: "charge", coverageKind: "charge", label: "充电记录", source: "#/statement/energy/chargeRecord", archive: "#/base/chargeManage/chargeRecord", xlsx: false },
  { kind: "fault", coverageKind: "fault", label: "新能源故障", source: "#/statement/fault/faultList", archive: "#/base/fault/FaultQuery", xlsx: false },
  { kind: "alarm-stat", coverageKind: "alarm-stat", label: "报警统计分析", source: "#/statement/alarm/alarmStat", archive: "#/statement/alarm/lmproper", xlsx: false },
] as const;

const subsystemGroups = [
  { id: "ev-core", title: "整车与三电安全（4系统）", systems: ["整车控制器", "驱动电机", "动力电池", "灭火器"] },
  { id: "energy-thermal", title: "氢能与热管理充配电（4系统）", systems: ["氢燃料", "热管理", "APU", "充电"] },
  { id: "powertrain-chassis", title: "发动机与底盘系统（4系统）", systems: ["发动机系统", "后处理系统", "变速箱", "ECAS"] },
  { id: "safety-body", title: "智驾与车身仪表空调（4系统）", systems: ["AEBS", "组合仪表", "TPMS", "空调系统"] },
] as const;

const allSubsystems = subsystemGroups.flatMap(group => [...group.systems]);

type ReportKind = (typeof datasets)[number]["kind"];
type Coverage = { kind: string; date: string; rows: number };
type LinkedVehicle = { vehicleId: string; plateNo: string; externalId: string; orgPath: string; terminalNo: string };
type ToolVehicle = { vehicleId: number; vehicleNo: string; ownCode?: string; department?: string; groupPaths?: string[][] };
type ToolFleet = { vehicles: ToolVehicle[]; warnings?: string[] };
type DirectoryVehicle = { id: string; plateNo: string; groupPaths: string[]; terminalNo?: string; local?: LinkedVehicle };
type VehicleImport = { vehicles: LinkedVehicle[]; addedVehicles: number; linkedReportRows: number };

class SyncRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function syncRequest<T>(input: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/original-sync", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input), signal, cache: "no-store",
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.code !== 200) {
    throw new SyncRequestError(payload?.message ?? "同步请求失败。", response.status);
  }
  return payload.data as T;
}
type SignalCoverage = { vehicleId: string; date: string; confirmedSystems?: Record<string, number> };
type SignalPlan = {
  start: string; end: string; systems: string[]; vehicles: Pick<DirectoryVehicle, "id" | "plateNo">[];
};
type SignalCheckpoint = { plan: SignalPlan; message?: string };

function readCheckpoint(key: string): SignalCheckpoint | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as SignalCheckpoint | null;
    if (!saved?.plan) return null;
    const { start, end, systems, vehicles } = saved.plan;
    const dates = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    if (!Number.isInteger(dates) || dates < 1 || dates > 31 ||
      !Array.isArray(systems) || !systems.length || !systems.every(system => Object.hasOwn(subsystemPathByName, system)) ||
      !Array.isArray(vehicles) || !vehicles.length ||
      !vehicles.every(vehicle => typeof vehicle?.id === "string" && /^\d+$/.test(vehicle.id) && typeof vehicle.plateNo === "string")) {
      return null;
    }
    return saved;
  } catch { return null; }
}
type Receipt = { rows: number; addedDays: number; existingDays: number };
type SyncStatus = "synced" | "archived" | "empty" | "failed";
type ReportResult = { key: string; kind: ReportKind; label: string; day: string; status: SyncStatus; rows: number; message?: string };
type SignalResult = { key: string; day: string; vehicle: string; systemsLabel: string; status: SyncStatus; rows: number; message?: string };
type SyncProgress = {
  total: number;
  completed: number;
  currentDay: string;
  currentLabel: string;
  phase: "running" | "done" | "stopped" | "error";
  synced: number;
  archived: number;
  empty: number;
  failed: number;
};

const resultLabels: Record<SyncStatus, string> = {
  synced: "已同步",
  archived: "已归档",
  empty: "原站无数据",
  failed: "同步失败",
};

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function buildSelectedSystemChunks(selectedSystems: Set<string>): string[][] {
  const chunks: string[][] = [];
  for (const group of subsystemGroups) {
    const picked = group.systems.filter(name => selectedSystems.has(name));
    if (picked.length) chunks.push(...chunkArray(picked, 4));
  }
  return chunks;
}

function SyncProgressCard({ progress, onStop }: { progress: SyncProgress | null; onStop: () => void }) {
  if (!progress) return null;
  const percent = progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;
  const barColor = progress.phase === "error"
    ? "#dc2626"
    : progress.phase === "stopped"
      ? "#d97706"
      : progress.phase === "done"
        ? (progress.failed > 0 ? "#d97706" : "#16a34a")
        : "#2563eb";
  const phaseText = progress.phase === "running"
    ? `正在同步（第 ${Math.min(progress.completed + 1, progress.total)} / ${progress.total} 批）：${progress.currentDay} · ${progress.currentLabel}`
    : progress.phase === "done"
      ? `同步完成（${progress.completed} / ${progress.total} 批）`
      : progress.phase === "stopped"
        ? `已手动停止（已完成 ${progress.completed} / ${progress.total} 批）`
        : `同步中断（已完成 ${progress.completed} / ${progress.total} 批）：停在 ${progress.currentDay} · ${progress.currentLabel}`;

  return <div role="status" aria-live="polite" style={{
    marginTop: "12px", padding: "12px 14px", borderRadius: "8px",
    border: "1px solid #e2e8f0", background: "#f8fafc", display: "grid", gap: "8px",
  }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
      <strong style={{ fontSize: "14px", color: "#0f172a" }}>{phaseText}</strong>
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <span style={{ fontSize: "13px", fontWeight: 600, color: barColor }}>{percent}%</span>
        {progress.phase === "running" && <button type="button" onClick={onStop}>停止同步</button>}
      </div>
    </div>
    <div role="progressbar" aria-label="同步进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} style={{
      width: "100%", height: "10px", borderRadius: "999px", background: "#e2e8f0", overflow: "hidden",
    }}>
      <div style={{
        width: `${progress.phase === "running" && percent === 0 ? 4 : percent}%`,
        height: "100%", borderRadius: "999px", background: barColor, transition: "width 0.25s ease",
      }} />
    </div>
    <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "12px", color: "#475569" }}>
      <span>已完成：{progress.completed} / {progress.total}</span>
      <span>新增入库：{progress.synced}</span>
      <span>已有归档：{progress.archived}</span>
      <span>原站无数据：{progress.empty}</span>
      {progress.failed > 0 && <span style={{ color: "#dc2626", fontWeight: 600 }}>失败：{progress.failed}</span>}
    </div>
  </div>;
}

const defaultToolOrigin = "http://127.0.0.1:8809";
const subscribeToolOrigin = () => () => {};
const readToolOrigin = () => window.location.hostname === "localhost" ? "http://localhost:8809" : defaultToolOrigin;
const serverToolOrigin = () => defaultToolOrigin;

export function OriginalSyncPage({ embedded = false, collectorRevision = 0 }: { embedded?: boolean; collectorRevision?: number } = {}) {
  const { directory: localVehicleDirectory } = useVehicleOrganizations();
  const organizationByVehicle = useMemo(() => vehicleOrganizationPaths(localVehicleDirectory), [localVehicleDirectory]);
  const yesterday = recentBeijingDays(2)[0];
  const toolOrigin = useSyncExternalStore(subscribeToolOrigin, readToolOrigin, serverToolOrigin);
  const [from, setFrom] = useState(() => recentBeijingDays(45)[0]);
  const [through, setThrough] = useState(() => beijingDate());
  const [coverage, setCoverage] = useState<Coverage[]>([]);
  const [signalCoverage, setSignalCoverage] = useState<SignalCoverage[]>([]);
  const [coverageError, setCoverageError] = useState("");
  const [revision, setRevision] = useState(0);

  // 区域一：按日业务报表独立状态
  const [xlsxKind, setXlsxKind] = useState<ReportKind>("running");
  const [selectedReports, setSelectedReports] = useState<ReportKind[]>(datasets.map(d => d.kind));
  const [reportBusy, setReportBusy] = useState(false);
  const [reportProgress, setReportProgress] = useState<SyncProgress | null>(null);
  const [reportResults, setReportResults] = useState<ReportResult[]>([]);
  const [reportFeedback, setReportFeedback] = useState<{ error: boolean; text: string }>();
  const reportRun = useRef<AbortController | null>(null);

  // 区域二：整车 16 子系统独立状态（车辆与子系统皆按原组织分块多选）
  const [linkedVehicles, setLinkedVehicles] = useState<LinkedVehicle[]>([]);
  const [fleetRefresh, setFleetRefresh] = useState(0);
  const [fleetResult, setFleetResult] = useState<{ key: string; fleet: ToolFleet | null; error: string }>();
  const fleetKey = `${embedded}:${collectorRevision}:${fleetRefresh}`;
  const loadingFleet = fleetResult?.key !== fleetKey;
  const toolFleet = fleetResult?.fleet ?? null;
  const fleetError = loadingFleet ? "" : fleetResult?.error ?? "";
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<Set<string>>(() => new Set());
  const [registrationNote, setRegistrationNote] = useState("");
  const [selectedSystems, setSelectedSystems] = useState<Set<string>>(() => new Set(allSubsystems));
  const [signalBusy, setSignalBusy] = useState(false);
  const [signalConcurrency, setSignalConcurrency] = useState<number | null>(null);
  const [signalCheckpoint, setSignalCheckpoint] = useState<SignalCheckpoint | null>(null);
  const [checkpointKey, setCheckpointKey] = useState("");
  const [signalProgress, setSignalProgress] = useState<SyncProgress | null>(null);
  const [signalResults, setSignalResults] = useState<SignalResult[]>([]);
  const [signalFeedback, setSignalFeedback] = useState<{ error: boolean; text: string }>();
  const signalRun = useRef<AbortController | null>(null);

  const snapshot = xlsxKind === "offline";
  const rangeDays = (Date.parse(through) - Date.parse(from)) / 86_400_000 + 1;

  useEffect(() => () => {
    reportRun.current?.abort();
    signalRun.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<LinkedVehicle[]>("/gbos2/original-history/linked-vehicles", "POST", {}, controller.signal)
      .then(setLinkedVehicles)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<{ user: { tenantId: string; deptId: number | string; userId: number | string } }>(
      "/system/user/getInfo", "GET", undefined, controller.signal,
    ).then(({ user }) => {
      const key = `gbos-original-sync:signals:v1:${user.tenantId}:${user.deptId}:${user.userId}`;
      setCheckpointKey(key);
      setSignalCheckpoint(readCheckpoint(key));
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  function saveCheckpoint(value: SignalCheckpoint | null) {
    setSignalCheckpoint(value);
    if (!checkpointKey) return;
    try {
      if (value) localStorage.setItem(checkpointKey, JSON.stringify(value));
      else localStorage.removeItem(checkpointKey);
    } catch {}
  }

  useEffect(() => {
    if (!Number.isInteger(rangeDays) || rangeDays < 1 || rangeDays > 366) return;
    const controller = new AbortController();
    Promise.all([
      api<Coverage[]>("/gbos2/original-history/coverage", "POST", {
        page: 1, pageSize: 1, filters: { from, to: through },
      }, controller.signal),
      api<SignalCoverage[]>("/gbos2/original-history/signal-coverage", "POST", {
        page: 1, pageSize: 1, filters: { from, to: through, receiptsOnly: "true" },
      }, controller.signal),
    ]).then(([rows, signals]) => {
      setCoverage(rows);
      setSignalCoverage(signals);
      setCoverageError("");
    }).catch(error => {
      if (!controller.signal.aborted) {
        setCoverage([]);
        setSignalCoverage([]);
        setCoverageError(error.message);
      }
    });
    return () => controller.abort();
  }, [from, through, rangeDays, revision]);

  useEffect(() => {
    const controller = new AbortController();
    syncRequest<ToolFleet>({ kind: "tool-vehicles" }, controller.signal)
      .then(fleet => {
        if (!controller.signal.aborted) setFleetResult({ key: fleetKey, fleet, error: "" });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        const message = embedded && error instanceof SyncRequestError && error.status === 428
          ? "请使用工具右上角的登录按钮登录原站。"
          : error instanceof Error ? error.message : "加载原站组织树失败。";
        setFleetResult({ key: fleetKey, fleet: null, error: message });
      });
    return () => controller.abort();
  }, [embedded, fleetKey]);

  useEffect(() => {
    if (!checkpointKey) return;
    const update = (event: StorageEvent) => {
      if (event.key === checkpointKey && !signalRun.current) setSignalCheckpoint(readCheckpoint(checkpointKey));
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [checkpointKey]);

  function refreshToolFleet() {
    if (!loadingFleet) setFleetRefresh(revision => revision + 1);
  }

  const directory = useMemo(() => {
    const result = new Map<string, DirectoryVehicle>();
    for (const local of linkedVehicles) {
      result.set(local.externalId, {
        id: local.externalId, plateNo: local.plateNo,
        groupPaths: [local.orgPath || "未分组"], terminalNo: local.terminalNo, local,
      });
    }
    for (const source of toolFleet?.vehicles ?? []) {
      const id = String(source.vehicleId);
      const local = result.get(id)?.local;
      const paths = source.groupPaths?.filter(path => path.length).map(path => path.join(" / "));
      result.set(id, {
        id, plateNo: local?.plateNo || source.vehicleNo,
        groupPaths: paths?.length ? [...new Set(paths)] : [source.department || local?.orgPath || "未分组"],
        terminalNo: local?.terminalNo || source.ownCode, local,
      });
    }
    return result;
  }, [linkedVehicles, toolFleet]);

  const vehicleOrgBuckets = useMemo(() => {
    const keyword = vehicleSearch.trim().toLowerCase();
    const buckets = new Map<string, DirectoryVehicle[]>();
    for (const vehicle of directory.values()) {
      const assigned = vehicle.local && organizationByVehicle.get(vehicle.local.vehicleId);
      const displayedPaths = assigned ? [assigned] : vehicle.groupPaths;
      for (const path of displayedPaths) {
        if (keyword && !`${path} ${vehicle.plateNo} ${vehicle.id} ${vehicle.terminalNo ?? ""}`.toLowerCase().includes(keyword)) continue;
        const bucket = buckets.get(path) ?? [];
        bucket.push(vehicle);
        buckets.set(path, bucket);
      }
    }
    return [...buckets].map(([orgPath, items]) => ({ orgPath, items }));
  }, [directory, vehicleSearch, organizationByVehicle]);
  const selectedVehicles = [...directory.values()].filter(vehicle => selectedVehicleIds.has(vehicle.id));

  function selectVehicles(ids: string[], checked: boolean) {
    setSelectedVehicleIds(previous => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  const systemChunks = useMemo(() => buildSelectedSystemChunks(selectedSystems), [selectedSystems]);

  // 1) 独立执行每日业务报表同步
  async function synchronizeReports(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reportBusy || reportRun.current || signalRun.current) return;
    const form = new FormData(event.currentTarget);
    const start = String(form.get("start") ?? ""), end = String(form.get("end") ?? "");
    const history = selectedReports.filter(dataset => dataset !== "offline");
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    if (!selectedReports.length || (history.length > 0 && (!Number.isInteger(days) || days < 1 || days > 31 || end > yesterday))) {
      setReportFeedback({ error: true, text: "请选择每日业务报表及有效日期范围（最多 31 天）。" });
      return;
    }
    const units: { kind: ReportKind; label: string; day: string }[] = [];
    for (let index = 0; index < (history.length ? days : 0); index++) {
      const day = new Date(Date.parse(start) + index * 86_400_000).toISOString().slice(0, 10);
      for (const dataset of history) {
        units.push({ kind: dataset, label: datasets.find(item => item.kind === dataset)?.label ?? dataset, day });
      }
    }
    if (selectedReports.includes("offline")) {
      units.push({ kind: "offline", label: "在离线快照", day: beijingDate() });
    }
    const controller = new AbortController();
    reportRun.current = controller;
    setReportResults([]);
    setReportBusy(true);
    setReportFeedback(undefined);
    let completed = 0;
    const counts = { synced: 0, archived: 0, empty: 0, failed: 0 };
    setReportProgress({
      total: units.length, completed: 0,
      currentDay: units[0]?.day ?? "", currentLabel: units[0]?.label ?? "",
      phase: "running", ...counts,
    });
    try {
      for (const unit of units) {
        setReportProgress({ total: units.length, completed, currentDay: unit.day, currentLabel: unit.label, phase: "running", ...counts });
        const response = await fetch("/api/original-sync", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: unit.kind, day: unit.day }), signal: controller.signal, cache: "no-store",
        });
        const value = await response.json().catch(() => ({}));
        if (!response.ok || value.code !== 200) {
          const message = String(value?.message ?? "同步失败。");
          if ([401, 403, 428, 503].includes(response.status)) throw new Error(`${unit.day} ${unit.label}：${message}`);
          counts.failed++;
          completed++;
          setReportResults(prev => [...prev, { key: `${unit.kind}/${unit.day}`, kind: unit.kind, label: unit.label, day: unit.day, status: "failed", rows: 0, message }]);
        } else {
          const result: ReportResult = { key: `${unit.kind}/${unit.day}`, kind: unit.kind, label: unit.label, day: unit.day, ...value.data };
          counts[result.status]++;
          completed++;
          setReportResults(prev => [...prev, result]);
        }
        setReportProgress({ total: units.length, completed, currentDay: unit.day, currentLabel: unit.label, phase: completed === units.length ? "done" : "running", ...counts });
      }
      setReportFeedback({
        error: counts.failed > 0,
        text: `业务报表同步结束：新增 ${counts.synced} 项，已归档 ${counts.archived} 项，原站无数据 ${counts.empty} 项${counts.failed > 0 ? `，失败 ${counts.failed} 项` : ""}。`,
      });
    } catch (error) {
      const phase = controller.signal.aborted ? "stopped" : "error";
      setReportProgress(prev => prev ? { ...prev, phase } : null);
      setReportFeedback(controller.signal.aborted
        ? { error: false, text: "业务报表同步已停止，已入库记录保留。" }
        : { error: true, text: error instanceof Error ? error.message : "业务报表同步失败" });
    } finally {
      reportRun.current = null;
      setReportBusy(false);
      setRevision(v => v + 1);
    }
  }

  // 2) 独立执行整车 16 子系统按组织分块同步
  async function synchronizeSignals(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signalBusy || signalRun.current) return;
    const form = new FormData(event.currentTarget);
    const start = String(form.get("sigStart") ?? ""), end = String(form.get("sigEnd") ?? "");
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    if (!Number.isInteger(days) || days < 1 || days > 31 || end > yesterday) {
      setSignalFeedback({ error: true, text: "请选择有效日期范围（最多 31 天，且须为今天以前已结束日期）。" });
      return;
    }
    if (!selectedVehicles.length || !systemChunks.length) {
      setSignalFeedback({ error: true, text: "请至少勾选一辆车和一个整车子系统。" });
      return;
    }

    await runSignalPlan({
      start, end, systems: [...selectedSystems],
      vehicles: selectedVehicles.map(({ id, plateNo }) => ({ id, plateNo })),
    });
  }

  async function runSignalPlan(plan: SignalPlan) {
    if (signalRun.current || reportRun.current) return;
    const { start, end, vehicles: plannedVehicles, systems } = plan;
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    const chunks = buildSelectedSystemChunks(new Set(systems));
    const controller = new AbortController();
    signalRun.current = controller;
    saveCheckpoint({ plan });
    setSignalConcurrency(null);
    setSignalResults([]);
    setSignalProgress(null);
    setSignalBusy(true);
    setSignalFeedback(undefined);
    const localBySource = new Map<string, LinkedVehicle>();
    const registrationFailures: SignalResult[] = [];
    let added = 0, linked = 0;

    async function register(batch: SignalPlan["vehicles"]) {
      const receipt = await syncRequest<VehicleImport>({
        kind: "register-vehicles", sourceVehicleIds: batch.map(vehicle => Number(vehicle.id)),
      }, controller.signal);
      for (const local of receipt.vehicles) localBySource.set(local.externalId, local);
      setLinkedVehicles(previous => [...new Map([...previous, ...receipt.vehicles].map(v => [v.vehicleId, v])).values()]);
      added += receipt.addedVehicles;
      linked += receipt.linkedReportRows;
    }

    try {
      const registered = await api<LinkedVehicle[]>(
        "/gbos2/original-history/linked-vehicles", "POST", {}, controller.signal,
      );
      for (const local of registered) localBySource.set(local.externalId, local);
      const newVehicles = plannedVehicles.filter(vehicle => !localBySource.has(vehicle.id));
      for (let index = 0; index < newVehicles.length; index += 5) {
        const batch = newVehicles.slice(index, index + 5);
        setRegistrationNote(`正在登记所选车辆 ${index + 1}–${index + batch.length} / ${newVehicles.length}`);
        try {
          await register(batch);
        } catch (error) {
          if (!(error instanceof SyncRequestError) || ![400, 409].includes(error.status)) throw error;
          // A conflicting vehicle rolls back its batch. Retry each selection to keep other vehicles moving.
          for (const vehicle of batch) {
            try { await register([vehicle]); }
            catch (failure) {
              if (!(failure instanceof SyncRequestError) || ![400, 409].includes(failure.status)) throw failure;
              registrationFailures.push({
                key: `register/${vehicle.id}`, day: start, vehicle: vehicle.plateNo, systemsLabel: "车辆登记",
                status: "failed", rows: 0, message: failure.message,
              });
            }
          }
        }
      }
    } catch (error) {
      const message = controller.signal.aborted ? "已停止，已登记车辆保留。"
        : error instanceof Error ? error.message : "车辆登记未完成。";
      saveCheckpoint({ plan, message });
      setSignalFeedback({ error: !controller.signal.aborted, text: message });
      signalRun.current = null;
      setSignalBusy(false);
      setRevision(value => value + 1);
      return;
    } finally {
      setRegistrationNote("");
      if (added || linked) window.dispatchEvent(new Event("gbos2:datachange"));
    }
    if (registrationFailures.length) setSignalResults(registrationFailures);
    const chosenVehicles = plannedVehicles.flatMap(vehicle => {
      const local = localBySource.get(vehicle.id);
      return local ? [local] : [];
    });
    if (!chosenVehicles.length) {
      const message = "所选车辆登记失败，请查看下方明细。";
      saveCheckpoint({ plan, message });
      setSignalFeedback({ error: true, text: message });
      signalRun.current = null;
      setSignalBusy(false);
      return;
    }

    const units: { key: string; day: string; vehicle: LinkedVehicle; systems: string[]; label: string }[] = [];
    for (let index = 0; index < days; index++) {
      const day = new Date(Date.parse(start) + index * 86_400_000).toISOString().slice(0, 10);
      for (const vehicle of chosenVehicles) {
        for (const systems of chunks) {
          units.push({
            key: `${day}/${vehicle.vehicleId}/${systems.join(",")}`,
            day, vehicle, systems, label: `${vehicle.plateNo} · ${systems.join(" / ")}`,
          });
        }
      }
    }

    let completed = 0;
    const counts = { synced: 0, archived: 0, empty: 0, failed: 0 };
    setSignalProgress({
      total: units.length, completed: 0, currentDay: start, currentLabel: "核对已入库回执",
      phase: "running", ...counts,
    });
    try {
      const receipts = await api<SignalCoverage[]>("/gbos2/original-history/signal-coverage", "POST", {
        page: 1, pageSize: 1, filters: { from: start, to: end, receiptsOnly: "true" },
      }, controller.signal);
      const confirmed = new Map(receipts.map(row => [`${row.date}/${row.vehicleId}`, row.confirmedSystems ?? {}]));
      const pending = units.filter(unit => {
        const receipt = confirmed.get(`${unit.day}/${unit.vehicle.vehicleId}`);
        return !receipt || unit.systems.some(name => !Object.hasOwn(receipt, subsystemPathByName[name]));
      });
      completed = units.length - pending.length;
      counts.archived = completed;
      setSignalProgress({
        total: units.length, completed, currentDay: pending[0]?.day ?? end, currentLabel: pending[0]?.label ?? "",
        phase: pending.length ? "running" : "done", ...counts,
      });
      if (pending.length) {
        const { concurrency } = await syncRequest<{ concurrency: number }>({ kind: "sync-capabilities" }, controller.signal);
        const vehiclesPending = new Set(pending.map(unit => unit.vehicle.vehicleId)).size;
        const limit = Math.max(1, Math.min(concurrency, vehiclesPending));
        setSignalConcurrency(limit);
        await runSignalQueue(pending, unit => unit.vehicle.vehicleId, async (unit, retry) => {
          setSignalProgress({ total: units.length, completed, currentDay: unit.day, currentLabel: unit.label, phase: "running", ...counts });
          const response = await fetch("/api/original-sync", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind: "telemetry-chunk",
              day: unit.day,
              vehicleId: unit.vehicle.vehicleId,
              systems: unit.systems,
            }),
            signal: controller.signal, cache: "no-store",
          });
          const value = await response.json().catch(() => ({}));
          if (!response.ok || value.code !== 200) {
            const message = String(value?.message ?? "同步失败。");
            if ([401, 403, 428, 503].includes(response.status)) throw new Error(`${unit.day} ${unit.label}：${message}`);
            if (!retry && [429, 504].includes(response.status)) {
              const retryAfterSeconds = Number(response.headers.get("Retry-After"));
              return { retryAfterMs: Math.min(30_000, (retryAfterSeconds || 1) * 1000) };
            }
            counts.failed++;
            completed++;
            setSignalResults(prev => [...prev, {
              key: unit.key, day: unit.day, vehicle: unit.vehicle.plateNo, systemsLabel: unit.systems.join(" / "),
              status: "failed", rows: 0, message,
            }]);
          } else {
            const result: SignalResult = {
              key: unit.key, day: unit.day, vehicle: unit.vehicle.plateNo, systemsLabel: unit.systems.join(" / "),
              ...value.data,
            };
            counts[result.status]++;
            completed++;
            setSignalResults(prev => [...prev, result]);
          }
          setSignalProgress({ total: units.length, completed, currentDay: unit.day, currentLabel: unit.label, phase: completed === units.length ? "done" : "running", ...counts });
        }, { concurrency: limit, signal: controller.signal, onBackoff: setSignalConcurrency });
      }
      const hasFailures = counts.failed > 0 || registrationFailures.length > 0;
      const text = `子系统同步结束：新增 ${counts.synced} 批，已归档 ${counts.archived} 批，原站无数据 ${counts.empty} 批${counts.failed ? `，失败 ${counts.failed} 批` : ""}${registrationFailures.length ? `，登记失败 ${registrationFailures.length} 辆` : ""}。`;
      saveCheckpoint(hasFailures ? { plan, message: text } : null);
      setSignalFeedback({ error: hasFailures, text });
    } catch (error) {
      const phase = controller.signal.aborted ? "stopped" : "error";
      const message = controller.signal.aborted ? "子系统同步已停止，已入库分钟块保留。"
        : error instanceof Error ? error.message : "子系统同步中断。";
      saveCheckpoint({ plan, message });
      setSignalProgress(prev => prev ? { ...prev, phase } : null);
      setSignalFeedback({ error: !controller.signal.aborted, text: message });
    } finally {
      signalRun.current = null;
      setSignalBusy(false);
      setRevision(v => v + 1);
    }
  }

  async function submitXlsx(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reportBusy) return;
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) {
      setReportFeedback({ error: true, text: "请选择原站导出的 XLSX 文件。" });
      return;
    }
    if (snapshot) {
      const day = String(form.get("snapshotDate") ?? "");
      form.set("from", day);
      form.set("through", day);
      form.delete("snapshotDate");
    }
    setReportBusy(true);
    setReportFeedback(undefined);
    try {
      const result = await api<Receipt>("/gbos2/original-history/import", "POST", form);
      setReportFeedback({
        error: false,
        text: `已核对 ${result.rows} 条记录。新增 ${result.addedDays} 个日期，${result.existingDays} 个日期已归档。`,
      });
      setRevision(v => v + 1);
    } catch (error) {
      setReportFeedback({ error: true, text: error instanceof Error ? error.message : "导入失败" });
    } finally {
      setReportBusy(false);
    }
  }

  const validRange = Number.isInteger(rangeDays) && rangeDays >= 1 && rangeDays <= 366;
  const dates = validRange
    ? Array.from({ length: rangeDays }, (_, index) => new Date(Date.parse(through) - index * 86_400_000).toISOString().slice(0, 10))
    : [];
  const counts = new Map(coverage.map(row => [`${row.date}/${row.kind}`, row.rows]));
  const signalMap = new Map<string, SignalCoverage>();
  for (const row of signalCoverage) signalMap.set(`${row.date}/${row.vehicleId}`, row);
  const source = datasets.find(dataset => dataset.kind === xlsxKind)!;

  return <main className="data-page">
    <section className="data-card">
      <div className="data-card-head">
        <h2>一、每日业务报表同步（独立按日采集）</h2>
        {!embedded && <a href={toolOrigin + "/"} target="_blank" rel="noreferrer">打开桌面工具</a>}
      </div>
      <p className="data-note">{`按日全车采集 7 张业务报表（与下方 16 子系统同步完全隔离、互不影响）。历史报表最晚可选 ${yesterday}，一次最多 31 天；在离线快照只取今天。`}</p>
      <form onSubmit={synchronizeReports} className="profile-form">
        <fieldset disabled={reportBusy} style={{ display: "grid", gap: "12px", border: 0, padding: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
            {datasets.map(dataset => <label key={dataset.kind}>
              <input type="checkbox" checked={selectedReports.includes(dataset.kind)}
                onChange={event => setSelectedReports(prev => event.target.checked
                  ? [...prev, dataset.kind] : prev.filter(item => item !== dataset.kind))} />
              {dataset.label}{dataset.kind === "offline" ? "（今天）" : ""}
            </label>)}
          </div>
          {selectedReports.some(dataset => dataset !== "offline") && <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
            <label>开始日期 <input name="start" type="date" defaultValue={yesterday} max={yesterday} required /></label>
            <label>结束日期 <input name="end" type="date" defaultValue={yesterday} max={yesterday} required /></label>
          </div>}
          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
            <button type="submit" className="primary" disabled={signalBusy || !selectedReports.length}>{reportBusy ? "正在同步业务报表…" : "同步所选业务报表"}</button>
          </div>
        </fieldset>
      </form>
      <SyncProgressCard progress={reportProgress} onStop={() => reportRun.current?.abort()} />
      {reportResults.length > 0 && <div className="data-table-wrap"><table>
        <thead><tr><th>日期</th><th>业务报表</th><th>同步结果</th><th>记录数 / 说明</th></tr></thead>
        <tbody>{reportResults.map(result => <tr key={result.key}>
          <td>{result.day}</td><td>{result.label}</td>
          <td style={result.status === "failed" ? { color: "#dc2626", fontWeight: 600 } : undefined}>{resultLabels[result.status]}</td>
          <td>{result.status === "failed" ? (result.message || "失败") : result.rows}</td>
        </tr>)}</tbody>
      </table></div>}
      {reportFeedback && <p className="data-note" role={reportFeedback.error ? "alert" : "status"}>{reportFeedback.text}</p>}
      <details className="data-note">
        <summary>导入已有 XLSX（仅运行统计 / 报警明细 / 在离线快照）</summary>
        <form onSubmit={submitXlsx} className="profile-form">
          <fieldset disabled={reportBusy} style={{ display: "grid", gap: "12px", border: 0, padding: 0 }}>
            <label>报表 <select name="kind" value={xlsxKind} onChange={event => setXlsxKind(event.target.value as ReportKind)}>
              {datasets.filter(dataset => dataset.xlsx).map(dataset => <option key={dataset.kind} value={dataset.kind}>{dataset.label}</option>)}
            </select></label>
            {snapshot ? <label>快照日期 <input name="snapshotDate" type="date" defaultValue={beijingDate()} required /></label>
              : <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                  <label>文件开始日期 <input name="from" type="date" required /></label>
                  <label>文件结束日期 <input name="through" type="date" required /></label>
                </div>}
            <label>原站记录数 <input name="expected" type="number" min={1} max={25000} required /></label>
            <label>原站文件 <input name="file" type="file" accept=".xlsx" required /></label>
            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              <button type="submit" className="primary">{reportBusy ? "正在校验和导入…" : "校验并同步"}</button>
              <a href={`https://intl.g-bos.cn/${source.source}`} target="_blank" rel="noreferrer">打开原站{source.label}</a>
            </div>
          </fieldset>
        </form>
      </details>
    </section>

    <section className="data-card">
      <div className="data-card-head">
        <h2>二、整车 16 子系统分块同步（独立通道 · 车辆与子系统分别按原组织分块）</h2>
      </div>
      <p className="data-note">已建档车辆按本地车辆组织展示，待建档车辆按原站路径展示。新车每批登记最多 5 辆。</p>
      {fleetError && <p className="data-note" role="status">{fleetError} 当前显示本地已登记车辆，可重新加载原站目录。</p>}
      {Boolean(toolFleet?.warnings?.length) && <details>
        <summary>原站目录提示（{toolFleet?.warnings?.length}）</summary>
        <ul>{toolFleet?.warnings?.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </details>}
      {signalCheckpoint && !signalBusy && <div className="data-note">
        <strong>上次同步可继续</strong>
        <p>{signalCheckpoint.plan.start} 至 {signalCheckpoint.plan.end} · {signalCheckpoint.plan.vehicles.length} 辆车 · {signalCheckpoint.plan.systems.length} 个子系统</p>
        {signalCheckpoint.message && <p>{signalCheckpoint.message}</p>}
        <button type="button" className="primary" disabled={reportBusy}
          onClick={() => void runSignalPlan(signalCheckpoint.plan)}>继续上次同步</button>
      </div>}
      <form onSubmit={synchronizeSignals} className="profile-form">
        <fieldset disabled={signalBusy} style={{ display: "grid", gap: "14px", border: 0, padding: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "14px" }}>
            <div style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px", display: "grid", gap: "8px", alignContent: "start" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <strong>{`车辆选择（已选 ${selectedVehicles.length} / ${directory.size} 辆）`}</strong>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  {!embedded && <a href={toolOrigin + "/"} target="_blank" rel="noreferrer">打开桌面工具</a>}
                  <button type="button" onClick={refreshToolFleet} disabled={loadingFleet || signalBusy}>
                    {loadingFleet ? "正在加载车辆…" : "刷新原站车辆"}
                  </button>
                  <button type="button" disabled={!directory.size} onClick={() => setSelectedVehicleIds(new Set(directory.keys()))}>全选车辆</button>
                  <button type="button" onClick={() => setSelectedVehicleIds(new Set())}>清空</button>
                </div>
              </div>
              <input type="search" aria-label="搜索同步车辆" placeholder="搜索组织、车牌号或车辆 ID" value={vehicleSearch}
                onChange={event => setVehicleSearch(event.target.value)} />
              <div style={{ maxHeight: "260px", overflowY: "auto", display: "grid", gap: "8px" }}>
                {vehicleOrgBuckets.length === 0 && <p className="data-note">暂无匹配车辆</p>}
                {vehicleOrgBuckets.map(bucket => {
                  const selectedCount = bucket.items.filter(item => selectedVehicleIds.has(item.id)).length;
                  return <details key={bucket.orgPath} open style={{ border: "1px solid #f1f5f9", borderRadius: "6px", padding: "6px 8px", background: "#f8fafc" }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "13px" }}>
                      {bucket.orgPath} <small>{selectedCount}/{bucket.items.length} 辆</small>
                    </summary>
                    <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px" }}>
                      <input type="checkbox" checked={selectedCount === bucket.items.length}
                        onChange={event => selectVehicles(bucket.items.map(item => item.id), event.target.checked)} />
                      选择本组可见车辆
                    </label>
                    <div style={{ display: "grid", gap: "4px", paddingTop: "6px", paddingLeft: "18px" }}>
                      {bucket.items.map(item => <label key={item.id} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px" }}>
                        <input type="checkbox" checked={selectedVehicleIds.has(item.id)}
                          onChange={event => selectVehicles([item.id], event.target.checked)} />
                        <span>{item.plateNo}</span>
                        <small style={{ color: "#64748b" }}>ID:{item.id}{item.local ? "" : " · 待登记"}</small>
                      </label>)}
                    </div>
                  </details>;
                })}
              </div>
            </div>

            {/* 子系统按原功能块（4系统/块）选择器 */}
            <div style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px", display: "grid", gap: "8px", alignContent: "start" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <strong>{`子系统选择（按原组织分 4 块 · 已选 ${selectedSystems.size} / 16 · 每车每日拆为 ${systemChunks.length} 批）`}</strong>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" onClick={() => setSelectedSystems(new Set(allSubsystems))}>全选</button>
                  <button type="button" onClick={() => setSelectedSystems(prev => new Set(allSubsystems.filter(s => !prev.has(s))))}>反选</button>
                  <button type="button" onClick={() => setSelectedSystems(new Set())}>清空</button>
                </div>
              </div>
              <div style={{ display: "grid", gap: "8px" }}>
                {subsystemGroups.map(group => {
                  const pickedInGroup = group.systems.filter(s => selectedSystems.has(s));
                  const groupChecked = pickedInGroup.length === group.systems.length;
                  return <div key={group.id} style={{ border: "1px solid #f1f5f9", borderRadius: "6px", padding: "8px", background: "#f8fafc", display: "grid", gap: "6px" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, fontSize: "13px" }}>
                      <input type="checkbox" checked={groupChecked}
                        onChange={e => {
                          setSelectedSystems(prev => {
                            const next = new Set(prev);
                            for (const s of group.systems) {
                              if (e.target.checked) next.add(s);
                              else next.delete(s);
                            }
                            return next;
                          });
                        }} />
                      <span>{group.title}</span>
                      <small style={{ color: "#64748b", fontWeight: 400 }}>{`${pickedInGroup.length} / ${group.systems.length}`}</small>
                    </label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", paddingLeft: "20px" }}>
                      {group.systems.map(sys => <label key={sys} style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "13px" }}>
                        <input type="checkbox" checked={selectedSystems.has(sys)}
                          onChange={e => setSelectedSystems(prev => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(sys);
                            else next.delete(sys);
                            return next;
                          })} />
                        <span>{sys}</span>
                      </label>)}
                    </div>
                  </div>;
                })}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <label>开始日期 <input name="sigStart" type="date" defaultValue={yesterday} max={yesterday} required /></label>
            <label>结束日期 <input name="sigEnd" type="date" defaultValue={yesterday} max={yesterday} required /></label>
            <button type="submit" className="primary" disabled={!checkpointKey || reportBusy || !selectedVehicles.length || !systemChunks.length}>
              {signalBusy ? "正在分块同步子系统…" : "同步所选车辆与子系统"}
            </button>
          </div>
        </fieldset>
      </form>
      {registrationNote && <p role="status">{registrationNote} <button type="button" onClick={() => signalRun.current?.abort()}>停止同步</button></p>}
      {signalBusy && signalConcurrency !== null && <p className="data-note">当前采集并发上限 {signalConcurrency} 辆，同一辆车按分块顺序同步。</p>}
      <SyncProgressCard progress={signalProgress} onStop={() => signalRun.current?.abort()} />
      {signalResults.length > 0 && <div className="data-table-wrap"><table>
        <thead><tr><th>日期</th><th>车辆</th><th>子系统分块（每批≤4）</th><th>同步结果</th><th>记录数 / 说明</th></tr></thead>
        <tbody>{signalResults.map(result => <tr key={result.key}>
          <td>{result.day}</td><td>{result.vehicle}</td><td>{result.systemsLabel}</td>
          <td style={result.status === "failed" ? { color: "#dc2626", fontWeight: 600 } : undefined}>{resultLabels[result.status]}</td>
          <td>{result.status === "failed" ? (result.message || "失败") : result.rows}</td>
        </tr>)}</tbody>
      </table></div>}
      {signalFeedback && <p className="data-note" role={signalFeedback.error ? "alert" : "status"}>{signalFeedback.text}</p>}
    </section>

    <section className="data-card">
      <div className="data-card-head"><h2>三、归档覆盖（业务报表与 16 子系统分表对照）</h2></div>
      <div className="profile-form" style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        <label>起始日期 <input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>结束日期 <input type="date" value={through} onChange={event => setThrough(event.target.value)} /></label>
      </div>
      {!validRange && <p className="data-note" role="alert">请选择有效日期范围，最多 366 天。</p>}
      {validRange && coverageError && <p className="data-note" role="alert">{coverageError}</p>}
      {dates.length > 0 && !coverageError && <div className="data-table-wrap"><table>
        <thead>
          <tr>
            <th>日期</th>
            {datasets.map(dataset => <th key={dataset.kind}>
              <a href={embedded ? "/index" + dataset.archive : dataset.archive}
                target={embedded ? "_blank" : undefined} rel={embedded ? "noreferrer" : undefined}>{dataset.label}</a>
            </th>)}
            {linkedVehicles.map(v => <th key={v.vehicleId}>{`${v.plateNo}（16子系统）`}</th>)}
          </tr>
        </thead>
        <tbody>{dates.map(date => <tr key={date}>
          <td>{date}</td>
          {datasets.map(dataset => <td key={dataset.kind}>{counts.get(`${date}/${dataset.coverageKind}`) ?? "未归档"}</td>)}
          {linkedVehicles.map(v => {
            const sig = signalMap.get(`${date}/${v.vehicleId}`);
            const confirmed = Object.keys(sig?.confirmedSystems ?? {}).length;
            return <td key={v.vehicleId}>{sig ? `已核验 ${confirmed}/16` : "未归档"}</td>;
          })}
        </tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
