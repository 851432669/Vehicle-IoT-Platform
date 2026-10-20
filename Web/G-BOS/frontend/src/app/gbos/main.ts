import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import '@/shared/gbos/style.css';
createApp(App).use(createPinia()).use(router).mount('#app');

import '@/shared/gbos/fleet.css';
import '@/shared/gbos/soft.css';
import '@/shared/gbos/website.css';
