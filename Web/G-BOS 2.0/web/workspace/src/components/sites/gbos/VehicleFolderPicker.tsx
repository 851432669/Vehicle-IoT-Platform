"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Folder, Search } from "lucide-react";
import type { Vehicle } from "./data";
import { resolveVehicleFolder, sortFolderNames } from "./subsystem-analyzer";

interface Props {
  vehicles: Vehicle[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

/** 按地球星环地区文件夹划分的车辆多选树（支持文件夹全选、单车打勾与顺畅滚动）。 */
export function VehicleFolderPicker({ vehicles, selectedIds, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const folders = useMemo(() => {
    const kw = query.trim().toLowerCase();
    const map = new Map<string, Vehicle[]>();
    for (const v of vehicles) {
      const folder = resolveVehicleFolder(v);
      if (kw && !`${v.name} ${v.terminal} ${folder} ${v.group}`.toLowerCase().includes(kw)) {
        continue;
      }
      const list = map.get(folder) || [];
      list.push(v);
      map.set(folder, list);
    }
    return [...map.entries()].sort((a, b) => sortFolderNames(a[0], b[0]));
  }, [vehicles, query]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const summaryText =
    selectedIds.length === 0 || selectedIds.length === vehicles.length
      ? `全部授权车队 (${vehicles.length} 辆)`
      : selectedIds.length === 1
        ? vehicles.find(v => v.id === selectedIds[0])?.name || "已选 1 辆"
        : `已勾选 ${selectedIds.length} 辆车`;

  function toggleOne(id: string) {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter(x => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  function toggleFolder(members: Vehicle[]) {
    const memberIds = members.map(m => m.id);
    const allChecked = memberIds.every(id => selectedSet.has(id));
    if (allChecked) {
      const remove = new Set(memberIds);
      onChange(selectedIds.filter(id => !remove.has(id)));
    } else {
      onChange([...new Set([...selectedIds, ...memberIds])]);
    }
  }

  function toggleFold(name: string) {
    setExpanded(prev => (prev.includes(name) ? prev.filter(x => x !== name) : [...prev, name]));
  }

  const hasQuery = query.trim().length > 0;

  return (
    <div ref={rootRef} className="ai-folder-picker">
      <button
        type="button"
        className="ai-folder-trigger"
        aria-expanded={open}
        onClick={() => setOpen(prev => !prev)}
      >
        <Folder size={14} />
        <span>{summaryText}</span>
        <ChevronDown size={14} />
      </button>

      {open && (
        <div className="ai-folder-popover">
          <div className="ai-folder-search">
            <Search size={13} />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="搜索车牌号、地球星环地区或终端…"
            />
          </div>
          <div className="ai-folder-toolbar">
            <span>共 {folders.length} 个地区文件夹</span>
            <div>
              <button type="button" onClick={() => setExpanded(folders.map(([name]) => name))}>全部展开</button>
              <button type="button" onClick={() => onChange(vehicles.map(v => v.id))}>全选</button>
              <button type="button" onClick={() => onChange([])}>清空</button>
            </div>
          </div>
          <div className="ai-folder-list">
            {folders.map(([folderName, members]) => {
              const isOpen = hasQuery || expanded.includes(folderName);
              const checkedCount = members.filter(m => selectedSet.has(m.id)).length;
              const allChecked = checkedCount > 0 && checkedCount === members.length;
              return (
                <div key={folderName} className="ai-folder-group">
                  <div className="ai-folder-head">
                    <input
                      type="checkbox"
                      aria-label={`全选文件夹 ${folderName}`}
                      checked={allChecked}
                      onChange={() => toggleFolder(members)}
                    />
                    <button type="button" onClick={() => toggleFold(folderName)}>
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <Folder size={13} />
                      <span>{folderName}</span>
                      <small>{checkedCount}/{members.length}</small>
                    </button>
                  </div>
                  {isOpen && (
                    <div className="ai-folder-items">
                      {members.map(v => (
                        <label key={v.id} className="ai-folder-vehicle">
                          <input
                            type="checkbox"
                            checked={selectedSet.has(v.id)}
                            onChange={() => toggleOne(v.id)}
                          />
                          <span>{v.name}</span>
                          <small>{v.status}</small>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {folders.length === 0 && <p className="ai-folder-empty">没有匹配的车辆</p>}
          </div>
        </div>
      )}
    </div>
  );
}
