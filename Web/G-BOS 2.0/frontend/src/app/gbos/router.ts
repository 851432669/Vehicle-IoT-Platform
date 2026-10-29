import { createRouter, createWebHistory } from 'vue-router';
import { useGbosSession } from '@/application/gbos/session';
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: () => import('@/presentation/gbos/Portal.vue') },
    { path: '/vehicles', component: () => import('@/presentation/gbos/VehicleDirectory.vue') },
    { path: '/vehicles/:id', component: () => import('@/presentation/gbos/VehicleDetail.vue') },
    { path: '/login', component: () => import('@/presentation/gbos/Login.vue') },
    {
      path: '/workspace',
      component: () => import('@/presentation/gbos/Workspace.vue'),
      meta: { private: true },
      children: [
        { path: '', redirect: '/fleet' },
        { path: '/fleet', component: () => import('@/presentation/gbos/FleetView.vue'), meta: { title: '车辆台账' } },
        { path: '/terminals', component: () => import('@/presentation/gbos/TerminalView.vue'), meta: { title: '终端与绑定' } },
        { path: '/alarms', component: () => import('@/presentation/gbos/AlarmView.vue'), meta: { title: '报警处置' } },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, _from, saved) {
    if (saved) return saved;
    if (to.hash) return { el: to.hash, top: 115 };
    return { top: 0 };
  },
});
router.beforeEach(async (to) => {
  const session = useGbosSession();
  if (to.meta.private && !session.identity && !(await session.restore())) return '/login';
});
export default router;
