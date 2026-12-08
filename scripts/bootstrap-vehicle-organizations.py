"""Initialize local vehicle organizations from recorded source paths and simulated regions."""

import argparse
from collections import Counter
import json
import math
from pathlib import Path
import secrets
from urllib.parse import urlsplit
from uuid import uuid4

import pymysql

WORKSPACE = Path(__file__).resolve().parents[1]
REGIONS = (
    ("中国华东", 121.5, 31.2),
    ("中国华南", 113.3, 23.1),
    ("新加坡", 103.8, 1.4),
    ("日本", 139.7, 35.7),
    ("欧洲", 8.7, 50.1),
    ("北美", -122.4, 37.8),
)


def local_connection():
    config = WORKSPACE / "Web/G-BOS 2.0/web/.local/backend-launch.json"
    env = json.loads(config.read_text(encoding="utf-8-sig"))["env"]
    url = urlsplit(env["GBOS2_DB_URL"].removeprefix("jdbc:"))
    if url.hostname not in {"127.0.0.1", "localhost"} or url.port != 23308:
        raise ValueError("初始化仅支持 5175 配套的本机数据库。")
    return pymysql.connect(
        host=url.hostname, port=url.port, user=env["GBOS2_DB_USERNAME"],
        password=env["GBOS2_MAIN_APPLICATION_DEV_CREDENTIAL_3"], database=url.path.strip("/"),
    )


def source_organization(profile):
    paths = profile.get("原平台分组")
    if not isinstance(paths, list) or len(paths) != 1 or not isinstance(paths[0], list):
        return None
    if not all(isinstance(part, str) and part.strip() and len(part.strip()) <= 30 for part in paths[0]):
        return None
    path = tuple(part.strip() for part in paths[0])
    if not path or path[0] != "威驰腾":
        return None
    return path[1:]


def simulated_region(longitude, latitude):
    if longitude is None or latitude is None or (longitude, latitude) == (0, 0):
        return None
    distance, region = min((
        math.hypot(((longitude - x + 540) % 360 - 180) * math.cos(math.radians((latitude + y) / 2)),
                   latitude - y), name
    ) for name, x, y in REGIONS)
    return (region,) if distance < 12 else None


def plan(cursor, tenant, root):
    cursor.execute("""
        SELECT v.id,v.plate_no,p.values_json,l.longitude,l.latitude
        FROM gb2_vehicle v
        LEFT JOIN gb2_vehicle_profile p ON p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id
          AND p.id=v.id AND p.kind='vehicle'
        LEFT JOIN gb2_vehicle_location_snapshot l ON l.tenant_id=v.tenant_id AND l.dept_id=v.dept_id
          AND l.vehicle_id=v.id
        WHERE v.tenant_id=%s AND v.dept_id=%s AND v.vehicle_org_id IS NULL ORDER BY v.id
        """, (tenant, root))
    assignments = []
    unclassified = 0
    direct = 0
    for vehicle, plate, values, longitude, latitude in cursor.fetchall():
        profile = json.loads(values or "{}")
        if profile.get("原平台车辆ID"):
            path = source_organization(profile)
        elif plate.startswith("SIM-"):
            path = simulated_region(longitude, latitude)
        else:
            path = None
        if path is None:
            unclassified += 1
        elif path:
            assignments.append((vehicle, path))
        else:
            direct += 1
    return assignments, unclassified, direct


def initialize(cursor, tenant, root, root_ancestors, assignments):
    cursor.execute("SELECT parent_id,name,dept_id FROM gb2_vehicle_organization WHERE tenant_id=%s", (tenant,))
    nodes = {(parent, name.casefold()): dept for parent, name, dept in cursor.fetchall()}
    known_paths = {(): (root, root_ancestors)}
    needed = {path[:depth] for _, path in assignments for depth in range(1, len(path) + 1)}
    created = 0
    for path in sorted(needed):
        parent, ancestors = known_paths[path[:-1]]
        name = path[-1]
        key = (parent, name.casefold())
        chain = f"{ancestors},{parent}"
        organization = nodes.get(key)
        if organization is None:
            organization = (1 << 61) | secrets.randbits(61)
            cursor.execute("""
                INSERT INTO sys_dept (dept_id,tenant_id,parent_id,ancestors,dept_name,dept_category,
                                      status,del_flag,create_by,create_time)
                VALUES (%s,%s,%s,%s,%s,'GBOS_VEHICLE','0','0',0,CURRENT_TIMESTAMP)
                """, (organization, tenant, parent, chain, name))
            cursor.execute("""
                INSERT INTO gb2_vehicle_organization (tenant_id,dept_id,name,parent_id) VALUES (%s,%s,%s,%s)
                """, (tenant, organization, name, parent))
            nodes[key] = organization
            created += 1
        known_paths[path] = (organization, chain)

    changed = 0
    for vehicle, path in assignments:
        organization = known_paths[path][0]
        cursor.execute("""
            UPDATE gb2_vehicle SET vehicle_org_id=%s,version=version+1
            WHERE tenant_id=%s AND id=%s AND dept_id=%s AND vehicle_org_id IS NULL
            """, (organization, tenant, vehicle, root))
        if cursor.rowcount == 0:
            continue
        cursor.execute("""
            INSERT INTO gb2_vehicle_organization_transfer
              (id,tenant_id,vehicle_id,from_dept_id,to_dept_id,actor_id)
            VALUES (%s,%s,%s,%s,%s,0)
            """, (str(uuid4()), tenant, vehicle, root, organization))
        changed += 1
    return created, changed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tenant", required=True)
    parser.add_argument("--root", required=True, type=int)
    parser.add_argument("--apply", action="store_true", help="Apply the plan to the local database.")
    args = parser.parse_args()
    with local_connection() as connection, connection.cursor() as cursor:
        cursor.execute("START TRANSACTION" if args.apply else "START TRANSACTION READ ONLY")
        cursor.execute("""
            SELECT o.name,d.ancestors FROM gb2_vehicle_organization o
            JOIN sys_dept d ON d.tenant_id=o.tenant_id AND d.dept_id=o.dept_id
            WHERE o.tenant_id=%s AND o.dept_id=%s AND o.parent_id=0 AND d.del_flag='0'
            """ + (" FOR UPDATE" if args.apply else ""), (args.tenant, args.root))
        root = cursor.fetchone()
        if root is None:
            raise ValueError("找不到指定的本地顶层车辆组织。")
        assignments, uncertain, direct = plan(cursor, args.tenant, args.root)
        for path, count in sorted(Counter(path for _, path in assignments).items()):
            print(f"{' / '.join((root[0], *path))}: {count}")
        if args.apply:
            created, moved = initialize(cursor, args.tenant, args.root, root[1] or "0", assignments)
            connection.commit()
            print(f"新增组织 {created} 个，初始化归属 {moved} 辆。")
        else:
            print(f"拟初始化归属 {len(assignments)} 辆。")
        print(f"原路径即根组织 {direct} 辆，未确定路径 {uncertain} 辆。")


if __name__ == "__main__":
    main()
