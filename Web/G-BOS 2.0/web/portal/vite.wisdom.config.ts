import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { devTraffic } from './src/infrastructure/gbos/dev-traffic';

export default defineConfig({
  plugins: [
    vue(),
    devTraffic(),
    {
      name: 'wisdom-motion-entry',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          if (request.headers.accept?.includes('text/html') && !request.url?.startsWith('/wisdom.html')) {
            const query = request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
            request.url = `/wisdom.html${query}`;
          }
          next();
        });
      }
    }
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { rollupOptions: { input: fileURLToPath(new URL('./wisdom.html', import.meta.url)) } },
  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
    proxy: { '/dev-api': { target: 'http://127.0.0.1:8081', changeOrigin: true, rewrite: (path) => path.replace(/^\/dev-api/, '') } }
  }
});
