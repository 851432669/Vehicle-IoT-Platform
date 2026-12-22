import {strFromU8,unzipSync} from "fflate";

function xml(data:Uint8Array){
 const doc=new DOMParser().parseFromString(strFromU8(data),"application/xml");
 if(doc.doctype||doc.querySelector("parsererror"))throw Error("文档 XML 格式错误");
 return doc;
}
function nodes(root:Document|Element,tag:string){
 return Array.from(root.getElementsByTagNameNS("*",tag));
}
function office(bytes:Uint8Array,word:boolean){
 let size=0;
 const files=unzipSync(bytes,{filter:e=>{
   if(!/^(word\/document|xl\/(workbook|_rels\/workbook.xml.rels|sharedStrings|worksheets\/sheet\d+))\.xml$|^xl\/_rels\/workbook.xml.rels$/.test(e.name))return false;
   size+=e.originalSize;
   if(size>24*1024*1024)throw Error("文档解压后超过 24 MB");
   return true;
 }});
 if(word)return nodes(xml(files["word/document.xml"]),"p").map(p=>{
   const style=nodes(p,"pStyle")[0]?.getAttribute("w:val")||"";
   return (/Heading|标题/i.test(style)?"## ":"")+nodes(p,"t").map(t=>t.textContent).join("");
 }).join("\n");
 const strings=files["xl/sharedStrings.xml"]?nodes(xml(files["xl/sharedStrings.xml"]),"si").map(t=>t.textContent):[];
 const rels=nodes(xml(files["xl/_rels/workbook.xml.rels"]),"Relationship");
 return nodes(xml(files["xl/workbook.xml"]),"sheet").map(sheet=>{
   const target=rels.find(r=>r.getAttribute("Id")===sheet.getAttribute("r:id"))?.getAttribute("Target");
   if(!target)throw Error("缺少工作表");
   const rows=nodes(xml(files[target.startsWith("/")?target.slice(1):"xl/"+target]),"row");
   return rows.map(r=>{
     const values=nodes(r,"c").map(c=>{
       const v=nodes(c,"v")[0]?.textContent??nodes(c,"is")[0]?.textContent??"";
       const value=c.getAttribute("t")==="s"?strings[Number(v)]:v;
       return value?c.getAttribute("r")+" "+value:"";
     }).filter(Boolean);
     return values.length?"## "+sheet.getAttribute("name")+" · 第"+r.getAttribute("r")+"行\n"+values.join(" | "):"";
   }).join("\n");
 }).join("\n");
}
export async function parseProtocol(file:File){
 if(file.size>16*1024*1024)throw Error("文件超过 16 MB");
 let text="",blank=0;
 if(/\.pdf$/i.test(file.name)){
   const pdf=await import("pdfjs-dist");
   pdf.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url).toString();
   const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,verbosity:0});
   task.onPassword=()=>{void task.destroy()};
   try{
     const document=await task.promise;
     if(document.numPages>300)throw Error("一次最多解析 300 页");
     for(let i=1;i<=document.numPages;i++){
       const page=await document.getPage(i);
       const content=await page.getTextContent();
       const lines=content.items.map(t=>"str" in t?t.str+(t.hasEOL?"\n":""):"").join("").trim();
       if(lines)text+="\n## 第"+i+"页\n"+lines+"\n";
       else blank++;
       page.cleanup();
     }
   }finally{await task.destroy()}
 }else if(/\.(xlsx|docx)$/i.test(file.name))text=office(new Uint8Array(await file.arrayBuffer()),/\.docx$/i.test(file.name));
 else if(/\.(txt|md|csv|json)$/i.test(file.name))text=await file.text();
 else throw Error("文件格式不支持");
 if(!text.trim())throw Error("未识别到文字，扫描件请先 OCR");
 if(text.length>120000)throw Error("超过 12 万字符，请分卷导入");
 return {text:text.trim(),blank};
}
