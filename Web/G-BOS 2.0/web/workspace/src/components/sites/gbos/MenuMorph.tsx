"use client";
import { useLocale } from "@/lib/i18n/react";
/** 顶部菜单的三线图形在展开时变为小右箭头，子菜单仍使用业务图标。 */
export function MenuMorph({ open }: { open: boolean }) {
  useLocale(); return <span className={"atlas-menu-morph" + (open ? " is-open" : "")} aria-hidden="true"><i/><i/><i/></span>; }
