"""独立读取生成后的全部事实文件，核对数量、时间、坐标、日统计与充电会话。"""
from pathlib import Path
import datetime as dt
import hashlib
import json
import struct

ROOT = Path(__file__).resolve().parents[1]
POINT = struct.Struct('<qdd13fI')
ZONE = dt.timezone(dt.timedelta(hours=8))
manifest_path = next((ROOT / '.local/simulation-v1').glob('*/manifest.json'))
dataset = json.loads(manifest_path.read_text(encoding='utf-8'))
native = json.loads((ROOT / '.local/simulation-assets.json').read_text(encoding='utf-8'))
assert {v['id'] for v in dataset['vehicles']} == {str(v['_id']) for v in native['assets']}
assert len(dataset['vehicles']) == 100
daily = {(r['vehicleId'], r['date']): r for r in dataset['daily']}
total = 0
digests = []
for vehicle in dataset['vehicles']:
    file = manifest_path.parent / vehicle['file']
    assert file.stat().st_size == 36 * 1000 * POINT.size
    meter, energy = 10000 + vehicle['index'] * 173, 1000 + vehicle['index'] * 37
    checksum = hashlib.sha256()
    with file.open('rb') as source:
        for day in range(36):
            date = dt.date(2026, 10, 1) + dt.timedelta(days=day)
            expected = int(dt.datetime.combine(date, dt.time(), ZONE).timestamp() * 1000)
            data = source.read(1000 * POINT.size)
            checksum.update(data)
            points = list(POINT.iter_unpack(data))
            assert len(points) == 1000
            for i, point in enumerate(points):
                assert point[0] == expected + i * 86400
                assert -180 <= point[1] <= 180 and -85 <= point[2] <= 85
                assert 0 <= point[3] < 100 and 0 <= point[4] <= 100
                assert point[16] & 4
            row = daily[(vehicle['id'], date.isoformat())]
            assert row['count'] == 1000
            assert abs(points[-1][5] - meter - row['mileage']) < .01
            assert abs(points[-1][6] - energy - row['consumed']) < .01
            moving = sum(p[3] > 0 for p in points) * 1.44
            assert abs(moving - row['drivingMinutes']) < .001
            charge = sum(bool(p[16] & 8) for p in points) * .48
            assert abs(charge - row['charged']) < .001
            meter, energy = points[-1][5], points[-1][6]
            total += len(points)
            if day == 35:
                assert vehicle['longitude'] == points[-1][1] and vehicle['latitude'] == points[-1][2]
                assert vehicle['speed'] == points[-1][3]
    digests.append(checksum.hexdigest())
assert total == dataset['total'] == 3600000
assert len(digests) == len(set(digests)) == 100
session_energy = sum(c['charged'] for c in dataset['charges'])
daily_energy = sum(c['charged'] for c in dataset['daily'])
assert abs(session_energy - daily_energy) < .01
result = dict(vehicles=100, regions=len({v['regionId'] for v in dataset['vehicles']}), days=36,
              perVehiclePerDay=1000, verifiedRecords=total, dailyRollups=len(daily),
              chargingSessions=len(dataset['charges']), chargingEnergyMatches=True,
              nativeVehicleIdsMatch=True, allTimestampsAndCoordinatesValid=True,
              snapshotMatchesLastStoredPoint=True, uniqueVehicleFiles=len(set(digests)))
(ROOT / 'verification/simulation-integrity.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(result, ensure_ascii=False))
