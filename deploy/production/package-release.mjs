import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const source=path.dirname(fileURLToPath(import.meta.url));
/** 收集公开部署文件；凭据、数据和本机环境文件不进入发布包。 */
export async function packageRelease(output, values) {
  const {commit,releaseId,backendImage,webImage,reviewFile}=values;
  if(!/^[a-f0-9]{40}$/.test(commit)||!new RegExp('^'+commit+'-[0-9]+-[0-9]+$').test(releaseId))throw Error('Invalid release identity');
  const digest=/^[a-z0-9./_-]+@sha256:[a-f0-9]{64}$/;
  if(!digest.test(backendImage)||!digest.test(webImage))throw Error('Immutable image digests are required');
  await fs.mkdir(output,{recursive:false});
  const files=['compose.yml','compose.https.yml','nginx.conf','http.conf','https.conf','proxy.conf','init-secrets.mjs','backend.env.example','web.env.example','.env.example'];
  for(const name of files)await fs.copyFile(path.join(source,name),path.join(output,name));
  await fs.cp(path.join(source,'scripts'),path.join(output,'scripts'),{recursive:true});
  await fs.cp(path.join(source,'systemd'),path.join(output,'systemd'),{recursive:true});
  await fs.cp(path.join(source,'security'),path.join(output,'security'),{recursive:true});
  await fs.mkdir(path.join(output,'migrations'));
  for(const name of [
    'V018__can_reception.sql', 'V024__direct_messages.sql', 'V025__repair_work_orders.sql',
    'V026__desktop_flash_records.sql', 'V027__account_applications.sql', 'V028__support_tickets.sql',
    'V029__original_gbos_history.sql', 'V030__vehicle_organizations.sql',
    'V031__vehicle_organization_membership.sql', 'V032__vehicle_organization_sibling_names.sql',
    'V033__original_signal_cos_storage.sql', 'V034__account_recoveries.sql',
    'V035__firmware_library.sql'
  ]){
   await fs.copyFile(path.resolve(source,'../../Web/G-BOS 2.0/backend/src/main/resources/db/migration',name),path.join(output,'migrations',name));
  }
  // 随发布包保存当前镜像的限期评估，摘要同时覆盖该文件。
  if(reviewFile)await fs.copyFile(reviewFile,path.join(output,'backend.vex.json'));
  await fs.writeFile(path.join(output,'commit.txt'),commit+'\n');
  await fs.writeFile(path.join(output,'release.id'),releaseId+'\n');
  await fs.writeFile(path.join(output,'images.env'),`GBOS2_BACKEND_IMAGE=${backendImage}\nGBOS2_WEB_IMAGE=${webImage}\n`);
  await fs.writeFile(path.join(output,'release.json'),JSON.stringify({commit,releaseId,backendImage,webImage,createdAt:new Date().toISOString()},null,2)+'\n');
  const records=[];
  /** 递归计算公开文件摘要，部署前再次校验内容是否完整。 */
  async function hashDirectory(directory){
    for(const entry of (await fs.readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
      const file=path.join(directory,entry.name);
      if(entry.isDirectory())await hashDirectory(file);
      else records.push(createHash('sha256').update(await fs.readFile(file)).digest('hex')+'  '+path.relative(output,file).replaceAll('\\','/'));
    }
  }
  await hashDirectory(output);
  await fs.writeFile(path.join(output,'SHA256SUMS'),records.join('\n')+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 await packageRelease(path.resolve(process.argv[2]||'release'),{commit:process.env.GBOS2_RELEASE_SHA,releaseId:process.env.GBOS2_RELEASE_ID,backendImage:process.env.GBOS2_BACKEND_IMAGE,webImage:process.env.GBOS2_WEB_IMAGE,reviewFile:process.env.GBOS2_RELEASE_VEX_FILE});
}
