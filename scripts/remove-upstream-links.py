"""Apply the scoped local navigation migration after a private database backup."""
import importlib.util
import re
import shutil
import subprocess
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('verify_platform', ROOT/'scripts/verify-local-platform.py')
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)

def main():
    local = ROOT/'.local/platform'
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    backup = local/('upstream-links-backup-'+stamp+'.sql')
    # Includes passwords/data; output stays in ignored local files only.
    command = ['docker','exec','vio-dev-mysql','sh','-c','MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysqldump -uroot --default-character-set=utf8mb4 --single-transaction --routines --triggers --hex-blob --no-tablespaces vehicle_iot_dev']
    with backup.open('wb') as output:
        result = subprocess.run(command,stdout=output,stderr=subprocess.PIPE,timeout=90)
    if result.returncode or backup.stat().st_size<1024:
        raise RuntimeError('Backup failed; migration not applied')
    migration = ROOT/'Web/backend/dev/sql/004-disable-upstream-links.sql'
    verify.mysql(migration.read_text(encoding='utf-8'))
    for filename in ('.env.development','.env.production'):
        path = ROOT/'Web/frontend'/filename
        if not path.exists():
            continue
        original = path.read_text(encoding='utf-8-sig')
        text = original
        defaults = {'VITE_APP_MONITOR_ADMIN':('http://localhost:9090/admin/applications','/admin/applications'), 'VITE_APP_SNAILJOB_ADMIN':('http://localhost:8800/snail-job','/snail-job')}
        for name, values in defaults.items():
            pattern = re.compile(r'(?m)^'+name+r'[ \t]*=[ \t]*(.*)$')
            match = pattern.search(text)
            if match and match.group(1).strip().strip("'\"") in values:
                text = pattern.sub(name+" = ''",text)
        if text != original:
            shutil.copy2(path, local/(filename.strip('.')+'-before-upstream-cleanup-'+stamp))
            path.write_text(text,encoding='utf-8')
    remaining = verify.mysql("SELECT COUNT(*) FROM sys_menu WHERE menu_id=4 AND path='https://gitee.com/dromara/RuoYi-Vue-Plus'; SELECT COUNT(*) FROM sys_menu WHERE menu_id IN(117,120) AND status='0'; SELECT COUNT(*) FROM sys_menu WHERE menu_id IN(1,100,101,121) AND status='0';")
    if remaining != '0\n0\n4':
        raise RuntimeError('Unexpected menu state; inspect private backup before further changes')
    print('UPSTREAM_LINKS_REMOVED; OPTIONAL_CONSOLES_DISABLED; CORE_MENUS_PRESERVED; PRIVATE_BACKUP='+str(backup.relative_to(ROOT)))

if __name__=='__main__':
    main()
