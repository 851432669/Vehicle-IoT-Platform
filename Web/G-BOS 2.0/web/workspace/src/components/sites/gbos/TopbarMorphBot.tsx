"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, FileBarChart2, Sparkles } from "lucide-react";

interface MorphBotElementInstance extends HTMLElement {
  setState?: (state: string, options?: { replay?: boolean }) => void;
  playMorph?: (effect: string, options?: { hold?: number; restore?: string | null }) => Promise<unknown>;
}

const INTERACTIVE_STATES = ["happy", "curious", "playful", "thinking", "excited"] as const;
const SCRIPT_ID = "gbos-morph-bot-module";

function ensureMorphBotScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (customElements.get("morph-bot")) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      if (customElements.get("morph-bot")) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("morph-bot load failed")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.type = "module";
    script.src = "/morph-bot/morph-bot.js";
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("morph-bot load failed")), { once: true });
    document.head.appendChild(script);
  });
}

/** 顶栏交互式 AI Bot 动态图标（位于主导航与报警管理之间）。 */
export function TopbarMorphBot() {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<MorphBotElementInstance | null>(null);
  const stateIndexRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!requested) return;
    let active = true;
    ensureMorphBotScript()
      .then(() => {
        if (!active || !containerRef.current) return;
        const container = containerRef.current;
        if (container.querySelector("morph-bot")) return;

        const bot = document.createElement("morph-bot") as MorphBotElementInstance;
        bot.setAttribute("state", "idle");
        bot.setAttribute("shape", "blob");
        bot.setAttribute("size", "38");
        bot.setAttribute("color", "#111210");
        bot.setAttribute("eye-color", "#ffffff");
        bot.setAttribute("follow-pointer", "");
        bot.setAttribute("decorative", "");
        container.appendChild(bot);
        botRef.current = bot;
        setReady(true);
      })
      .catch(() => {
        // 静默降级，不阻塞顶栏主功能
      });

    return () => {
      active = false;
      botRef.current?.remove();
      botRef.current = null;
    };
  }, [requested]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function handlePointerEnter() {
    botRef.current?.setState?.("curious");
  }

  function handlePointerLeave() {
    botRef.current?.setState?.("idle");
  }

  function handleClick() {
    setRequested(true);
    const nextState = INTERACTIVE_STATES[stateIndexRef.current % INTERACTIVE_STATES.length];
    stateIndexRef.current += 1;
    const bot = botRef.current;
    if (bot) {
      bot.setState?.(nextState, { replay: true });
      void bot.playMorph?.("wave", { hold: 700, restore: nextState });
    }
    setOpen(prev => !prev);
  }

  function handleSelect(feature: "report" | "agent") {
    setOpen(false);
    window.dispatchEvent(new CustomEvent("gbos2:aibot:select", { detail: { feature } }));
  }

  return (
    <div ref={wrapperRef} className="topbar-ai-bot">
      <div
        className="topbar-morph-bot"
        role="button"
        tabIndex={0}
        title="AI Bot"
        aria-label="AI Bot"
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleClick();
          }
        }}
      >
        {!ready && <Bot size={20} aria-hidden="true" />}
        <span ref={containerRef} />
      </div>
      {open && (
        <div className="topbar-ai-bot-menu" role="menu" aria-label="AI Bot 功能菜单">
          <div className="topbar-ai-bot-menu-head">
            <Bot size={14} />
            <span>AI Bot</span>
          </div>
          <button type="button" role="menuitem" onClick={() => handleSelect("report")}>
            <FileBarChart2 size={15} />
            <span>车辆图文报告生成</span>
            <small>图表/导出</small>
          </button>
          <button type="button" role="menuitem" onClick={() => handleSelect("agent")}>
            <Sparkles size={15} />
            <span>AI 智能助手 (RAG)</span>
            <small>查数/直达</small>
          </button>
        </div>
      )}
    </div>
  );
}
