"""Local live contract checks. Test fixtures are removed; no secrets in reports."""
import base64
import json
import re
import secrets
import socket
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

import bcrypt
from cryptography.hazmat.primitives import padding, serialization
from cryptography.hazmat.primitives.asymmetric import padding as rsa_padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

ROOT = Path(__file__).resolve().parents[3]
CONFIG = json.loads((ROOT / '.local/gbos/secrets.json').read_text())
BASE = 'http://127.0.0.1:5174/dev-api'
RESULTS = []
TOKENS = []
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def mysql(sql):
    command=['docker','exec','-i','gbos-dev-mysql','sh','-c','MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot --batch --skip-column-names --default-character-set=utf8mb4 --database=gbos_dev']
    result=subprocess.run(command,input=sql,text=True,encoding='utf-8',capture_output=True,timeout=40)
    if result.returncode:
        error=re.search(r'ERROR (\d+) \(([^)]+)\)(?: at line (\d+))?',result.stderr)
        code='/'.join(part for part in error.groups() if part) if error else str(result.returncode)
        raise RuntimeError('Local SQL operation failed ('+code+'); statement and values omitted')
    return result.stdout.strip()

def redis(*args):
    def read(stream):
        line=stream.readline(); kind=line[:1]; value=line[1:-2]
        if kind==b'+': return value.decode()
        if kind==b':': return int(value)
        if kind==b'-': raise RuntimeError('Redis operation failed; details omitted')
        if kind==b'$':
            size=int(value)
            if size<0: return None
            data=stream.read(size); stream.read(2); return data
        if kind==b'*': return [read(stream) for _ in range(int(value))]
        raise RuntimeError('Invalid Redis response')
    def send(connection,stream,parts):
        encoded=[item if isinstance(item,bytes) else str(item).encode() for item in parts]
        connection.sendall(b'*'+str(len(encoded)).encode()+b'\r\n'+b''.join(b'$'+str(len(item)).encode()+b'\r\n'+item+b'\r\n' for item in encoded))
        return read(stream)
    with socket.create_connection(('127.0.0.1',26379),timeout=8) as connection:
        stream=connection.makefile('rb')
        send(connection,stream,['AUTH',CONFIG['redisPassword']])
        return send(connection,stream,args)

def request(path,token=None,payload=None,method=None,encrypt=False):
    headers={'clientid':CONFIG['clientId'],'Content-Type':'application/json','Content-Language':'zh_CN'}
    if token: headers['Authorization']='Bearer '+token
    body=None if payload is None else json.dumps(payload).encode()
    if encrypt:
        # Match the existing Vue client's 32-character UTF-8 AES key contract.
        aes=secrets.token_hex(16).encode()
        public=serialization.load_der_public_key(base64.b64decode(CONFIG['requestPublic']))
        headers['encrypt-key']=base64.b64encode(public.encrypt(base64.b64encode(aes),rsa_padding.PKCS1v15())).decode()
        padder=padding.PKCS7(128).padder(); padded=padder.update(body)+padder.finalize()
        engine=Cipher(algorithms.AES(aes),modes.ECB()).encryptor()
        body=base64.b64encode(engine.update(padded)+engine.finalize())
    req=urllib.request.Request(BASE+path,data=body,headers=headers,method=method or ('POST' if body is not None else 'GET'))
    try: response=OPENER.open(req,timeout=25)
    except urllib.error.HTTPError as error: response=error
    content=response.read()
    key=response.headers.get('encrypt-key')
    if key:
        private=serialization.load_der_private_key(base64.b64decode(CONFIG['responsePrivate']),password=None)
        aes=base64.b64decode(private.decrypt(base64.b64decode(key),rsa_padding.PKCS1v15()))
        engine=Cipher(algorithms.AES(aes),modes.ECB()).decryptor()
        padded=engine.update(base64.b64decode(content))+engine.finalize()
        unpadder=padding.PKCS7(128).unpadder(); content=unpadder.update(padded)+unpadder.finalize()
    return json.loads(content)

def check(label,condition):
    RESULTS.append({'check':label,'passed':bool(condition)})
    print(('PASS ' if condition else 'FAIL ')+label)
    if not condition: raise AssertionError(label)

def login(tenant,username,password,expected=True):
    captcha=request('/auth/code')
    check('captcha enabled and generated for '+tenant,captcha.get('code')==200 and captcha['data'].get('captchaEnabled',True))
    uuid=captcha['data']['uuid']
    # Local test harness reads its own one-time challenge from the isolated dev Redis.
    code=json.loads(redis('GET','global:captcha_codes:'+uuid))
    if isinstance(code,list): code=code[-1]
    result=request('/auth/login',payload={'tenantId':tenant,'username':username,'password':password,'code':str(code),'uuid':uuid,'clientId':CONFIG['clientId'],'grantType':'password'},encrypt=True)
    if expected and result.get('code')!=200:
        message=str(result.get('msg',''))
        for value in CONFIG.values():
            if isinstance(value,str) and len(value)>12: message=message.replace(value,'[omitted]')
        print('LOGIN_ERROR_CODE='+str(result.get('code'))+'; MSG='+message[:180])
    check(('valid login '+tenant if expected else 'wrong tenant/password rejected'),(result.get('code')==200)==expected)
    if expected:
        token=result['data']['access_token'] if 'access_token' in result['data'] else result['data']['accessToken']
        TOKENS.append(token); return token

def fixture_sql():
    parts=[]
    for tenant,user_id,dept_id,role_id,config_id,password_key,marker in [('100001',100101,210101,2101,3101,'tenantAPassword','tenant-a-only'),('100002',100201,220101,2201,3201,'tenantBPassword','tenant-b-only')]:
        hashed=bcrypt.hashpw(CONFIG[password_key].encode(),bcrypt.gensalt(prefix=b'2a')).decode()
        parts.extend([
            f"INSERT INTO sys_tenant(id,tenant_id,company_name,account_count,status,del_flag,create_time) VALUES({int(tenant)},'{tenant}','验证企业{tenant}',10,'0','0',NOW());",
            f"INSERT INTO sys_dept(dept_id,tenant_id,parent_id,ancestors,dept_name,status,del_flag) VALUES({dept_id},'{tenant}',0,'0','验证部门','0','0');",
            f"INSERT INTO sys_role(role_id,tenant_id,role_name,role_key,role_sort,data_scope,menu_check_strictly,dept_check_strictly,status,del_flag) VALUES({role_id},'{tenant}','验证只读角色','validation_viewer',1,'1',1,1,'0','0');",
            f"INSERT INTO sys_role_menu(role_id,menu_id) VALUES({role_id},100),({role_id},1001);",
            f"INSERT INTO sys_user(user_id,tenant_id,dept_id,user_name,nick_name,user_type,password,status,del_flag,create_dept,create_by,create_time) VALUES({user_id},'{tenant}',{dept_id},'boundary_user','{marker}','sys_user','{hashed}','0','0',{dept_id},{user_id},NOW());",
            f"INSERT INTO sys_user_role(user_id,role_id) VALUES({user_id},{role_id});",
            f"INSERT INTO sys_config(config_id,tenant_id,config_name,config_key,config_value,config_type,create_time) VALUES({config_id},'{tenant}','验证缓存边界','vio.validation.marker','{marker}','N',NOW());"
        ])
    return 'START TRANSACTION;\n'+'\n'.join(parts)+'\nCOMMIT;'

def cleanup():
    for token in TOKENS:
        try: request('/auth/logout',token=token,method='POST')
        except Exception: pass
    mysql("DELETE FROM sys_user_role WHERE user_id IN(100101,100201); DELETE FROM sys_role_menu WHERE role_id IN(2101,2201); DELETE FROM sys_user WHERE user_id IN(100101,100201) AND tenant_id IN('100001','100002'); DELETE FROM sys_role WHERE role_id IN(2101,2201) AND tenant_id IN('100001','100002'); DELETE FROM sys_dept WHERE dept_id IN(210101,220101) AND tenant_id IN('100001','100002'); DELETE FROM sys_config WHERE config_id IN(3101,3201) AND tenant_id IN('100001','100002'); DELETE FROM sys_logininfor WHERE tenant_id IN('100001','100002'); DELETE FROM sys_tenant WHERE id IN(100001,100002) AND tenant_id IN('100001','100002');")
    for pattern in ('100001:*','100002:*'):
        cursor='0'
        while True:
            cursor,keys=redis('SCAN',cursor,'MATCH',pattern,'COUNT',100)
            for key in keys: redis('DEL',key.decode())
            if cursor==b'0': break
    cursor='0'
    while True:
        cursor,keys=redis('SCAN',cursor,'MATCH','*sys_tenant*','COUNT',100)
        for key in keys:
            if redis('TYPE',key)=='hash': redis('HDEL',key,'100001','100002')
        if cursor==b'0': break
    check('temporary database fixtures removed',mysql("SELECT COUNT(*) FROM sys_tenant WHERE tenant_id IN('100001','100002'); SELECT COUNT(*) FROM sys_user WHERE user_id IN(100101,100201);")=='0\n0')

def auth_boundaries():
    legacy=json.loads((ROOT / '.local/platform/secrets.json').read_text())
    check('G-BOS infrastructure and signing/encryption secrets independent',all(CONFIG[key]!=legacy[key] for key in ('mysqlAppPassword','redisPassword','jwtSecret','requestPrivate','responsePrivate','clientId')))
    grants=mysql("SHOW GRANTS FOR 'gbos_app'@'%';").replace(chr(92), '')
    check('app database grant limited to gbos_dev', 'gbos_dev' in grants and 'ON *.* TO' not in grants.replace('GRANT USAGE ON *.* TO',''))
    captcha=request('/auth/code')['data']
    uuid=captcha['uuid']; key='global:captcha_codes:'+uuid
    code=json.loads(redis('GET',key))
    if isinstance(code,list): code=code[-1]
    check('captcha image is PNG without exposed answer',base64.b64decode(captcha['img']).startswith(b'\x89PNG') and 'code' not in captcha)
    check('captcha lifetime bounded to two minutes',0<redis('TTL',key)<=120)
    payload={'tenantId':'000000','username':'admin','password':CONFIG['adminPassword'],'uuid':uuid,'code':'definitely-wrong','clientId':CONFIG['clientId'],'grantType':'password'}
    check('wrong image captcha denied',request('/auth/login',payload=payload,encrypt=True).get('code')!=200)
    check('captcha consumed after failed attempt',redis('GET',key) is None)
    payload['code']=str(code)
    check('consumed captcha replay denied',request('/auth/login',payload=payload,encrypt=True).get('code')!=200)
    payload['uuid']='missing-challenge'
    check('missing captcha denied',request('/auth/login',payload=payload,encrypt=True).get('code')!=200)
    payload['grantType']='social'
    check('nonpassword grant denied',request('/auth/login',payload=payload,encrypt=True).get('code')!=200)
    expiring=request('/auth/code')['data']
    expiring_key='global:captcha_codes:'+expiring['uuid']
    redis('PEXPIRE',expiring_key,1); time.sleep(0.05)
    payload.update(uuid=expiring['uuid'],grantType='password')
    check('expired captcha denied',request('/auth/login',payload=payload,encrypt=True).get('code')!=200)

def main():
    existing=mysql("SELECT COUNT(*) FROM sys_tenant WHERE tenant_id IN('100001','100002');")
    if existing!='0': raise RuntimeError('Fixture tenants already exist; refusing to overwrite')
    mysql(fixture_sql())
    try:
        check('anonymous user list denied',request('/system/user/list').get('code')==401)
        check('unencrypted login denied',request('/auth/login',payload={}).get('code')==403)
        auth_boundaries()
        admin=login('000000','admin',CONFIG['adminPassword'])
        routers=request('/system/menu/getRouters',token=admin)
        check('Chinese dynamic route title preserved',routers.get('code')==200 and any(item.get('meta',{}).get('title')=='系统管理' for item in routers.get('data',[])))
        def route_nodes(items):
            for item in items:
                yield item
                yield from route_nodes(item.get('children',[]))
        check('upstream links and disabled consoles absent from live routes',all(
            not any(host in str(item.get('path',''))+' '+str(item.get('meta',{}).get('link','')) for host in ('gitee.com/dromara','github.com/dromara','plus-doc.dromara.org','ruoyi.vip'))
            and item.get('component') not in ('monitor/admin/index','monitor/snailjob/index')
            for item in route_nodes(routers.get('data',[]))))
        menu=request('/system/menu/1',token=admin)
        check('Chinese menu label preserved',menu.get('code')==200 and menu.get('data',{}).get('menuName')=='系统管理')
        dictionary=request('/system/dict/data/type/sys_normal_disable',token=admin)
        check('Chinese cached dictionary labels preserved',dictionary.get('code')==200 and {item.get('dictLabel') for item in dictionary.get('data',[])}=={'正常','停用'})
        tree=request('/demo/tree/list',token=admin)
        check('Chinese tree sample preserved',tree.get('code')==200 and any(item.get('treeName')=='测试数据权限' for item in tree.get('data',[])))
        identity=request('/system/user/getInfo',token=admin)
        check('Chinese admin nickname preserved',identity.get('code')==200 and identity.get('data',{}).get('user',{}).get('nickName')=='G-BOS 本地管理员')
        status=request('/integration/n8n/status',token=admin)
        expected_n8n=bool(re.search(r'(?m)^VIO_N8N_ENABLED=true$',(ROOT/'.local/gbos/backend.env').read_text(encoding='utf-8')))
        check('admin n8n follows explicit local opt-in; execution remains disabled',status.get('code')==200 and status['data']['enabled']==expected_n8n and status['data']['executionEnabled'] is False)
        a=login('100001','boundary_user',CONFIG['tenantAPassword'])
        b=login('100002','boundary_user',CONFIG['tenantBPassword'])
        login('100002','boundary_user',CONFIG['tenantAPassword'],expected=False)
        for tenant,token,own,other,marker in [('100001',a,100101,100201,'tenant-a-only'),('100002',b,100201,100101,'tenant-b-only')]:
            rows=request('/system/user/list',token=token)
            check('user list isolated '+tenant,rows.get('code')==200 and len(rows.get('rows',[]))==1 and str(rows['rows'][0]['userId'])==str(own))
            info=request('/system/user/getInfo',token=token)
            check('identity and role isolated '+tenant,info.get('code')==200 and str(info['data']['user']['userId'])==str(own) and 'system:user:add' not in info['data']['permissions'])
            check('own detail allowed '+tenant,request('/system/user/'+str(own),token=token).get('code')==200)
            cross=request('/system/user/'+str(other),token=token)
            check('cross tenant detail rejected '+tenant,cross.get('code')!=200 and not cross.get('data'))
            spoof=request('/system/user/list?tenantId='+('100002' if tenant=='100001' else '100001'),token=token)
            check('client tenant spoof ignored '+tenant,spoof.get('code')==200 and all(str(item['userId'])==str(own) for item in spoof.get('rows',[])))
            denied=request('/system/user',token=token,payload={'userName':'must_not_create','password':'unused-fixture-input'},encrypt=True)
            check('write permission denied '+tenant,denied.get('code')==403)
            check('ordinary tenant cannot invoke n8n '+tenant,request('/integration/n8n/status',token=token).get('code')==403)
            cache=request('/system/config/configKey/vio.validation.marker',token=token)
            check('same cache key isolated '+tenant,cache.get('code')==200 and cache.get('data')==marker)
        check('repeat cache read still isolated',request('/system/config/configKey/vio.validation.marker',token=a).get('data')=='tenant-a-only')
        check('logout succeeds',request('/auth/logout',token=a,method='POST').get('code')==200)
        check('logged out token denied',request('/system/user/list',token=a).get('code')==401)
    finally:
        cleanup()
        report={'checks':RESULTS,'passwordsAndTokens':'omitted','interfaceEncryption':'enabled','captcha':'enabled; challenge obtained locally from own test Redis'}
        (ROOT / '.local/gbos/live-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__':
    main()
