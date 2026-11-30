#!/usr/bin/env python3
"""结合 n8n 故障字典、Excel 解析规则与 16 子系统列名生成权威信号语义与故障字典。"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(r"E:\Projects\IDEA_Projects\P1")
N8N_DICT = ROOT / ".local/n8n/fault-duration/dictionary_snapshot.json"
EXCEL_RULE = ROOT / "协议/解析规则_WSD5351R1EV-256390001 V0.1.xlsx"
SIGNALS_JSON = ROOT / "Vehicle-IoT-Platform/Web/G-BOS 2.0/web/workspace/src/server/simulation/signals.json"
OUT_DICT = ROOT / "Vehicle-IoT-Platform/Web/G-BOS 2.0/web/workspace/src/components/sites/gbos/signal-dictionary.json"

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
META_SKIP = {"序号", "车牌号", "生产序号", "数据时间"}


def col_to_index(ref: str) -> int:
    idx = 0
    for ch in "".join(c for c in ref if c.isalpha()):
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def read_excel_definitions() -> dict[str, dict]:
    defs: dict[str, dict] = {}
    with zipfile.ZipFile(EXCEL_RULE) as zf:
        ss = [
            "".join(t.text or "" for t in si.iter(f"{NS}t"))
            for si in ET.fromstring(zf.read("xl/sharedStrings.xml")).iter(f"{NS}si")
        ]
        sr = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
        rows: list[list[str]] = []
        for row in sr.iter(f"{NS}row"):
            cells: dict[int, str] = {}
            mc = -1
            for c in row.iter(f"{NS}c"):
                ref = c.attrib.get("r", "")
                ci = col_to_index(ref) if ref else mc + 1
                mc = max(mc, ci)
                t = c.attrib.get("t", "")
                v = c.find(f"{NS}v")
                if v is not None and v.text is not None:
                    cells[ci] = (ss[int(v.text)] if t == "s" else v.text).strip()
            if cells:
                rows.append([cells.get(i, "") for i in range(max(cells) + 1)])

    for r in rows[2:]:
        if len(r) < 7:
            continue
        subsystem = r[1]
        can_id = r[3]
        name = (r[6] or r[5]).strip()
        if not name:
            continue
        unit = r[8] if len(r) > 8 and r[8] != "/" else ""
        val_range = r[9] if len(r) > 9 and r[9] != "/" else ""
        parse_type = r[15] if len(r) > 15 else ""
        desc_zh = r[16] if len(r) > 16 else ""
        value_map: dict[str, str] = {}
        if desc_zh:
            for line in desc_zh.splitlines():
                line = line.strip()
                if "=" in line:
                    k, v = line.split("=", 1)
                    value_map[k.strip()] = v.strip()
        entry = {
            "subsystem": subsystem,
            "canId": can_id,
            "unit": unit,
            "range": val_range,
            "parseType": parse_type,
            "description": desc_zh.replace("\n", "；"),
            "valueMap": value_map,
        }
        defs[name] = entry
        # 去掉括号单位后的别名也一并索引，便于匹配不同子系统微调列名
        base_name = re.sub(r"[（(][^()（）]+[)）]$", "", name).strip()
        if base_name and base_name not in defs:
            defs[base_name] = entry
    return defs


def classify_signal(name: str, excel_def: dict | None) -> str:
    """按列名与协议解析类型判定该信号的工程语义类别。"""
    if "故障码" in name:
        return "fault_code"

    if any(
        kw in name
        for kw in [
            "累计里程",
            "累计行驶里程",
            "仪表里程",
            "短里程",
            "总里程",
            "累计能耗",
            "单次累计能耗",
            "累计充电",
            "累计放电",
            "单次充电电量",
            "单次能量回收",
            "累计功耗",
            "累计油耗",
            "累计尿素",
            "总运行时长",
            "充电次数",
        ]
    ):
        return "cumulative_counter"

    if any(
        kw in name
        for kw in [
            "荷电状态",
            "健康状态",
            "冷却水温",
            "油门踏板",
            "最高瓶压",
            "管压",
            "极柱最高温度",
            "电池参考电压",
        ]
    ):
        return "continuous_trend"

    if any(
        kw in name
        for kw in [
            "状态",
            "模式",
            "指示灯",
            "故障灯",
            "琥珀灯",
            "开关",
            "故障等级",
            "火情级别",
            "故障信号",
            "故障信息",
            "LDWS故障",
            "激活",
            "允许",
            "请求",
            "指令",
            "配置",
            "类型",
            "转向",
            "挡位",
            "档位",
            "空挡",
            "倒挡",
            "编号",
            "代码",
            "版本",
            "日期",
            "地址",
            "数量",
            "流水号",
            "VIN",
            "启动方式",
            "冷却方式",
            "报警",
            "预警",
            "保护",
            "液位低",
            "工作指示",
            "侧跪指示",
            "制动",
            "离合",
            "巡航",
            "阶段",
            "位置",
            "经度",
            "纬度",
            "开始时间",
            "结束时间",
            "传感器号",
            "限值",
            "下限",
            "上限",
            "数据长度",
            "ASCII",
            "传感器故障",
        ]
    ):
        # 例外：制动踏板开度(%) / 制动气压 / 能量值 等明确带计量单位的物理量除外
        if any(unit_kw in name for unit_kw in ["开度(%)", "压力", "气压", "电压(", "电流(", "温度(", "功率", "转速", "转矩", "车速", "SOC(%)", "SOH(%)", "液位(%)"]):
            if "限值" not in name and "上限" not in name and "下限" not in name and "状态" not in name:
                return "continuous_trend"
        return "definition_state"

    if excel_def and excel_def.get("parseType") == "等值" and excel_def.get("valueMap"):
        # 若等值映射仅有"无效/异常/预留"等哨兵值且带物理单位，仍按连续变化物理量处理
        vals = " ".join(excel_def["valueMap"].values())
        has_only_sentinel = all(any(w in v for w in ["无效", "异常", "预留"]) for v in excel_def["valueMap"].values())
        if not (has_only_sentinel and excel_def.get("unit")):
            return "definition_state"

    if any(
        kw in name
        for kw in [
            "电压",
            "电流",
            "温度",
            "SOC",
            "SOH",
            "荷电",
            "健康",
            "车速",
            "转速",
            "转矩",
            "功率",
            "阻值",
            "压力",
            "气压",
            "压差",
            "开度",
            "液位",
            "高度",
            "浓度",
            "热力指数",
            "续航里程",
            "消耗率",
            "能耗",
            "制冷量",
            "流量",
            "喷射量",
            "进气量",
            "油耗",
            "余量",
            "泄露",
            "时间(s)",
            "剩余时间",
            "距离(m)",
            "能量",
            "负载率",
            "负载比率",
            "质量",
            "扭矩",
        ]
    ):
        return "continuous_trend"

    if excel_def and excel_def.get("parseType") in {"公式", "线性", "范围"}:
        return "continuous_trend"

    return "definition_state"


def main() -> None:
    raw_faults = json.loads(N8N_DICT.read_text(encoding="utf-8"))
    fault_codes: dict[str, dict] = {}
    for row in raw_faults:
        code = str(row.get("fault_code", "")).strip()
        if not code:
            continue
        fault_codes[code] = {
            "code": code,
            "level": str(row.get("vehicle_fault_level", "")).strip(),
            "description": str(row.get("fault_description", "")).strip().replace("\n", " "),
        }

    excel_defs = read_excel_definitions()
    signals_data = json.loads(SIGNALS_JSON.read_text(encoding="utf-8"))

    signals: dict[str, dict] = {}
    counts = {"fault_code": 0, "definition_state": 0, "continuous_trend": 0, "cumulative_counter": 0}
    for sys_path, schema in signals_data.items():
        for col in schema.get("columns", []):
            if col in META_SKIP or col in signals:
                continue
            base = re.sub(r"[（(][^()（）]+[)）]$", "", col).strip()
            ed = excel_defs.get(col) or excel_defs.get(base)
            sem = classify_signal(col, ed)
            counts[sem] += 1
            entry: dict = {"semanticType": sem}
            if ed:
                if ed.get("unit"):
                    entry["unit"] = ed["unit"]
                if ed.get("range"):
                    entry["range"] = ed["range"]
                if ed.get("canId"):
                    entry["canId"] = ed["canId"]
                if ed.get("parseType"):
                    entry["parseType"] = ed["parseType"]
                if ed.get("description"):
                    entry["description"] = ed["description"]
                if ed.get("valueMap"):
                    entry["valueMap"] = ed["valueMap"]
            signals[col] = entry

    out = {"faultCodes": fault_codes, "signals": signals}
    OUT_DICT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Generated {OUT_DICT.name}: {len(fault_codes)} faultCodes, {len(signals)} signal definitions -> {counts}")


if __name__ == "__main__":
    main()
