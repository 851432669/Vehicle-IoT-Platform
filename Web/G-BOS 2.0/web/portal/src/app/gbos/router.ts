import { createRouter, createWebHistory } from 'vue-router';
import type { Component } from 'vue';
import { useGbosSession } from '@/application/gbos/session';
import Portal from '@/presentation/gbos/Portal.vue';
import Login from '@/presentation/gbos/Login.vue';

export function createGbosRouter(home: Component = Portal, login: Component = Login) {
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', component: home },
      { path: '/login', component: login },
      { path: '/vehicles/:id', component: () => import('@/presentation/gbos/VehicleDetail.vue') },
      {
        path: '/workspace/:section(monitor|playback|alarms|energy|charging|maintenance|faults|report-location|report-mileage|report-alarms|report-vehicles|vehicles|terminals|personnel|new-energy|power|chassis|body|users|roles|orgs|n8n)',
        component: () => import('@/presentation/gbos/FleetConsole.vue'),
        meta: { private: true }
      },
      { path: '/workspace/tracking', redirect: '/workspace/monitor' },
      { path: '/workspace/trajectories', redirect: '/workspace/playback' },
      { path: '/workspace/telemetry', redirect: '/workspace/new-energy' },
      { path: '/workspace/devices', redirect: '/workspace/terminals' },
      { path: '/workspace/rules', redirect: '/workspace/alarms' },
      { path: '/workspace/reports', redirect: '/workspace/report-mileage' },
      { path: '/index', redirect: '/workspace/monitor' },
      { path: '/:pathMatch(.*)*', redirect: '/' }
    ],
    scrollBehavior(to, _from, savedPosition) {
      if (savedPosition) return savedPosition;
      if (to.hash) return { el: to.hash, top: 115, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' };
      return { top: 0 };
    }
  });
  router.beforeEach(async (to) => {
    if (to.meta.private && !(await useGbosSession().restore())) return { path: '/login' };
  });
  return router;
}

export default createGbosRouter();
