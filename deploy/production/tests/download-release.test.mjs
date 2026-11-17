import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../scripts/download-release.sh',import.meta.url));
const commit='a'.repeat(40);
const options={skip:process.platform==='win32'?'Run with the Linux delivery checks':false};

/** 模拟GitHub，只验证可信工作流日志与附件绑定，不接触账户或服务器。 */
async function fixture(mode){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'gbos-download-'));
 const payload=path.join(root,'payload'),bin=path.join(root,'bin');await fs.mkdir(payload);await fs.mkdir(bin);
 await fs.writeFile(path.join(payload,'commit.txt'),commit+'\n');
 const digest=createHash('sha256').update(commit+'\n').digest('hex');
 await fs.writeFile(path.join(payload,'SHA256SUMS'),digest+'  commit.txt\n');
 execFileSync('zip',['-qr',path.join(root,'bundle.zip'),'.'],{cwd:payload});
 const archiveHash=createHash('sha256').update(await fs.readFile(path.join(root,'bundle.zip'))).digest('hex');
 await fs.writeFile(path.join(root,'hash'),mode==='tampered'?'0'.repeat(64):archiveHash);
 await fs.writeFile(path.join(root,'run.json'),JSON.stringify({conclusion:'success',event:'workflow_dispatch',head_branch:mode==='wrong-source'?'dev':'master',path:'.github/workflows/release.yml',head_sha:commit,run_attempt:1}));
 await fs.writeFile(path.join(bin,'gh'),`#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path'),a=process.argv.slice(2),root=process.env.RELEASE_FIXTURE;
if(a[0]==='api')process.stdout.write(a[1].includes('/contents/')?Buffer.from('0.2.0\\n').toString('base64'):fs.readFileSync(path.join(root,'run.json')));
else if(a[0]==='release'&&a[1]==='download')fs.copyFileSync(path.join(root,'bundle.zip'),a[a.indexOf('--output')+1]);
else if(a[0]==='run'&&a[1]==='view')console.log('images upload 2026-11-17T00:00:00Z GBOS_RELEASE_BUNDLE_SHA256='+fs.readFileSync(path.join(root,'hash'),'utf8'));
else process.exit(2);
`,{mode:0o755});
 return {root,output:path.join(root,'release'),env:{...process.env,RELEASE_FIXTURE:root,PATH:bin+path.delimiter+process.env.PATH}};
}

async function check(mode,body){
 const value=await fixture(mode);
 try{await body(value);}finally{
  assert.equal(path.dirname(value.root),path.resolve(os.tmpdir()));
  assert(path.basename(value.root).startsWith('gbos-download-'));
  await fs.rm(value.root,{recursive:true,force:true});
 }
}

test('release download checks workflow provenance, archive digest and inner commit',options,async()=>{
 await check('valid',async value=>{
  const output=execFileSync('bash',[script,'owner/repo','100',value.output],{env:value.env,encoding:'utf8'});
  assert.match(output,/Verified release bundle/);
  assert.equal(await fs.readFile(path.join(value.output,'commit.txt'),'utf8'),commit+'\n');
 });
});

test('release download rejects a non-master source before extraction',options,async()=>{
 await check('wrong-source',async value=>{
  assert.throws(()=>execFileSync('bash',[script,'owner/repo','100',value.output],{env:value.env,stdio:'pipe'}),error=>error.stderr.toString().includes('successful approved master'));
  await assert.rejects(fs.access(value.output));
 });
});

test('release download rejects a replaced archive before extraction',options,async()=>{
 await check('tampered',async value=>{
  assert.throws(()=>execFileSync('bash',[script,'owner/repo','100',value.output],{env:value.env,stdio:'pipe'}),error=>error.stderr.toString().includes('archive digest mismatch'));
  await assert.rejects(fs.access(value.output));
 });
});
