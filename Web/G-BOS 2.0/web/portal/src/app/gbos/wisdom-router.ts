import { createRouter, createWebHistory } from 'vue-router';
const WisdomMotionHome = () => import('@/presentation/gbos/website/WisdomMotionHome.vue');
const WisdomLogin = () => import('@/presentation/gbos/WisdomLogin.vue');
/** 官网仅管理公开页面；认证后的/index由同源工作台接管。 */
export default createRouter({
  history: createWebHistory('/'),
  routes: [
    { path: '/', component: WisdomMotionHome },
    { path: '/login', component: WisdomLogin },
    { path: '/vehicles/:id', component: () => import('@/presentation/gbos/VehicleDetail.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ],
  scrollBehavior(to, _from, saved) {
    // 固定展廊由组件根据实际滚动区间定位，避免路由再叠加导航栏偏移。
    if (to.path === '/' && (to.hash === '#company-products' || to.hash.startsWith('#vehicle-'))) {
      window.dispatchEvent(new Event('wisdom-gallery-navigate'));
      return false;
    }
    return saved || (to.hash ? { el: to.hash, top: 115 } : { top: 0 });
  }
});
