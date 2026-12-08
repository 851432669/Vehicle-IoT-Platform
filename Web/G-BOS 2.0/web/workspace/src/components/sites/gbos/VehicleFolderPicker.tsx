"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Folder, Search } from "lucide-react";
import type { Vehicle } from "./data";
import { useBackendMode } from "./business-api";
import { buildVehicleSelectionTree, useVehicleOrganizations } from "./vehicle-organizations";
import { VehicleOrgTree } from "./VehicleOrgTree";

interface Props {
  vehicles: Vehicle[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  emptyMeansAll?: boolean;
  searchLabel?: string;
}

export function VehicleFolderPicker({ vehicles, selectedIds, onChange, emptyMeansAll = true, searchLabel = "搜索报告车辆" }: Props) {
  const backend = useBackendMode();
  const { directory, error, refresh } = useVehicleOrganizations();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEsc = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const byId = new Map(vehicles.map(vehicle => [vehicle.id, vehicle]));
  const selected = new Set(selectedIds);
  const nodes = buildVehicleSelectionTree(directory, vehicles, query, backend);
  const summary = (emptyMeansAll && selectedIds.length === 0) || (vehicles.length > 0 && selectedIds.length === vehicles.length)
    ? `全部授权车队 (${vehicles.length} 辆)`
    : selectedIds.length === 1 ? byId.get(selectedIds[0])?.name || "已选 1 辆" : selectedIds.length ? `已勾选 ${selectedIds.length} 辆车` : "选择车辆";
  function toggle(ids: string[], checked: boolean) {
    const branch = new Set(ids);
    onChange(checked ? [...new Set([...selectedIds, ...ids])] : selectedIds.filter(id => !branch.has(id)));
  }

  return <div ref={rootRef} className="ai-folder-picker">
    <button type="button" className="ai-folder-trigger" aria-expanded={open} onClick={() => setOpen(previous => !previous)}>
      <Folder size={14} /><span>{summary}</span><ChevronDown size={14} />
    </button>
    {open && <div className="ai-folder-popover vehicle-picker-popover">
      <VehicleOrgTree nodes={nodes} title="车辆组织" rootLabel="车辆范围" searchPlaceholder={null}
        revealBranches={Boolean(query.trim())} loading={backend && !directory} error={error} onRefresh={backend ? refresh : undefined}
        emptyText="没有匹配的车辆"
        headerExtras={<label className="vehicle-org-search"><Search size={14} />
          <input aria-label={searchLabel} value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索组织、车牌或终端号" />
        </label>}
        footer={<><span>已勾选 {selectedIds.length} / {vehicles.length}</span><button type="button" onClick={() => onChange([])}>清空</button></>}
        vehicleSelection={{ selected, onToggle: toggle, renderVehicle: id => {
          const vehicle = byId.get(id);
          if (!vehicle) return null;
          return <label key={id} className="ai-folder-vehicle">
            <input type="checkbox" checked={selected.has(id)} onChange={event => toggle([id], event.target.checked)} />
            <span>{vehicle.name}</span><small>{vehicle.status}</small>
          </label>;
        } }} />
    </div>}
  </div>;
}
