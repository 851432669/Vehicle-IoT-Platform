import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './WisdomApp.vue';
import router from './wisdom-router';
import '@/shared/gbos/style.css';
import '@/shared/gbos/fleet.css';
import '@/shared/gbos/soft.css';
import '@/shared/gbos/website.css';

createApp(App).use(createPinia()).use(router).mount('#app');
