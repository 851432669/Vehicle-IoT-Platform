"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";
/** 仅在实际等待超过短延迟时显示；默认限定在所在内容区。 */
export function Waiting({ label = "正在加载", fullscreen = false, immediate = false }: { label?: string; fullscreen?: boolean; immediate?: boolean }) {
  useLocale();
  return (
    <div className={"gbos-generating" + (fullscreen ? " gbos-generating--fullscreen" : "") + (immediate ? " gbos-generating--immediate" : "")} role="status" aria-label={tr(label)}>
      <div className="gbos-generating-wrapper" aria-hidden="true">
        {Array.from("Generating...").map((letter, i) => (
          <span className="gbos-generating-letter" key={i}>
            {tr(letter)}
          </span>
        ))}
        <div className="gbos-generating-circle" />
      </div>
    </div>
  );
}
