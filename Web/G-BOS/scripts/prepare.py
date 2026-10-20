"""Prepare fresh isolated G-BOS credentials. Never print secrets or replace them."""
import base64
import hashlib
import json
import re
import secrets
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

import bcrypt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

SITE = Path(__file__).resolve().parent.parent
ROOT = SITE.parent.parent
LOCAL = ROOT / '.local/gbos'

def pair():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    public = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    return base64.b64encode(private).decode(), base64.b64encode(public).decode()

def prepare():
    LOCAL.mkdir(parents=True, exist_ok=True)
    if (LOCAL / 'secrets.json').exists():
        ensure_metrics()
        ensure_demo()
        print('GBOS_CONFIG_EXISTS; credentials preserved')
        return
    for name in ('.env.development', '.env.production'):
        if (SITE / 'frontend' / name).exists():
            raise RuntimeError('Existing frontend environment; refusing to overwrite')
    config = {key: secrets.token_hex(24) for key in ('mysqlRootPassword', 'mysqlAppPassword', 'redisPassword', 'jwtSecret', 'clientSecret')}
    config.update({key: secrets.token_hex(12) for key in ('adminPassword', 'initialUserPassword', 'tenantAPassword', 'tenantBPassword')})
    config['requestPrivate'], config['requestPublic'] = pair()
    config['responsePrivate'], config['responsePublic'] = pair()
    config['clientId'] = hashlib.md5(('gbos-web' + config['clientSecret']).encode()).hexdigest()
    for name, key in (('mysql-root-password', 'mysqlRootPassword'), ('mysql-app-password', 'mysqlAppPassword'), ('redis-password', 'redisPassword')):
        (LOCAL / name).write_text(config[key], encoding='utf-8')
    (LOCAL / 'redis.conf').write_text('bind 0.0.0.0\nprotected-mode yes\nport 6379\nappendonly yes\nrequirepass ' + config['redisPassword'] + '\n', encoding='utf-8')
    init = LOCAL / 'mysql-init'
    init.mkdir(exist_ok=True)
    for path in (SITE / 'backend/dev/sql').glob('*.sql'):
        shutil.copyfile(path, init / path.name)
    password_hash = bcrypt.hashpw(config['adminPassword'].encode(), bcrypt.gensalt(prefix=b'2a')).decode()
    bootstrap = f"""SET NAMES utf8mb4;
INSERT INTO sys_tenant(id,tenant_id,company_name,account_count,status,del_flag,create_time) VALUES(1,'000000','G-BOS 本地业务站',-1,'0','0',NOW());
INSERT INTO sys_user(user_id,tenant_id,dept_id,user_name,nick_name,user_type,password,status,del_flag,create_dept,create_by,create_time) VALUES(1,'000000',103,'admin','G-BOS 本地管理员','sys_user','{password_hash}','0','0',103,1,NOW());
INSERT INTO sys_user_role(user_id,role_id) VALUES(1,1);
INSERT INTO sys_config(config_id,tenant_id,config_name,config_key,config_value,config_type,create_dept,create_by,create_time,remark) VALUES(2,'000000','新账号初始密码','sys.user.initPassword','{config['initialUserPassword']}','Y',103,1,NOW(),'仅本地开发随机值');
INSERT INTO sys_client(id,client_id,client_key,client_secret,grant_type,device_type,active_timeout,timeout,status,del_flag,create_dept,create_by,create_time) VALUES(1,'{config['clientId']}','gbos-web','{config['clientSecret']}','password','pc',1800,604800,'0','0',103,1,NOW());
DELETE FROM sys_role_menu WHERE role_id IN(3,4);
DELETE FROM sys_role WHERE role_id IN(3,4);
"""
    (init / '003-local-credentials.sql').write_text(bootstrap, encoding='utf-8')
    env = {
        'GBOS_DEMO_ENABLED': 'true',
        'SERVER_ADDRESS': '127.0.0.1', 'SERVER_PORT': '8081',
        'SPRING_DATASOURCE_DYNAMIC_DATASOURCE_MASTER_URL': 'jdbc:mysql://127.0.0.1:23306/gbos_dev?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&rewriteBatchedStatements=true',
        'SPRING_DATASOURCE_DYNAMIC_DATASOURCE_MASTER_USERNAME': 'gbos_app',
        'SPRING_DATASOURCE_DYNAMIC_P6SPY': 'false',
        'SPRING_DATASOURCE_DYNAMIC_HIKARI_MAX_POOL_SIZE': '8',
        'SPRING_DATASOURCE_DYNAMIC_HIKARI_MIN_IDLE': '2',
        'VIO_MAIN_APPLICATION_DEV_CREDENTIAL_3': config['mysqlAppPassword'],
        'SPRING_DATA_REDIS_HOST': '127.0.0.1', 'SPRING_DATA_REDIS_PORT': '26379',
        'VIO_MAIN_APPLICATION_DEV_CREDENTIAL_8': config['redisPassword'],
        'VIO_MAIN_APPLICATION_CREDENTIAL_60': config['jwtSecret'],
        'VIO_MAIN_APPLICATION_CREDENTIAL_63': config['responsePublic'],
        'VIO_MAIN_APPLICATION_CREDENTIAL_64': config['requestPrivate'],
        'VIO_N8N_ENABLED': 'false', 'VIO_N8N_EXECUTION_ENABLED': 'false',
    }
    (LOCAL / 'backend.env').write_text(''.join(f'{k}={v}\n' for k, v in env.items()), encoding='utf-8')
    for mode in ('development', 'production'):
        text = (SITE / f'frontend/.env.{mode}.example').read_text(encoding='utf-8-sig')
        for key, value in (('VITE_APP_CLIENT_ID', config['clientId']), ('VITE_APP_RSA_PUBLIC_KEY', config['requestPublic']), ('VITE_APP_RSA_PRIVATE_KEY', config['responsePrivate'])):
            text = re.sub(r'(?m)^' + key + r'\s*=.*$', key + ' = ' + value, text)
        (SITE / f'frontend/.env.{mode}').write_text(text, encoding='utf-8')
    component = ET.Element('component', name='ProjectRunConfigurationManager')
    run = ET.SubElement(component, 'configuration', default='false', name='G-BOS - Dev', type='Application', factoryName='Application')
    ET.SubElement(run, 'module', name='gbos-admin')
    for key, value in {'MAIN_CLASS_NAME': 'org.dromara.GbosApplication', 'SHORTEN_COMMAND_LINE': 'ARGS_FILE', 'WORKING_DIRECTORY': '$PROJECT_DIR$', 'PROGRAM_PARAMETERS': '--spring.profiles.active=dev', 'VM_PARAMETERS': '-Xms128m -Xmx512m -Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 -Dsun.stderr.encoding=UTF-8'}.items():
        ET.SubElement(run, 'option', name=key, value=value)
    envs = ET.SubElement(run, 'envs')
    for key, value in env.items():
        ET.SubElement(envs, 'env', name=key, value=value)
    ET.SubElement(ET.SubElement(run, 'method', v='2'), 'option', name='Make', enabled='true')
    ET.indent(component)
    run_folder = SITE / 'backend/.idea/runConfigurations'
    run_folder.mkdir(parents=True, exist_ok=True)
    ET.ElementTree(component).write(run_folder / 'G_BOS_Dev.xml', encoding='utf-8', xml_declaration=True)
    (LOCAL / 'login.txt').write_text('URL: http://127.0.0.1:5174\nTenant: 000000\nUsername: admin\nPassword: ' + config['adminPassword'] + '\n仅本地开发，不上传或截图传播。\n', encoding='utf-8')
    (LOCAL / 'secrets.json').write_text(json.dumps(config, indent=2), encoding='utf-8')
    ensure_metrics()
    ensure_demo()
    print('GBOS_PREPARED; credentials in ignored .local/gbos; no values printed')

def ensure_metrics():
    """Separate read-only observer and write-only frontend collector credentials."""
    for filename, variable in (('metrics-token', 'GBOS_METRICS_TOKEN'), ('traffic-token', 'GBOS_TRAFFIC_INGEST_TOKEN')):
        path = LOCAL / filename
        if not path.exists(): path.write_text(secrets.token_hex(32), encoding='utf-8')
        value = path.read_text(encoding='utf-8').strip()
        env_path = LOCAL / 'backend.env'
        text = env_path.read_text(encoding='utf-8')
        if not re.search(r'(?m)^' + variable + '=', text): env_path.write_text(text + '\n' + variable + '=' + value + '\n', encoding='utf-8')
        run_path = SITE / 'backend/.idea/runConfigurations/G_BOS_Dev.xml'
        if run_path.exists():
            tree = ET.parse(run_path); envs = tree.find('.//envs')
            if envs is not None and not any(e.get('name') == variable for e in envs):
                ET.SubElement(envs, 'env', name=variable, value=value); ET.indent(tree); tree.write(run_path, encoding='utf-8', xml_declaration=True)
    observer_env = ROOT / '.local/platform/backend.env'
    if observer_env.exists():
        text = observer_env.read_text(encoding='utf-8')
        if not re.search(r'(?m)^VIO_GBOS_METRICS_TOKEN=', text): observer_env.write_text(text + '\nVIO_GBOS_METRICS_TOKEN=' + (LOCAL / 'metrics-token').read_text(encoding='utf-8').strip() + '\n', encoding='utf-8')

def ensure_demo():
    """Explicit local demo opt-in; never enable in a deployed environment automatically."""
    path = LOCAL / 'backend.env'
    text = path.read_text(encoding='utf-8')
    if not re.search(r'(?m)^GBOS_DEMO_ENABLED=', text):
        path.write_text(text + '\nGBOS_DEMO_ENABLED=true\n', encoding='utf-8')
    run_path = SITE / 'backend/.idea/runConfigurations/G_BOS_Dev.xml'
    if run_path.exists():
        tree = ET.parse(run_path); envs = tree.find('.//envs')
        if envs is not None and not any(e.get('name') == 'GBOS_DEMO_ENABLED' for e in envs):
            ET.SubElement(envs, 'env', name='GBOS_DEMO_ENABLED', value='true')
            ET.indent(tree); tree.write(run_path, encoding='utf-8', xml_declaration=True)

if __name__ == '__main__':
    prepare()
