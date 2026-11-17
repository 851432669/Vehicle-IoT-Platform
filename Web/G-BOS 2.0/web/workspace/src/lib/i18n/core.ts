import messages from "../../../public/brand/locales/en.json" with { type: "json" };

import shortMessages from "../../../public/brand/locales/en-short.json" with { type: "json" };

export type Locale = "zh-CN" | "en";
export const LOCALE_KEY = "gbos2-language";
const dictionary = messages as Record<string, string>;
const listeners = new Set<() => void>();
let locale: Locale = "zh-CN";
let initialized = false;
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

/** 只接受两种公开语言标识，不把语言设置当成用户身份或业务参数。 */
export function isLocale(value: unknown): value is Locale { return value === "zh-CN" || value === "en"; }
/** 文档语言与显示设置同步；不更改接口字段、筛选值或用户录入。 */
function applyLocale(value: Locale) {
  locale = value;
  // 公开语言Cookie仅供同源BFF选择错误消息语言，不涉及身份或权限。
  if (window.parent === window) {
    try { document.cookie = `${LOCALE_KEY}=${value}; Path=/; SameSite=Lax; Max-Age=31536000${location.protocol === "https:" ? "; Secure" : ""}`; } catch { /* 禁用Cookie时界面切换仍有效。 */ }
  }
  document.documentElement.lang = value;
  document.documentElement.dataset.locale = value;
  listeners.forEach(listener => listener());
}
/** 同源标签页共享选择；受限大屏通过宿主消息同步，不读取宿主存储。 */
export function getLocale(): Locale {
  if (typeof window === "undefined") return "zh-CN";
  if (!initialized) {
    initialized = true;
    const parameter = new URLSearchParams(window.location.search).get("lang");
    let saved: string | null = null;
    try { saved = localStorage.getItem(LOCALE_KEY); } catch { /* 禁用存储时仍可在当前页面切换。 */ }
    if (isLocale(parameter)) { try { localStorage.setItem(LOCALE_KEY, parameter); } catch { /* 深链接语言在当前页面仍有效。 */ } }
    applyLocale(isLocale(parameter) ? parameter : isLocale(saved) ? saved : "zh-CN");
    window.addEventListener("storage", event => { if (event.key === LOCALE_KEY && isLocale(event.newValue)) applyLocale(event.newValue); });
  }
  return locale;
}
/** 切换立即生效并保留选择；不会重载页面或丢失表单、地图状态。 */
export function setLocale(value: Locale) {
  getLocale();
  try { localStorage.setItem(LOCALE_KEY, value); } catch { /* 存储不可用不阻塞界面。 */ }
  applyLocale(value);
}
/** 框架订阅同一语言状态，切换时更新显示而不重建业务组件。 */
export function subscribeLocale(listener: () => void) { getLocale(); listeners.add(listener); return () => { listeners.delete(listener); }; }

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = Object.entries(dictionary).filter(([key]) => /\{\d+\}/.test(key)).sort(([a], [b]) => b.replace(/\{\d+\}/g, "").length - a.replace(/\{\d+\}/g, "").length).map(([key, value]) => ({
  expression: new RegExp("^" + key.split(/\{\d+\}/).map(escape).join("(.+?)") + "$"), value,
}));
/** 仅翻译传入的显示文本；数字、React节点和内部标识原样返回。 */
export function t<T>(value: T): T {
  if (getLocale() !== "en" || typeof value !== "string" || !/[\u3400-\u9fff]/.test(value)) return value;
  const key = normalize(value);
  let translated = dictionary[key];
  if (!translated) {
    for (const pattern of patterns) {
      const match = pattern.expression.exec(key);
      if (match) { translated = pattern.value.replace(/\{(\d+)\}/g, (_, index) => t(match[Number(index) + 1])); break; }
    }
  }
  if (!translated) return value;
  return (value.match(/^\s*/)?.[0] + translated + value.match(/\s*$/)?.[0]) as T;
}
/** 数据单元格仅翻译固定枚举，车辆名、组织名、账号、备注及标识不做翻译。 */
const enumValues = new Set(["ACC开","ACC关","一级","二级","三级","低","中","高","紧急","人工处理","自动处理","平台","终端","待处理","待发送","已发送","待确认","已确认","未开始","进行中","暂停","已取消","在线","离线","行驶","停车","停运","停驶","未知","正常","异常","启用","停用","有效","无效","是","否","男","女","管理员","非管理员","未处理","处理中","已处理","已忽略","误报","待上传","已上传","未上传","已完成","成功","失败","QUEUED","DISPATCHING","SENT","ACKNOWLEDGED","SUCCEEDED","REJECTED","FAILED","CANCELLED","UNKNOWN","UNPROCESSED","PROCESSING","HANDLED","IGNORED","FALSE_POSITIVE"]);
export function tv<T>(value: T): T { return typeof value === "string" && enumValues.has(value) ? t(value) : value; }

/** 工作台短标签仅用于显示；保留完整版供表头提示，字段和单位不做裁切。 */
export function shortText<T>(value: T): T {
  if (getLocale() !== "en" || typeof value !== "string" || !/[\u3400-\u9fff]/.test(value)) return t(value);
  const translated = (shortMessages as Record<string, string>)[normalize(value)];
  return translated ? (value.match(/^\s*/)?.[0] + translated + value.match(/\s*$/)?.[0]) as T : t(value);
}
