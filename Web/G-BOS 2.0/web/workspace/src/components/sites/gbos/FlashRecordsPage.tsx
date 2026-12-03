"use client";

import { useEffect, useState } from "react";
import { useAccess } from "./AccessContext";
import { DataPage, type Column } from "./DataPage";
import { api, useBackendMode } from "./business-api";

const columns: Column[] = [
  "序号", "操作账号", "开始时间", "设备 UID", "固件文件", "固件版本", "结果", "耗时（秒）", "失败原因",
].map(label => ({ key: label, label }));

export function FlashRecordsPage({ notify }: { notify: (message: string) => void }) {
  const access = useAccess();
  const backend = useBackendMode();
  const [accounts, setAccounts] = useState<{ access: typeof access; names: string[] }>();

  useEffect(() => {
    if (!backend) return;
    const controller = new AbortController();
    api<string[]>("/gbos2/flash-records/accounts", "GET", undefined, controller.signal)
      .then(names => {
        if (!controller.signal.aborted) setAccounts({ access, names });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) notify(error instanceof Error ? error.message : "查询失败");
      });
    return () => controller.abort();
  }, [access, backend, notify]);

  return <DataPage key={access} title="烧录记录" notify={notify} columns={columns} rows={[]}
    pageSize={10} exportName="烧录记录.csv" protectCsvFormulas emptyText="暂无烧录记录"
    note={access === "admin" ? "所属组织的烧录记录 · 北京时间" : "我的烧录记录 · 北京时间"}
    filters={[
      { kind: "select", label: "账号", options: accounts?.access === access ? accounts.names : [] },
      { kind: "range", label: "时间" },
    ]}
    renderCell={(row, column) => column.key === "固件文件"
      ? <span title={String(row._firmwareSha256 || "")}>{row[column.key]}</span>
      : undefined}
  />;
}
