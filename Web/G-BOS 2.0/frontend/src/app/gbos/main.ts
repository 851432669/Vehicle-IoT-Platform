import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { useGbosSession } from '@/application/gbos/session';
import '@/shared/gbos/workspace.css';
import '@/shared/gbos/public-website.css';
import '@/shared/gbos/soft-alignment.css';
import '@/shared/gbos/ledger.css';
const app = createApp(App);
app.use(createPinia());
app.use(router);
window.addEventListener('gbos2:expired', () => {
  useGbosSession().invalidate();
  void router.replace('/login');
});
app.mount('#app');
