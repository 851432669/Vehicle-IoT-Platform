"""Configure the existing IDEA project while IDEA is closed; back up first."""
import json
import shutil
import subprocess
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def save(tree, path):
    ET.indent(tree)
    tree.write(path, encoding='utf-8', xml_declaration=True)

def option(parent, name, value):
    item = parent.find("option[@name='"+name+"']")
    if item is None:
        item = ET.SubElement(parent, 'option', name=name)
    item.set('value',value)

def main():
    processes = subprocess.run(['tasklist','/FI','IMAGENAME eq idea64.exe','/FO','CSV','/NH'],capture_output=True)
    if b'idea64.exe' in processes.stdout.lower():
        raise RuntimeError('Close IDEA before modifying project configuration')
    idea = ROOT/'.idea'
    if not (idea/'misc.xml').exists():
        raise RuntimeError('Existing repository IDEA project required')
    backup = ROOT/'.local'/('idea-usability-'+datetime.now().strftime('%Y%m%d-%H%M%S'))
    backup.mkdir(parents=True)
    shutil.copytree(idea,backup/'idea')
    old_run = ROOT/'.run/DromaraApplication-Local.run.xml'
    if old_run.exists():
        shutil.copy2(old_run,backup/old_run.name)
    iml = idea/'Vehicle-IoT-Platform.iml'
    tree = ET.parse(iml)
    manager = tree.getroot().find("component[@name='NewModuleRootManager']")
    content = manager.find('content')
    content.set('url','file://$PROJECT_DIR$')
    excluded = ['.local','.git','.idea','logs','out','Web/frontend/node_modules','Web/frontend/dist','Web/frontend/coverage']
    for relative in excluded:
        url='file://$PROJECT_DIR$/'+relative
        if not any(item.get('url')==url for item in content.findall('excludeFolder')):
            ET.SubElement(content,'excludeFolder',url=url)
    save(tree,iml)
    # Do not clear valid Maven models/build caches: that forces a costly reimport.
    workspace = ET.parse(idea/'workspace.xml')
    manager = workspace.getroot().find("component[@name='RunManager']")
    for run in list(manager.findall('configuration')):
        if run.get('name') in ('DromaraApplication','MonitorAdminApplication','SnailJobServerApplication','Vehicle IoT - Dev'):
            manager.remove(run)
    manager.set('selected','Application.Vehicle IoT - Dev')
    dashboard=workspace.getroot().find("component[@name='RunDashboard']")
    if dashboard is not None:
        types=dashboard.find("option[@name='configurationTypes']/set")
        if types is not None and not any(item.get('value')=='Application' for item in types):
            ET.SubElement(types,'option',value='Application')
    save(workspace,idea/'workspace.xml')
    encodings = idea/'encodings.xml'
    tree = ET.parse(encodings) if encodings.exists() else ET.ElementTree(ET.Element('project',version='4'))
    component = tree.getroot().find("component[@name='Encoding']")
    if component is None:
        component=ET.SubElement(tree.getroot(),'component',name='Encoding')
    project = component.find("file[@url='PROJECT']")
    if project is None:
        project=ET.SubElement(component,'file',url='PROJECT')
    project.set('charset','UTF-8')
    save(tree,encodings)
    env = {}
    for line in (ROOT/'.local/platform/backend.env').read_text(encoding='utf-8-sig').splitlines():
        name, value = line.split('=',1)
        env[name]=value
    component=ET.Element('component',name='ProjectRunConfigurationManager')
    run=ET.SubElement(component,'configuration',default='false',name='Vehicle IoT - Dev',type='Application',factoryName='Application')
    ET.SubElement(run,'module',name='ruoyi-admin')
    options={'MAIN_CLASS_NAME':'org.dromara.DromaraApplication','SHORTEN_COMMAND_LINE':'ARGS_FILE','ALTERNATIVE_JRE_PATH':'ms-21','ALTERNATIVE_JRE_PATH_ENABLED':'true','WORKING_DIRECTORY':'$PROJECT_DIR$/Web/backend','PROGRAM_PARAMETERS':'--spring.profiles.active=dev','VM_PARAMETERS':'-Xms128m -Xmx768m -Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 -Dsun.stderr.encoding=UTF-8'}
    for name,value in options.items():
        option(run,name,value)
    envs=ET.SubElement(run,'envs')
    for name,value in env.items():
        ET.SubElement(envs,'env',name=name,value=value)
    ET.SubElement(ET.SubElement(run,'method',v='2'),'option',name='Make',enabled='true')
    run_dir=idea/'runConfigurations'
    run_dir.mkdir(exist_ok=True)
    save(ET.ElementTree(component),run_dir/'Vehicle_IoT_Dev.xml')
    report={'backup':str(backup.relative_to(ROOT)),'excludedDirectories':excluded,'mainClass':options['MAIN_CLASS_NAME'],'runType':'Application','jdk':'ms-21','shortenCommandLine':'ARGS_FILE','existingMavenCaches':'preserved','IDEHeap':'unchanged','IDEADebugInteraction':'unverified'}
    (ROOT/'.local/platform/idea-usability.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print('IDEA_LOCAL_CONFIG_OK; BACKUP='+str(backup.relative_to(ROOT))+'; EXCLUDES='+str(len(excluded))+'; PRIVATE_ENV_VALUES_OMITTED')

if __name__=='__main__':
    main()
