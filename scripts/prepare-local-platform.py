"""Prepare isolated development data and ignored credentials; never print secrets."""
import base64
import hashlib
import json
import re
import secrets
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

import bcrypt
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization

ROOT = Path(__file__).resolve().parent.parent
LOCAL = ROOT / '.local/platform'

def pair():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    public = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    return base64.b64encode(private).decode(), base64.b64encode(public).decode()

def prepare_schema():
    target = ROOT / 'Web/backend/dev/sql'
    target.mkdir(parents=True, exist_ok=True)
    if not (target / '001-platform.sql').exists():
        source = ROOT / '.local/upstream-backend/script/sql/ry_vue_5.X.sql'
        text = source.read_text(encoding='utf-8-sig')
        for table in ('sys_user', 'sys_user_role', 'sys_user_post', 'sys_oss_config', 'sys_client', 'sys_tenant'):
            text = re.sub(r'(?im)^insert into ' + table + r'\b[^\n]*;[ \t]*\r?$', '', text)
        text = re.sub(r'(?im)^insert into sys_config values\(2,[^\n]*;[ \t]*\r?$', '', text)
        assert not re.search(r'(?im)^insert into (sys_user|sys_oss_config|sys_client)\b', text)
        (target / '001-platform.sql').write_text('-- Derived from pinned RuoYi 5.6.2; see THIRD_PARTY_NOTICES.md and backend/LICENSE.\n-- Example users, credentials, clients and external storage seeds removed.\n' + text, encoding='utf-8')
    if not (target / '002-workflow.sql').exists():
        text = (ROOT / '.local/upstream-backend/script/sql/ry_workflow.sql').read_text(encoding='utf-8-sig')
        text = re.sub(r'(?ims)^insert into\b.*?;[ \t]*\r?$', '', text)
        (target / '002-workflow.sql').write_text('-- Derived from pinned RuoYi 5.6.2; schema only, no executions or sample instances.\n' + text, encoding='utf-8')
    # Server utf8mb4 does not set the bootstrap client's import charset.
    for file in target.glob('*.sql'):
        text = file.read_text(encoding='utf-8-sig')
        if file.name == '001-platform.sql':
            cleaned = re.sub(r"(?im)^insert into sys_menu values\('4',[^\n]*https://gitee\.com/dromara/RuoYi-Vue-Plus[^\n]*;[ \t]*\r?$", '', text)
            if cleaned != text:
                file.write_text(cleaned, encoding='utf-8')
                text = cleaned
        if not re.search(r'(?im)^SET NAMES utf8mb4;', text):
            file.write_text('SET NAMES utf8mb4;\n' + text, encoding='utf-8')
    existing_init = LOCAL / 'mysql-init'
    if existing_init.exists():
        for file in existing_init.glob('*.sql'):
            text = file.read_text(encoding='utf-8-sig')
            if file.name == '001-platform.sql':
                cleaned = re.sub(r"(?im)^insert into sys_menu values\('4',[^\n]*https://gitee\.com/dromara/RuoYi-Vue-Plus[^\n]*;[ \t]*\r?$", '', text)
                if cleaned != text:
                    file.write_text(cleaned, encoding='utf-8')
                    text = cleaned
            if not re.search(r'(?im)^SET NAMES utf8mb4;', text):
                file.write_text('SET NAMES utf8mb4;\n' + text, encoding='utf-8')
        migration = target / '004-disable-upstream-links.sql'
        if migration.exists() and not (existing_init / migration.name).exists():
            shutil.copyfile(migration, existing_init / migration.name)
    return target

def prepare():
    schema = prepare_schema()
    LOCAL.mkdir(parents=True, exist_ok=True)
    config_path = LOCAL / 'secrets.json'
    if config_path.exists():
        print('LOCAL_CONFIG_ALREADY_EXISTS; credentials preserved')
        return
    frontend_path = ROOT / 'Web/frontend/.env.development'
    frontend = frontend_path.read_text(encoding='utf-8-sig') if frontend_path.exists() else (ROOT / 'Web/frontend/.env.development.example').read_text(encoding='utf-8-sig')
    for name in ('VITE_APP_RSA_PUBLIC_KEY', 'VITE_APP_RSA_PRIVATE_KEY'):
        match = re.search(r'(?m)^' + name + r'[ \t]*=[ \t]*(.*)$', frontend)
        if match and match.group(1).strip().strip("'\""):
            raise RuntimeError('Existing frontend key found; preserve it and reconcile before generating credentials.')
    request_private, request_public = pair()
    response_private, response_public = pair()
    config = {name: secrets.token_hex(24) for name in ('mysqlRootPassword', 'mysqlAppPassword', 'redisPassword', 'jwtSecret', 'adminPassword', 'initialUserPassword', 'clientSecret', 'tenantAPassword', 'tenantBPassword')}
    # The inherited password login contract permits at most 30 characters.
    for name in ('adminPassword','initialUserPassword','tenantAPassword','tenantBPassword'):
        config[name] = secrets.token_hex(12)
    config.update(requestPrivate=request_private, requestPublic=request_public, responsePrivate=response_private, responsePublic=response_public)
    config['clientId'] = hashlib.md5(('vio-web' + config['clientSecret']).encode()).hexdigest()
    for filename, key in [('mysql-root-password', 'mysqlRootPassword'), ('mysql-app-password', 'mysqlAppPassword'), ('redis-password', 'redisPassword')]:
        (LOCAL / filename).write_text(config[key], encoding='utf-8')
    (LOCAL / 'redis.conf').write_text('bind 0.0.0.0\nprotected-mode yes\nport 6379\nappendonly yes\nrequirepass ' + config['redisPassword'] + '\n', encoding='utf-8')
    init = LOCAL / 'mysql-init'
    init.mkdir(exist_ok=True)
    for file in schema.glob('*.sql'):
        shutil.copyfile(file, init / file.name)
    password_hash = bcrypt.hashpw(config['adminPassword'].encode(), bcrypt.gensalt(prefix=b'2a')).decode()
    bootstrap = f"""INSERT INTO sys_tenant (id,tenant_id,company_name,account_count,status,del_flag,create_time) VALUES(1,'000000','Vehicle IoT 本地平台',-1,'0','0',NOW());
INSERT INTO sys_user (user_id,tenant_id,dept_id,user_name,nick_name,user_type,password,status,del_flag,create_dept,create_by,create_time) VALUES(1,'000000',103,'admin','本地平台管理员','sys_user','{password_hash}','0','0',103,1,NOW());
INSERT INTO sys_user_role(user_id,role_id) VALUES(1,1);
INSERT INTO sys_config(config_id,tenant_id,config_name,config_key,config_value,config_type,create_dept,create_by,create_time,remark) VALUES(2,'000000','本地新账号初始密码','sys.user.initPassword','{config['initialUserPassword']}','Y',103,1,NOW(),'随机生成，仅本地开发');
INSERT INTO sys_client(id,client_id,client_key,client_secret,grant_type,device_type,active_timeout,timeout,status,del_flag,create_dept,create_by,create_time) VALUES(1,'{config['clientId']}','vio-web','{config['clientSecret']}','password','pc',1800,604800,'0','0',103,1,NOW());
DELETE FROM sys_role_menu WHERE role_id IN(3,4);
DELETE FROM sys_role WHERE role_id IN(3,4);
"""
    (init / '003-local-credentials.sql').write_text('SET NAMES utf8mb4;\n' + bootstrap, encoding='utf-8')
    env = {
        'SPRING_DATASOURCE_DYNAMIC_DATASOURCE_MASTER_URL': 'jdbc:mysql://127.0.0.1:13306/vehicle_iot_dev?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&rewriteBatchedStatements=true',
        'SPRING_DATASOURCE_DYNAMIC_DATASOURCE_MASTER_USERNAME': 'vio_app',
        'SPRING_DATASOURCE_DYNAMIC_P6SPY': 'false',
        'SERVER_ADDRESS': '127.0.0.1',
        'VIO_MAIN_APPLICATION_DEV_CREDENTIAL_3': config['mysqlAppPassword'],
        'SPRING_DATA_REDIS_HOST': '127.0.0.1',
        'SPRING_DATA_REDIS_PORT': '16379',
        'VIO_MAIN_APPLICATION_DEV_CREDENTIAL_8': config['redisPassword'],
        'VIO_MAIN_APPLICATION_CREDENTIAL_60': config['jwtSecret'],
        'VIO_MAIN_APPLICATION_CREDENTIAL_63': response_public,
        'VIO_MAIN_APPLICATION_CREDENTIAL_64': request_private,
        'VIO_N8N_ENABLED': 'false',
        'VIO_N8N_EXECUTION_ENABLED': 'false',
    }
    (LOCAL / 'backend.env').write_text(''.join(f'{key}={value}\n' for key,value in env.items()), encoding='utf-8')
    for name, value in [('VITE_APP_RSA_PUBLIC_KEY', request_public), ('VITE_APP_RSA_PRIVATE_KEY', response_private), ('VITE_APP_CLIENT_ID', config['clientId'])]:
        frontend = re.sub(r'(?m)^' + name + r'[ \t]*=.*$', name + ' = ' + value, frontend)
    frontend_path.write_text(frontend, encoding='utf-8')
    config_path.write_text(json.dumps(config, indent=2), encoding='utf-8')
    run_dir = ROOT / '.idea/runConfigurations'
    run_dir.mkdir(parents=True, exist_ok=True)
    run_path = run_dir / 'Vehicle_IoT_Dev.xml'
    if not run_path.exists():
        component = ET.Element('component', name='ProjectRunConfigurationManager')
        run = ET.SubElement(component, 'configuration', default='false', name='Vehicle IoT - Dev', type='Application', factoryName='Application')
        ET.SubElement(run, 'module', name='ruoyi-admin')
        for key,value in {'MAIN_CLASS_NAME':'org.dromara.DromaraApplication','SHORTEN_COMMAND_LINE':'ARGS_FILE','ALTERNATIVE_JRE_PATH':'ms-21','ALTERNATIVE_JRE_PATH_ENABLED':'true','WORKING_DIRECTORY':'$PROJECT_DIR$/Web/backend','PROGRAM_PARAMETERS':'--spring.profiles.active=dev','VM_PARAMETERS':'-Xms128m -Xmx768m -Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 -Dsun.stderr.encoding=UTF-8'}.items():
            ET.SubElement(run, 'option', name=key, value=value)
        envs=ET.SubElement(run,'envs')
        for key,value in env.items(): ET.SubElement(envs,'env',name=key,value=value)
        ET.SubElement(ET.SubElement(run,'method',v='2'),'option',name='Make',enabled='true')
        ET.indent(component)
        ET.ElementTree(component).write(run_path,encoding='utf-8',xml_declaration=True)
    print('LOCAL_PLATFORM_PREPARED; secret values omitted; user=admin tenant=000000')

if __name__ == '__main__':
    prepare()
