"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { navTree, type NavGroup } from "./data";
import { api, useBackendMode } from "./business-api";
type Node={title:string;key:string;children?:Node[]};
function groups(items:NavGroup[],prefix:string):Node[]{return items.flatMap((group,i)=>group.title?[{title:group.title,key:prefix+"/"+i,children:[...(group.items||[]).map(item=>({...item,key:item.path})),...groups(group.subs||[],prefix+"/"+i)]}]:[...(group.items||[]).map(item=>({...item,key:item.path})),...groups(group.subs||[],prefix+"/"+i)]);}
const demoNodes:Node[]=navTree.filter(section=>section.title!=="监控中心").map(section=>({title:section.title,key:section.title,children:groups(section.groups,section.title)}));
const keys=(node:Node):string[]=>[node.key,...(node.children||[]).flatMap(keys)];

export function PermissionTree({value,onChange}:{value:string;onChange:(value:string)=>void}) {
  useLocale();
  const backend=useBackendMode();
  const [serverNodes,setServerNodes]=useState<Node[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{if(!backend)return;api<{id:number;label:string;children?:unknown[]}[]>("/system/menu/treeselect").then(items=>{function convert(values:typeof items):Node[]{return values.map(value=>({title:value.label,key:String(value.id),children:value.children?convert(value.children as typeof items):undefined}));}setServerNodes(convert(items));}).catch(failure=>setError(String(failure)));},[backend]);
  const nodes=backend?serverNodes:demoNodes;
  const all=nodes.flatMap(keys);
  const [expanded,setExpanded]=useState<string[]>([]),[linked,setLinked]=useState(true);
  const selected=value.split(",").filter(Boolean);
  function toggle(node:Node,checked:boolean){const affected=linked?keys(node):[node.key];let next=checked?[...new Set([...selected,...affected])]:selected.filter(key=>!affected.includes(key));if(linked){function parents(node:Node){node.children?.forEach(parents);if(node.children?.length){if(node.children.every(child=>next.includes(child.key)))next=[...new Set([...next,node.key])];else next=next.filter(key=>key!==node.key);}}nodes.forEach(parents);}onChange(next.join(","));}
  function render(items:Node[],level=0){return items.map(node=>{const checked=selected.includes(node.key);return <div key={node.key}><div className="permission-tree-row" style={{paddingLeft:level*20}}><button type="button" aria-label={tr("展开"+node.title)} onClick={()=>setExpanded(old=>old.includes(node.key)?old.filter(key=>key!==node.key):[...old,node.key])}>{node.children?.length?(expanded.includes(node.key)?<ChevronDown size={12}/>:<ChevronRight size={12}/>):null}</button><input type="checkbox" aria-label={tr("权限"+node.title)} checked={checked} ref={el=>{if(el)el.indeterminate=!checked&&!!node.children?.some(child=>keys(child).some(key=>selected.includes(key)));}} onChange={e=>toggle(node,e.target.checked)}/><span>{tr(node.title)}</span></div>{tr(expanded.includes(node.key)&&node.children&&render(node.children,level+1))}</div>;});}
  return <div className="permission-tree-field"><span>{tr("菜单权限")}</span><div className="permission-tree-tools"><label><input type="checkbox" checked={expanded.length>0} onChange={e=>setExpanded(e.target.checked?all:[])}/>{tr("展开/折叠")}</label><label><input type="checkbox" checked={selected.length===all.length} onChange={e=>onChange(e.target.checked?all.join(","):"")}/>{tr("全选/全不选")}</label><label><input type="checkbox" checked={linked} onChange={e=>setLinked(e.target.checked)}/>{tr("父子联动")}</label></div><div className="permission-tree-scroll">{error&&<p role="alert">{tr(error)}</p>}{tr(render(nodes))}</div></div>;
}
