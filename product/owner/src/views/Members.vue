<script setup>
import { inject, computed } from 'vue';
import { MEMBER, yuan } from '../../../shared/api.js';

const state = inject('state');
const rows = computed(() => (state.value?.rate?.detail || []).map((d) => ({ ...d, repeat: d.validOrders >= 2 })));
const columns = [
  { title: '会员号', key: 'memberId' },
  { title: '近 30 天有效订单', key: 'validOrders' },
  { title: '是否复购', key: 'repeat', render: (r) => r.repeat ? '复购' : '单次' },
];
const points = computed(() => state.value?.points?.points ?? 0);
const coupons = computed(() => state.value?.coupons?.coupons || []);
const channels = computed(() => {
  const row = (state.value?.consents || []).find((c) => c.memberId === MEMBER);
  return (row && row.channels) || [];
});
const joined = computed(() => !!state.value?.joined);
const channelName = { station: '站内提醒', sms: '短信' };
</script>

<template>
  <div>
    <n-card title="会员复购明细（近 30 天 · 按人去重）" size="small">
      <n-data-table :columns="columns" :data="rows" :bordered="false" size="small" :max-height="320" />
    </n-card>

    <n-card :title="`会员 ${MEMBER} 详情`" size="small" style="margin-top: 16px">
      <n-descriptions bordered :column="2" label-placement="left" size="small">
        <n-descriptions-item label="入会状态">{{ joined ? '已入会' : '未入会' }}</n-descriptions-item>
        <n-descriptions-item label="当前积分">{{ points }}</n-descriptions-item>
        <n-descriptions-item label="生日券">
          <span v-if="coupons.length">{{ coupons.map(c => `${c.code}（${c.status === 'available' ? '可用' : '已使用'}）`).join('、') }}</span>
          <span v-else>未领取</span>
        </n-descriptions-item>
        <n-descriptions-item label="提醒授权">
          <n-space :size="6">
            <n-tag v-for="ch in channels" :key="ch.channel" size="small" :type="ch.granted ? 'success' : 'default'" round>
              {{ channelName[ch.channel] || ch.channel }}：{{ ch.granted ? '已订阅' : '未订阅' }}
            </n-tag>
            <span v-if="!channels.length" class="muted">暂无授权记录</span>
          </n-space>
        </n-descriptions-item>
      </n-descriptions>
    </n-card>
  </div>
</template>

<style scoped>
.muted { color: #6c7f7f; font-size: 12px; }
</style>