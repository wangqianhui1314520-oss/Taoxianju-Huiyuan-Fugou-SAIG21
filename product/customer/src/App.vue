<script setup>
import { ref, provide, onMounted } from 'vue';
import { showToast } from 'vant';
import { getState, errText } from '../../shared/api.js';
import MemberCard from './views/MemberCard.vue';
import Coupons from './views/Coupons.vue';
import Mine from './views/Mine.vue';
import AiChat from '../../shared/AiChat.vue';

const state = ref(null);
const tab = ref('card');
const aiOpen = ref(false);
const loading = ref(true);
const loadError = ref('');

async function refresh() {
  try { state.value = await getState(); loadError.value = ''; }
  catch (e) { loadError.value = errText(e); }
  finally { loading.value = false; }
}
const notify = (t) => showToast(t);
provide('state', state);
provide('refresh', refresh);
provide('notify', notify);
provide('setTab', (t) => { tab.value = t; });
onMounted(refresh);
</script>

<template>
  <div class="m-app">
    <van-nav-bar title="陶仙居 · 老顾客复购助手" />
    <div v-if="loading" class="m-loading"><van-loading type="spinner">加载中…</van-loading></div>
    <van-empty v-else-if="loadError" :description="loadError" />
    <template v-else>
      <MemberCard v-show="tab === 'card'" />
      <Coupons v-show="tab === 'coupon'" />
      <Mine v-show="tab === 'mine'" />
    </template>

    <button class="ai-fab" aria-label="AI 助手" @click="aiOpen = true">
      <van-icon name="chat-o" size="22" />
    </button>
    <AiChat v-model:open="aiOpen" role="guest" />

    <van-tabbar v-model="tab" active-color="#1f5c63" inactive-color="#6c7f7f" placeholder>
      <van-tabbar-item name="card" icon="user-o">会员卡</van-tabbar-item>
      <van-tabbar-item name="coupon" icon="coupon-o">券包</van-tabbar-item>
      <van-tabbar-item name="mine" icon="setting-o">我的</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<style>
body { margin: 0; background: var(--txj-paper); color: var(--txj-ink); }
.m-app { max-width: 560px; margin: 0 auto; min-height: 100vh; }
.m-loading { display: flex; justify-content: center; padding: 80px 0; }
.ai-fab {
  position: fixed; right: 18px; bottom: 76px; z-index: 99;
  width: 50px; height: 50px; border-radius: 50%; border: none;
  background: var(--txj-teal); color: #fff; display: grid; place-items: center;
  box-shadow: 0 4px 14px rgba(31, 92, 99, .35); cursor: pointer;
}
.ai-fab:active { background: var(--txj-teal-dark); }
.van-nav-bar { background: var(--txj-card); }
.van-nav-bar__title { color: var(--txj-ink); font-weight: 600; }
</style>