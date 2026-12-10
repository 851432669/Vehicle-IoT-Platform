import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {packageRelease} from '../package-release.mjs';
const commit='a'.repeat(40);
const values={commit,releaseId:commit+'-100-1',backendImage:'ghcr.io/example/gbos-backend@sha256:'+'1'.repeat(64),webImage:'ghcr.io/example/gbos-web@sha256:'+'2'.repeat(64)};
/** 发布包只能包含公开配置和摘要，不能打入运行凭据。 */
test('release contains immutable images, verifiable content and no private files',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'gbos-package-'));
 try{
  const output=path.join(root,'release');await packageRelease(output,values);
  const entries=await fs.readdir(output);assert(!entries.includes('secrets'));assert(!entries.includes('private'));
  for(const line of (await fs.readFile(path.join(output,'SHA256SUMS'),'utf8')).trim().split('\n')){
   const [digest,file]=line.split('  ');assert.equal(createHash('sha256').update(await fs.readFile(path.join(output,file))).digest('hex'),digest);
  }
  assert.match(await fs.readFile(path.join(output,'images.env'),'utf8'),/@sha256:/);
  const repair=await fs.readFile(path.join(output,'migrations','V025__repair_work_orders.sql'),'utf8');
  assert.match(repair,/uk_repair_active/);
  assert.match(repair,/gbos2:workorder:review/);
  const messagingMigration=await fs.readFile(path.join(output,'migrations','V024__direct_messages.sql'),'utf8');
  assert.match(messagingMigration,/CREATE TABLE IF NOT EXISTS gb2_direct_message/);
  assert.match(messagingMigration,/agent_reply TEXT/);
  for(const [name, table] of [
   ['V026__desktop_flash_records.sql', 'gb2_flash_record'],
   ['V027__account_applications.sql', 'gb2_account_application'],
   ['V028__support_tickets.sql', 'gb2_support_ticket'],
   ['V028__support_tickets.sql', 'gb2_support_reply'],
   ['V029__original_gbos_history.sql', 'gb2_original_signal_minute'],
   ['V029__original_gbos_history.sql', 'gb2_original_daily_report'],
   ['V030__vehicle_organizations.sql', 'gb2_vehicle_organization']
  ]){
   const migration=await fs.readFile(path.join(output,'migrations',name),'utf8');
   assert.ok(migration.includes(`CREATE TABLE IF NOT EXISTS ${table} (`));
  }
  assert.match(await fs.readFile(path.join(output,'migrations','V031__vehicle_organization_membership.sql'),'utf8'),/vehicle_org_id/);
  assert.match(await fs.readFile(path.join(output,'migrations','V032__vehicle_organization_sibling_names.sql'),'utf8'),/uq_vehicle_organization_sibling/);
  assert.match(await fs.readFile(path.join(output,'migrations','V033__original_signal_cos_storage.sql'),'utf8'),/cos_key/);
  assert.match(await fs.readFile(path.join(output,'migrations','V034__account_recoveries.sql'),'utf8'),/uk_account_recovery_pending/);
  assert.match(await fs.readFile(path.join(output,'migrations','V035__firmware_library.sql'),'utf8'),/uk_firmware_version/);
  assert.match(await fs.readFile(path.join(output,'migrations','V035__firmware_library.sql'),'utf8'),/gb2_firmware_organization/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
/** 生产HTTPS必须启用多路复用和会话复用，且只对指纹静态资源设置长期缓存。 */
test('production HTTPS enables transport reuse and immutable static assets',async()=>{
 const config=await fs.readFile(new URL('../https.conf',import.meta.url),'utf8');
 assert.match(config,/listen 443 ssl;[\s\S]*?\n    http2 on;/);
 assert.match(config,/ssl_session_cache shared:SSL:10m;/);
 assert.match(config,/ssl_session_timeout 1d;/);
 for(const location of ['/_next/static/','/portal/assets/']){
  const block=config.match(new RegExp(`location \\^~ ${location.replaceAll('/','\\/')} \\{([\\s\\S]*?)\\n    \\}`));
  assert.ok(block,`missing static location ${location}`);
  assert.match(block[1],/Cache-Control "public, max-age=31536000, immutable"/);
 }
 const api=config.match(/location \/api\/ \{([\s\S]*?)\n    \}/);
 assert.ok(api);assert.doesNotMatch(api[1],/max-age=31536000/);
});

/** 浮动标签和非法版本不能形成可部署发布包。 */
test('rejects mutable tags and invalid release IDs',async()=>{
 await assert.rejects(()=>packageRelease('unused',{...values,backendImage:'gbos-backend:latest'}));
 await assert.rejects(()=>packageRelease('unused',{...values,releaseId:'../invalid'}));
});

/** 随发布保存的评估也必须进入摘要，防止上传后被替换。 */
test('release checksum covers the supplied applicability assessment',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'gbos-review-'));
 try{
  const review=path.join(root,'review.json');await fs.writeFile(review,'{"statements":[]}\n');
  const output=path.join(root,'release');await packageRelease(output,{...values,reviewFile:review});
  const digest=createHash('sha256').update(await fs.readFile(review)).digest('hex');
  assert((await fs.readFile(path.join(output,'SHA256SUMS'),'utf8')).includes(digest+'  backend.vex.json'));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
