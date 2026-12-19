import { createApp } from 'vue';
import Vant from 'vant';
import 'vant/lib/index.css';
import '../../shared/brand.css';
import App from './App.vue';

if (localStorage.getItem('txj-big') === '1') document.documentElement.classList.add('txj-big');
createApp(App).use(Vant).mount('#app');