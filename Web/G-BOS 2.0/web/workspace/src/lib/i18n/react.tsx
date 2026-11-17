"use client";
import { useEffect, useSyncExternalStore } from "react";
import { getLocale, setLocale, subscribeLocale } from "./core";
export { shortText as t, tv, t as fullText } from "./core";
/** 服务端固定中文快照，客户端再恢复选择，避免跨请求共享状态和水合差异。 */
export function useLocale() { return useSyncExternalStore(subscribeLocale, getLocale, () => "zh-CN" as const); }
/** 统一切换入口在所有工作台页面和加载、错误状态均可使用。 */
export function LanguageSwitch({ inline = false }: { inline?: boolean } = {}) {
  const locale = useLocale();
  useEffect(() => { document.title = locale === "en" ? "G-BOS · Wisdom Motor Workspace" : "G-BOS · 威驰腾车辆工作台"; }, [locale]);
  return <div className={"gbos-language-switch" + (inline ? " gbos-language-switch--inline" : "")} role="group" aria-label={locale === "en" ? "Language" : "语言"}>
    <button type="button" lang="zh-CN" aria-label="切换为中文" aria-pressed={locale === "zh-CN"} onClick={() => setLocale("zh-CN")}>中文</button>
    <span aria-hidden="true">/</span>
    <button type="button" lang="en" aria-label="Switch to English" aria-pressed={locale === "en"} onClick={() => setLocale("en")}>EN</button>
  </div>;
}

/** 语言偏好收进个人中心，普通账号与管理员共用，不更改业务表单。 */
export function LanguageSetting() {
  const locale = useLocale();
  return <div className="gbos-language-setting"><span>{locale === "en" ? "Language" : "界面语言"}</span><LanguageSwitch inline /></div>;
}
