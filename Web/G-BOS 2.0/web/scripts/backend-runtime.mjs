import fs from 'node:fs';import net from 'node:net';import path from 'node:path';import {spawn}from'node:child_process';
/** 仅本机私有配置存在时复用已部署的GBOS2运行包；不修改配置、数据库或执行迁移。 */
export async function ensureBackend(root){
 const local=path.join(root,'.local'),config=path.join(local,'backend-launch.json');if(!fs.existsSync(config))return;
 const settings=JSON.parse(fs.readFileSync(config,'utf8'));
 const ready=()=>new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port:settings.port});socket.setTimeout(1000);socket.once('connect',()=>{socket.destroy();resolve(true)});socket.once('error',()=>{socket.destroy();resolve(false)});socket.once('timeout',()=>{socket.destroy();resolve(false)});});
 if(await ready())return;
 const log=fs.openSync(path.join(local,'backend.log'),'a');const child=spawn(settings.java,['-Xms128m','-Xmx768m','-jar',path.join(local,'backend.jar')],{cwd:local,env:{...process.env,...settings.env},detached:true,windowsHide:true,stdio:['ignore',log,log]});child.unref();fs.closeSync(log);fs.writeFileSync(path.join(local,'backend.pid'),String(child.pid));
 for(let attempt=0;attempt<90;attempt++){if(await ready())return;await new Promise(resolve=>setTimeout(resolve,500));}
 throw Error('业务后端启动未完成，请查看.local/backend.log并确认独立数据库和Redis已运行');
}
