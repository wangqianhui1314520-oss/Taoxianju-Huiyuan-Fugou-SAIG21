<script setup>
import { ref, provide, onMounted, h, shallowRef } from 'vue';
import { useMessage, NIcon } from 'naive-ui';
import {
  HomeOutline, ScanOutline, PeopleOutline, GiftOutline, StatsChartOutline, SettingsOutline, ChatbubbleEllipsesOutline,
} from '@vicons/ionicons5';
import { getState, engine, errText } from '../../shared/api.js';
import Todo from './views/Todo.vue';
import Redeem from './views/Redeem.vue';
import Members from './views/Members.vue';
import Marketing from './views/Marketing.vue';
import Data from './views/Data.vue';
import Settings from './views/Settings.vue';
import AiDrawer from './components/AiDrawer.vue';

const message = useMessage();
const notify = (t, type = 'success') => message[type](t);
const state = ref(null);
const rec = ref(null);
const page = ref('todo');
const collapsed = ref(false);
const aiOpen = ref(false);
const loadError = ref('');

const views = { todo: Todo, redeem: Redeem, members: Members, marketing: Marketing, data: Data, settings: Settings };
const icon = (Comp) => () => h(NIcon, null, { default: () => h(Comp) });
const menuOptions = [
  { label: '今日待办', key: 'todo', icon: icon(HomeOutline) },
  { label: '核销台', key: 'redeem', icon: icon(ScanOutline) },
  { label: '会员', key: 'members', icon: icon(PeopleOutline) },
  { label: '营销触达', key: 'marketing', icon: icon(GiftOutline) },
  { label: '数据对账', key: 'data', icon: icon(StatsChartOutline) },
  { label: '设置', key: 'settings', icon: icon(SettingsOutline) },
];

async function refresh() {
  try {
    state.value = await getState();
    rec.value = await engine('reconcile');
    loadError.value = '';
  } catch (e) { loadError.value = errText(e); }
}
provide('state', state);
provide('rec', rec);
provide('refresh', refresh);
provide('notify', notify);
provide('setPage', (p) => { page.value = p; });
onMounted(refresh);
</script>

<template>
  <n-layout has-sider style="height: 100vh">
    <n-layout-sider bordered :width="216" collapse-mode="width" :collapsed-width="64" :collapsed="collapsed" show-trigger="bar" @collapse="collapsed = true" @expand="collapsed = false">
      <div class="brand" :class="{ mini: collapsed }">
        <span class="seal">陶</span>
        <div v-if="!collapsed" class="brand-txt"><b>陶仙居</b><small>经营控制台 · #21</small></div>
      </div>
      <n-menu :value="page" :options="menuOptions" :collapsed="collapsed" :collapsed-width="64" :indent="20" @update:value="page = $event" />
    </n-layout-sider>
    <n-layout>
      <n-layout-header bordered class="head">
        <b class="head-title">{{ menuOptions.find(m => m.key === page)?.label }}</b>
        <n-space align="center" :size="12">
          <n-tag size="small" type="warning" round>虚构演示数据</n-tag>
          <n-tag v-if="rec" size="small" :type="rec.allMatch ? 'success' : 'error'" round>引擎对账 {{ rec.allMatch ? '一致' : '异常' }}</n-tag>
          <n-button size="small" type="primary" ghost @click="aiOpen = true">
            <template #icon><n-icon><ChatbubbleEllipsesOutline /></n-icon></template>
            AI 助手
          </n-button>
        </n-space>
      </n-layout-header>
      <n-layout-content content-style="padding: 20px; background: #f6f2e9;" :native-scrollbar="false">
        <n-alert v-if="loadError" type="error" :title="loadError" style="margin-bottom: 16px" />
        <component :is="views[page]" v-else-if="state" />
        <div v-else class="loading"><n-spin size="large" /></div>
      </n-layout-content>
    </n-layout>
  </n-layout>

  <n-drawer v-model:show="aiOpen" :width="380" placement="right">
    <n-drawer-content title="AI 助手 · 店主端" closable>
      <AiDrawer />
    </n-drawer-content>
  </n-drawer>
</template>

<style scoped>
.brand { display: flex; align-items: center; gap: 10px; padding: 16px 18px; }
.brand.mini { justify-content: center; padding: 16px 0; }
.seal { width: 36px; height: 36px; border-radius: 50%; background: #b23a2e; color: #fff; display: grid; place-items: center; font-size: 18px; font-weight: 700; flex: none; }
.brand-txt b { display: block; font-size: 15px; color: #1b3a40; }
.brand-txt small { display: block; font-size: 11px; color: #6c7f7f; }
.head { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; background: #fffdf8; }
.head-title { font-size: 16px; color: #1b3a40; }
.loading { display: flex; justify-content: center; padding: 80px 0; }
</style>