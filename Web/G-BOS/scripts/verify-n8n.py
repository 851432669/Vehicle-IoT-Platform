"""Actual local health and synthetic ZIP upload. Never starts analysis or sends messages."""
import importlib.util
import io
import json
import re
import secrets
import subprocess
import time
import urllib.request
import urllib.error
import zipfile
from pathlib import Path

spec=importlib.util.spec_from_file_location('own_gbos',Path(__file__).with_name('verify.py'))
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
check=v.check
test_batch=None
started=time.time()
filename='gbos-connection-test.zip'

def upload(batch,index,content,name=filename,token=None):
    boundary='gbos-test-'+secrets.token_hex(12)
    body=(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: application/zip\r\n\r\n').encode()+content+f'\r\n--{boundary}--\r\n'.encode()
    headers={'clientid':v.CONFIG['clientId'],'Content-Type':'multipart/form-data; boundary='+boundary}
    if token:headers['Authorization']='Bearer '+token
    request=urllib.request.Request(v.BASE+f'/integration/n8n/batches/{batch}/files/{index}',data=body,headers=headers,method='POST')
    try:response=v.OPENER.open(request,timeout=45)
    except urllib.error.HTTPError as e:response=e
    return json.loads(response.read())

def keys(pattern):
    cursor='0';result=[]
    while True:
        cursor,page=v.redis('SCAN',cursor,'MATCH',pattern,'COUNT',100)
        result.extend(key.decode() for key in page)
        if cursor==b'0':return result

def cleanup_batch():
    if not test_batch:return
    assert re.fullmatch('[0-9a-f]{32}',test_batch)
    # Only the just-created test batch, exact UUID/name/content/time and no execution marker.
    code='''import json,re,shutil,sys,zipfile
from pathlib import Path
batch,start=sys.argv[1],float(sys.argv[2]);assert re.fullmatch('[0-9a-f]{32}',batch)
root=Path('/data').resolve();target=(root/batch).resolve();assert target.parent==root
if target.exists():
 m=json.loads((target/'manifest.json').read_text());assert m['batch_id']==batch and m['count']==1 and m['created_at']>=start-2 and not (target/'started').exists()
 for item in m.get('files',{}).values():assert item['name']=='gbos-connection-test.zip'
 if (target/'0.zip').exists():
  with zipfile.ZipFile(target/'0.zip') as z:assert z.read('README.txt')==b'G-BOS synthetic connection check; no vehicle data.'
 shutil.rmtree(target)
print('OWN_SYNTHETIC_BATCH_REMOVED')
'''
    result=subprocess.run(['docker','exec','vcu-ingest','python','-c',code,test_batch,str(started)],capture_output=True,text=True,encoding='utf-8',timeout=20)
    check('own synthetic ingest files removed',result.returncode==0)
    for key in keys('*integration:n8n:legacy:*:'+test_batch):v.redis('DEL',key)
    check('own Redis ownership/receipt removed',not keys('*integration:n8n:legacy:*:'+test_batch))

def main():
    global test_batch
    check('fixture tenants not present',v.mysql("SELECT COUNT(*) FROM sys_tenant WHERE tenant_id IN('100001','100002')")=='0')
    baseline=subprocess.run([str(v.ROOT/'.local/platform-venv/Scripts/python.exe'),str(Path(__file__).with_name('audit-n8n-startup.py'))],capture_output=True,text=True,encoding='utf-8',timeout=40)
    check('fresh pre-test metadata baseline succeeded',baseline.returncode==0)
    before=json.loads((v.ROOT/'.local/gbos/task017-n8n-startup.json').read_text())
    v.mysql(v.fixture_sql())
    try:
        check('anonymous workflow health denied',v.request('/integration/n8n/status').get('code')==401)
        admin=v.login('000000','admin',v.CONFIG['adminPassword'])
        response=v.request('/integration/n8n/status',admin);check('real G-BOS workflow health accessible',response.get('code')==200)
        status=response['data']
        check('integration bound/enabled, execution disabled',status['enabled'] and status['tenantConfigured'] and not status['executionEnabled'])
        check('actual n8n and ingest reachable',status['ingestReachable'] and status['n8nReachable'])
        check('upload/ownership limits exposed',status['maxFiles']==150 and status['maxZipBytes']==10485760 and status['ownershipTtlSeconds']==86400)
        for count in [0,151]:check('invalid count rejected '+str(count),v.request('/integration/n8n/batches',admin,{'count':count}).get('code')!=200)
        result=v.request('/integration/n8n/batches',admin,{'count':1});check('real batch created',result.get('code')==200)
        test_batch=result['data']['batchId'];check('batch identifier valid',bool(re.fullmatch('[0-9a-f]{32}',test_batch)))
        check('own batch listed',any(row['batchId']==test_batch for row in v.request('/integration/n8n/batches',admin)['data']))
        check('unknown batch denied',v.request('/integration/n8n/batches/'+'f'*32,admin).get('code')==404)
        data=io.BytesIO()
        with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED) as archive:archive.writestr('README.txt','G-BOS synthetic connection check; no vehicle data.')
        content=data.getvalue()
        check('wrong file index denied',upload(test_batch,1,content,token=admin).get('code')!=200)
        check('wrong ZIP header denied',upload(test_batch,0,b'oops',token=admin).get('code')!=200)
        check('wrong ZIP suffix denied',upload(test_batch,0,content,name='test.txt',token=admin).get('code')!=200)
        result=upload(test_batch,0,content,token=admin);check('real synthetic ZIP uploaded',result.get('code')==200)
        check('upload receipt size matches',int(result['data']['size'])==len(content))
        row=v.request('/integration/n8n/batches/'+test_batch,admin)['data']
        check('ready status and receipt persisted',row['status']=='ready' and len(row['uploads'])==1 and row['uploads'][0]['name']==filename)
        check('duplicate ZIP denied before repeat write',upload(test_batch,0,content,token=admin).get('code')==409)
        for confirm in [False,True]:check('disabled execution denied '+str(confirm),v.request('/integration/n8n/batches/'+test_batch+'/start',admin,{'confirmExternalEffects':confirm}).get('code')==403)
        owner_keys=keys('*integration:n8n:legacy:batch:000000:'+test_batch)
        check('ownership stored in G-BOS dedicated Redis',len(owner_keys)==1 and 0<v.redis('TTL',owner_keys[0])<=86400)
        ordinary=v.login('100001','boundary_user',v.CONFIG['tenantAPassword'])
        for path in ['/status','/batches','/batches/'+test_batch]:check('ordinary tenant denied '+path,v.request('/integration/n8n'+path,ordinary).get('code')==403)
        check('ordinary tenant cannot create batch',v.request('/integration/n8n/batches',ordinary,{'count':1}).get('code')==403)
        check('ordinary tenant cannot upload',upload(test_batch,0,content,token=ordinary).get('code')==403)
        check('batch remains unsubmitted',v.request('/integration/n8n/batches/'+test_batch,admin)['data']['status']=='ready')
        audit=subprocess.run([str(v.ROOT/'.local/platform-venv/Scripts/python.exe'),str(Path(__file__).with_name('audit-n8n-startup.py'))],capture_output=True,text=True,encoding='utf-8',timeout=40)
        check('post-test metadata audit succeeded',audit.returncode==0)
        after=json.loads((v.ROOT/'.local/gbos/task017-n8n-startup.json').read_text())
        check('workflow/latest execution ID unchanged, no analysis triggered',after['workflowCount']==before['workflowCount'] and after['latestExecutionId']==before['latestExecutionId'])
    finally:
        cleanup_batch();v.cleanup()
        (v.ROOT/'.local/gbos/task017-n8n-results.json').write_text(json.dumps(v.RESULTS,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__':main()
