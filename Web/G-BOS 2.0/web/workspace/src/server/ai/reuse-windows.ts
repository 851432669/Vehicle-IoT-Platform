import type {Reader} from "./diagnostic";
// Bound to one authorized reader and one request. Never serve a metric as raw-frame evidence.
export function reuseWindows(read:Reader["read"]):Reader["read"]{
 const windows=new Map<string,ReturnType<Reader["read"]>>();
 return (vehicle,key,start,end)=>{
   if(end-start<=600000)return read(vehicle,key,start,end);
   const id=JSON.stringify([vehicle,key,start,end]);
   const previous=windows.get(id);
   if(previous)return previous;
   const task=read(vehicle,key,start,end);
   if(windows.size>=8)windows.delete(windows.keys().next().value!);
   windows.set(id,task);
   void task.then(value=>{
     if((!value.metrics?.count||value.raw)&&windows.get(id)===task)windows.delete(id);
   },()=>{if(windows.get(id)===task)windows.delete(id)});
   return task;
 };
}
