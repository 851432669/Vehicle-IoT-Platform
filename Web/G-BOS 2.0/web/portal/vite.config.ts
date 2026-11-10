import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { devTraffic } from './src/infrastructure/gbos/dev-traffic';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  return {
    plugins: [vue(), devTraffic()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
      proxy: { '/dev-api': { target: 'http://127.0.0.1:8081', changeOrigin: true, rewrite: (path) => path.replace(/^\/dev-api/, '') } }
    }
  };
});
