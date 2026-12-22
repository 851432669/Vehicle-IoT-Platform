"use client";
import {useState,useRef,useEffect} from "react";
import {describe} from "@/server/ai/protocol-tree";
import type {KnowledgeDoc} from "@/server/ai/rag";
type Parent={doc:KnowledgeDoc;parts:{id:string;content:string}[]};
export function ProtocolSource({id}:{id:string}){
 const focus=useRef<HTMLElement>(null);
 const [source,show]=useState<Parent>();
 const [notice,set]=useState("");
 useEffect(()=>{if(source&&focus.current){
   const parent=focus.current.parentElement;
   if(parent)parent.scrollTop=focus.current.offsetTop-20;
 }},[source]);
 return <details onToggle={async e=>{
   if(!e.currentTarget.open||source)return;
   set("读取原文中…");
   try{
     const r=await fetch("/api/ai/knowledge?part="+encodeURIComponent(id),{cache:"no-store"});
     if(!r.ok)throw Error();
     show((await r.json()).data);set("");
   }catch{set("该资料已移除或无权访问")}
 }}>
 <summary style={{cursor:"pointer",color:"var(--v-primary)"}}>定位协议原文与上下文</summary>
 {notice}
 {source&&<section style={{padding:12,overflowWrap:"anywhere",fontSize:13}}>
 <strong>{source.doc.source}　{source.doc.location}</strong>
 <p>{describe(source.doc.fit)||"未限定车型及版本"} · 第 {source.doc.part||1}/{source.parts.length} 片</p>
 <div style={{position:"relative",whiteSpace:"pre-wrap",maxHeight:320,overflow:"auto",lineHeight:1.75}}>
 {source.parts.map(part=>part.id===id?<mark ref={focus} key={part.id} style={{background:"#fff1ab"}}>{part.content}</mark>:<span key={part.id}>{part.content}</span>)}
 </div></section>}
 </details>
}
