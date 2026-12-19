import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root,
  base: '/m/',
  plugins: [vue()],
  build: { outDir: resolve(root, '../../backend/web/m'), emptyOutDir: true },
});