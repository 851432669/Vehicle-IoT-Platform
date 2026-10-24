import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardProvider, useDashboard } from '../src/context/DashboardContext';
import { MetricRail } from '../src/components/Header/MetricRail';
import { Controls } from '../src/components/Header/Controls';
import { MainStage } from '../src/components/Stage/MainStage';
import { TaskFeedPanel } from '../src/components/Panels/TaskFeedPanel';
import { ParticleSolverPanel } from '../src/components/Panels/ParticleSolverPanel';
import { WorkspaceCodePanel } from '../src/components/Panels/WorkspaceCodePanel';
import { AgentsDispatchPanel } from '../src/components/Panels/AgentsDispatchPanel';
import { SystemStatusPanel } from '../src/components/Panels/SystemStatusPanel';
import { VisualEffectsOverlay } from '../src/components/Effects/VisualEffectsOverlay';
import { WebConsoleModal } from './VisualConsole';
import { useKeybindings } from '../src/hooks/useKeybindings';

function Preview() {
  const dashboard = useDashboard();
  const state = useRef(dashboard);
  state.current = dashboard;
  useKeybindings();
  useEffect(() => {
    let previousPause = false;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    function visibility() {
      if (document.hidden) { previousPause = state.current.isPaused; state.current.setIsPaused(true); }
      else if (!preference.matches) state.current.setIsPaused(previousPause);
    }
    function reduce() { if (preference.matches) state.current.setIsPaused(true); }
    function command(event: MessageEvent) {
      if (event.source !== window.parent || event.data?.channel !== 'agent-cockpit-preview:command') return;
      const { action, value } = event.data;
      if (action === 'pause' && typeof value === 'boolean') state.current.setIsPaused(value);
      if (action === 'theme' && (value === 'light' || value === 'dark')) state.current.updateTheme(value);
      if (action === 'speed' && typeof value === 'number' && Number.isFinite(value)) state.current.updateSpeed(Math.max(.2, Math.min(5, value)));
      if (action === 'console') state.current.openConsole();
    }
    reduce();
    window.addEventListener('message', command);
    document.addEventListener('visibilitychange', visibility);
    preference.addEventListener('change', reduce);
    return () => { window.removeEventListener('message', command); document.removeEventListener('visibilitychange', visibility); preference.removeEventListener('change', reduce); };
  }, []);
  useEffect(() => {
    window.parent.postMessage({ channel: 'agent-cockpit-preview:state', paused: dashboard.isPaused, theme: dashboard.theme, speed: dashboard.animSpeed }, '*');
  }, [dashboard.isPaused, dashboard.theme, dashboard.animSpeed]);
  return <><div className={`app ${dashboard.mosaicEffect ? 'fx-mosaic' : ''}`}><div className="stage-wrapper"><MetricRail/><Controls/><MainStage/></div><section className="panels"><TaskFeedPanel/><ParticleSolverPanel/><WorkspaceCodePanel/><AgentsDispatchPanel/><SystemStatusPanel/></section></div><VisualEffectsOverlay/><WebConsoleModal/></>;
}
createRoot(document.getElementById('root')!).render(<DashboardProvider><Preview/></DashboardProvider>);
