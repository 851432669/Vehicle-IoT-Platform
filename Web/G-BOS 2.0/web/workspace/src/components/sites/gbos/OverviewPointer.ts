"use client";
import { useEffect, type RefObject } from "react";

/** 光斑跟随概览内的鼠标位置，只更新背景层，离开时淡出，不启动循环动画。 */
export function useOverviewPointer(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, x = 0, y = 0;
    const paint = () => {
      host.style.setProperty("--overview-pointer-x", `${x}px`);
      host.style.setProperty("--overview-pointer-y", `${y}px`);
      frame = 0;
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || motion.matches) return;
      const rect = host.getBoundingClientRect();
      x = event.clientX - rect.left; y = event.clientY - rect.top;
      host.dataset.pointer = "on";
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const leave = () => { delete host.dataset.pointer; };
    host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave); motion.addEventListener("change", leave);
    return () => { cancelAnimationFrame(frame); host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); motion.removeEventListener("change", leave); };
  }, [root]);
}
