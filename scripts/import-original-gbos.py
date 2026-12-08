"""Load a verified original G-BOS export into an existing local G-BOS database."""

import argparse
import csv
from datetime import datetime, timedelta, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import uuid
from concurrent.futures import ThreadPoolExecutor

import pymysql


SYSTEMS = (
    "vehicleControlUnit", "DrivingMotor", "PowerBattery", "Extinguisher",
    "HydrogenFuel", "ThermalManagement", "RangeExtenders", "SingleCharge",
    "EngineSystem", "EngineSystemData", "TransmissionSystem", "Ecas",
    "Aebs", "InstrumentSystem", "TirePressure", "Air",
)
REPORTS = {"报警统计": "alarm-stat", "车辆能耗": "energy", "充电记录": "charge", "新能源故障": "fault"}
LOCAL_ZONE = timezone(timedelta(hours=8))
TIME = re.compile(rb'"dataTime"\s*:\s*"([0-9-]{10}) ([0-9]{2}):([0-9]{2}):([0-9]{2})"')
SAVE_MINUTE = """
INSERT INTO gb2_original_signal_minute (tenant_id,dept_id,vehicle_id,system_name,minute_epoch,second_index,payload) VALUES (%s,%s,%s,%s,%s,%s,%s)
ON DUPLICATE KEY UPDATE second_index=VALUES(second_index),payload=VALUES(payload)
"""


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def vehicle_uuid(tenant, dept, external_id):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"gbos/original/{tenant}/{dept}/{external_id}"))


def reports(root, vehicles):
    by_name = {vehicle["vehicleNo"]: vehicle for vehicle in vehicles}
    by_terminal = {str(vehicle["terminalId"]): vehicle for vehicle in vehicles}
    for day in sorted((root / "按日报表").iterdir()):
        if not day.is_dir():
            continue
        for name, kind in REPORTS.items():
            folder = day / name
            manifest = load_json(folder / "manifest.json")
            raw = (folder / (name + ".jsonl")).read_bytes()
            records = raw.splitlines()
            if not manifest["complete"] or len(records) != manifest["rows"] or (
                hashlib.sha256(raw).hexdigest() != manifest["rawSha256"]
            ):
                raise ValueError(f"Invalid report export: {day.name} {name}")
            for number, line in enumerate(records, 1):
                row = json.loads(line)
                vehicle = by_name.get(row.get("vehicleNo"))
                if vehicle is None and kind == "fault":
                    vehicle = by_terminal.get(str(row.get("terminalId")))
                if vehicle is not None and row.get("vehicleId") not in (None, vehicle["vehicleId"]):
                    raise ValueError(f"Vehicle identity mismatch: {day.name} {name} row {number}")
                yield kind, day.name, number, vehicle, row, line.decode("utf-8")


def create_assets(cursor, scope, vehicles, events):
    models = {}
    for kind, _, _, vehicle, values, _ in events:
        if kind == "energy" and vehicle and values.get("vehicleModel"):
            models.setdefault(vehicle["vehicleId"], set()).add(values["vehicleModel"])
    ids = {}
    for vehicle in vehicles:
        external_id = vehicle["vehicleId"]
        label = vehicle["vehicleNo"]
        own_id = vehicle_uuid(*scope, external_id)
        cursor.execute("SELECT id,dept_id FROM gb2_vehicle WHERE tenant_id=%s AND plate_no=%s", (scope[0], label))
        current = cursor.fetchone()
        if current is not None and current != (own_id, scope[1]):
            raise ValueError(f"Existing vehicle uses this plate: {label}")
        ids[external_id] = own_id
        known_models = models.get(external_id, set())
        model, = known_models if len(known_models) == 1 else [""]
        energy = "混合动力" if model.endswith("HEV") else "未设置"
        if current is None:
            cursor.execute("INSERT INTO gb2_vehicle (id,tenant_id,dept_id,plate_no,energy_type) VALUES (%s,%s,%s,%s,%s)",
                           (own_id, *scope, label, energy))
            group_paths = vehicle.get("groupPaths") or []
            metadata = {"车牌号": label, "车型": model, "能源类型": energy, "自编号": vehicle.get("ownCode"),
                        "原平台车辆ID": external_id, "原平台终端号": str(vehicle["terminalId"]),
                        "原平台分组": group_paths, "历史分组": group_paths[0][-1] if group_paths and group_paths[0] else ""}
            cursor.execute("""
                INSERT INTO gb2_vehicle_profile
                  (id,tenant_id,dept_id,kind,vehicle_id,natural_key,occurred_at,values_json)
                VALUES (%s,%s,%s,'vehicle',%s,%s,CURRENT_TIMESTAMP,%s)
                """, (own_id, *scope, own_id, own_id, json.dumps(metadata, ensure_ascii=False)))
    return ids


def compress_system(folder, day, system):
    path = folder / system["raw"]
    date_bytes = day.encode("ascii")
    midnight = int(datetime.fromisoformat(day).replace(tzinfo=LOCAL_ZONE).timestamp())
    digest = hashlib.sha256()
    buckets = {}
    rows = 0
    with path.open("rb", buffering=1024 * 512) as stream:
        for line in stream:
            digest.update(line)
            match = TIME.search(line)
            if not match or match[1] != date_bytes:
                raise ValueError(f"Invalid source timestamp in {path.name} at line {rows + 1}")
            minute = int(match[2]) * 60 + int(match[3])
            second = int(match[4])
            buckets.setdefault(minute, []).append((second, line))
            rows += 1
    if rows != system["rows"] or digest.hexdigest() != system["rawSha256"]:
        raise ValueError(f"Signal manifest differs: {path}")
    for minute, items in buckets.items():
        items.sort(key=lambda item: item[0], reverse=True)
        index = bytes(second for second, _ in items)
        packed = gzip.compress(b"".join(line for _, line in items), compresslevel=3, mtime=0)
        yield midnight + minute * 60, index, packed


def load_day(settings, scope, jobs):
    folder, vehicle_id, day = jobs
    manifest = load_json(folder / "manifest.json")
    if not manifest["complete"]:
        raise ValueError(f"Incomplete vehicle day: {folder}")
    total = 0
    with pymysql.connect(**settings) as connection:
        with connection.cursor() as cursor:
            for system in manifest["systems"]:
                if not system["rows"]:
                    continue
                path = SYSTEMS[system["number"] - 1]
                data = [(*scope, vehicle_id, path, *block) for block in compress_system(folder, day, system)]
                cursor.executemany(SAVE_MINUTE, data)
                total += sum(len(item[-2]) for item in data)
        if total != manifest["totalRows"]:
            raise ValueError(f"Vehicle day count differs: {folder}")
        connection.commit()
    return total


def write_columns(root, output):
    columns = {}
    for definition in sorted(root.glob("*/????-??-??/整车数据/*.fields.json")):
        number = int(definition.name[:2])
        path = SYSTEMS[number - 1]
        fields = load_json(definition)
        with definition.with_name(definition.name.replace(".fields.json", ".csv")).open(
            encoding="utf-8-sig", newline=""
        ) as source:
            headers = next(csv.reader(source))
        pairs = list(zip([f["code"] for f in fields], headers[3:], strict=True))
        ordered = columns.setdefault(path, {})
        for code, header in pairs:
            if ordered.setdefault(code, header) != header:
                raise ValueError(f"Inconsistent label for {path} {code}")
    if set(SYSTEMS) != columns.keys():
        raise ValueError("Incomplete subsystem column definitions")
    report_columns = {}
    for definition in sorted(root.glob("按日报表/*/*/fields.json")):
        target = report_columns.setdefault(definition.parent.name, {"归档日期": "归档日期"})
        for field in load_json(definition):
            target.setdefault(field["code"], field["name"])

    def catalog(data):
        return "{\n" + ",\n".join(
            "  " + json.dumps(key, ensure_ascii=False) + ": [\n"
            + ",\n".join("    " + json.dumps(pair, ensure_ascii=False) for pair in value.items()) + "\n  ]"
            for key, value in data.items()
        ) + "\n};\n"

    output.write_text(
        "// Original G-BOS CSV headers and signal codes. Contains no vehicle records.\n"
        "export const originalSignalColumns: Record<string, [string, string][]> = " + catalog(columns)
        + "\nexport const originalReportColumns: Record<string, [string, string][]> = " + catalog(report_columns),
        encoding="utf-8",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--columns", type=Path, required=True)
    parser.add_argument("--columns-only", action="store_true")
    parser.add_argument("--tenant", default="000000")
    parser.add_argument("--dept", type=int, required=True)
    parser.add_argument("--port", type=int, default=23308)
    parser.add_argument("--database", required=True)
    parser.add_argument("--password-file", type=Path)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    write_columns(args.export, args.columns)
    if args.columns_only:
        return
    if args.password_file is None:
        parser.error("--password-file is required for the local database import")
    settings = dict(host="127.0.0.1", port=args.port, user="gbos2_app", database=args.database,
                    password=args.password_file.read_text(encoding="utf-8-sig").strip(), charset="utf8mb4",
                    binary_prefix=True, read_timeout=90, write_timeout=90)
    scope = (args.tenant, args.dept)
    manifest = load_json(args.export / "export-summary.json")
    vehicles = manifest["vehicles"]
    events = list(reports(args.export, vehicles))
    with pymysql.connect(**settings) as connection:
        with connection.cursor() as cursor:
            ids = create_assets(cursor, scope, vehicles, events)
            cursor.executemany("""
                INSERT INTO gb2_original_daily_report VALUES (%s,%s,%s,%s,%s,%s,%s)
                ON DUPLICATE KEY UPDATE vehicle_id=VALUES(vehicle_id),payload=VALUES(payload)
                """, [(*scope, kind, day, number, ids[vehicle["vehicleId"]] if vehicle else None, payload)
                      for kind, day, number, vehicle, _, payload in events])
        connection.commit()
    print(f"Vehicles={len(ids)}, report rows={len(events)}, linked={sum(bool(e[3]) for e in events)}", flush=True)

    jobs = [(folder, ids[vehicle["vehicleId"]], folder.parent.name)
            for vehicle in vehicles for folder in sorted((args.export / vehicle["vehicleNo"]).glob("*/整车数据"))]
    actual = 0
    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        for count, amount in enumerate(executor.map(lambda job: load_day(settings, scope, job), jobs), 1):
            actual += amount
            if count % 5 == 0:
                print(f"Vehicle days {count}/{len(jobs)}; verified signal rows {actual}", flush=True)
    if actual + len(events) != manifest["rows"]:
        raise ValueError("Export summary count does not match imported data")
    print(f"Import complete: {actual} signal rows, {len(events)} report rows", flush=True)


if __name__ == "__main__":
    main()
