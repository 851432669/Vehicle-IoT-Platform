"""Opt in this local G-BOS adapter only. Execution and external effects remain disabled."""
import argparse
import re
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--tenant',default='000000')
    args=parser.parse_args()
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}',args.tenant):raise ValueError('Invalid tenant identifier')
    site=Path(__file__).resolve().parent.parent
    local=site.parents[1]/'.local/gbos'
    env=local/'backend.env'
    if not env.exists():raise RuntimeError('Prepare the private G-BOS development environment first')
    backup=local/'backend.env.before-task017'
    if not backup.exists():shutil.copyfile(env,backup)
    settings={'VIO_N8N_ENABLED':'true','VIO_N8N_EXECUTION_ENABLED':'false','VIO_N8N_TENANT_ID':args.tenant,'VIO_N8N_INGEST_BASE_URL':'http://127.0.0.1:8766','VIO_N8N_BASE_URL':'http://127.0.0.1:5678'}
    text=env.read_text(encoding='utf-8')
    for key,value in settings.items():
        pattern=r'(?m)^'+key+r'=.*$'
        text=re.sub(pattern,key+'='+value,text) if re.search(pattern,text) else text+'\n'+key+'='+value+'\n'
    env.write_text(text,encoding='utf-8')
    path=site/'backend/.idea/runConfigurations/G_BOS_Dev.xml'
    if path.exists():
        tree=ET.parse(path);envs=tree.find('.//envs')
        if envs is not None:
            for key,value in settings.items():
                node=next((n for n in envs if n.get('name')==key),None)
                if node is None:node=ET.SubElement(envs,'env',name=key)
                node.set('value',value)
            ET.indent(tree);tree.write(path,encoding='utf-8',xml_declaration=True)
    print('GBOS_LOCAL_N8N_ENABLED; execution disabled; private settings preserved')
