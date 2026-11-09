"""生成可复现的本地模拟事实库；不清理已有业务档案、不连接生产数据库。"""
from pathlib import Path
import datetime as dt
import hashlib
import json
import math
import struct

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / '.local'
POINT = struct.Struct('<qdd13fI')
REGIONS = [
    ('east-asia', '中国华东', '中国', 121.5, 31.2, 8),
    ('south-asia', '中国华南', '中国', 113.3, 23.1, 8),
    ('singapore', '新加坡', '新加坡', 103.8, 1.4, 8),
    ('japan', '日本', '日本', 139.7, 35.7, 9),
    ('europe', '欧洲', '德国', 8.7, 50.1, 1),
    ('america', '北美', '美国', -122.4, 37.8, -8),
]
ZONE = dt.timezone(dt.timedelta(hours=8))
START = dt.date(2026, 10, 1)
DAYS = 36
PER_DAY = 1000


def rounded(value):
    """业务统计统一保留三位，原始样本仍存储数值供后续投影。"""
    return round(value, 3)


def complete_rollups(manifest, folder):
    """从同一批原始点识别充电会话、起步档位与怠速区间，供不同报表复用。"""
    vehicles = {v['id']: v for v in manifest['vehicles']}
    sessions = []
    for row in manifest['daily']:
        vehicle = vehicles[row['vehicleId']]
        day = (dt.date.fromisoformat(row['date']) - START).days
        with (folder / vehicle['file']).open('rb') as source:
            source.seek(day * PER_DAY * POINT.size)
            points = list(POINT.iter_unpack(source.read(PER_DAY * POINT.size)))
        starts = [0, 0]
        idle = 0
        idle_counts = [0, 0]
        idle_minutes = [0.0, 0.0]
        session = None
        for index, point in enumerate(points):
            speed, flags = point[3], point[16]
            if index and points[index-1][3] == 0 and speed > 0:
                starts[0 if speed > 15 else 1] += 1
            stopped = bool(flags & 1) and speed == 0
            if stopped:
                idle += 1
            if idle and (not stopped or index == len(points)-1):
                minutes = idle * 1.44
                if minutes >= 5:
                    slot = int(minutes >= 10)
                    idle_counts[slot] += 1
                    idle_minutes[slot] += minutes
                idle = 0
            if flags & 8 and session is None:
                session = index
            if session is not None and (not flags & 8 or index == len(points)-1):
                end = index if not flags & 8 else index + 1
                first, last = points[session], points[end-1]
                sessions.append(dict(vehicleId=vehicle['id'], date=row['date'],
                    startedAt=dt.datetime.fromtimestamp(first[0]/1000, ZONE).isoformat(),
                    endedAt=dt.datetime.fromtimestamp((last[0]+86400)/1000, ZONE).isoformat(),
                    firstSoc=rounded(first[4]), lastSoc=rounded(last[4]),
                    charged=rounded((end-session)*.48), longitude=first[1], latitude=first[2],
                    minutes=rounded((end-session)*1.44), kind='慢充'))
                session = None
        row.update(startDCount=starts[0], startLCount=starts[1],
                   idleFiveCount=idle_counts[0], idleFiveMinutes=rounded(idle_minutes[0]),
                   idleTenCount=idle_counts[1], idleTenMinutes=rounded(idle_minutes[1]))
    manifest['charges'] = sessions


def generate():
    """按车辆顺序流式写入360万点，并在同一循环累计日统计，避免二次全量扫描。"""
    source = json.loads((LOCAL / 'simulation-assets.json').read_text(encoding='utf-8'))
    key = hashlib.sha256((source['tenantId'] + '\0' + source['deptId']).encode()).hexdigest()
    folder = LOCAL / 'simulation-v1' / key
    folder.mkdir(parents=True, exist_ok=True)
    assets = sorted(source['assets'], key=lambda x: x['车牌号'])
    assert len(assets) == 100
    existing = {str(x['id']): x for x in source['monitor']}
    manifest = dict(version=1, tenantId=source['tenantId'], deptId=source['deptId'],
                    fromDate='2026-10-01', toDate='2026-11-05', timeZone='Asia/Shanghai',
                    perDay=PER_DAY, days=DAYS, pointBytes=POINT.size, total=100 * DAYS * PER_DAY,
                    vehicles=[], daily=[], source='SIMULATION')
    for index, asset in enumerate(assets):
        region_id, region, country, lon, lat, offset = REGIONS[index % len(REGIONS)]
        native = existing[str(asset['_id'])]
        vehicle = dict(id=str(asset['_id']), name=asset['车牌号'], terminal=native.get('terminal', ''),
                       vin=asset.get('VIN码', ''), group=native['group'], regionId=region_id,
                       regionName=region, country=country, timeZone=f'UTC{offset:+d}',
                       model=asset.get('车型', '模拟客车'), energyType=asset.get('能源类型', '纯电动'),
                       file=f'{index:03d}.bin', index=index)
        # 累计仪表计数器跨天连续；不同车辆在各区域中心附近有各自轨迹。
        mileage = 10000 + index * 173
        consumed = 1000 + index * 37
        charged = 900 + index * 31
        ac_energy = 100 + index * 3
        phase = index * .83
        temp_path = folder / (vehicle['file'] + '.tmp')
        with temp_path.open('wb') as output:
            for day in range(DAYS):
                date = START + dt.timedelta(days=day)
                epoch = int(dt.datetime.combine(date, dt.time(), ZONE).timestamp() * 1000)
                base_mile, base_energy, base_charge, base_ac = mileage, consumed, charged, ac_energy
                moving = parking = driving_ac = parked_ac = charge_minutes = 0
                speed_sum = maximum = brake = pedal = 0
                first_soc = None
                d_count = l_count = 0
                speed50 = speed55 = 0
                for sample in range(PER_DAY):
                    local_hour = ((sample * 24 / PER_DAY) + offset - 8 + (index % 3) * 4) % 24
                    active = 6 <= local_hour < 22
                    stopped = not active or (sample + index * 7) % 83 < 7
                    speed = 0 if stopped else 34 + 15 * math.sin(sample * .037 + index) + 8 * math.sin(sample * .011 + day)
                    speed = max(0, speed)
                    km = speed * 86.4 / 3600
                    mileage += km
                    phase += km / 3.0
                    longitude = lon + (index // 6 - 8) * .026 + math.cos(phase) * .03 / math.cos(math.radians(lat))
                    latitude = lat + (index // 6 - 8) * .017 + math.sin(phase) * .027
                    ac = active and (sample + index) % 5 != 0
                    acc = active
                    charging = not active and local_hour < 5
                    consumed += km * .67 + (0.05 if ac else .006)
                    charged += .48 if charging else 0
                    ac_energy += .05 if ac else 0
                    soc = min(97, max(12, 76 + (charged - base_charge) / 3 - (consumed - base_energy) / 3.5))
                    first_soc = soc if first_soc is None else first_soc
                    set_temp = 23 + index % 3
                    cabin = set_temp + math.sin(sample * .018 + index) * 2.3
                    voltage = 610 + soc * .42
                    current = -42 if charging else (speed * 1.2 + (5 if ac else .6))
                    rpm = speed * 52
                    pressure = 860 + math.sin(sample * .01 + index) * 15
                    brake += int(sample % 83 == (76 - index * 7) % 83 and active)
                    pedal += int(speed > 48)
                    flags = int(acc) | (int(ac) << 1) | 4 | (int(charging) << 3)
                    values = (speed, soc, mileage, consumed, charged, set_temp, cabin, voltage,
                              current, rpm, pressure, ac_energy, brake)
                    timestamp = epoch + sample * 86400
                    encoded = POINT.pack(timestamp, longitude, latitude, *values, flags)
                    output.write(encoded)
                    minutes = 86.4 / 60
                    moving += minutes if speed > 0 else 0
                    parking += minutes if speed == 0 and acc else 0
                    driving_ac += minutes if speed > 0 and ac else 0
                    parked_ac += minutes if speed == 0 and ac else 0
                    charge_minutes += minutes if charging else 0
                    speed_sum += speed
                    maximum = max(maximum, speed)
                    d_count += int(speed > 15)
                    l_count += int(0 < speed <= 15)
                    speed50 += int(50 < speed < 55)
                    speed55 += int(speed >= 55)
                last_point = POINT.unpack(encoded)
                latest = dict(longitude=last_point[1], latitude=last_point[2], speed=last_point[3],
                              soc=last_point[4], recordedAt=dt.datetime.fromtimestamp(timestamp / 1000, ZONE).isoformat(),
                              status='行驶' if speed > 0 else 'ACC开' if acc else '在线', source='SIMULATION')
                distance, energy, charge = mileage - base_mile, consumed - base_energy, charged - base_charge
                row = dict(vehicleId=vehicle['id'], date=date.isoformat(), count=1000,
                           mileage=rounded(distance), consumed=rounded(energy), charged=rounded(charge),
                           acEnergy=rounded(ac_energy - base_ac), drivingMinutes=rounded(moving),
                           parkingMinutes=rounded(parking), drivingAcMinutes=rounded(driving_ac),
                           parkingAcMinutes=rounded(parked_ac), chargingMinutes=rounded(charge_minutes),
                           averageSpeed=rounded(speed_sum / 1000), maxSpeed=rounded(maximum),
                           firstSoc=rounded(first_soc), lastSoc=rounded(soc), dCount=d_count, lCount=l_count,
                           speed50Count=speed50, speed55Count=speed55, brakeCount=brake, pedalCount=pedal,
                           alarms=0, latest=latest)
                manifest['daily'].append(row)
        temp_path.replace(folder / vehicle['file'])
        vehicle.update(latest)
        manifest['vehicles'].append(vehicle)
        if (index + 1) % 10 == 0:
            print(f'已生成 {index + 1} 辆 / {(index + 1) * DAYS * PER_DAY:,} 条', flush=True)
    complete_rollups(manifest, folder)
    temp_manifest = folder / 'manifest.json.tmp'
    temp_manifest.write_text(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp_manifest.replace(folder / 'manifest.json')
    print(json.dumps(dict(vehicles=100, points=manifest['total'], days=DAYS, perVehiclePerDay=1000,
                         bytes=sum(p.stat().st_size for p in folder.glob('*.bin'))), ensure_ascii=False))


if __name__ == '__main__':
    generate()
