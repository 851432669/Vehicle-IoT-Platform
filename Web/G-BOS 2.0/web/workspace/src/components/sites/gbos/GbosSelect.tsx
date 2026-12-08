"use client";

import { t as tr, useLocale } from "@/lib/i18n/react";
import { useEffect, useRef, useState, useId, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, Folder, Search, X, Check } from "lucide-react";
import type { OrganizationSegment } from "./vehicle-organizations";
import "./grouped-select.css";

export type SelectChoice = string | { value: string; label: string; group?: string; groupPath?: OrganizationSegment[]; keywords?: string };
type Choice = Exclude<SelectChoice, string>;
type Entry = { key: string; group: OrganizationSegment; depth: number; open: boolean; count: number; path: string }
  | { key: string; choice: Choice; depth: number };
type Branch = { segment: OrganizationSegment; branches: Map<string, Branch>; choices: Choice[]; count: number; path: string };
type Props = {
  label: string; value: string; onChange: (value: string) => void; options: SelectChoice[];
  placeholder?: string; required?: boolean; disabled?: boolean; searchable?: boolean;
};

function choicePath(choice: Choice): OrganizationSegment[] {
  const label = choice.group ?? "未分配组织";
  return choice.groupPath?.length ? choice.groupPath : [{ id: "flat:" + label, label }];
}

export function GbosSelect({ label, value, onChange, options, placeholder, required = false, disabled = false, searchable = true }: Props) {
  useLocale();
  const choices: Choice[] = options.map(option => typeof option === "string" ? { value: option, label: option } : option);
  const grouped = choices.some(choice => choice.group || choice.groupPath?.length);
  const selected = choices.find(choice => choice.value === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [box, setBox] = useState({ left: 0, top: 0, width: 220, maxHeight: 280 });
  const root = useRef<HTMLDivElement>(null), popup = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const id = useId();
  const needle = query.trim().toLocaleLowerCase();
  const matching = choices.filter(choice =>
    [choice.label, tr(choice.label), choicePath(choice).map(segment => segment.label).join(" / "), choice.keywords]
      .join(" ").toLocaleLowerCase().includes(needle));
  const branches = new Map<string, Branch>();
  if (grouped) for (const choice of matching) {
    let layer = branches;
    let parent: Branch | undefined;
    for (const segment of choicePath(choice)) {
      const branch: Branch = layer.get(segment.id) ?? {
        segment, branches: new Map(), choices: [], count: 0, path: parent ? parent.path + " / " + segment.label : segment.label,
      };
      branch.count++;
      layer.set(segment.id, branch);
      layer = branch.branches;
      parent = branch;
    }
    parent?.choices.push(choice);
  }
  const choiceEntry = (choice: Choice, depth: number): Entry => ({ key: `choice-${choice.value}`, choice, depth });
  function branchEntries(layer: Map<string, Branch>, depth: number): Entry[] {
    return [...layer.values()].flatMap(branch => {
      const open = Boolean(needle) || expanded.includes(branch.segment.id);
      return [
        { key: `group-${branch.segment.id}`, group: branch.segment, depth, open, count: branch.count, path: branch.path },
        ...(open ? [...branchEntries(branch.branches, depth + 1), ...branch.choices.map(choice => choiceEntry(choice, depth + 1))] : []),
      ];
    });
  }
  const entries = grouped ? branchEntries(branches, 0) : matching.map(choice => choiceEntry(choice, 0));
  const activeIndex = active < 0 ? Math.max(0, entries.findIndex(entry => "choice" in entry)) : Math.min(active, entries.length - 1);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setOpen(false);
    };
    const reposition = () => setOpen(false);
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);

  function toggle() {
    if (disabled) return;
    if (open) { setOpen(false); return; }
    const rect = root.current?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(Math.max(rect.width, grouped ? 260 : 0), innerWidth - 16);
      const below = innerHeight - rect.bottom;
      const above = below < 180 && rect.top > below;
      const maxHeight = Math.min(300, Math.max(72, (above ? rect.top : below) - 12));
      setBox({ left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)),
        top: above ? Math.max(8, rect.top - Math.min(maxHeight, choices.length * 34 + 12) - 8) : rect.bottom + 8,
        width, maxHeight });
    }
    setQuery("");
    setActive(grouped ? 0 : Math.max(0, choices.findIndex(choice => choice.value === value)));
    const path = selected ? choicePath(selected) : [];
    const roots = choices.flatMap(choice => choice.groupPath && choice.groupPath.length > 1 ? [choice.groupPath[0].id] : []);
    setExpanded(path.length ? path.map(segment => segment.id) : [...new Set(roots)]);
    setOpen(true);
  }

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    input.current?.focus();
  }

  function toggleGroup(group: string) {
    if (needle) return;
    setExpanded(previous => previous.includes(group) ? previous.filter(name => name !== group) : [...previous, group]);
  }

  function keydown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setOpen(false); event.stopPropagation(); }
    if (event.key === "Tab") setOpen(false);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) toggle();
      else {
        const next = Math.max(0, Math.min(entries.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1)));
        setActive(next);
        document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
      }
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!open) { toggle(); return; }
      const entry = entries[activeIndex];
      if (entry && "choice" in entry) choose(entry.choice.value);
      else if (entry) toggleGroup(entry.group.id);
    }
  }

  function entryView(entry: Entry, index: number) {
    if ("group" in entry) {
      return <button key={entry.key} id={`${id}-${index}`} type="button" role="treeitem" aria-level={entry.depth + 1} aria-expanded={entry.open}
        className={`gbos-select-folder${activeIndex === index ? " highlighted" : ""}`} tabIndex={-1}
        title={entry.path} style={{ paddingLeft: 12 + entry.depth * 17 }}
        onMouseEnter={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => {
          setActive(index);
          toggleGroup(entry.group.id);
          input.current?.focus();
        }}>
        {entry.open ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}<Folder size={15}/>
        <span>{tr(entry.group.label)}</span><small>{entry.count}</small>
      </button>;
    }
    const { choice } = entry;
    return <button key={entry.key} type="button" role={grouped ? "treeitem" : "option"} id={`${id}-${index}`}
      aria-selected={value === choice.value} aria-level={grouped ? entry.depth + 1 : undefined} tabIndex={-1}
      style={grouped ? { paddingLeft: 27 + 17 * entry.depth } : undefined}
      className={`gbos-select-option ${activeIndex === index ? "highlighted " : ""}${value === choice.value ? "selected" : ""}`}
      onMouseEnter={() => setActive(index)} onClick={() => choose(choice.value)}>
      <span>{tr(choice.label)}</span>{value === choice.value && <Check size={13}/>}
    </button>;
  }

  return <div ref={root} className={`gbos-select${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}`}>
    <input ref={input} role="combobox" aria-label={tr(label)} aria-expanded={open} aria-controls={open ? id : undefined}
      aria-haspopup={grouped ? "tree" : "listbox"} aria-autocomplete="list"
      aria-activedescendant={open && entries[activeIndex] ? `${id}-${activeIndex}` : undefined}
      value={open && searchable ? query : tr(selected?.label ?? value)}
      placeholder={tr(placeholder || (open && grouped ? "搜索组织、车牌或终端号" : "请选择" + label))}
      required={required} disabled={disabled} readOnly={!open || !searchable}
      onClick={() => { if (!open) toggle(); }} onChange={event => {
        setQuery(event.target.value);
        setActive(event.target.value.trim() ? -1 : 0);
      }}
      onKeyDown={keydown}/>
    {value && !disabled && <button className="select-clear" type="button" aria-label={tr("清空" + label)} onClick={() => choose("")}><X size={12}/></button>}
    <button className="select-chevron" type="button" aria-label={tr("展开" + label)} disabled={disabled} onClick={() => { toggle(); input.current?.focus(); }}><ChevronDown size={13}/></button>
    {open && createPortal(<div ref={popup} className={`gbos-select-popup${grouped ? " gbos-select-grouped" : ""}`} style={box}>
      <div role={grouped ? "tree" : "listbox"} id={id} aria-label={tr(label)}>{entries.map(entryView)}</div>
      {!entries.length && <div className="select-no-results"><Search size={14}/>{tr("无匹配数据")}</div>}
    </div>, document.body)}
  </div>;
}
