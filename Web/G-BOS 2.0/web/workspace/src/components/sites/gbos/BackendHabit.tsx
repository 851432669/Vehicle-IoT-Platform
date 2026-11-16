"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect,useState,type FormEvent } from "react";
import { api } from "./business-api";
import { DialogField } from "./GbosDialog";
export type UserHabit={positionRefresh:number;alarmRefresh:number;vehicleDisplay:string;mapProvider:string};
/** 个人使用习惯从真实会话读取，保存完成后通知监控页面应用新间隔。 */
export function BackendHabit({notify}:{notify:(message:string)=>void}){
  useLocale();
  const [habit,setHabit]=useState<UserHabit|null>(null),[error,setError]=useState(""),[saving,setSaving]=useState(false);
  useEffect(()=>{api<UserHabit>("/gbos2/monitor/habit").then(setHabit).catch(failure=>setError(String(failure)));},[]);
  /** 保留失败的表单输入，服务器确认后才显示已保存。 */
  async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();if(saving)return;const values=Object.fromEntries(new FormData(event.currentTarget));setSaving(true);setError("");try{await api("/gbos2/monitor/habit","PUT",{...values,positionRefresh:Number(values.positionRefresh),alarmRefresh:Number(values.alarmRefresh)});notify("使用习惯已保存");window.dispatchEvent(new Event("gbos2:habitschange"));}catch(failure){setError(String(failure));}finally{setSaving(false);}}
  return <main className="data-page"><section className="data-card habit-card"><div className="data-card-head">{tr("使用习惯")}</div>{error&&<p role="alert">{tr(error)}</p>}{habit&&<form className="profile-form" onSubmit={save}><DialogField label="定位刷新时间"><input name="positionRefresh" type="number" min={5} max={3600} required defaultValue={habit.positionRefresh}/></DialogField><DialogField label="报警刷新时间"><input name="alarmRefresh" type="number" min={5} max={3600} required defaultValue={habit.alarmRefresh}/></DialogField><DialogField label="选择车辆显示名"><select name="vehicleDisplay" defaultValue={habit.vehicleDisplay}><option value={"车牌号"}>{tr("车牌号")}</option><option value={"自编号"}>{tr("自编号")}</option></select></DialogField><DialogField label="选择地图"><select name="mapProvider" defaultValue={habit.mapProvider}><option value={"百度地图"}>{tr("百度地图")}</option><option value={"谷歌地图"}>{tr("谷歌地图")}</option></select></DialogField><p>{tr("在线地图需要配置授权地图服务。")}</p><button className="primary" disabled={saving}>{tr(saving?"保存中…":"保存")}</button></form>}</section></main>;
}
