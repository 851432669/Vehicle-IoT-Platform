"""Idempotent local G-BOS simulation schema upgrade; does not reset any business state."""
import importlib.util
from pathlib import Path

script = Path(__file__).with_name('verify.py')
spec = importlib.util.spec_from_file_location('own_dev_database', script)
database = importlib.util.module_from_spec(spec)
spec.loader.exec_module(database)

if __name__ == '__main__':
    # Reject unrelated existing permission IDs rather than overwriting them.
    conflicts = database.mysql("SELECT COUNT(*) FROM sys_menu WHERE (menu_id=910000 AND perms<>'') OR (menu_id=910001 AND perms<>'gbos:simulation:read') OR (menu_id=910002 AND perms<>'gbos:simulation:write')")
    if conflicts != '0':
        raise RuntimeError('Simulation permission IDs conflict; manual resolution required')
    sql = script.parent.parent / 'backend/dev/sql/005-simulation.sql'
    database.mysql(sql.read_text(encoding='utf-8'))
    print('GBOS_SIMULATION_SCHEMA_READY; existing tenant state and role grants preserved')
