<script setup>
import { inject, ref, computed } from 'vue';
import { yuan } from '../../../shared/api.js';

const state = inject('state');
const active = ref('available');
const all = computed(() => state.value?.coupons?.coupons || []);
const buckets = computed(() => ({
  available: all.value.filter((c) => c.status === 'available'),
  used: all.value.filter((c) => c.status === 'used'),
  expired: all.value.filter((c) => c.status !== 'available' && c.status !== 'used'),
}));
const list = computed(() => buckets.value[active.value] || []);
const label = { available: '可用', used: '已使用', expired: '已过期' };
</script>

<template>
  <div class="page">
    <van-tabs v-model:active="active" color="#1f5c63" title-active-color="#1f5c63" sticky>
      <van-tab v-for="key in ['available', 'used', 'expired']" :key="key" :name="key" :title="`${label[key]} (${buckets[key].length})`" />
    </van-tabs>

    <div class="list">
      <van-empty v-if="!list.length" :description="`暂无${label[active]}的券`" />
      <div v-for="c in list" :key="c.code" class="coupon" :class="{ disabled: c.status !== 'available' }">
        <div class="coupon-amt">
          <b>¥{{ (c.discountCents / 100).toFixed(0) }}</b>
          <small>满 {{ yuan(c.minCents) }} 可用</small>
        </div>
        <div class="coupon-info">
          <b>生日券</b>
          <small>{{ c.code }} · {{ c.year }} 年</small>
        </div>
        <van-tag :type="c.status === 'available' ? 'success' : 'default'" plain>{{ label[c.status] || c.status }}</van-tag>
      </div>
    </div>
    <p class="fine">生日券一年一张，核销后不可二次使用；全退后原券不恢复。</p>
  </div>
</template>

<style scoped>
.page { padding-bottom: 24px; }
.list { padding: 16px 14px 0; display: flex; flex-direction: column; gap: 12px; }
.coupon { display: flex; align-items: center; gap: 14px; background: var(--txj-card); border: 1px solid var(--txj-line); border-radius: 14px; padding: 16px; }
.coupon.disabled { opacity: .6; }
.coupon-amt { text-align: center; min-width: 76px; border-right: 1px dashed var(--txj-line); padding-right: 12px; }
.coupon-amt b { display: block; font-size: 28px; color: var(--txj-red); line-height: 1.1; }
.coupon-amt small { font-size: 11px; color: var(--txj-muted); }
.coupon-info { flex: 1; min-width: 0; }
.coupon-info b { display: block; font-size: 15px; }
.coupon-info small { display: block; font-size: 12px; color: var(--txj-muted); word-break: break-all; }
.fine { color: var(--txj-muted); font-size: 12px; padding: 14px 18px 0; margin: 0; }
</style>