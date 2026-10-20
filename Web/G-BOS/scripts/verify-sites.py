"""Live two-site isolation and aggregate-only traffic checks. No secret output."""
import importlib.util
import json
import time
import urllib.request
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
def module(name, path):
    spec=importlib.util.spec_from_file_location(name,path); value=importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value
total=module('total_test',ROOT/'scripts/verify-local-platform.py')
gbos=module('gbos_test',ROOT/'Web/G-BOS/scripts/verify.py')
key=(ROOT/'.local/gbos/metrics-token').read_text().strip()
ingest=(ROOT/'.local/gbos/traffic-token').read_text().strip()
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
checks=[]
def check(name, ok):
    checks.append({'check':name,'passed':bool(ok)}); print(('PASS ' if ok else 'FAIL ')+name)
    if not ok: raise AssertionError(name)
def raw(url,headers=None,payload=None):
    data=None if payload is None else json.dumps(payload).encode()
    merged={'Content-Type':'application/json'}; merged.update(headers or {})
    try: response=opener.open(urllib.request.Request(url,headers=merged,data=data),timeout=15)
    except urllib.error.HTTPError as e: response=e
    body=response.read()
    try: parsed=json.loads(body)
    except (ValueError,UnicodeDecodeError): parsed={}
    return response.status,parsed
def sample(): return raw('http://127.0.0.1:8081/ops/metrics',{'X-Site-Metrics-Key':key})[1]['data']

def main():
    old_token=new_token=None
    try:
        for port in (5173,5174): check('independent frontend available '+str(port),raw('http://127.0.0.1:'+str(port))[0]==200)
        check('metrics anonymous access refused',raw('http://127.0.0.1:8081/ops/metrics')[0]==403)
        check('metrics wrong key refused',raw('http://127.0.0.1:8081/ops/metrics',{'X-Site-Metrics-Key':'wrong'})[0]==403)
        check('collector key cannot read metrics',raw('http://127.0.0.1:8081/ops/metrics',{'X-Site-Metrics-Key':ingest})[0]==403)
        check('readonly observer key cannot write traffic',raw('http://127.0.0.1:8081/ops/traffic',{'X-Traffic-Ingest-Key':key},{'status':200,'responseBytes':1,'elapsedNanos':1})[0]==403)
        expected={'siteId','sampleStartedAt','collectedAt','requests','responseBytes','statuses2xx','statuses4xx','statuses5xx','meanLatencyMs','uptimeSeconds','frontendRequests','apiRequests'}
        check('metrics response contains only aggregate whitelist',set(sample())==expected)
        check('total console anonymous access refused',total.request('/ops/sites/gbos').get('code')==401)
        old_token=total.login('000000','admin',total.CONFIG['adminPassword'])
        new_token=gbos.login('000000','admin',gbos.CONFIG['adminPassword'])
        check('total session cannot log into G-BOS',gbos.request('/system/user/getInfo',token=old_token).get('code')!=200)
        check('G-BOS session cannot log into total console',total.request('/system/user/getInfo',token=new_token).get('code')!=200)
        check('business session cannot read privileged metrics',raw('http://127.0.0.1:8081/ops/metrics',{'Authorization':'Bearer '+new_token})[0]==403)
        check('observer credential has no business identity',raw('http://127.0.0.1:8081/system/user/getInfo',{'X-Site-Metrics-Key':key,'clientid':gbos.CONFIG['clientId']})[1].get('code')==401)
        result=total.request('/ops/sites/gbos',token=old_token)
        check('total can read G-BOS aggregate through dedicated channel',result.get('code')==200 and set(result.get('data',{}))==expected)
        before=sample()
        marker='local-privacy-fixture-do-not-forward'
        for suffix in ('/','/login','/workspace/tracking'):
            raw('http://127.0.0.1:5174'+suffix+'?fixture='+marker)
        gbos.request('/system/user/getInfo',token=new_token)
        for _ in range(30):
            after=sample()
            if after['frontendRequests']>=before['frontendRequests']+3: break
            time.sleep(.2)
        check('real frontend GET traffic counted',after['frontendRequests']>=before['frontendRequests']+3)
        check('real business API traffic counted',after['apiRequests']>=before['apiRequests']+1)
        check('output bytes counted without body storage',after['responseBytes']>before['responseBytes'])
        forwarded=total.request('/ops/sites/gbos',token=old_token)['data']
        check('raw URL marker never appears in metrics',marker not in json.dumps(forwarded))
        check('business secrets not present in forwarded aggregates',all(value not in json.dumps(forwarded) for value in (key,ingest,new_token,old_token,gbos.CONFIG['adminPassword'])))
        # Framework fixture gets a role without ops:site:view; never business admin.
        if total.mysql("SELECT COUNT(*) FROM sys_tenant WHERE tenant_id IN('100001','100002');")!='0': raise RuntimeError('Fixture tenants already exist; preserve existing data')
        total.mysql(total.fixture_sql())
        try:
            viewer=total.login('100001','boundary_user',total.CONFIG['tenantAPassword'])
            check('ordinary total user cannot read ops metrics',total.request('/ops/sites/gbos',token=viewer).get('code')==403)
        finally: total.cleanup()
    finally:
        if old_token:
            try: total.request('/auth/logout',token=old_token,method='POST')
            except Exception: pass
        if new_token:
            try: gbos.request('/auth/logout',token=new_token,method='POST')
            except Exception: pass
        (ROOT/'.local/gbos/task014-sites-validation.json').write_text(json.dumps({'checks':checks,'privateValues':'omitted'},indent=2),encoding='utf-8')
if __name__=='__main__': main()
