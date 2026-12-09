"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Building2, ChevronDown, ChevronRight, Folder, FolderOpen, RefreshCw, Search, X } from "lucide-react";
import { collectOrganizationVehicles, organizationPaths, type OrganizationNode } from "./vehicle-organizations";
import "./vehicle-org-tree.css";

type VehicleSelection = {
  selected: ReadonlySet<string>;
  onToggle?: (ids: string[], checked: boolean) => void;
  renderVehicle: (id: string) => ReactNode;
  focusVehicleId?: string | null;
};

type Props = {
  nodes: OrganizationNode[];
  selectedId?: string;
  onSelect?: (node: OrganizationNode) => void;
  onSelectRoot?: () => void;
  loading?: boolean;
  error?: string;
  onRefresh?: () => void;
  onManage?: () => void;
  totalVehicles?: number;
  title?: string;
  rootLabel?: string;
  searchPlaceholder?: string | null;
  revealBranches?: boolean;
  emptyText?: string;
  footer?: ReactNode;
  headerExtras?: ReactNode;
  vehicleSelection?: VehicleSelection;
  vehicleSearch?: {
    matches: (id: string, needle: string) => boolean;
    renderVehicle: (id: string, organizationId: string) => ReactNode;
  };
  onClearSelection?: () => void;
};

function BranchCheck({ ids, label, selection }: { ids: string[]; label: string; selection: VehicleSelection }) {
  const count = ids.filter(id => selection.selected.has(id)).length;
  return <input type="checkbox" className="vehicle-org-check" aria-label={label} disabled={!ids.length}
    checked={ids.length > 0 && count === ids.length}
    ref={input => { if (input) input.indeterminate = count > 0 && count < ids.length; }}
    onChange={event => selection.onToggle?.(ids, event.target.checked)} />;
}

export function VehicleOrgTree({
  nodes, selectedId, onSelect, onSelectRoot, loading, error, onRefresh, onManage, totalVehicles,
  title = "车辆组织", rootLabel, searchPlaceholder = "搜索组织名称", emptyText = "暂无车辆组织",
  footer, headerExtras, vehicleSelection, vehicleSearch, onClearSelection, revealBranches,
}: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [showEmpty, setShowEmpty] = useState(true);
  const [showRoot, setShowRoot] = useState(true);
  const needle = query.trim().toLocaleLowerCase();
  const visible = useMemo(() => {
    function retain(list: OrganizationNode[], parentMatches = false): OrganizationNode[] {
      return list.flatMap(node => {
        if (!showEmpty && !node.vehicleCount) return [];
        const matches = parentMatches || node.organization.name.toLocaleLowerCase().includes(needle);
        const children = retain(node.children, matches);
        const vehicleIds = needle && vehicleSearch
          ? node.vehicleIds.filter(id => vehicleSearch.matches(id, needle)) : node.vehicleIds;
        return matches || children.length || (needle && vehicleSearch && vehicleIds.length)
          ? [{ ...node, children, vehicleIds }] : [];
      });
    }
    return retain(nodes);
  }, [nodes, needle, showEmpty, vehicleSearch]);
  const paths = useMemo(() => organizationPaths(nodes), [nodes]);
  const rootIds = useMemo(() => visible.flatMap(collectOrganizationVehicles), [visible]);
  const unfoldable = paths.filter(({ node }) => node.children.length > 0 || Boolean(vehicleSelection && node.vehicleIds.length));
  const allClosed = unfoldable.length > 0 && unfoldable.every(({ node }) => expanded[node.organization.id] === false);
  const rootOpen = showRoot || Boolean(needle) || Boolean(revealBranches);
  function toggleAll() {
    setShowRoot(true);
    setExpanded(Object.fromEntries(unfoldable.map(({ node }) => [node.organization.id, allClosed])));
  }
  function branch(node: OrganizationNode, depth: number, parent = "") {
    const { id, name } = node.organization;
    const path = parent ? parent + " / " + name : name;
    const ids = vehicleSelection ? collectOrganizationVehicles(node) : [];
    const renderVehicle = vehicleSelection?.renderVehicle ?? (needle && vehicleSearch ? vehicleSearch.renderVehicle : undefined);
    const hasContent = node.children.length > 0 || Boolean(renderVehicle && node.vehicleIds.length);
    const containsFocus = vehicleSelection?.focusVehicleId ? ids.includes(vehicleSelection.focusVehicleId) : false;
    const open = Boolean(needle) || Boolean(revealBranches) || (expanded[id] ?? (node.children.length > 0 || containsFocus));
    const selected = selectedId === id;
    const Icon = open && hasContent ? FolderOpen : Folder;
    const toggle = () => setExpanded(previous => ({ ...previous, [id]: !open }));
    return <div className="vehicle-org-branch" key={id} role="treeitem" aria-label={name}
      aria-expanded={hasContent ? open : undefined} aria-selected={onSelect ? selected : undefined}>
      <div className={`vehicle-org-row${selected ? " is-selected" : ""}${node.vehicleCount === 0 ? " is-muted" : ""}${depth === 0 ? " is-level-root" : ""}`}>
        {hasContent ? <button type="button" className="vehicle-org-toggle" aria-label={(open ? "折叠 " : "展开 ") + path} onClick={toggle}>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button> : <span className="vehicle-org-spacer" />}
        {vehicleSelection?.onToggle && <BranchCheck ids={ids} label={"选择 " + path + " 的车辆"} selection={vehicleSelection} />}
        <Icon className="vehicle-org-icon" size={16} />
        {onSelect || hasContent
          ? <button type="button" className="vehicle-org-label" title={path} onClick={() => onSelect ? onSelect(node) : toggle()}><span>{name}</span></button>
          : <span className="vehicle-org-label" title={path}><span>{name}</span></span>}
        <span className="vehicle-org-count" title="包含下属组织的车辆数">{node.vehicleCount}</span>
      </div>
      {hasContent && open && <div className="vehicle-org-children" role="group">
        {node.children.map(child => branch(child, depth + 1, path))}
        {renderVehicle && node.vehicleIds.length > 0 &&
          <div className="vehicle-org-vehicle-list">{node.vehicleIds.map(vehicleId => renderVehicle(vehicleId, id))}</div>}
      </div>}
    </div>;
  }

  return <aside className={`vehicle-org${vehicleSelection ? " vehicle-org-monitor" : ""}`} aria-label={title}>
    <div className="vehicle-org-head">
      <span className="vehicle-org-symbol"><Building2 size={17} /></span>
      <strong>{title}</strong>
      {onManage && <button className="vehicle-org-manage-link" type="button" onClick={onManage}>管理组织</button>}
    </div>
    {headerExtras}
    {searchPlaceholder && <label className="vehicle-org-search">
      <Search size={15} />
      <input aria-label={searchPlaceholder} placeholder={searchPlaceholder} value={query} onChange={event => setQuery(event.target.value)} />
      {query && <button type="button" aria-label="清空组织搜索" onClick={() => setQuery("")}><X size={14} /></button>}
    </label>}
    <div className="vehicle-org-tools">
      <button type="button" onClick={toggleAll} disabled={!unfoldable.length}>{allClosed ? "全部展开" : "全部折叠"}</button>
      <button type="button" aria-pressed={!showEmpty} onClick={() => setShowEmpty(!showEmpty)}>{showEmpty ? "隐藏空组织" : "显示空组织"}</button>
      {onClearSelection && <button type="button" onClick={onClearSelection}>清除筛选</button>}
      {onRefresh && <button type="button" className="vehicle-org-refresh" aria-label="刷新组织" title="刷新组织" onClick={onRefresh}><RefreshCw size={14} /></button>}
    </div>
    <div className="vehicle-org-body" role="tree" aria-label={title}>
      {error && <div className="vehicle-org-empty" role="alert">{error}{onRefresh && <button type="button" onClick={onRefresh}>重试</button>}</div>}
      {loading && !error && <div className="vehicle-org-empty" role="status">正在读取车辆组织…</div>}
      {!loading && (visible.length > 0 || !error) && <>
        {rootLabel && <div className="vehicle-org-branch is-root" role="treeitem" aria-label={rootLabel}
          aria-expanded={visible.length ? rootOpen : undefined} aria-selected={onSelectRoot ? !selectedId : undefined}>
          <div className={`vehicle-org-row is-level-root${onSelectRoot && !selectedId ? " is-selected" : ""}`}>
            {visible.length > 0 ? <button type="button" className="vehicle-org-toggle" aria-label={(rootOpen ? "折叠 " : "展开 ") + rootLabel} onClick={() => setShowRoot(!rootOpen)}>
              {rootOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button> : <span className="vehicle-org-spacer" />}
            {vehicleSelection?.onToggle && <BranchCheck ids={rootIds} label="选择当前列表的全部车辆" selection={vehicleSelection} />}
            <Building2 className="vehicle-org-icon" size={16} />
            <button className="vehicle-org-label" type="button" onClick={() => { if (onSelectRoot) { setShowRoot(true); onSelectRoot(); } else setShowRoot(!rootOpen); }}><span>{rootLabel}</span></button>
            <span className="vehicle-org-count">{vehicleSelection ? rootIds.length : (totalVehicles ?? nodes.reduce((sum, node) => sum + node.vehicleCount, 0))}</span>
          </div>
          {rootOpen && visible.length > 0 && <div className="vehicle-org-children" role="group">{visible.map(node => branch(node, 0))}</div>}
        </div>}
        {!rootLabel && visible.map(node => branch(node, 0))}
        {visible.length === 0 && <div className="vehicle-org-empty">{needle ? (vehicleSearch ? "没有匹配的组织或车辆" : "没有匹配的组织") : emptyText}</div>}
      </>}
    </div>
    <div className="vehicle-org-foot">
      {footer ?? <><span>{paths.length} 个组织</span>{typeof totalVehicles === "number" && <span>{totalVehicles} 辆车</span>}</>}
    </div>
  </aside>;
}
