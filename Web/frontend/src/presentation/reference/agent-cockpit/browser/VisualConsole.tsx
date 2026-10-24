import React, { useState } from 'react';
import { useDashboard } from '../src/context/DashboardContext';

// Browser-only visual controls; the native OS / lock / file watcher actions are not mounted.
export function WebConsoleModal() {
  const d = useDashboard();
  const [tab, setTab] = useState('speed');
  if (!d.isConsoleOpen) return null;
  return <div id="consoleModal" className="lock-modal-mask" role="dialog" aria-modal="true" aria-label="原版视觉控制台" onClick={d.closeConsole}>
    <div className="lock-modal console-modal" style={{ maxWidth: 640 }} onClick={event => event.stopPropagation()}>
      <div className="lock-modal-hdr"><div className="lock-badge">⚙ AGENT COCKPIT // VISUAL CONSOLE</div><span className="lock-code">BROWSER DEMO</span></div>
      <div className="console-tab-nav"><button className={`console-tab-btn ${tab === 'speed' ? 'active' : ''}`} onClick={() => setTab('speed')}>⚡ 速度与主题</button><button className={`console-tab-btn ${tab === 'effects' ? 'active' : ''}`} onClick={() => setTab('effects')}>✨ 视觉特效</button></div>
      <div className="lock-modal-body" style={{ maxHeight: '68vh', overflowY: 'auto' }}>
        {tab === 'speed' ? <><p className="console-sec-desc">原版渲染与浏览器模拟数据。不会访问本机AI会话、代码目录或硬件。</p><h3 className="console-sec-title">ANIMATION SPEED</h3><div className="console-btn-group">{[.5, 1, 2, 4].map(speed => <button key={speed} className={`btn-pill ${d.animSpeed === speed ? 'active' : ''}`} onClick={() => d.updateSpeed(speed)}>{speed}×</button>)}</div><h3 className="console-sec-title" style={{ marginTop: 24 }}>COLOR THEME</h3><div className="console-btn-group"><button className="btn-pill" onClick={() => d.updateTheme('dark')}>Dark · 磷光绿</button><button className="btn-pill" onClick={() => d.updateTheme('light')}>Light · 蓝图纸墨</button></div><button className="btn-pill" style={{ marginTop: 24 }} onClick={d.togglePause}>{d.isPaused ? '▶ 继续' : 'Ⅱ 暂停'}</button></> : <><p className="console-sec-desc">保留原版扫描线、雪花与像素化视觉选项，默认关闭。</p>{[['扫描线与暗角', d.scanlineEffect, d.updateScanlineEffect], ['CRT电视雪花', d.tvNoiseEffect, d.updateTvNoiseEffect], ['马赛克像素化', d.mosaicEffect, d.updateMosaicEffect]].map(([label, checked, action]) => <label key={String(label)} style={{ display: 'flex', justifyContent: 'space-between', padding: '18px 0', borderBottom: '1px solid var(--hair)' }}>{String(label)}<input type="checkbox" checked={Boolean(checked)} onChange={event => (action as (value: boolean) => void)(event.target.checked)}/></label>)}</>}
      </div><div className="lock-modal-foot"><span>SPACE 暂停 · C 控制台 · ESC 关闭</span><button className="btn" onClick={d.closeConsole}>关闭控制台</button></div>
    </div>
  </div>;
}
