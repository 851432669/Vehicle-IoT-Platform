import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath,URL } from 'node:url';
/** 官网构建为同源静态产物，Vue路由仍使用根路径。 */
export default defineConfig({base:'/portal/',plugins:[vue()],resolve:{alias:{'@':fileURLToPath(new URL('./src',import.meta.url))}},build:{outDir:'dist',rollupOptions:{input:fileURLToPath(new URL('./wisdom.html',import.meta.url))}}});
