import {spawnSync} from 'node:child_process';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
/** 每个前端独立编译，最终由工作台服务器以同一端口提供静态产物。 */
function run(folder,args){const result=spawnSync(process.execPath,args,{cwd:path.join(root,folder),stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);}
run('portal',['node_modules/vue-tsc/bin/vue-tsc.js','--noEmit']);
run('portal',['node_modules/vite/bin/vite.js','build','--config','vite.unified.config.ts']);
run('globe',['scripts/build.mjs']);
for(const name of ['portal','globe']){const target=path.resolve(root,'workspace/public',name);if(path.dirname(target)!==path.resolve(root,'workspace/public'))throw Error('Invalid output directory');fs.rmSync(target,{recursive:true,force:true});}
fs.cpSync(path.join(root,'portal/dist'),path.join(root,'workspace/public/portal'),{recursive:true});
fs.cpSync(path.join(root,'globe/public/agent-cockpit'),path.join(root,'workspace/public/globe'),{recursive:true});
if(!process.argv.includes('--static-only')){run('workspace',['node_modules/eslint/bin/eslint.js']);run('workspace',['node_modules/next/dist/bin/next','build']);}
