"""Import verified G-BOS operational spreadsheets into the local history archive."""

import argparse
from collections import defaultdict
from datetime import date, datetime
from hashlib import sha256
import json
from pathlib import Path

import pymysql
from openpyxl import load_workbook


REPORTS = {
    "running": ("车辆", "日期", "终端号", "组织名称", "里程(KM)", "里程计算方式", "运行时长", "停车时长", "离线时长"),
    "offline": ("车辆", "组织名称", "终端号", "生产序号", "能源类型", "车辆型号", "最后GPS时间", "离线时长", "最后地理位置"),
    "alarm-events": ("车辆", "组织名称", "报警类型", "报警等级", "车速", "报警描述", "报警来源", "风险级别", "报警开始时间",
                     "持续时长", "报警结束时间", "经度", "纬度", "发生地点", "处理状态", "处理方式", "处理内容", "处理人", "处理时间"),
}
DISPLAY_LABELS = {"里程(KM)": "里程(km)", "车辆型号": "车型", "车速": "车速(km/h)"}
ARCHIVE_KINDS = {"running": "source-running", "offline": "source-offline", "alarm-events": "source-alarm-events"}


def report_rows(path, kind, snapshot):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        if len(workbook.worksheets) != 1:
            raise ValueError(f"Expected a single report sheet in {path.name}")
        sheet = workbook.worksheets[0]
        # The source writes an A1 dimension even when the sheet contains thousands of rows.
        sheet.reset_dimensions()
        rows = iter(sheet.values)
        fields = next(rows, ())
        if fields != REPORTS[kind]:
            raise ValueError(f"Unexpected {kind} headers in {path.name}: {fields}")
        for cells in rows:
            if all(cell is None or cell == "" for cell in cells):
                continue
            values = dict(zip(fields, cells, strict=True))
            for original, label in DISPLAY_LABELS.items():
                if original in values:
                    values[label] = values.pop(original)
            if not str(values["车辆"] or "").strip():
                raise ValueError(f"Missing vehicle in {path.name}")
            if kind == "offline":
                day = snapshot
            else:
                item = str(values["日期" if kind == "running" else "报警开始时间"])
                day = date.fromisoformat(item[:10])
            values["_sourceVehicle"] = str(values["车辆"]).strip()
            yield day, values
    finally:
        workbook.close()


def encode(values):
    return json.dumps(values, ensure_ascii=False, sort_keys=True,
                      default=lambda value: value.isoformat(sep=" ") if isinstance(value, datetime) else value.isoformat(),
                      allow_nan=False)


def collect(args):
    batches = defaultdict(list)
    for kind, paths, expected in (("running", args.running, args.running_count),
                                  ("offline", args.offline, args.offline_count),
                                  ("alarm-events", args.alarms, args.alarm_count)):
        for path in paths:
            rows = list(report_rows(path, kind, args.snapshot_date))
            if not rows:
                raise ValueError(f"Empty report {path.name}")
            counts = defaultdict(int)
            for day, values in rows:
                if kind != "offline" and not args.start <= day <= args.end:
                    raise ValueError(f"Out-of-range date {day} in {path.name}")
                counts[day] += 1
                batches[kind, day].append(values)
            print(f"{kind} {path.name}: {len(rows)} rows, {len(counts)} dates, sha256={sha256(path.read_bytes()).hexdigest()}")
        actual = sum(len(rows) for (dataset, _), rows in batches.items() if dataset == kind)
        if actual != expected:
            raise ValueError(f"{kind}: read {actual} rows, expected {expected}")
    return batches


def load(connection, args, batches):
    scope = (args.tenant, args.dept)
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT v.plate_no, v.id FROM gb2_vehicle v
            JOIN gb2_vehicle_profile p ON p.vehicle_id=v.id AND p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id
            WHERE v.tenant_id=%s AND v.dept_id=%s AND p.kind='vehicle'
              AND JSON_EXTRACT(p.values_json, '$.\"原平台车辆ID\"') IS NOT NULL
            """, scope)
        known_vehicles = dict(cursor.fetchall())
        if not known_vehicles:
            raise ValueError("The selected scope has no previously linked original G-BOS vehicles")
        for (dataset, day), rows in sorted(batches.items()):
            kind = ARCHIVE_KINDS[dataset]
            values = sorted((encode(row), row["_sourceVehicle"]) for row in rows)
            expected = [(i, known_vehicles.get(vehicle), json.loads(payload))
                        for i, (payload, vehicle) in enumerate(values, 1)]
            cursor.execute("""
                SELECT source_row, vehicle_id, payload FROM gb2_original_daily_report
                WHERE tenant_id=%s AND dept_id=%s AND report_kind=%s AND report_date=%s
                ORDER BY source_row
                """, (*scope, kind, day))
            before = [(i, vehicle, json.loads(payload)) for i, vehicle, payload in cursor.fetchall()]
            if before:
                if before != expected:
                    raise ValueError(f"Existing {dataset} archive differs for {day}")
                continue
            cursor.executemany("""
                INSERT INTO gb2_original_daily_report
                  (tenant_id, dept_id, report_kind, report_date, source_row, vehicle_id, payload)
                VALUES (%s,%s,%s,%s,%s,%s,%s)
                """, [(*scope, kind, day, i, known_vehicles.get(vehicle), payload)
                       for i, (payload, vehicle) in enumerate(values, 1)])
            cursor.execute("""
                SELECT source_row, vehicle_id, payload FROM gb2_original_daily_report
                WHERE tenant_id=%s AND dept_id=%s AND report_kind=%s AND report_date=%s
                ORDER BY source_row
                """, (*scope, kind, day))
            if [(i, vehicle, json.loads(payload)) for i, vehicle, payload in cursor.fetchall()] != expected:
                raise ValueError(f"Read-back verification failed for {dataset} {day}")
    connection.commit()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("running", "offline", "alarms"):
        parser.add_argument(f"--{flag}", type=Path, nargs="+", required=True)
    for flag in ("running-count", "offline-count", "alarm-count"):
        parser.add_argument(f"--{flag}", type=int, required=True)
    parser.add_argument("--snapshot-date", type=date.fromisoformat, required=True)
    parser.add_argument("--start", type=date.fromisoformat, required=True)
    parser.add_argument("--end", type=date.fromisoformat, required=True)
    parser.add_argument("--tenant", required=True)
    parser.add_argument("--dept", type=int, required=True)
    parser.add_argument("--database", required=True)
    parser.add_argument("--password-file", type=Path, required=True)
    parser.add_argument("--validate-only", action="store_true")
    args = parser.parse_args()
    if args.start > args.end:
        parser.error("--start must not be after --end")
    batches = collect(args)
    if args.validate_only:
        return
    with pymysql.connect(host="127.0.0.1", port=23308, database=args.database, user="gbos2_app",
                         password=args.password_file.read_text(encoding="utf-8-sig").strip(),
                         charset="utf8mb4", autocommit=False, connect_timeout=5) as connection:
        load(connection, args, batches)
    print(f"Verified and committed {sum(map(len, batches.values()))} records in {len(batches)} report dates")


if __name__ == "__main__":
    main()
