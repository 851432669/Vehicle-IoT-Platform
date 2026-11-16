import { t, useLocale } from "./i18n";
import React, { useEffect, useRef, useState } from 'react';
import { OBSERVATION_REGIONS } from '@/infrastructure/api/ops/observatory-demo';
import { GLOBE_LINK_LABELS, type GlobeDemoLink } from '@/infrastructure/api/ops/globe-fleet-demo';
import type { selectObservation } from '@/application/services/observatory';
import type { TrafficAlert } from '@/application/services/traffic-alerts';
import { createGlobeScene, HEADQUARTERS, type GlobeSceneHandle } from './globe-scene';

type TrafficView = ReturnType<typeof selectObservation>;

export function GlobeStage({
  view,
  paused,
  theme,
  alert,
  fleet = false,
  links,
  onSelectionChange,
  regionCounts = {}
}: {
  view: TrafficView;
  paused: boolean;
  theme: string;
  alert: TrafficAlert;
  fleet?: boolean;
  links?: GlobeDemoLink[];
  onSelectionChange?(id: string): void;
  regionCounts?: Record<string, number>;
}) {
  const locale = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<GlobeSceneHandle | null>(null);
  const [selected, setSelected] = useState('');
  const [autoRotate, setAutoRotate] = useState(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState('');
  const settings = useRef({ view, paused, theme, alert, autoRotate, links });
  settings.current = { view, paused, theme, alert, autoRotate, links };

  /** 状态既主动通知也允许宿主重查，遗漏一次消息不会永久等待。 */
  useEffect(() => {
    const report = () => {
      if (window.parent !== window) window.parent.postMessage({ channel: 'gbos2:scene', state: failed ? 'failed' : ready ? 'ready' : 'loading', message: failed }, '*');
    };
    const receive = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.channel === 'gbos2:scene-status') report();
    };
    window.addEventListener('message', receive);
    if (ready || failed) {
      const loader = document.getElementById('globe-loading');
      if (loader) loader.hidden = true;
      report();
    }
    return () => window.removeEventListener('message', receive);
  }, [ready, failed]);

  useEffect(() => {
    const element = canvas.current,
      layer = labels.current;
    if (!element || !layer) {
      setFailed('当前浏览器无法创建地球画布。');
      return;
    }
    try {
      scene.current = createGlobeScene(element, layer, settings.current, {
        onSelect: (id) => {
          setSelected(id);
          onSelectionChange?.(id);
        },
        onMap: openMap,
        onAutoRotateChange: setAutoRotate,
        onReady: () => setReady(true),
        onError: (message) => {
          setFailed(message);
          scene.current?.dispose();
          scene.current = null;
        }
      });
    } catch {
      setFailed('当前浏览器无法绘制地球，请使用下方锚点列表查看模拟流量。');
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.update({ view, paused, theme, alert, autoRotate, links });
  }, [view, paused, theme, alert, autoRotate, links, locale]);

  const headquartersSelected = selected === HEADQUARTERS.id;
  const selectedData = view.regions.find((region) => region.id === selected);
  function linkSummary(id: string) {
    const link = links?.find((item) => item.regionId === id);
    return link ? `${t(GLOBE_LINK_LABELS[link.condition])} · ${link.latencyMs === null ? t('请求超时') : `${link.latencyMs} ms`}` : '';
  }
  function openMap(id: string) {
    if (window.parent !== window) window.parent.postMessage({ channel: 'traffic-workspace:navigate', target: 'demo-map', node: id }, '*');
  }
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.channel === 'traffic-workspace:command' && event.data.action === 'reset-globe')
        scene.current?.reset();
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  return (
    <main className="globe-stage" aria-busy={!ready && !failed}>
      {failed ? (
        <div className="globe-fallback" role="status">
          {t(failed)}
        </div>
      ) : (
        <>
          <canvas ref={canvas} aria-label={t("全球车辆锚点与漳州港总部的模拟流量星环，可拖动旋转、滚轮缩放并点击节点拉近")} />
          <div className="globe-labels" ref={labels} aria-hidden="true" />
        </>
      )}
      {!fleet && (
        <div className="globe-title">
          <span>FLEET LINKS / 02</span>
          <h1>{t("全球车辆 · 总部链路")}</h1>
          <p>{t("模拟车辆锚点接入漳州港总部，弧线随区域汇总流量呼吸。")}</p>
        </div>
      )}
      <aside className="globe-regions">
        <header>
          {t(fleet ? '区域车队' : '车辆锚点地区')} <small>{t("模拟")}</small>
        </header>
        {view.regions.map((region, index) => (
          <button
            key={region.id}
            className={selected === region.id ? 'active' : ''}
            data-link-state={links?.find((link) => link.regionId === region.id)?.condition}
            aria-pressed={selected === region.id}
            onClick={() => scene.current?.focus(region.id)}
          >
            <span>
              <i>{t(String(index + 1).padStart(2, '0'))}</i>
              {t(region.name)}
              {links && <small className="region-link-status">{t(linkSummary(region.id))}</small>}
            </span>
            <b>
              {t(fleet ? (regionCounts[region.id] || 0) : (region.requests / 2).toLocaleString())}
              <small>{t(fleet ? ' 辆' : ' req/s')}</small>
            </b>
            {!fleet && <em style={{ width: `${view.requests ? (region.requests / view.requests) * 100 : 0}%` }} />}
          </button>
        ))}
        <button
          className={`hq${headquartersSelected ? ' active' : ''}`}
          aria-pressed={headquartersSelected}
          onClick={() => scene.current?.focus(HEADQUARTERS.id)}
        >
          <span>
            <i>HQ</i>
            {t(HEADQUARTERS.name)}
          </span>
          <b>{t("总部")}<small>{t(" 锚点")}</small>
          </b>
        </button>
      </aside>
      {!fleet && (
        <aside className="globe-detail">
          <span>{t(headquartersSelected ? 'HEADQUARTERS / 总部锚点' : selectedData ? 'VEHICLE ANCHOR / 区域汇总' : 'GLOBAL FLEET / 全球汇总')}</span>
          <h2>{t(headquartersSelected ? HEADQUARTERS.name : (selectedData?.name ?? '全球汇总'))}</h2>
          <strong>
            {t(((headquartersSelected ? view.requests : (selectedData?.requests ?? view.requests)) / 2).toLocaleString())}
            <small>req/s</small>
          </strong>
          <p>
            {t(headquartersSelected
              ? '演示近似坐标 118.05°E / 24.45°N，汇总全部模拟车辆链路。'
              : selectedData
                ? `占当前筛选流量 ${view.requests ? ((selectedData.requests / view.requests) * 100).toFixed(1) : '—'}%，模拟链路汇入漳州港总部。`
                : '点击地区节点，镜头拉近并查看该锚点至总部的模拟链路。')}
          </p>
          <dl>
            <div>
              <dt>{t(headquartersSelected ? '车辆锚点' : '连接总部')}</dt>
              <dd>{t(headquartersSelected ? `${view.regions.length} 个` : '漳州港')}</dd>
            </div>
            <div>
              <dt>{t(headquartersSelected ? '汇总 P95' : '模拟链路')}</dt>
              <dd>{t(headquartersSelected ? `${view.p95Ms ?? '—'} ms` : selectedData ? '1 条' : `${view.regions.length} 条`)}</dd>
            </div>
            <div>
              <dt>{t("数据状态")}</dt>
              <dd>{t(view.available ? '模拟采样' : '采集中断')}</dd>
            </div>
          </dl>
          <p className="globe-boundary">
            {t(headquartersSelected
              ? '总部坐标与全部链路均为演示模拟，不表示真实设施或生产数据。'
              : '弧线表示模拟车辆锚点至总部的汇总流量，不表示真实车辆位置、轨迹或网络路由。')}
          </p>
        </aside>
      )}
      {!failed && !fleet && (
        <div className="globe-render-status" aria-hidden="true">
          <span>EARTH SURVEY · ISS ORBIT</span>
          <b>{t("真实影像 / 模拟链路")}</b>
        </div>
      )}
      {!failed && (
        <div className="globe-controls">
          {selected && <button onClick={() => openMap(selected)}>{t("进入区域地图")}</button>}
          <button onClick={() => scene.current?.zoom(0.1)} aria-label={t("放大地球")}>
            ＋
          </button>
          <button onClick={() => scene.current?.zoom(-0.1)} aria-label={t("缩小地球")}>
            －
          </button>
          <button aria-pressed={autoRotate} onClick={() => setAutoRotate(!autoRotate)}>
            {t(autoRotate ? '暂停自转' : '恢复自转')}
          </button>
          <button onClick={() => scene.current?.reset()}>{t("重置视角")}</button>
          <span>{t("点击节点 · 继续放大进入区域地图")}</span>
        </div>
      )}
    </main>
  );
}
