"use client";
import { useEffect, useRef } from "react";

/** 概览首次进入和再次点击时短暂重播数字/柱图，完成后保持静止。 */
export function useOverviewEntrance(range: string) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    let animations: Animation[] = [], frames: number[] = [];
    const clear = () => { animations.forEach(animation => animation.cancel()); frames.forEach(cancelAnimationFrame); animations = []; frames = []; };
    const enter = () => {
      clear();
      const counters = host.querySelectorAll<HTMLElement>('[data-count-value]');
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { counters.forEach(element => { element.textContent = Number(element.dataset.countValue).toLocaleString(); }); return; }
      host.querySelectorAll<HTMLElement>('.dashboard-heading,.dashboard-stats>a,.dashboard-panel').forEach((element, index) => {
        animations.push(element.animate([{ opacity: .45, transform: 'translateY(7px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 420, delay: Math.min(index * 35, 180), easing: 'cubic-bezier(.16,1,.3,1)' }));
      });
      host.querySelectorAll<HTMLElement>('.dashboard-bars i').forEach((bar, index) => {
        animations.push(bar.animate([{ transform: 'scaleY(.08)' }, { transform: 'scaleY(1)' }], { duration: 500, delay: index * 8, easing: 'cubic-bezier(.16,1,.3,1)' }));
      });
      counters.forEach(element => {
        const end = Number(element.dataset.countValue), start = performance.now();
        const update = (time: number) => {
          const progress = Math.min(1, (time - start) / 650);
          element.textContent = Math.round(end * (1 - Math.pow(1 - progress, 3))).toLocaleString();
          if (progress < 1) frames.push(requestAnimationFrame(update));
        };
        element.textContent = '0'; frames.push(requestAnimationFrame(update));
      });
    };
    enter(); window.addEventListener('gbos2:overview:enter', enter);
    return () => { clear(); window.removeEventListener('gbos2:overview:enter', enter); };
  }, [range]);
  return root;
}
