import {rankCache} from "./rank-cache.ts";
import {createConnection} from "node:net";
import {spawn,type ChildProcessWithoutNullStreams} from "node:child_process";
import {createInterface} from "node:readline";
import {existsSync} from "node:fs";
import path from "node:path";
type Result={ids:number[];scores:number[];sparse:number};
let proc:ChildProcessWithoutNullStreams|undefined;
let pending:((r:Result|null)=>void)|undefined;
let queue=Promise.resolve();
function infer(input:string):Promise<Result|null>{
 const socket=process.env.GBOS2_BGE_SOCKET;
 if(socket)return new Promise(resolve=>{
   const client=createConnection({path:socket});
   let text="";
   client.setEncoding("utf8");
   client.setTimeout(85000,()=>client.destroy());
   client.once("connect",()=>client.write(input+"\n"));
   client.on("data",chunk=>{
     text+=chunk;
     if(text.length>65536){client.destroy();return}
     if(text.includes("\n")){
       try{resolve(JSON.parse(text))}catch{resolve(null)}
       client.destroy();
     }
   });
   client.once("error",()=>resolve(null));
   client.once("close",()=>resolve(null));
 });
 const home=process.env.GBOS2_BGE_HOME,script=process.env.GBOS2_BGE_SCRIPT;
 if(!home||!script||!existsSync(script)||!["encoder.onnx","rank.onnx","rank.json","tokenizer.json","sparse.pt"].every(f=>existsSync(path.join(home,f))))return Promise.resolve(null);
 if(!proc){
   const child=spawn(path.join(home,process.platform==="win32"?"runtime/Scripts/python.exe":"runtime/bin/python"),["-I",script],{cwd:home,windowsHide:true});
   proc=child;
   function close(){if(proc===child){proc=undefined;pending?.(null)}}
   child.on("error",close).on("exit",close);
   child.stdin.on("error",close);
   child.stderr.resume();
   createInterface({input:child.stdout}).on("line",line=>{
     if(proc!==child)return;
     try{pending?.(JSON.parse(line))}catch{pending?.(null)}
   });
 }
 const worker=proc;
 return new Promise(resolve=>{
   const timeout=setTimeout(()=>{worker.kill();proc=undefined;pending?.(null)},90000);
   pending=r=>{clearTimeout(timeout);pending=undefined;resolve(r)};
   worker.stdin.write(input+"\n");
 });
}
const ranked=rankCache(input=>{
 const next=queue.then(()=>infer(input));
 queue=next.then(()=>{},()=>{});
 return next.catch(()=>null);
});
export function localRank(q:string,texts:string[],bm:number[],tenant:string){
 return ranked(JSON.stringify({q:q.slice(0,500),texts,bm}),tenant);
}
