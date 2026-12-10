"use client";

import { useState, type FormEvent } from "react";
import { api } from "./business-api";
import styles from "./FirmwareLibraryPage.module.css";

export type FirmwareOrganization = { id: string; parentId: string | null; name: string };

export function organizationOptions(rows: FirmwareOrganization[], parentId: string | null = null, prefix = ""):
  { id: string; label: string }[] {
  return rows.filter(row => row.parentId === parentId).flatMap(row => {
    const label = prefix ? prefix + " / " + row.name : row.name;
    return [{ id: row.id, label }, ...organizationOptions(rows, row.id, label)];
  });
}

type Props = {
  rows: FirmwareOrganization[];
  selected: string;
  onSelect: (id: string) => void;
  onChanged: () => void;
  notify: (message: string) => void;
};

export function FirmwareOrganizationTree({ rows, selected, onSelect, onChanged, notify }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [editor, setEditor] = useState<{ mode: "root" | "child" | "rename"; id: string; name: string }>();
  const [saving, setSaving] = useState(false);
  const active = rows.find(row => row.id === selected);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || saving) return;
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    if (!name) return;
    const endpoint = "/gbos2/firmwares/organizations";
    setSaving(true);
    try {
      if (editor.mode === "rename") {
        await api(endpoint + "/" + encodeURIComponent(editor.id), "PUT", { name });
      } else {
        const organization = await api<FirmwareOrganization>(endpoint, "POST", {
          name, parentId: editor.mode === "child" ? editor.id : null,
        });
        if (editor.mode === "child") setExpanded(value => new Set([...value, editor.id]));
        onSelect(organization.id);
      }
      setEditor(undefined);
      onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : "固件组织保存失败");
    } finally {
      setSaving(false);
    }
  }

  function branches(parent: string | null) {
    return rows.filter(row => row.parentId === parent).map(row => {
      const hasChildren = rows.some(child => child.parentId === row.id);
      const open = expanded.has(row.id);
      return <li key={row.id}>
        <div className={styles.treeRow}>
          {hasChildren && <button type="button" aria-label={open ? "折叠子组织" : "展开子组织"} aria-expanded={open}
            onClick={() => setExpanded(value => {
              const next = new Set(value);
              if (next.has(row.id)) next.delete(row.id); else next.add(row.id);
              return next;
            })}>{open ? "▾" : "▸"}</button>}
          <button type="button" aria-current={selected === row.id ? "true" : undefined}
            onClick={() => onSelect(row.id)}>{row.name}</button>
        </div>
        {hasChildren && open && <ul>{branches(row.id)}</ul>}
      </li>;
    });
  }

  return <aside className={styles.organizations} aria-label="固件组织">
    <h3>固件组织</h3>
    <div className={styles.organizationActions}>
      <button type="button" onClick={() => setEditor({ mode: "root", id: "", name: "" })}>新增组织</button>
      {active && <>
        <button type="button" onClick={() => setEditor({ mode: "child", id: active.id, name: "" })}>新增子组织</button>
        <button type="button" onClick={() => setEditor({ mode: "rename", id: active.id, name: active.name })}>修改组织名称</button>
      </>}
    </div>
    {editor && <form className={styles.organizationEditor} onSubmit={save} key={editor.mode + editor.id}>
      <label>组织名称<input name="name" defaultValue={editor.name} maxLength={60} required /></label>
      <button disabled={saving}>保存</button>
      <button type="button" disabled={saving} onClick={() => setEditor(undefined)}>取消</button>
    </form>}
    <div className={styles.treeRow}>
      <button type="button" aria-current={selected === "" ? "true" : undefined} onClick={() => onSelect("")}>全部固件</button>
    </div>
    <ul className={styles.tree}>{branches(null)}</ul>
  </aside>;
}
