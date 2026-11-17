"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { type ButtonHTMLAttributes } from "react";
import { Download, RotateCw, Search } from "lucide-react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { kind: "query" | "reset" | "export"; compact?: boolean };

/** 统一查询、重置和导出的动效外观，原表单语义和业务回调直接透传。 */
export function MotionButton({ kind, compact = false, children, className = "", type = kind === "query" ? "submit" : "button", onClick, ...props }: Props) {
  useLocale();
  const Icon = kind === "query" ? Search : kind === "reset" ? RotateCw : Download;
  const text = children ?? (kind === "query" ? "查询" : kind === "reset" ? "重置" : "导出");
  return <button {...props} type={type} className={`atlas-action atlas-${kind}${compact ? " atlas-action-compact" : ""} ${className}`} onClick={event => {
    // 每次点击重置都重新转一圈；快速连点不叠加多个旋转动画。
    if (kind === "reset" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const icon = event.currentTarget.querySelector("svg")!;
      icon.getAnimations().forEach(animation => animation.cancel());
      icon.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 480, easing: "cubic-bezier(.16,1,.3,1)" });
    }
    onClick?.(event);
  }}><span className="atlas-action-text">{tr(text)}</span><span className="atlas-action-icon" aria-hidden="true"><Icon size={15}/></span></button>;
}
