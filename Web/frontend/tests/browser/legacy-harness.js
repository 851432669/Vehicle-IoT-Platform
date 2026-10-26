// Test-only component host. Loaded by Vite/Playwright; never registered as a product route.
import { createApp, h, nextTick } from 'vue';
import { useAppStore } from '@/application/store/modules/app';
import { useSettingsStore } from '@/application/store/modules/settings';
const modules = import.meta.glob('/src/presentation/**/*.vue');
let current, node, instance;
const calls = [];
export async function load(file) {
  const loader = modules['/src/presentation/' + file];
  if (!loader) throw new Error('Unknown component: ' + file);
  return (await loader()).default;
}
export async function mount(file, props = {}) {
  unmount();
  const host = document.querySelector('#app').__vue_app__;
  const component = await load(file);
  node = document.createElement('section');
  node.id = 'qa-legacy';
  Object.assign(node.style, { position: 'relative', zIndex: '2000', background: 'white', minHeight: '200px' });
  document.body.append(node);
  current = createApp({ render: () => h(component, props) });
  current._context.components = { ...host._context.components };
  current._context.directives = { ...host._context.directives };
  current._context.provides = Object.create(host._context.provides);
  Object.defineProperties(current.config.globalProperties, Object.getOwnPropertyDescriptors(host.config.globalProperties));
  current.config.globalProperties.$router = {
    push: (target) => {
      calls.push(target);
      return Promise.resolve();
    }
  };
  current.mount(node);
  instance = current._instance.subTree.component;
  await nextTick();
}
export function state() {
  return instance.setupState;
}
export function exposed() {
  return instance.exposed;
}
export function navigationCalls() {
  return calls;
}
export function stores() {
  return { app: useAppStore(), settings: useSettingsStore() };
}
export function unmount() {
  current?.unmount();
  node?.remove();
  current = null;
  node = null;
}
