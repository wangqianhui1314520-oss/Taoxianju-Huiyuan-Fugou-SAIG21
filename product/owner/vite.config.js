import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root,
  base: '/admin/',
  plugins: [vue(), Components({ resolvers: [NaiveUiResolver()], dts: false })],
  build: { outDir: resolve(root, '../../backend/web/admin'), emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});