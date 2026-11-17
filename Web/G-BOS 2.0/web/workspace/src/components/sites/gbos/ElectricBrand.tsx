"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import dynamic from "next/dynamic";
import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

const ElectricLogo = dynamic(() => import("./electric/ElectricLogo"), {
  ssr: false,
});
const palettes = { blue: "#3b82f6", indigo: "#6366f1" } as const;
/** 订阅浏览器偏好及地址变化，不在渲染时修改业务状态。 */
function subscribePreference(changed: () => void) {
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  preference.addEventListener("change", changed);
  window.addEventListener("popstate", changed);
  return () => {
    preference.removeEventListener("change", changed);
    window.removeEventListener("popstate", changed);
  };
}
/** 两版通过地址参数区分，系统减少动态效果时直接提供静态标志。 */
function preferenceSnapshot() {
  return (
    (new URLSearchParams(location.search).get("logo") === "indigo"
      ? "indigo"
      : "blue") +
    (matchMedia("(prefers-reduced-motion: reduce)").matches
      ? ":static"
      : ":motion")
  );
}
/** 图形实例单独管理就绪状态，偏好变化时释放旧实例并显示静态占位。 */
function ElectricMark({
  color,
  animated,
}: {
  color: string;
  animated: boolean;
}) {
  useLocale();
  const [ready, setReady] = useState(false),
    [unsupported, setUnsupported] = useState(false);
  const rendered = useRef(false);
  /** 首次实际绘制后再隐藏占位标志，避免初始化过程出现空白。 */
  const onRender = useCallback(() => {
    if (!rendered.current) {
      rendered.current = true;
      setReady(true);
    }
  }, []);
  /** 图形能力不足或上下文丢失时保留可点击的静态品牌。 */
  const onUnsupported = useCallback(() => {
    setUnsupported(true);
    setReady(false);
  }, []);
  return (
    <div
      className="electric-brand-mark"
      aria-hidden="true"
      data-rendered={ready && animated && !unsupported}
    >
      <i className="electric-brand-fallback" />
      {animated && !unsupported && (
        <ElectricLogo
          src="/brand/icon.svg"
          color={color}
          glowColor={color}
          theme="light"
          scale={0.74}
          intensity={1.1}
          glow={0.65}
          thickness={0.8}
          strands={3}
          bend={0.3}
          crackle={0.7}
          arcs={0.55}
          flicker={0.18}
          fill={0.22}
          speed={1.35}
          cursorRadius={28}
          cursorIntensity={0.55}
          onRender={onRender}
          onUnsupported={onUnsupported}
        />
      )}
    </div>
  );
}
/** 左上角品牌复用官方电流轮廓；配色不改变业务主题、导航与登录流程。 */
export function ElectricBrand() {
  useLocale();
  const preference = useSyncExternalStore(
    subscribePreference,
    preferenceSnapshot,
    () => "blue:static",
  );
  const [hovered, setHovered] = useState(false);
  const variant = preference.startsWith("indigo") ? "indigo" : "blue",
    color = palettes[variant];
  return (
    <a
      className="brand electric-brand"
      href="#/index"
      aria-label={tr("威驰腾车辆监控云平台，返回监控中心")}
      data-logo-variant={variant}
      onPointerEnter={(event) => setHovered(event.pointerType !== "touch")}
      onPointerLeave={() => setHovered(false)}
      style={{ "--electric-brand-color": color } as CSSProperties}
    >
      <ElectricMark
        key={preference + ":" + hovered}
        color={color}
        animated={hovered && preference.endsWith(":motion")}
      />
      <span className="electric-brand-title" title={tr("威驰腾车辆监控云平台")}>{tr("威驰腾车辆监控云平台")}</span>
    </a>
  );
}
