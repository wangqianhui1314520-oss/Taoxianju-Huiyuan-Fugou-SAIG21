import { createApp } from 'vue';
import '../../shared/brand.css';
import App from './App.vue';

// Naive UI 组件由 unplugin-vue-components + NaiveUiResolver 按需自动引入（见 vite.config.js）。
createApp(App).mount('#app');