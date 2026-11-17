"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function GbosDialog({ title, children, onClose, onSave, saveText = "保存", wide = false, className = "", cancelText = "关闭" }: { title: string; children: ReactNode; onClose: () => void; onSave?: () => void; saveText?: string; wide?: boolean; className?:string; cancelText?:string }) {
  useLocale();
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    return () => previous?.focus();
  }, []);
  return <div className="modal-backdrop" onKeyDown={event => {
    if(event.key === "Escape") { event.stopPropagation(); onClose(); }
    if(event.key === "Tab") {
      const controls = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]') || [])].filter(el=>el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if(event.shiftKey && document.activeElement === first) {event.preventDefault();last?.focus();}
      else if(!event.shiftKey && document.activeElement === last) {event.preventDefault();first?.focus();}
    }
  }}>
    <section ref={dialog} className={`modal gbos-dialog${wide ? " wide" : ""} ${className}`} role="dialog" aria-modal="true" aria-label={tr(title)}>
      <h2>{tr(title)}<button aria-label={tr("关闭")} onClick={onClose}><X size={18} /></button></h2>
      <form onSubmit={event=>{event.preventDefault();onSave?.();}}><div className="dialog-body">{tr(children)}</div>
      <div className="dialog-footer">
        <button type="button" onClick={onClose}>{tr(cancelText)}</button>
        {onSave && <button type="submit" className="primary">{tr(saveText)}</button>}
      </div>
      </form>
    </section>
  </div>;
}

export function DialogField({ label, children }: { label: string; children: ReactNode }) {
  useLocale();
  return <label className="dialog-field"><span>{tr(label)}</span>{tr(children)}</label>;
}
