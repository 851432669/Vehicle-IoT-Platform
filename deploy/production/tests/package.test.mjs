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
 }finally{await fs.rm(root,{recursive:true,force:true});}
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
