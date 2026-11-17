"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useState } from "react";
import { DataPage, type DataPageProps } from "./DataPage";
import { GbosDialog, DialogField } from "./GbosDialog";
import type { DemoRow } from "./data";
import type { RecordField } from "./RecordPage";
import { api, featureEndpoint, useBackendMode } from "./business-api";

/** 多车设置保留每条记录的读取版本，编辑草稿跨分页保存。 */
export function SettingsTable({ storageKey, fields, ...props }: DataPageProps & { storageKey: string; fields: RecordField[] }) {
  useLocale();
  const backend = useBackendMode();
  const endpoint = featureEndpoint(props.title);
  const [rows, setRows] = useState<DemoRow[]>(props.rows);
  const [changes, setChanges] = useState<Record<string, DemoRow>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<DemoRow | null>(null);
  const [saving, setSaving] = useState(false);

  /** 接受服务器新页时保留尚未提交的行，不静默丢失用户草稿。 */
  function loaded(next: DemoRow[]) { setRows(next.map(row => changes[String(row._id)] || row)); }
  /** 留空表示不修改，只有实际编辑的行会进入批量请求。 */
  function stage() {
    if (!draft) return;
    const patch = Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== ""));
    const next = rows.map(row => selected.includes(String(row._id)) ? { ...row, ...patch } : row);
    setRows(next);
    setChanges(old => ({ ...old, ...Object.fromEntries(next.filter(row => selected.includes(String(row._id))).map(row => [String(row._id), row])) }));
    setDraft(null);
  }
  /** 全部变更由后端一个事务保存，失败保留草稿并提示真实原因。 */
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      if (backend) {
        if (!endpoint) throw new Error("当前设置缺少接口映射");
        await api(endpoint + "/batch", "PUT", Object.values(changes).map(row => ({ expectedVersion: Number(row._version ?? 0), values: row })));
        window.dispatchEvent(new Event("gbos2:datachange"));
      } else localStorage.setItem("gbos:settings:" + storageKey, JSON.stringify(rows));
      setChanges({}); props.notify(backend ? "设置已保存" : "设置已保存到本地");
    } catch (error) { props.notify(error instanceof Error ? error.message : "保存失败"); }
    finally { setSaving(false); }
  }
  return <><DataPage {...props} rows={rows} onRowsLoaded={backend ? loaded : undefined} selected={selected} onSelectionChange={setSelected} actions={[
    { label: "批量编辑", disabled: !selected.length || saving, onClick: () => setDraft(Object.fromEntries(fields.map(field => [field.label, ""]))) },
    { label: "保存", primary: true, disabled: !Object.keys(changes).length || saving, onClick: () => { void save(); } },
  ]} renderCell={(row, column) => fields.some(field => field.label === column.label) ? <button className="editable-setting" onClick={() => { setSelected([String(row._id)]); setDraft(Object.fromEntries(fields.map(field => [field.label, row[field.label] ?? ""]))); }}>{tr(row[column.key] || "未设置")}</button> : undefined} />
    {draft && <GbosDialog title={props.title + "设置"} onClose={() => setDraft(null)} onSave={stage}>
      <p>{tr("修改选中的 ")}{tr(selected.length)}{tr(" 辆车，留空字段保持原值。")}</p>
      {fields.map(field => <DialogField key={field.label} label={field.label}>{field.options ? <select value={draft[field.label]} onChange={event => setDraft({ ...draft, [field.label]: event.target.value })}><option value="">{tr("不修改")}</option>{field.options.map(option => <option value={option} key={option}>{tr(option)}</option>)}</select> : <input type={field.type || "text"} min={field.type === "number" ? 0 : undefined} value={draft[field.label]} onChange={event => setDraft({ ...draft, [field.label]: event.target.value })} />}</DialogField>)}
    </GbosDialog>}
  </>;
}
