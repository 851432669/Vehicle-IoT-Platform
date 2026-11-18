"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useRef, useState, useId } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, X, Check } from "lucide-react";

export type SelectChoice = string | {value:string;label:string};
export function GbosSelect({label,value,onChange,options:inputOptions,placeholder,required=false,disabled=false,searchable=true}:{label:string;value:string;onChange:(value:string)=>void;options:SelectChoice[];placeholder?:string;required?:boolean;disabled?:boolean;searchable?:boolean}) {
  useLocale();
  const choices=inputOptions.map(option=>typeof option==="string"?{value:option,label:option}:option);
  const options=choices.map(option=>option.value);
  const optionText=(value:string)=>choices.find(option=>option.value===value)?.label||value;
  const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[active,setActive]=useState(0);
  const [box,setBox]=useState({left:0,top:0,width:220,maxHeight:280});
  const root=useRef<HTMLDivElement>(null),popup=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
  const id=useId(); const filtered=options.filter(option=>(optionText(option)+" "+tr(optionText(option))).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  useEffect(()=>{if(!open)return;const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)&&!popup.current?.contains(event.target as Node))setOpen(false);};const reposition=()=>setOpen(false);document.addEventListener("pointerdown",close);window.addEventListener("resize",reposition);return()=>{document.removeEventListener("pointerdown",close);window.removeEventListener("resize",reposition);};},[open]);
  function toggle(){if(disabled)return;if(open){setOpen(false);return;}const rect=root.current?.getBoundingClientRect();if(rect){const maxHeight=Math.min(280,window.innerHeight-24);const below=window.innerHeight-rect.bottom;const above=below<180&&rect.top>below;setBox({left:Math.min(rect.left,window.innerWidth-rect.width-8),top:above?Math.max(8,rect.top-Math.min(maxHeight,options.length*34+50)-8):rect.bottom+8,width:rect.width,maxHeight:above?Math.min(maxHeight,rect.top-16):Math.max(100,Math.min(maxHeight,below-16))});}setQuery("");setActive(Math.max(0,options.indexOf(value)));setOpen(true);}
  function choose(next:string){onChange(next);setOpen(false);input.current?.focus();}
  return <div ref={root} className={"gbos-select"+(open?" is-open":"")+(disabled?" is-disabled":"")}>
    <input ref={input} role="combobox" aria-label={tr(label)} aria-expanded={open} aria-controls={id} aria-autocomplete="list" aria-activedescendant={open?`${id}-${active}`:undefined} value={open&&searchable?query:tr(optionText(value))} placeholder={tr(placeholder||"请选择"+label)} required={required} disabled={disabled} readOnly={!open||!searchable} onClick={()=>{if(!open)toggle();}} onChange={e=>{setQuery(e.target.value);setActive(0);if(!open)toggle();}} onKeyDown={event=>{if(event.key==="Escape"){setOpen(false);event.stopPropagation();}if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();if(!open)toggle();else setActive(old=>Math.max(0,Math.min(filtered.length-1,old+(event.key==="ArrowDown"?1:-1))));}if(event.key==="Enter"){event.preventDefault();if(open&&filtered[active])choose(filtered[active]);else toggle();}if(event.key==="Tab")setOpen(false);}}/>
    {value&&!disabled&&<button className="select-clear" type="button" aria-label={tr("清空"+label)} onClick={()=>choose("")}><X size={12}/></button>}
    <button className="select-chevron" type="button" aria-label={tr("展开"+label)} disabled={disabled} onClick={toggle}><ChevronDown size={13}/></button>
    {open&&createPortal(<div ref={popup} className="gbos-select-popup" style={box}><div role="listbox" id={id} aria-label={tr(label)}>{filtered.map((option,index)=><button type="button" role="option" id={`${id}-${index}`} aria-selected={value===option} className={(active===index?" highlighted":"")+(value===option?" selected":"")} key={option} onMouseEnter={()=>setActive(index)} onClick={()=>choose(option)}><span>{tr(optionText(option))}</span>{value===option&&<Check size={13}/>}</button>)}{!filtered.length&&<div className="select-no-results"><Search size={14}/>{tr("无匹配数据")}</div>}</div></div>,document.body)}
  </div>;
}
