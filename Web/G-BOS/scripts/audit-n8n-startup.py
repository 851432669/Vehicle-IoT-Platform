"""Read-only aggregate inspection of the stopped old n8n volume; no database export."""
import json
import subprocess
from pathlib import Path

CODE = '''import sqlite3,json
c=sqlite3.connect("file:/audit/database.sqlite?mode=ro",uri=True)
types=set();alltypes=set();active=0
for flag,nodes in c.execute("select active,nodes from workflow_entity"):
 if flag:
  active+=1
  for node in json.loads(nodes or "[]"):
   kind=node.get("type","")
   if not node.get("disabled",False):alltypes.add(kind)
   if not node.get("disabled",False) and any(term in kind.lower() for term in ["trigger","webhook","cron","interval","imap","poll"]):types.add(kind)
print(json.dumps({"workflowCount":c.execute("select count(*) from workflow_entity").fetchone()[0],"activeCount":active,"activeTriggerTypes":sorted(types),"activeNodeTypes":sorted(alltypes),"latestExecutionId":str(c.execute("select max(cast(id as integer)) from execution_entity").fetchone()[0]),"executionCounts":dict(c.execute("select status,count(*) from execution_entity group by status").fetchall())}))
'''

if __name__ == '__main__':
    result=subprocess.run(['docker','run','--rm','--pull','never','--network','none','--read-only','--mount','type=volume,src=n8n_data,dst=/audit,readonly','--entrypoint','python','vcu-ingest:disk-v1','-c',CODE],capture_output=True,text=True,encoding='utf-8',timeout=30)
    if result.returncode:
        raise RuntimeError('Old n8n metadata inspection failed; no private output included')
    data=json.loads(result.stdout)
    allowed={'n8n-nodes-base.executeWorkflowTrigger','n8n-nodes-base.formTrigger','n8n-nodes-base.webhook'}
    passive={'n8n-nodes-base.'+name for name in ['code','compression','dataTable','executeWorkflow','extractFromFile','gmail','httpRequest','if','merge','splitInBatches']}
    safe=set(data['activeNodeTypes']).issubset(allowed|passive) and set(data['activeTriggerTypes']).issubset(allowed) and all(key in {'success','error','canceled','crashed'} or count==0 for key,count in data['executionCounts'].items())
    data['safeToRestoreWithoutSubmitting']=safe
    output=Path(__file__).resolve().parents[3]/'.local/gbos/task017-n8n-startup.json'
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(data,indent=2),encoding='utf-8')
    print(json.dumps(data,ensure_ascii=False))
    if not safe: raise RuntimeError('Automatic triggers or pending execution detected; do not start old n8n')
