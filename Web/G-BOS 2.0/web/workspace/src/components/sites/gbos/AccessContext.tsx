"use client";
import { createContext, useContext } from "react";
import { canOpenPage, type AccessLevel } from "@/lib/access-policy";
import { navTree, type NavGroup } from "./data";
export const AccessContext = createContext<AccessLevel>("viewer");
/** 页面统一读取身份，默认只读，避免身份加载期间短暂露出编辑入口。 */
export function useAccess() {
  return useContext(AccessContext);
}
/** 导航、移动菜单和功能搜索共同按同一份页面策略裁剪空分组。 */
export function navigationFor(level: AccessLevel) {
  function groups(values: NavGroup[]): NavGroup[] {
    return values
      .map((group) => ({
        ...group,
        items: group.items?.filter((item) => canOpenPage(level, item.path)),
        subs: group.subs ? groups(group.subs) : undefined,
      }))
      .filter((group) => group.items?.length || group.subs?.length);
  }
  return navTree
    .map((section) => ({ ...section, groups: groups(section.groups) }))
    .filter((section) => section.groups.length);
}
