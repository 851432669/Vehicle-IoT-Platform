"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Bus, Settings, Folder, Users, Video, Image, MessageSquare, MapPin } from "lucide-react";
import { navTree, type NavGroup, type NavItem } from "./data";

type Entry = {title:string;path?:string;children?:Entry[]};
function entries(groups:NavGroup[]):Entry[] {
  return groups.flatMap(group=>group.title ? [{title:group.title,children:[...(group.items || []),...entries(group.subs || [])]}] : [...(group.items || []),...entries(group.subs || [])]);
}
function menuIcon(item:Entry) { const Icon = /车辆/.test(item.title) ? Bus : /人员|用户|角色/.test(item.title) ? Users : /录像/.test(item.title) ? Video : /照片/.test(item.title) ? Image : /消息/.test(item.title) ? MessageSquare : /地图|监控|围栏/.test(item.title) ? MapPin : item.children ? Folder : Settings; return <Icon size={20}/>; }
function MenuBranch({items,navigate,depth=0}:{items:Entry[];navigate:(path:string)=>void;depth?:number}) {
  const [active,setActive]=useState("");
  const [left,setLeft]=useState(false);
  return <div className="business-menu" role="menu">{items.map(item=><div className="business-menu-entry" key={item.title} onMouseEnter={event=>{setActive(item.title);setLeft(event.currentTarget.getBoundingClientRect().right+210>window.innerWidth);}} onMouseLeave={()=>setActive("")}>
    <button role="menuitem" aria-haspopup={item.children ? "menu" : undefined} aria-expanded={item.children ? active===item.title : undefined} onFocus={event=>{setActive(item.title);setLeft(event.currentTarget.getBoundingClientRect().right+210>window.innerWidth);}} onClick={()=>item.path ? navigate(item.path) : setActive(item.title)}>{depth===0 && menuIcon(item)}<span>{item.title}</span>{item.children && <ChevronRight size={13}/>}</button>
    {item.children && active===item.title && <div className={"business-flyout"+(left?" opens-left":"")}><MenuBranch items={item.children} navigate={navigate} depth={depth+1}/></div>}
  </div>)}</div>;
}
export function BusinessNavigation({navigate}:{navigate:(path:string)=>void}) {
  const [open,setOpen]=useState<number|null>(null);
  const [position,setPosition]=useState({left:0,top:60});
  const nav=useRef<HTMLDivElement>(null);
  const popup=useRef<HTMLDivElement>(null);
  useEffect(()=> {
    const close=(event:PointerEvent)=>{if(!nav.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node))setOpen(null);};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setOpen(null);};
    document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};
  },[]);
  function contents(index:number) {
    const result=entries(navTree[index].groups);
    const can=result.find(item=>item.title==="CAN报文管理");
    if(can?.children) {const items=can.children as NavItem[];can.children=[items[0],{title:"协议管理",children:items.slice(1,4)},{title:"日志管理",children:items.slice(4,6)},items[6]];}
    return result;
  }
  return <div className="business-navigation" ref={nav}><button className="nav-scroll" aria-label="向左滚动导航" onClick={()=>{nav.current?.querySelector("nav")?.scrollBy({left:-300,behavior:"smooth"});setOpen(null);}}><ChevronLeft size={20}/></button><nav className="business-nav" aria-label="业务导航">{navTree.map((section,index)=><button key={section.title} aria-haspopup="menu" aria-expanded={open===index} onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();setPosition({left:Math.min(rect.left,window.innerWidth-210),top:rect.bottom+5});setOpen(open===index?null:index);}}><img src={"/sites/gbos/"+section.icon+".svg"} alt=""/>{section.title}<ChevronDown size={12}/></button>)}</nav><button className="nav-scroll" aria-label="向右滚动导航" onClick={()=>{nav.current?.querySelector("nav")?.scrollBy({left:300,behavior:"smooth"});setOpen(null);}}><ChevronRight size={20}/></button>{open!==null && createPortal(<div ref={popup} className="business-popup" style={position}><MenuBranch key={open} items={contents(open)} navigate={path=>{setOpen(null);navigate(path);}}/></div>,document.body)}</div>;
}

