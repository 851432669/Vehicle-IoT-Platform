"""Own local demo integration checks; disposable fixtures only, no external G-BOS calls."""
import importlib.util
import json
import secrets
from pathlib import Path

spec = importlib.util.spec_from_file_location('local_checks', Path(__file__).with_name('verify.py'))
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)
check = v.check
marker = 'simcheck_' + secrets.token_hex(4)
created = {}

def ok(label, path, token, payload=None, method=None, encrypt=False):
    result = v.request(path, token, payload, method, encrypt)
    check(label, result.get('code') == 200)
    return result.get('data')

def denied(label, path, token=None, payload=None, method=None):
    check(label, v.request(path, token, payload, method).get('code') != 200)

def main():
    check('fixture tenants absent before test',v.mysql("SELECT COUNT(*) FROM sys_tenant WHERE tenant_id IN('100001','100002')") == '0')
    v.mysql(v.fixture_sql())
    try:
        v.mysql("INSERT INTO sys_role_menu(role_id,menu_id) VALUES(2101,910000),(2101,910001),(2101,910002),(2201,910000),(2201,910001);")
        denied('anonymous simulation read denied','/gbos/simulation')
        admin = v.login('000000','admin',v.CONFIG['adminPassword'])
        a = v.login('100001','boundary_user',v.CONFIG['tenantAPassword'])
        b = v.login('100002','boundary_user',v.CONFIG['tenantBPassword'])
        state = ok('synthetic snapshot accessible','/gbos/simulation',a)
        check('all ten resource datasets seeded',state['mode']=='simulation' and all(state[k] for k in ('vehicles','positions','energy','charging','alarms','maintenance','faults','terminals','personnel','telemetry')))
        check('three days of six vehicle tracks',len(state['vehicles'])==6 and len(state['positions'])==1314 and len(state['energy'])==18)
        other = ok('second tenant can read its own data','/gbos/simulation?tenantId=100001',b)
        check('client tenant spoof does not select another dataset',all(x['id'].startswith('SIM-100002-') for x in other['vehicles']))
        denied('read-only tenant cannot create mock records','/gbos/simulation/personnel',b,{'name':'模拟员','job':'调度员','status':'在岗'})
        denied('other tenant record ID cannot be edited','/gbos/simulation/vehicles/'+other['vehicles'][0]['id'],a,{'name':'bad'},'PUT')
        denied('client tenant field rejected','/gbos/simulation/personnel',a,{'name':'模拟员','job':'调度员','status':'在岗','tenantId':'100002'})
        denied('out of range SOC rejected','/gbos/simulation/vehicles/'+state['vehicles'][0]['id'],a,{'soc':101},'PUT')
        denied('bound seeded vehicle deletion rejected','/gbos/simulation/vehicles/'+state['vehicles'][0]['id'],a,method='DELETE')
        person=ok('mock personnel created','/gbos/simulation/personnel',a,{'name':'模拟测试员','job':'调度员','status':'在岗'})
        terminal=ok('mock terminal created','/gbos/simulation/terminals',a,{'name':'模拟测试终端','serial':marker,'status':'在线','version':'测试1.0'})
        vehicle=ok('mock vehicle created and associated','/gbos/simulation/vehicles',a,{'plate':marker,'name':'模拟测试车辆','model':'测试纯电','status':'停驶','soc':50,'mileage':100,'terminalId':terminal['id'],'personId':person['id']})
        current=ok('snapshot read after writes','/gbos/simulation',a)
        check('vehicle-terminal reverse link persisted',next(x for x in current['terminals'] if x['id']==terminal['id'])['vehicleId']==vehicle['id'])
        ok('mock vehicle update','/gbos/simulation/vehicles/'+vehicle['id'],a,{'name':'模拟更新车辆'},'PUT')
        denied('duplicate plate rejected','/gbos/simulation/vehicles',a,{'plate':marker,'name':'重复','model':'测试','status':'停驶'})
        plan={'vehicleId':vehicle['id'],'date':'2026-10-14','station':'模拟站','startTime':'2026-10-14 08:00','endTime':'2026-10-14 09:00','energyKwh':30,'startSoc':20,'endSoc':80,'status':'待充电'}
        charge=ok('mock charging plan created','/gbos/simulation/charging',a,plan)
        denied('charging cannot skip directly to finished','/gbos/simulation/actions',a,{'action':'finishCharging','id':charge['id']})
        ok('mock charging started','/gbos/simulation/actions',a,{'action':'startCharging','id':charge['id']})
        ok('mock charging finished','/gbos/simulation/actions',a,{'action':'finishCharging','id':charge['id']})
        check('charging duration derived from timestamps',charge['durationMinutes']==60)
        denied('invalid charging time rejected','/gbos/simulation/charging/'+charge['id'],a,{'endTime':'2026-10-14 07:00'},'PUT')
        job=ok('maintenance created','/gbos/simulation/maintenance',a,{'vehicleId':vehicle['id'],'date':'2026-10-14','name':'模拟检查','status':'待处理','cost':0})
        ok('maintenance completed','/gbos/simulation/actions',a,{'action':'finishMaintenance','id':job['id']})
        ok('alarm acknowledged','/gbos/simulation/actions',a,{'action':'ackAlarm','id':state['alarms'][0]['id']})
        persisted=ok('writes persist across separate request','/gbos/simulation',a)
        check('alarm and maintenance statuses stored',next(x for x in persisted['alarms'] if x['id']==state['alarms'][0]['id'])['status']=='已确认' and next(x for x in persisted['maintenance'] if x['id']==job['id'])['status']=='已完成')
        check('database contains tenant-scoped mock state',v.mysql("SELECT COUNT(*) FROM gbos_simulation_state WHERE tenant_id IN('100001','100002')")=='2')
        for resource, record in [('maintenance',job),('charging',charge)]: ok('mock '+resource+' deleted','/gbos/simulation/'+resource+'/'+record['id'],a,method='DELETE')
        ok('terminal detached symmetrically','/gbos/simulation/vehicles/'+vehicle['id'],a,{'terminalId':''},'PUT')
        for resource,record in [('vehicles',vehicle),('terminals',terminal),('personnel',person)]: ok('mock '+resource+' deleted','/gbos/simulation/'+resource+'/'+record['id'],a,method='DELETE')
        # Actual local RBAC, through the same endpoints used by the new frontend.
        ok('real organization created','/system/dept',admin,{'deptName':marker,'parentId':'103','orderNum':1,'status':'0'})
        created['dept']=v.mysql("SELECT dept_id FROM sys_dept WHERE tenant_id='000000' AND dept_name='"+marker+"' AND del_flag='0'")
        role={'roleName':marker,'roleKey':marker,'roleSort':2,'dataScope':'1','menuIds':[910000,910001],'menuCheckStrictly':True,'deptCheckStrictly':True,'status':'0'}
        ok('real role created','/system/role',admin,role)
        created['role']=v.mysql("SELECT role_id FROM sys_role WHERE tenant_id='000000' AND role_key='"+marker+"' AND del_flag='0'")
        ok('real custom department scope saved','/system/role/dataScope',admin,{'roleId':created['role'],'dataScope':'2','deptIds':[created['dept']]},method='PUT')
        departments=ok('real custom department scope read back','/system/role/deptTree/'+created['role'],admin)
        check('selected role department persisted',created['dept'] in [str(x) for x in departments.get('checkedKeys',[])])
        password=secrets.token_hex(10)
        user={'userName':marker,'nickName':'模拟权限测试账号','password':password,'deptId':created['dept'],'roleIds':[created['role']],'userType':'sys_user','status':'0'}
        ok('real user created with encrypted request','/system/user',admin,user,encrypt=True)
        created['user']=v.mysql("SELECT user_id FROM sys_user WHERE tenant_id='000000' AND user_name='"+marker+"' AND del_flag='0'")
        reader=v.login('000000',marker,password)
        ok('real viewer role reads simulation','/gbos/simulation',reader)
        denied('real viewer role cannot write simulation','/gbos/simulation/personnel',reader,{'name':'模拟员','job':'调度员','status':'在岗'})
        denied('real viewer role cannot list users','/system/user/list',reader)
        ok('real user details accessible to admin','/system/user/'+created['user'],admin)
        user.pop('password');user.update({'userId':created['user'],'nickName':'模拟权限测试账号更新'})
        ok('real user edited','/system/user',admin,user,method='PUT',encrypt=True)
        role.update({'roleId':created['role'],'menuIds':[910000,910001,910002]})
        ok('real role permissions edited','/system/role',admin,role,method='PUT')
        reader=v.login('000000',marker,password)
        row=ok('updated real role can write','/gbos/simulation/personnel',reader,{'name':'模拟权限测试员','job':'调度员','status':'在岗'})
        ok('updated real role can delete own mock record','/gbos/simulation/personnel/'+row['id'],reader,method='DELETE')
        new_password=secrets.token_hex(10)
        ok('real password reset encrypted','/system/user/resetPwd',admin,{'userId':created['user'],'password':new_password},method='PUT',encrypt=True)
        v.login('000000',marker,new_password)
        ok('real organization edited','/system/dept',admin,{'deptId':created['dept'],'deptName':marker,'parentId':'103','orderNum':2,'status':'0'},method='PUT')
        denied('organization with users cannot be deleted','/system/dept/'+created['dept'],admin,method='DELETE')
        for resource in ('user','role','dept'): ok('real '+resource+' fixture deleted','/system/'+resource+'/'+created[resource],admin,method='DELETE')
    finally:
        v.mysql("DELETE FROM gbos_simulation_state WHERE tenant_id IN('100001','100002')")
        for key,table,idfield in [('user','sys_user','user_id'),('role','sys_role','role_id'),('dept','sys_dept','dept_id')]:
            if created.get(key):
                idvalue=created[key]
                if key=='user':v.mysql('DELETE FROM sys_user_role WHERE user_id='+idvalue+';DELETE FROM sys_user_post WHERE user_id='+idvalue)
                if key=='role':v.mysql('DELETE FROM sys_role_menu WHERE role_id='+idvalue+';DELETE FROM sys_role_dept WHERE role_id='+idvalue)
                v.mysql('DELETE FROM '+table+' WHERE '+idfield+'='+idvalue+" AND tenant_id='000000'")
        v.cleanup()
        (v.ROOT/'.local/gbos/task016-live-results.json').write_text(json.dumps(v.RESULTS,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__': main()
