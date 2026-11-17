import { t, useLocale } from "./i18n";
import { isLocale, setLocale } from './i18n';
import wisdomLogo from './globe-assets/wisdom-logo.svg';
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GlobeStage } from './GlobeStage';
import { createObservation } from '@/infrastructure/api/ops/observatory-demo';
import { selectObservation } from '@/application/services/observatory';
import { assessTraffic, updateTrafficAlert } from '@/application/services/traffic-alerts';
import { selectGlobeFleet, type FleetSnapshot } from '@/application/services/globe-fleet';
import { createGlobeDemoLinks, GLOBE_LINK_LABELS } from '@/infrastructure/api/ops/globe-fleet-demo';

function send(payload: object) {
  if (window.parent !== window) window.parent.postMessage(payload, '*');
}
// 后端对尚无遥测的车辆省略速度字段，缺测与null都显示未知，不冒充零速。
const number = (value: number | null | undefined, digits = 0) => (value == null ? '—' : value.toLocaleString('zh-CN', { maximumFractionDigits: digits }));
function GlobeApp() {
  useLocale();
  const [snapshot, setSnapshot] = useState<FleetSnapshot|null>(null);
  const [at, setAt] = useState(Date.now());
  const [paused, setPaused] = useState(new URLSearchParams(location.search).get('paused') === 'true');
  const [mapActive,setMapActive] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [reduced, setReduced] = useState(false);
  const [regionId, setRegionId] = useState('');
  const [notice, setNotice] = useState('');
  const [mixed, setMixed] = useState(true);
  const links = useMemo(() => createGlobeDemoLinks(at, mixed), [at, mixed]);
  const selectedLink = links.find((link) => link.regionId === regionId);
  const fleet = useMemo(() => selectGlobeFleet(snapshot, regionId === 'headquarters' ? '' : regionId), [snapshot, regionId]);
  const view = useMemo(() => selectObservation(createObservation(Math.floor(at / 1500), 'normal', at), 'all'), [at]);
  const alert = useMemo(() => updateTrafficAlert(null, assessTraffic(view), 'all', Math.floor(at / 1500)), [view, at]);
  const scope =
    regionId === 'headquarters' ? '漳州港总部 · 全部车队' : fleet.vehicles[0]?.regionName && regionId ? fleet.vehicles[0].regionName : '全球车队';
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const preference = () => setReduced(media.matches);
    const visibility = () => setHidden(document.hidden);
    const receive = (event: MessageEvent) => {
      if(event.source!==window.parent)return;
      if(event.data?.channel==='gbos2:locale'&&isLocale(event.data.locale)){setLocale(event.data.locale);return;}
      if(event.data?.channel==='gbos2:fleet'){setSnapshot({vehicles:event.data.vehicles,metrics:event.data.metrics});return;}
      if(event.data?.channel!=='traffic-workspace:command')return;
      if(event.data.action==='map-active'&&typeof event.data.value==='boolean')setMapActive(event.data.value);
      if (event.data.action === 'pause' && typeof event.data.value === 'boolean') setPaused(event.data.value);
      if (event.data.action === 'reset-globe') setRegionId('');
    };
    preference();
    media.addEventListener('change', preference);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('message', receive);
    // 先安装接收器，避免宿主立即返回的车队消息丢失。
    send({channel:'gbos2:ready'});
    return () => {
      media.removeEventListener('change', preference);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('message', receive);
    };
  }, []);
  useEffect(() => {
    if (paused || hidden || mapActive) return;
    const timer = setInterval(() => setAt(Date.now()), 1500);
    return () => clearInterval(timer);
  }, [paused, hidden, mapActive]);
  useEffect(() => {
    send({ channel: 'traffic-workspace:state', site: 'all', minutes: 15, scenario: 'normal', paused });
  }, [at, paused]);
  async function fullscreen() {
    setNotice('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (window.parent !== window) send({ channel: 'traffic-workspace:navigate', target: 'fullscreen' });
      else await document.documentElement.requestFullscreen();
    } catch {
      setNotice('全屏暂不可用，请放大窗口查看。');
    }
  }
  const metrics = [
    ['车辆总数', fleet.total, '辆'],
    ['当日在线', fleet.online, '辆'],
    ['当日里程', fleet.mileageKm, 'km'],
    ['平均车速', fleet.averageSpeed, 'km/h']
  ] as const;
  return (
    <div className="globe-app" data-demo="true">
      <GlobeStage view={view} paused={paused || hidden || reduced || mapActive} theme="dark" alert={alert} fleet links={links} onSelectionChange={setRegionId} regionCounts={Object.fromEntries((snapshot?.vehicles||[]).map(v=>[v.regionId,(snapshot?.vehicles||[]).filter(x=>x.regionId===v.regionId).length]))} />
      <header className="fleet-header">
        <div className="fleet-brand fleet-brand-logo"><img src={wisdomLogo} alt={t("威驰腾 Wisdom Motor")}/></div>
        <div className="fleet-tools">
          <span className="fleet-demo">{t(snapshot ? `${snapshot.metrics.snapshotDate||''} · 模拟快照` : '等待车队数据')}</span>
          <select aria-label={t("链路演示场景")} value={mixed ? 'mixed' : 'normal'} onChange={(event) => setMixed(event.target.value === 'mixed')}>
            <option value="mixed">{t("混合链路")}</option>
            <option value="normal">{t("全部正常")}</option>
          </select>
          <button onClick={() => setPaused(!paused)}>{t(paused ? '继续演示' : '暂停演示')}</button>
          <button onClick={fullscreen}>{t("全屏")}</button>
          <button
            onClick={() => {
              if (window.parent !== window) send({ channel: 'traffic-workspace:navigate', target: 'flow' });
              else location.href = './index.html';
            }}
          >{t("流量总览 ↗")}</button>
        </div>
      </header>
      <aside className="fleet-left" aria-label={t("车队运营信息")}>
        <section className="fleet-kpis" aria-label={t("模拟车队运行指标")}>
          {metrics.map(([label, value, unit], index) => (
            <article key={label}>
              <span>{t(label)}</span>
              <strong>
                {t(number(value, index > 1 ? 1 : 0))}
                <small>{t(unit)}</small>
              </strong>
            </article>
          ))}
        </section>
        <aside className="fleet-status" aria-label={t("当前车队状态")}>
          <div className="fleet-section-title">
            <span>{t("当前车辆状态")}</span>
            <small>{t(scope)}</small>
          </div>
          <div className="fleet-online">
            <strong>
              {t(fleet.total ? number((fleet.online / fleet.total) * 100) : '—')}
              <small>%</small>
            </strong>
            <span>{t("在线率")}</span>
          </div>
          <dl>
            <div>
              <dt>
                <i className="status-dot" />{t("行驶车辆")}</dt>
              <dd>
                {t(fleet.running)}
                <small>{t("辆")}</small>
              </dd>
            </div>
            <div>
              <dt>
                <i className="status-dot muted" />{t("离线车辆")}</dt>
              <dd>
                {t(fleet.offline)}
                <small>{t("辆")}</small>
              </dd>
            </div>
            <div>
              <dt>{t("停驶车辆")}</dt>
              <dd>
                {t(fleet.parked)}
                <small>{t("辆")}</small>
              </dd>
            </div>
            <div>
              <dt>{t("当日运行时长")}</dt>
              <dd>
                {t(number(fleet.runtimeHours, 1))}
                <small>h</small>
              </dd>
            </div>
            <div>
              <dt>{t("待处理报警")}</dt>
              <dd>
                {t(number(fleet.alarms))}
                <small>{t("条")}</small>
              </dd>
            </div>
          </dl>
          <p className="fleet-update">
            {t(paused ? '演示已暂停' : '与监控中心共用快照')}
            <time>{t(fleet.at ? new Date(fleet.at).toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }) : '—')}</time>
          </p>
        </aside>
      </aside>
      <aside className="fleet-secondary" aria-label={t("车辆与链路摘要")}>
        <section className="fleet-watch" aria-label={t("车辆监控摘要")}>
          <div className="fleet-section-title">
            <span>{t("车辆运行摘要")}</span>
            <small>{t("模拟车辆")}</small>
          </div>
          {fleet.vehicles.slice(0, 3).map((vehicle) => (
            <div className="fleet-watch-row" key={vehicle.id}>
              <span>
                {vehicle.name}
                <small>{t(vehicle.regionName)}</small>
              </span>
              <strong>
                {t(number(vehicle.speed, 1))}
                <small>km/h</small>
              </strong>
              <em>{t(vehicle.status)}</em>
            </div>
          ))}
        </section>
        <section className="fleet-links" aria-label={t("各链路状态")}>
          <div className="fleet-section-title">
            <span>{t("链路监测")}</span>
            <small>{t("区域 → 漳州港总部 · 模拟")}</small>
          </div>
          <div className="fleet-link-counts">
            {(['healthy', 'latency', 'fault'] as const).map((condition) => (
              <span key={condition} data-state={condition}>
                <i />
                {t(GLOBE_LINK_LABELS[condition])}
                <b>{t(links.filter((link) => link.condition === condition).length)}</b>
              </span>
            ))}
          </div>
          <p>
            {t(selectedLink
              ? `${scope} · ${GLOBE_LINK_LABELS[selectedLink.condition]} · ${selectedLink.latencyMs === null ? '请求超时' : `${selectedLink.latencyMs} ms`}`
              : '每条链路独立显示状态')}
          </p>
        </section>
      </aside>
      <footer className="fleet-footer">
        <span>
          {t(fleet.regions)}{t(" 个区域 · ")}{t(fleet.total)}{t(" 辆模拟车 · 单击节点聚焦 · 再次点击进入区域地图")}</span>
        <span>{t("Solar System Scope · CC BY 4.0 / NASA · ISS 模型比例放大")}</span>
      </footer>
      {notice && (
        <p className="fleet-notice" role="status">
          {t(notice)}
        </p>
      )}
    </div>
  );
}
// 渲染异常必须结束宿主等待，不能让被卸载的场景永远停在Generating。
createRoot(document.getElementById('root')!, {
  onUncaughtError(error) {
    console.error(error);
    const loader = document.getElementById('globe-loading');
    if (loader) { loader.hidden = false; loader.textContent = t('地球场景加载失败'); }
    send({ channel: 'gbos2:scene', state: 'failed', message: '地球场景加载失败' });
  }
}).render(<GlobeApp />);
