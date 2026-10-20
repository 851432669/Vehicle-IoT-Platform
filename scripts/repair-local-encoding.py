"""Repair reversible UTF-8/latin1 corruption in the isolated development database.

Dry run by default. --apply first saves a private SQL backup and compare-and-swap
updates in one transaction. No values, credentials or statements are printed.
"""
import argparse
import importlib.util
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('local_verify', ROOT / 'scripts/verify-local-platform.py')
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)

def restored(value):
    # MySQL latin1 uses Windows-1252 mappings, with undefined C1 bytes retained.
    try:
        raw = bytearray()
        for char in value:
            try:
                raw.extend(char.encode('cp1252'))
            except UnicodeEncodeError:
                if ord(char) in (0x81, 0x8d, 0x8f, 0x90, 0x9d):
                    raw.append(ord(char))
                else:
                    return None
        result = bytes(raw).decode('utf-8', errors='strict')
    except (UnicodeEncodeError, UnicodeDecodeError):
        return None
    # Deliberately avoid interpreting valid western-language text as corruption.
    if result == value or not re.search(r'[\u3400-\u9fff]', result):
        return None
    roundtrip = ''.join(bytes([b]).decode('cp1252') if b not in (0x81,0x8d,0x8f,0x90,0x9d) else chr(b) for b in result.encode('utf-8'))
    return result if roundtrip == value else None

def identifier(value):
    if not re.fullmatch(r'[a-zA-Z0-9_]+', value):
        raise RuntimeError('Unexpected schema identifier')
    return '`' + value + '`'

def scan():
    schema = verify.mysql("SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,IF(COLUMN_KEY='', '-', COLUMN_KEY) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='vehicle_iot_dev' ORDER BY TABLE_NAME,ORDINAL_POSITION;")
    tables = {}
    for row in schema.splitlines():
        table, column, kind, key = row.split('\t')
        tables.setdefault(table, []).append((column, kind, key))
    changes = []
    for table, columns in tables.items():
        keys = [column for column, kind, key in columns if key == 'PRI']
        texts = [column for column, kind, key in columns if kind in ('char','varchar','text','longtext','mediumtext','tinytext')]
        if not keys or not texts:
            continue
        fields = keys + texts
        rows = verify.mysql('SELECT ' + ','.join('IFNULL(HEX('+identifier(c)+"),'NULL')" for c in fields) + ", 'END' FROM " + identifier(table) + ';')
        for row in rows.splitlines():
            hexes = row.split('\t')
            for index, column in enumerate(texts, len(keys)):
                original = hexes[index]
                if original == 'NULL':
                    continue
                result = restored(bytes.fromhex(original).decode('utf-8'))
                if result is not None:
                    changes.append((table, column, original, result.encode().hex(), list(zip(keys, hexes[:len(keys)]))))
    return changes

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    changes = scan()
    counts = {}
    for table, *_ in changes:
        counts[table] = counts.get(table, 0) + 1
    print('REVERSIBLE_TEXT_CELLS=' + str(len(changes)) + '; TABLES=' + json.dumps(counts, sort_keys=True))
    if not args.apply or not changes:
        return
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    backup = ROOT / '.local/platform' / ('encoding-backup-' + stamp + '.sql')
    command = ['docker','exec','vio-dev-mysql','sh','-c', 'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysqldump -uroot --default-character-set=utf8mb4 --single-transaction --routines --triggers --hex-blob --no-tablespaces vehicle_iot_dev']
    with backup.open('wb') as output:
        result = subprocess.run(command, stdout=output, stderr=subprocess.PIPE, timeout=90)
    if result.returncode or backup.stat().st_size < 1024:
        raise RuntimeError('Backup failed; no changes applied')
    updates = ['START TRANSACTION;']
    for table, column, original, fixed, keys in changes:
        where = ' AND '.join('HEX('+identifier(key)+")='"+value+"'" for key,value in keys)
        updates.append('UPDATE '+identifier(table)+' SET '+identifier(column)+"=CONVERT(X'"+fixed+"' USING utf8mb4) WHERE "+where+' AND HEX('+identifier(column)+")='"+original+"';")
    updates.append('COMMIT;')
    verify.mysql('\n'.join(updates))
    if scan():
        raise RuntimeError('Some reversible values remain; inspect concurrent changes')
    # Evict only database-derived caches; never flush authentication/session data.
    deleted = 0
    cursor = '0'
    cache_names = {'sys_config','sys_dict','sys_dict_type','sys_tenant','sys_dept','sys_dept_name','sys_user_name','sys_nickname'}
    while True:
        cursor, keys = verify.redis('SCAN', cursor, 'COUNT', 100)
        for key in keys:
            parts = key.decode().split(':')
            if any(part.split('#')[0] in cache_names for part in parts):
                deleted += verify.redis('DEL', key)
        if cursor == b'0':
            break
    report = {'changedCells':len(changes),'tables':counts,'backup':str(backup.relative_to(ROOT)), 'remainingReversibleCells':0,'databaseCacheKeysEvicted':deleted,'secretsAndTextValues':'omitted'}
    (ROOT/'.local/platform/encoding-repair.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print('REPAIR_OK; BACKUP=' + str(backup.relative_to(ROOT)) + '; CACHE_KEYS_EVICTED=' + str(deleted))

if __name__ == '__main__':
    main()
