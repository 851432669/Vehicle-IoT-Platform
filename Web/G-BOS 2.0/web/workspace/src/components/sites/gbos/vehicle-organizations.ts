"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { api, type BusinessPage } from "./business-api";
import type { Vehicle } from "./data";
import { monitorVehicleGroup, readMonitorVehicle, sortMonitorGroups } from "./fleet-regions";

export const vehicleOrganizationsPath = "/gbos2/vehicle-organizations";
/** parentId 为 "0" 表示顶层车辆组织。 */
export type VehicleOrganization = { id: string; name: string; parentId: string };
export type DirectoryVehicle = { id: string; name: string; organizationId: string };
export type VehicleDirectory = { organizations: VehicleOrganization[]; vehicles: DirectoryVehicle[] };
export type OrganizationSegment = { id: string; label: string };
export const unassignedOrganizationId = "unassigned";

/** 车辆组织树节点：children 按名称排序，vehicleCount 递归包含全部子组织。 */
export type OrganizationNode = { organization: VehicleOrganization; children: OrganizationNode[]; vehicleIds: string[]; vehicleCount: number };

/** 把平铺组织列表按 parentId 组装为森林；孤儿节点（父组织不可见）按顶层展示，避免丢节点。 */
export function buildOrganizationTree(directory: VehicleDirectory | null | undefined, includeUnassigned = false, hideEmpty = false): OrganizationNode[] {
  const organizations = directory?.organizations ?? [];
  const nodes = new Map<string, OrganizationNode>();
  for (const organization of organizations) nodes.set(organization.id, { organization, children: [], vehicleIds: [], vehicleCount: 0 });
  const unassigned: OrganizationNode = {
    organization: { id: unassignedOrganizationId, name: "未分配组织", parentId: "0" }, children: [], vehicleIds: [], vehicleCount: 0,
  };
  for (const vehicle of directory?.vehicles ?? []) (nodes.get(vehicle.organizationId) ?? unassigned).vehicleIds.push(vehicle.id);
  const roots: OrganizationNode[] = [];
  for (const organization of organizations) {
    const node = nodes.get(organization.id)!;
    const parent = organization.parentId && organization.parentId !== "0" ? nodes.get(organization.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  const total = (node: OrganizationNode): number => {
    node.vehicleCount = node.vehicleIds.length + node.children.reduce((sum, child) => sum + total(child), 0);
    if (hideEmpty) node.children = node.children.filter(child => child.vehicleCount > 0);
    node.children.sort((a, b) => a.organization.name.localeCompare(b.organization.name, "zh-CN"));
    return node.vehicleCount;
  };
  roots.forEach(total);
  roots.sort((a, b) => a.organization.name.localeCompare(b.organization.name, "zh-CN"));
  if (includeUnassigned && total(unassigned)) roots.push(unassigned);
  return hideEmpty ? roots.filter(node => node.vehicleCount > 0) : roots;
}

/** 收集节点及其全部子孙的组织 ID，用于"包含子目录"的范围查询。 */
export function collectOrganizationIds(node: OrganizationNode): string[] {
  return [node.organization.id, ...node.children.flatMap(collectOrganizationIds)];
}

export function collectOrganizationVehicles(node: OrganizationNode): string[] {
  return [...node.vehicleIds, ...node.children.flatMap(collectOrganizationVehicles)];
}

export function mergeOrganizationFleet(detailed: Vehicle[], directory: VehicleDirectory | null): Vehicle[] {
  if (!directory) return detailed;
  const byId = new Map(detailed.map(vehicle => [vehicle.id, vehicle]));
  const names = new Map(directory.organizations.map(organization => [organization.id, organization.name]));
  return directory.vehicles.map(item => {
    const group = names.get(item.organizationId) ?? "未分配组织";
    const detail = byId.get(item.id);
    return detail ? { ...detail, name: item.name, group } : {
      id: item.id, name: item.name, group, terminal: "", status: "未知", speed: null, soc: null,
    };
  });
}

export function organizationPaths(nodes: OrganizationNode[], parent = ""): { node: OrganizationNode; path: string; depth: number }[] {
  const walk = (list: OrganizationNode[], prefix: string, depth: number): { node: OrganizationNode; path: string; depth: number }[] =>
    list.flatMap(node => {
      const path = prefix ? `${prefix} / ${node.organization.name}` : node.organization.name;
      return [{ node, path, depth }, ...walk(node.children, path, depth + 1)];
    });
  return walk(nodes, parent, 0);
}

export function organizationSegments(directory: VehicleDirectory): Map<string, OrganizationSegment[]> {
  const result = new Map<string, OrganizationSegment[]>();
  function visit(nodes: OrganizationNode[], parents: OrganizationSegment[]) {
    for (const { organization, children } of nodes) {
      const path = [...parents, { id: organization.id, label: organization.name }];
      result.set(organization.id, path);
      visit(children, path);
    }
  }
  visit(buildOrganizationTree(directory, true), []);
  return result;
}

export function vehicleOrganizationPaths(directory: VehicleDirectory | null): Map<string, string> {
  if (!directory) return new Map();
  const paths = new Map(organizationPaths(buildOrganizationTree(directory)).map(({ node, path }) => [node.organization.id, path]));
  return new Map(directory.vehicles.map(vehicle => [vehicle.id, paths.get(vehicle.organizationId) ?? "未分配组织"]));
}

export function buildVehicleSelectionTree(directory: VehicleDirectory | null, fleet: Vehicle[], search: string, backend: boolean) {
  const paths = vehicleOrganizationPaths(directory);
  const needle = search.trim().toLocaleLowerCase();
  const visible = fleet.filter(vehicle => [vehicle.name, vehicle.id, vehicle.terminal, vehicle.selfNo, vehicle.importedTerminal,
    backend ? paths.get(vehicle.id) : monitorVehicleGroup(vehicle)].join(" ").toLocaleLowerCase().includes(needle));
  if (!backend) return buildMonitorGroupTree(visible);
  if (!directory) return [];
  const ids = new Set(visible.map(vehicle => vehicle.id));
  return buildOrganizationTree({ ...directory, vehicles: directory.vehicles.filter(vehicle => ids.has(vehicle.id)) }, true, true);
}

/**
 * 按监控中心同一规则（monitorVehicleGroup）把车辆分到文件夹下：
 * 自定义分组 → 区域名 → 经纬度推算区域 → 组织名。节点 id 用 "group:<名称>" 以便与部门 id 区分。
 */
export function buildMonitorGroupTree(list: Vehicle[], groupOf = monitorVehicleGroup): OrganizationNode[] {
  const own = new Map<string, string[]>();
  for (const vehicle of list) {
    const name = groupOf(vehicle) || "未分组";
    const members = own.get(name) ?? [];
    members.push(vehicle.id);
    own.set(name, members);
  }
  return [...own]
    .sort(([a], [b]) => sortMonitorGroups(a, b))
    .map(([name, vehicleIds]) => ({
      organization: { id: monitorGroupId(name), name, parentId: "0" },
      children: [], vehicleIds, vehicleCount: vehicleIds.length,
    }));
}

export const monitorGroupId = (name: string) => "group:" + name;
/** 读取监控中心同款车辆目录（含 customGroup / regionName / 经纬度），用于车辆管理页的分组树。 */
const monitorPageSize = 200;
export async function readMonitorDirectory(signal: AbortSignal): Promise<Vehicle[]> {
  const first = await api<BusinessPage>("/gbos2/monitor/query", "POST", { page: 1, pageSize: monitorPageSize, filters: {} }, signal);
  if (first.total > 5000) throw new Error("车辆目录超过5000辆，请使用资产列表分页和关键词筛选");
  const rows: BusinessPage["rows"] = [...first.rows];
  for (let page = 2; (page - 1) * monitorPageSize < first.total; page++) {
    rows.push(...(await api<BusinessPage>("/gbos2/monitor/query", "POST", { page, pageSize: monitorPageSize, filters: {} }, signal)).rows);
  }
  return rows.map(row => readMonitorVehicle(row));
}

export function useMonitorDirectory(enabled: boolean) {
  const [fleet, setFleet] = useState<Vehicle[]>([]);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    readMonitorDirectory(request.signal).then(list => {
      if (request.signal.aborted) return;
      setFleet(list);
      setError("");
    }, failure => { if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : String(failure)); });
    return () => request.abort();
  }, [enabled, revision]);
  return { fleet, error, refresh: () => setRevision(value => value + 1) };
}

export function useVehicleOrganizationDirectory(enabled: boolean) {
  const [directory, setDirectory] = useState<VehicleDirectory | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let pending: AbortController | undefined;
    function load() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      api<VehicleDirectory>(vehicleOrganizationsPath, "GET", undefined, request.signal).then(data => {
        if (request.signal.aborted) return;
        setDirectory(data);
        setError("");
      }, failure => { if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : String(failure)); });
    }
    const onVisible = () => { if (!document.hidden) load(); };
    const onStorage = (event: StorageEvent) => { if (event.key === directoryChange) load(); };
    const clearSession = () => { pending?.abort(); setDirectory(null); setError(""); };
    load();
    window.addEventListener(directoryChange, load);
    window.addEventListener("storage", onStorage);
    window.addEventListener("gbos2:session", clearSession);
    window.addEventListener("gbos2:expired", clearSession);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 30_000);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener(directoryChange, load);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("gbos2:session", clearSession);
      window.removeEventListener("gbos2:expired", clearSession);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, revision]);
  return { directory, error, refresh: () => setRevision(value => value + 1) };
}

export const VehicleOrganizationContext = createContext<ReturnType<typeof useVehicleOrganizationDirectory>>({
  directory: null, error: "", refresh: () => undefined,
});

export function useVehicleOrganizations() {
  return useContext(VehicleOrganizationContext);
}

const directoryChange = "gbos2:vehicle-organizations";

export function notifyVehicleOrganizationsChanged() {
  window.dispatchEvent(new Event(directoryChange));
  try { localStorage.setItem(directoryChange, crypto.randomUUID()); } catch { /* 当前标签仍可刷新。 */ }
}
