"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  overlay?: HTMLDivElement | null;
}

export function VehicleFolderPicker({ vehicles, selectedIds, onChange, emptyMeansAll = true, searchLabel = "搜索报告车辆", overlay }: Props) {
  const backend = useBackendMode();
  const { directory, error, refresh } = useVehicleOrganizations();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const keyboardOpened = useRef(false);

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const popup = popupRef.current;
    if (!open || !overlay || !trigger || !popup) return;

    const viewport = window.visualViewport;
    const position = () => {
      const anchor = trigger.getBoundingClientRect();
      const gap = 8;
      const left = (viewport?.offsetLeft ?? 0) + gap;
      const top = (viewport?.offsetTop ?? 0) + gap;
      const right = left + (viewport?.width ?? window.innerWidth) - 2 * gap;
      const bottom = top + (viewport?.height ?? window.innerHeight) - 2 * gap;
      const width = Math.min(320, right - left);
      const above = anchor.top - gap - top;
      const below = bottom - anchor.bottom - gap;
      const flipped = below < 270 && above > below;
      const available = flipped ? above : below;
      const overlap = available < 230;
      Object.assign(popup.style, {
        left: `${Math.max(left, Math.min(anchor.left, right - width))}px`,
        width: `${width}px`,
        top: overlap ? `${top}px` : flipped ? "auto" : `${anchor.bottom + gap}px`,
        bottom: !overlap && flipped ? `${window.innerHeight - anchor.top + gap}px` : "auto",
        maxHeight: `${Math.min(390, overlap ? bottom - top : available)}px`,
      });
    };

    position();
    if (keyboardOpened.current) searchRef.current?.focus();
    const observer = new ResizeObserver(position);
    observer.observe(trigger);
    const dialog = trigger.closest(".ai-report-modal");
    if (dialog) observer.observe(dialog);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open, overlay]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !popupRef.current?.contains(target)) setOpen(false);
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      if (overlay) {
        event.preventDefault();
        triggerRef.current?.focus();
      }
      setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEsc, true);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEsc, true);
    };
  }, [open, overlay]);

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

  const popup = open && <div ref={popupRef} className={`ai-folder-popover vehicle-picker-popover${overlay ? " ai-report-vehicle-popover" : ""}`}>
      <VehicleOrgTree nodes={nodes} title="车辆组织" rootLabel="车辆范围" searchPlaceholder={null}
        revealBranches={Boolean(query.trim())} loading={backend && !directory} error={error} onRefresh={backend ? refresh : undefined}
        emptyText="没有匹配的车辆"
        headerExtras={<label className="vehicle-org-search"><Search size={14} />
          <input ref={searchRef} aria-label={searchLabel} value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索组织、车牌或终端号" />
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
    </div>;

  return <div ref={rootRef} className="ai-folder-picker">
    <button ref={triggerRef} type="button" className="ai-folder-trigger" aria-expanded={open} onClick={event => {
      keyboardOpened.current = event.detail === 0;
      setOpen(previous => !previous);
    }}>
      <Folder size={14} /><span>{summary}</span><ChevronDown size={14} />
    </button>
    {popup && (overlay ? createPortal(popup, overlay) : popup)}
  </div>;
}
