import { shallowRef } from 'vue';
import { getLocale, setLocale, subscribeLocale, t as translate, tv as translateValue } from '../../../../workspace/src/lib/i18n/core';
export { setLocale } from '../../../../workspace/src/lib/i18n/core';
/** 官网与工作台共享设置，模块仅在官网客户端入口使用。 */
export const locale = shallowRef(getLocale());
subscribeLocale(() => { locale.value = getLocale(); });

/** 模板读取响应式语言，更新显示而不重建表单。 */
export function t<T>(value: T): T { void locale.value; return translate(value); }
export function tv<T>(value: T): T { void locale.value; return translateValue(value); }
