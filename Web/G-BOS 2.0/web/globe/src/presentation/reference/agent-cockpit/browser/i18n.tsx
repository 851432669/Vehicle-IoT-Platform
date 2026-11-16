import { useSyncExternalStore } from 'react';
import { getLocale, subscribeLocale } from '../../../../../../workspace/src/lib/i18n/core';
export { t, tv, getLocale, setLocale, isLocale } from '../../../../../../workspace/src/lib/i18n/core';
/** 大屏只共享公开语言枚举，继续保持沙箱和车队数据消息的独立边界。 */
export function useLocale() { return useSyncExternalStore(subscribeLocale, getLocale, () => 'zh-CN' as const); }
