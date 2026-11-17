"use client";
import { t as tr, useLocale, LanguageSetting } from "@/lib/i18n/react";

import { BackendHabit } from "./BackendHabit";
import { useState } from "react";
import { PermissionTree } from "./PermissionTree";
import { User } from "lucide-react";
import { RecordPage, type RecordField } from "./RecordPage";
import { DialogField } from "./GbosDialog";
import { makeRows, orgs, type Column } from "./data";
import { useBackendMode } from "./business-api";
import { BackendProfile } from "./BackendProfile";

const orgSelect = orgs.slice(1);

export function UserPage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const columns:Column[]=["用户编号","用户名称","用户昵称","组织","状态","创建时间","操作"].map(label=>({key:label,label}));
  const fields:RecordField[]=[{label:"用户昵称",required:true},{label:"组织",required:true,options:orgSelect},{label:"角色",required:true,options:["演示管理员","演示访客"]},{label:"邮箱",type:"email"},{label:"用户名称",required:true},{label:"用户密码",type:"password"},{label:"性别",options:["男","女","未知"]},{label:"状态",options:["正常","停用"]},{label:"备注",type:"textarea"}];
  const rows=makeRows(columns,3).map((row,i)=>({...row,用户编号:String(i+1),用户名称:["demo-user","demo-admin","demo-viewer"][i],用户昵称:["演示用户","演示管理员","演示访客"][i],组织:orgSelect[i],状态:"正常"}));
  return <RecordPage twoColumns title={"用户管理"} noun="用户" storageKey="users" fields={fields} initialRows={rows} columns={columns} notify={notify} allowImport={false} filters={[{kind:"input",label:"用户名称"},{kind:"select",label:"状态",options:["正常","停用"]},{kind:"range",label:"创建时间"}]}/>;
}
export function RolePage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const columns:Column[]=["角色编号","角色名称","权限字符","访问类型","状态","创建时间","操作"].map(label=>({key:label,label}));
  const fields:RecordField[]=[{label:"角色名称",required:true},{label:"权限字符",required:true},{label:"访问类型",type:"radio",options:["网站","APP"]},{label:"状态",type:"radio",options:["正常","停用"]}];
  const rows=makeRows(columns,2).map((row,i)=>({...row,角色编号:String(i+1),角色名称:["演示管理员","演示访客"][i],权限字符:["DemoAdminRole","DemoGuestRole"][i],访问类型:"网站",状态:"正常"}));
  return <RecordPage twoColumns title={"角色管理"} noun="角色" storageKey="roles" fields={fields} initialRows={rows} columns={columns} notify={notify} allowImport={false}
    filters={[{kind:"input",label:"角色名称"},{kind:"input",label:"权限字符"},{kind:"select",label:"访问类型",options:["网站","APP"]},{kind:"select",label:"状态",options:["正常","停用"]},{kind:"range",label:"创建时间"}]}
    extraEditor={(draft,change)=><><PermissionTree value={String(draft.菜单权限 || "")} onChange={value=>change({菜单权限:value})}/><label className="record-field field-full"><span>{tr("备注")}</span><textarea aria-label={tr("备注")} value={String(draft.备注 || "")} onChange={e=>change({备注:e.target.value})}/></label></>}/>;
}
export function DeptPage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const columns:Column[]=["部门名称","排序","组织ID","国家","时区","状态","创建时间","操作"].map(label=>({key:label,label}));
  const fields:RecordField[]=[{label:"部门名称",required:true},{label:"上级组织",options:orgs},{label:"排序",type:"number"},{label:"组织ID"},{label:"国家",options:["中国","新加坡","英国","澳大利亚"]},{label:"时区",options:["东8区","UTC","东10区"]},{label:"状态",options:["正常","停用"]}];
  const rows=orgs.map((name,i)=>({_id:"org-"+i,部门名称:name,上级组织:i?"威驰腾":"",排序:i+1,组织ID:i+1,国家:"中国",时区:"东8区",状态:"正常",创建时间:"2026-01-01 09:00:00"}));
  return <RecordPage twoColumns title={"组织管理"} noun="组织" storageKey="organizations" fields={fields} initialRows={rows} columns={columns} notify={notify} allowImport={false} filters={[{kind:"input",label:"组织名称",key:"部门名称"},{kind:"select",label:"状态",options:["正常","停用"]}]}/>;
}
export function ProfilePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend = useBackendMode();
  const [tab, setTab] = useState("基本资料");
  const [profile]=useState(()=>{try{return JSON.parse(localStorage.getItem("gbos:profile")||"null")||{nickname:"演示用户",email:"demo@example.com",gender:"男"};}catch{return {nickname:"演示用户",email:"demo@example.com",gender:"男"};}});
  if (backend) return <BackendProfile notify={notify}/>;
  return <main className="data-page">
    <section className="data-card profile-card">
      <div className="data-card-head"><span>{tr("个人信息")}</span></div>
      <div className="profile-summary"><span className="profile-avatar"><User size={30} /></span><div><h3>{tr("演示用户")}</h3><p>{tr("用户名称：demo-user　组织：威驰腾　角色：演示管理员")}</p><p>{tr("创建时间：2026-01-01 09:00:00　数据来源：本地演示")}</p></div></div>
      <LanguageSetting /><div className="mini-tabs padded" role="tablist">{["基本资料", "修改密码"].map(value => <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{tr(value)}</button>)}</div>
      <form className="profile-form" onSubmit={event => { event.preventDefault(); const data=Object.fromEntries(new FormData(event.currentTarget));if(tab==="基本资料"){try{localStorage.setItem("gbos:profile",JSON.stringify(data));notify("基本资料已保存到本地");}catch{notify("本地存储不可用");}}else{if(data.newPassword!==data.confirmPassword){notify("两次新密码输入不一致");return;}notify("密码表单校验通过；账号服务尚未接入");event.currentTarget.reset();} }}>
        {tab === "基本资料" ? <>
          <DialogField label="用户昵称"><input name="nickname" required defaultValue={profile.nickname} /></DialogField>
          <DialogField label="邮箱"><input name="email" type="email" defaultValue={profile.email} /></DialogField>
          <DialogField label="性别"><select name="gender" defaultValue={profile.gender}><option value={"男"}>{tr("男")}</option><option value={"女"}>{tr("女")}</option></select></DialogField>
        </> : <>
          <DialogField label="原密码"><input name="oldPassword" type="password" required placeholder={tr("请输入原密码")} /></DialogField>
          <DialogField label="新密码"><input name="newPassword" type="password" required minLength={6} placeholder={tr("请输入新密码")} /></DialogField>
          <DialogField label="确认密码"><input name="confirmPassword" type="password" required minLength={6} placeholder={tr("请确认密码")} /></DialogField>
        </>}
        <div className="filter-buttons"><button className="primary">{tr("保存")}</button><button type="button" onClick={() => {window.location.hash="/index";}}>{tr("关闭")}</button></div>
      </form>
    </section>
  </main>;
}

export function HabitPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [habit]=useState(()=>{try{return JSON.parse(localStorage.getItem("gbos:habit")||"null")||{};}catch{return {};}});
  if(backend)return <BackendHabit notify={notify}/>;
  return <main className="data-page">
    <section className="data-card habit-card">
      <div className="data-card-head"><span>{tr("使用习惯")}</span></div>
      <form className="profile-form" onSubmit={event => { event.preventDefault(); try{localStorage.setItem("gbos:habit",JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))));notify("使用习惯已保存到本地");}catch{notify("本地存储不可用");} }}>
        <DialogField label="定位刷新时间"><span className="field-inline"><input name="positionRefresh" type="number" min={5} max={3600} required defaultValue={habit.positionRefresh || 30} />{tr("秒")}</span></DialogField>
        <DialogField label="报警刷新时间"><span className="field-inline"><input name="alarmRefresh" type="number" min={5} max={3600} required defaultValue={habit.alarmRefresh || 60} />{tr("秒")}</span></DialogField>
        <DialogField label="选择车辆显示名"><select name="vehicleDisplay" defaultValue={habit.vehicleDisplay || "车牌号"}><option value={"车牌号"}>{tr("车牌号")}</option><option value={"自编号"}>{tr("自编号")}</option></select></DialogField>
        <DialogField label="选择地图"><select name="mapProvider" defaultValue={habit.mapProvider || "百度地图"}><option value={"百度地图"}>{tr("百度地图")}</option><option value={"谷歌地图"}>{tr("谷歌地图")}</option></select></DialogField>
        <div className="filter-buttons"><button className="primary">{tr("保存")}</button></div>
      </form>
    </section>
  </main>;
}
