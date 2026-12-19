<script setup>
import { inject, ref, computed } from 'vue';
import { MEMBER, member, ev, errText } from '../../../shared/api.js';

const state = inject('state');
const refresh = inject('refresh');
const notify = inject('notify');

const joined = computed(() => !!state.value?.joined);
const consent = computed(() => {
  const row = (state.value?.consents || []).find((c) => c.memberId === MEMBER);
  return ((row && row.channels) || []).find((c) => c.channel === 'station') || { granted: false };
});
const ledger = computed(() => state.value?.points?.ledger || []);
const big = ref(localStorage.getItem('txj-big') === '1');

async function toggleConsent(val) {
  if (!joined.value) { notify('请先在会员卡入会'); return; }
  try {
    await member(val ? 'subscribe' : 'unsubscribe', { memberId: MEMBER, channel: 'station', eventId: ev('consent') });
    notify(val ? '已订阅站内提醒（仅站内）' : '已退订站内提醒');
  } catch (e) { notify(errText(e)); }
  await refresh();
}
function toggleBig(val) {
  big.value = val;
  document.documentElement.classList.toggle('txj-big', val);
  localStorage.setItem('txj-big', val ? '1' : '0');
}
const reasonText = { settle: '消费积分', refund: '退款冲回' };
</script>

<template>
  <div class="page">
    <van-cell-group inset title="提醒订阅">
      <van-cell title="站内到店提醒" label="单独同意 · 退订一步完成，无二次挽留">
        <template #value>
          <van-switch :model-value="consent.granted" size="22" active-color="#1f5c63" @change="toggleConsent" />
        </template>
      </van-cell>
    </van-cell-group>
    <p class="fine">入会不等于订阅。退订后，排队中的提醒也会在发送前被拦截。</p>

    <van-cell-group inset title="积分流水">
      <van-empty v-if="!ledger.length" description="暂无积分流水" image-size="60" />
      <van-cell v-for="(l, i) in ledger" :key="i" :title="reasonText[l.reason] || l.reason" :label="l.orderNo || l.eventId">
        <template #value>
          <span class="delta" :class="{ minus: l.delta < 0 }">{{ l.delta >= 0 ? '+' : '' }}{{ l.delta }}</span>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group inset title="偏好与说明">
      <van-cell title="大字模式" label="放大字号，方便长辈使用">
        <template #value><van-switch :model-value="big" size="22" active-color="#1f5c63" @change="toggleBig" /></template>
      </van-cell>
      <van-cell title="生日" label="12 月 · 生日券满 15 减 3，一年一张" />
      <van-cell title="积分规则" label="每实付满 1 元积 1 分（向下取整），退款按净额冲回" />
      <van-cell title="复购率口径" label="近 30 天 ≥2 笔有效消费会员数 ÷ ≥1 笔会员数，按人去重" />
    </van-cell-group>
  </div>
</template>

<style scoped>
.page { padding: 16px 0 24px; }
.fine { color: var(--txj-muted); font-size: 12px; padding: 8px 20px 0; margin: 0; }
.delta { font-weight: 600; color: var(--txj-ok); }
.delta.minus { color: var(--txj-red); }
</style>