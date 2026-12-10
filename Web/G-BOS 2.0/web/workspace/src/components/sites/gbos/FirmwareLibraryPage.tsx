"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api } from "./business-api";
import styles from "./FirmwareLibraryPage.module.css";

const endpoint = "/gbos2/firmwares";
const pageSize = 50;

type Firmware = {
  id: string; name: string; deviceModel: string; version: string; fileName: string;
  size: number; sha256: string; published: boolean;
};

function encodeFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("无法读取固件文件"));
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]);
    reader.readAsDataURL(file);
  });
}

export function FirmwareLibraryPage({ notify }: { notify: (message: string) => void }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<{ page: number; revision: number; rows: Firmware[]; error?: string }>();
  const [busy, setBusy] = useState(false);
  const current = list?.page === page && list.revision === revision ? list : undefined;
  const rows = current?.rows ?? [];

  useEffect(() => {
    const controller = new AbortController();
    api<Firmware[]>(endpoint + "?management=true&page=" + page, "GET", undefined, controller.signal)
      .then(rows => setList({ page, revision, rows }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setList({ page, revision, rows: [], error: String(error) });
      });
    return () => controller.abort();
  }, [page, revision]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    const file = input.get("firmware");
    if (!(file instanceof File) || !/\.hex$/i.test(file.name) || file.size < 1 || file.size > 512 * 1024) {
      notify("请选择 512 KiB 以内的 .hex 固件");
      return;
    }
    setBusy(true);
    try {
      await api(endpoint, "POST", {
        name: String(input.get("name")).trim(),
        deviceModel: String(input.get("deviceModel")).trim(),
        version: String(input.get("version")).trim(),
        fileName: file.name,
        content: await encodeFile(file),
      });
      form.reset();
      setPage(1);
      setRevision(value => value + 1);
      notify("固件已发布");
    } catch (error) {
      notify(error instanceof Error ? error.message : "固件上传失败");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: Firmware) {
    setBusy(true);
    try {
      await api(endpoint + "/" + encodeURIComponent(row.id) + "/publication", "PUT", { published: !row.published });
      setRevision(value => value + 1);
      notify(row.published ? "固件已下架" : "固件已重新发布");
    } catch (error) {
      notify(error instanceof Error ? error.message : "固件状态更新失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.page}>
      <h2>固件管理</h2>
      <form className={styles.form} onSubmit={upload}>
        <label>固件名称<input name="name" required maxLength={80} /></label>
        <label>控制器型号<input name="deviceModel" required maxLength={60} /></label>
        <label>固件版本<input name="version" required maxLength={40} /></label>
        <label>固件文件<input name="firmware" type="file" accept=".hex" required /></label>
        <button type="submit" disabled={busy}>上传并发布</button>
      </form>
      {!current ? <p role="status">加载固件列表…</p> : current.error ? (
        <p role="alert">{current.error} <button onClick={() => setRevision(value => value + 1)}>重试</button></p>
      ) : rows.length === 0 ? <p>暂无固件</p> : (
        <div className={styles.table}>
          <table>
            <thead><tr><th>固件名称</th><th>控制器型号</th><th>固件版本</th><th>固件文件</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>{rows.slice(0, pageSize).map(row => (
              <tr key={row.id}>
                <td>{row.name}</td><td>{row.deviceModel}</td><td>{row.version}</td>
                <td title={row.sha256}>{row.fileName}</td><td>{row.published ? "已发布" : "已下架"}</td>
                <td><button disabled={busy} onClick={() => void toggle(row)}>{row.published ? "下架" : "重新发布"}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {(page > 1 || rows.length > pageSize) && <nav aria-label="固件列表分页" className={styles.pagination}>
        <button disabled={page === 1 || busy} onClick={() => setPage(value => value - 1)}>上一页</button>
        <span>第 {page} 页</span>
        <button disabled={rows.length <= pageSize || page === 100 || busy} onClick={() => setPage(value => value + 1)}>下一页</button>
      </nav>}
    </section>
  );
}
