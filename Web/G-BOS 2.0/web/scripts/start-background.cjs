const fs=require('node:fs'),net=require('node:net'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),port=5175,local=path.join(root,'.local');fs.mkdirSync(local,{recursive:true});
// 后台启动唯一网页入口，不再启动旧3011或原5175源码。
const server=net.createServer();server.once('error',()=>{console.log('5175已占用，请直接打开现有页面');process.exitCode=1;});server.listen(port,'127.0.0.1',()=>server.close(()=>{const fd=fs.openSync(path.join(local,'web-5175.log'),'a');const p=spawn(process.execPath,[path.join(root,'scripts/start.mjs')],{cwd:root,env:{...process.env,PORT:String(port)},detached:true,windowsHide:true,stdio:['ignore',fd,fd]});p.unref();fs.closeSync(fd);fs.writeFileSync(path.join(local,'web-5175.pid'),String(p.pid));console.log('http://127.0.0.1:5175/');}));
