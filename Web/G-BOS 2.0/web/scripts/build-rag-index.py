#!/usr/bin/env python3
"""从协议 Excel/PDF 与工作台菜单树构建结构化 RAG 知识索引。"""

from __future__ import annotations

import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import pypdf

ROOT = Path(r"E:\Projects\IDEA_Projects\P1")
PROTOCOL_DIR = ROOT / "协议"
DATA_TS = ROOT / "Vehicle-IoT-Platform/Web/G-BOS 2.0/web/workspace/src/components/sites/gbos/data.ts"
OUT_JSON = ROOT / "Vehicle-IoT-Platform/Web/G-BOS 2.0/web/workspace/src/server/ai/knowledge-index.json"

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def col_to_index(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha())
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def read_xlsx_sheet(path: Path, sheet_index: int = 1) -> list[list[str]]:
    with zipfile.ZipFile(path) as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.iter(f"{NS}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{NS}t")))

        sheet_path = f"xl/worksheets/sheet{sheet_index}.xml"
        if sheet_path not in zf.namelist():
            return []
        sr = ET.fromstring(zf.read(sheet_path))
        rows: list[list[str]] = []
        for row in sr.iter(f"{NS}row"):
            cells: dict[int, str] = {}
            max_col = -1
            for c in row.iter(f"{NS}c"):
                ref = c.attrib.get("r", "")
                col_idx = col_to_index(ref) if ref else (max_col + 1)
                max_col = max(max_col, col_idx)
                t = c.attrib.get("t", "")
                if t == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter(f"{NS}t"))
                else:
                    v = c.find(f"{NS}v")
                    if v is None or v.text is None:
                        continue
                    val = shared[int(v.text)] if t == "s" else v.text
                cells[col_idx] = val.strip()
            if cells:
                width = max(cells.keys()) + 1
                rows.append([cells.get(i, "") for i in range(width)])
        return rows


def extract_collection_rules() -> list[dict]:
    path = PROTOCOL_DIR / "采集规则_WSD5351R1EV-256390001_V1.0.xlsx"
    rows = read_xlsx_sheet(path, 1)
    if len(rows) < 3:
        return []
    headers = [h.replace("*", "").strip() for h in rows[1]]
    items = []
    for idx, row in enumerate(rows[2:], start=3):
        can_id = row[0] if len(row) > 0 else ""
        if not can_id:
            continue
        pairs = [f"{headers[i]}: {row[i]}" for i in range(min(len(headers), len(row))) if row[i]]
        items.append(
            {
                "id": f"collect-{idx}",
                "category": "protocol",
                "scope": "public_protocol",
                "source": f"{path.name} (第{idx}行)",
                "title": f"CAN采集规则 {can_id} {row[1] if len(row) > 1 else ''}".strip(),
                "keywords": [can_id, row[1] if len(row) > 1 else "", row[3] if len(row) > 3 else ""],
                "content": " | ".join(pairs),
            }
        )
    return items


def extract_resolution_rules() -> list[dict]:
    path = PROTOCOL_DIR / "解析规则_WSD5351R1EV-256390001 V0.1.xlsx"
    rows = read_xlsx_sheet(path, 1)
    if len(rows) < 3:
        return []
    headers = [h.replace("*", "").strip() for h in rows[1]]
    items = []
    for idx, row in enumerate(rows[2:], start=3):
        if len(row) < 7 or not row[3]:
            continue
        system = row[0]
        subsystem = row[1]
        part = row[2]
        can_id = row[3]
        sig_desc = row[6] or row[5]
        pairs = [
            f"{headers[i]}: {row[i].replace(chr(10), '; ')}"
            for i in range(min(len(headers), len(row)))
            if row[i]
        ]
        items.append(
            {
                "id": f"resolve-{idx}",
                "category": "signal",
                "scope": "public_protocol",
                "source": f"{path.name} (第{idx}行)",
                "title": f"[{subsystem}] {sig_desc} ({can_id})",
                "keywords": [can_id, system, subsystem, part, sig_desc],
                "content": " | ".join(pairs),
            }
        )
    return items


def extract_pdf_chunks() -> list[dict]:
    path = PROTOCOL_DIR / "WSD（技）字-2025-QDZK0004威驰腾标准驱动电机控制器通信协议V0版.pdf"
    reader = pypdf.PdfReader(str(path))
    items = []
    for page_no, page in enumerate(reader.pages, start=1):
        raw = page.extract_text() or ""
        cleaned = re.sub(r"机密文件，禁止复制\s*文件编号：\s*WSD（技）字-2025-QDZK0004\s*\d+\s*/\s*\d+", "", raw)
        cleaned = re.sub(r"[ \t]+", " ", cleaned)
        cleaned = re.sub(r"\n{2,}", "\n", cleaned).strip()
        if len(cleaned) < 25 or page_no <= 3:
            continue
        first_line = cleaned.splitlines()[0][:60]
        can_ids = sorted(set(re.findall(r"0x[0-9A-Fa-f]{4,8}|[0-9A-Fa-f]{8}H", cleaned)))
        items.append(
            {
                "id": f"mcu-pdf-p{page_no}",
                "category": "protocol",
                "scope": "public_protocol",
                "source": f"{path.name} (第{page_no}页)",
                "title": f"驱动电机控制器通信协议 P{page_no}: {first_line}",
                "keywords": ["驱动电机", "电机控制器", "MCU", "通信协议", *can_ids],
                "content": cleaned[:1600],
            }
        )
    return items


def extract_navigation_docs() -> list[dict]:
    text = DATA_TS.read_text(encoding="utf-8")
    route_matches = re.findall(r'title:\s*"([^"]+)"\s*,\s*path:\s*"([^"]+)"', text)
    extra = [
        ("运营概览", "/overview"),
        ("个人中心", "/info/profile"),
        ("使用习惯", "/info/habit"),
        ("系统账号管理", "/permission/user"),
    ]
    seen = set()
    items = []
    for title, path in [*extra, *route_matches]:
        if path in seen:
            continue
        seen.add(path)
        items.append(
            {
                "id": f"nav-{path.strip('/').replace('/', '-')}",
                "category": "navigation",
                "scope": "public_protocol",
                "source": "工作台菜单导航目录",
                "title": f"功能页面：{title}",
                "keywords": [title, path],
                "path": path,
                "content": f"平台页面「{title}」，访问路由为 #{path}。用户询问打开、查看或跳转「{title}」相关功能时可直达此页面。",
            }
        )
    return items


def extract_fault_dictionary_docs() -> list[dict]:
    dict_path = ROOT / ".local/n8n/fault-duration/dictionary_snapshot.json"
    if not dict_path.exists():
        return []
    raw = json.loads(dict_path.read_text(encoding="utf-8"))
    items = []
    for row in raw:
        code = str(row.get("fault_code", "")).strip()
        if not code:
            continue
        level = str(row.get("vehicle_fault_level", "")).strip() or "未分级"
        desc = str(row.get("fault_description", "")).strip().replace("\n", " ")
        hex_code = hex(int(code)) if code.isdigit() else ""
        items.append(
            {
                "id": f"fault-{code}",
                "category": "protocol",
                "scope": "public_protocol",
                "source": "n8n VCU/BMS/MCU 故障字典 (dictionary_snapshot.json)",
                "title": f"故障码 {code}（{level}）",
                "keywords": [code, str(int(code)) if code.isdigit() else code, hex_code, level, "故障码"],
                "content": f"故障码 {code}（等级：{level}）：{desc}",
            }
        )
    return items


def main() -> None:
    docs = [
        *extract_collection_rules(),
        *extract_resolution_rules(),
        *extract_pdf_chunks(),
        *extract_navigation_docs(),
        *extract_fault_dictionary_docs(),
    ]
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(docs, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(docs)} RAG documents to {OUT_JSON}")


if __name__ == "__main__":
    main()
