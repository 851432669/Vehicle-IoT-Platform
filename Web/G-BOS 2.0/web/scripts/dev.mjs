import{ensureBackend}from'./backend-runtime.mjs';
import{spawnSync,spawn}from'node:child_process';import path from'node:path';import{fileURLToPath}from'node:url';
/** 开发模式先刷新官网和大屏，再启动唯一的Next开发端口。 */
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
process.env.GBOS2_AVATAR_DIR=process.env.GBOS2_AVATAR_DIR||path.join(root,'.local/avatars');
process.env.GBOS2_SIMULATION_DIR=process.env.GBOS2_SIMULATION_DIR||path.join(root,'.local/simulation-v1');
await ensureBackend(root);
const result=spawnSync(process.execPath,['scripts/build.mjs','--static-only'],{cwd:root,stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);
const p=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','5175'],{cwd:path.join(root,'workspace'),stdio:'inherit',windowsHide:true});p.on('exit',code=>process.exit(code||0));
