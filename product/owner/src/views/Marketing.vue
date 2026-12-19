<script setup>
import { inject, ref, computed } from 'vue';
import { MEMBER, member, ev, errText, yuan } from '../../../shared/api.js';

const state = inject('state');
const refresh = inject('refresh');
const notify = inject('notify');
const content = ref('午餐来吃碗面');
const busy = ref(false);

const coupons = computed(() => state.value?.coupons?.coupons || []);
const skipped = computed(() => state.value?.skipped || []);
const inbox = computed(() => state.value?.inbox || []);
const skipColumns = [
  { title: '消息 ID', key: 'id', ellipsis: { tooltip: true } },
  { title: '会员', key: 'memberId' },
  { title: '拦截原因', key: 'reason', render: (r) => r.reason === 'consent_revoked' ? '已退订 / 授权变更' : r.reason },
];

async function run(fn, ok) { try { await fn(); if (ok) notify(ok); await refresh(); } catch (e) { notify(errText(e), 'error'); } }
const enqueue = () => run(() => member('enqueue', { id: ev('msg'), memberId: MEMBER, channel: 'station', content: content.value }), '已入队（发送前会重查授权）');
const flush = () => run(async () => { const r = await member('flush'); notify(`投递 ${r.sent.length} 条 · 拦截 ${r.skipped.length} 条`); }, null);
const queueDemo = () => run(async () => {
  await member('subscribe', { memberId: MEMBER, channel: 'station', eventId: ev('sq') });
  await member('enqueue', { id: ev('msg'), memberId: MEMBER, channel: 'station', content: content.value });
  await member('unsubscribe', { memberId: MEMBER, channel: 'station', eventId: ev('uq') });
  const r = await member('flush');
  notify(`投递 ${r.sent.length} 条 · 拦截 ${r.skipped.length} 条`);
}, null);
</script>

<template>
  <div>
    <n-card title="生日券状态" size="small">
      <n-empty v-if="!coupons.length" description="尚未发放生日券" />
      <n-space v-else :size="10">
        <n-tag v-for="c in coupons" :key="c.code" :type="c.status === 'available' ? 'success' : 'default'" size="large" round>
          {{ c.code }} · 满{{ yuan(c.minCents) }}减{{ yuan(c.discountCents) }} · {{ c.status === 'available' ? '可用' : '已使用' }}
        </n-tag>
      </n-space>
    </n-card>

    <n-card title="站内触达（演示渠道）" size="small" style="margin-top: 16px">
      <n-space vertical :size="12">
        <n-input-group>
          <n-input v-model:value="content" placeholder="提醒内容（1～140 字）" />
          <n-button :loading="busy" @click="enqueue">入队</n-button>
          <n-button type="primary" :loading="busy" @click="flush">投递</n-button>
        </n-input-group>
        <n-button size="small" @click="queueDemo">演示：订阅 → 入队 → 退订 → 投递（应零投递）</n-button>
        <p class="hint">发送前逐条重查当前授权与版本；已退订或授权变更则跳过并留痕。未经同意零发送。</p>
      </n-space>
    </n-card>

    <n-grid :cols="2" :x-gap="16" item-responsive responsive="screen" style="margin-top: 16px">
      <n-gi span="2 m:1">
        <n-card :title="`拦截审计（${skipped.length}）`" size="small">
          <n-data-table :columns="skipColumns" :data="skipped" :bordered="false" size="small" :max-height="240" />
        </n-card>
      </n-gi>
      <n-gi span="2 m:1">
        <n-card :title="`已投递收件箱（${inbox.length}）`" size="small">
          <n-empty v-if="!inbox.length" description="暂无投递" />
          <n-list v-else>
            <n-list-item v-for="(m, i) in inbox" :key="i">
              <n-thing :title="m.content" :description="`${m.memberId} · ${m.channel} · ${m.at}`" />
            </n-list-item>
          </n-list>
        </n-card>
      </n-gi>
    </n-grid>
  </div>
</template>

<style scoped>
.hint { font-size: 12px; color: #6c7f7f; margin: 0; }
</style>