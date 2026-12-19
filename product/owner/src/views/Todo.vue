<script setup>
import { inject, computed } from 'vue';
import { useDialog } from 'naive-ui';
import { MEMBER, member, api, ev, errText } from '../../../shared/api.js';

const state = inject('state');
const rec = inject('rec');
const refresh = inject('refresh');
const notify = inject('notify');
const setPage = inject('setPage');
const dialog = useDialog();

const rate = computed(() => state.value?.rate || {});
const joined = computed(() => !!state.value?.joined);
const coupon = computed(() => (state.value?.coupons?.coupons || [])[0] || null);
const skipped = computed(() => state.value?.skipped || []);
const consent = computed(() => {
  const row = (state.value?.consents || []).find((c) => c.memberId === MEMBER);
  return ((row && row.channels) || []).find((c) => c.channel === 'station') || { granted: false };
});

const todos = computed(() => {
  const list = [];
  if (rec.value && !rec.value.allMatch) list.push({ type: 'error', text: '引擎对账异常：核心积分与 LIP 余额不一致', action: 'data', label: '去对账' });
  if (skipped.value.length) list.push({ type: 'warning', text: `有 ${skipped.value.length} 条提醒在发送前被拦截（已退订/授权变更）`, action: 'marketing', label: '查看审计' });
  if (joined.value && !coupon.value) list.push({ type: 'info', text: '会员 M021 的生日券尚未领取', action: 'redeem', label: '去核销台' });
  if (joined.value && !consent.value.granted) list.push({ type: 'default', text: '会员未订阅提醒 —— 尊重授权，不代为订阅', action: null, label: '' });
  if (!joined.value) list.push({ type: 'info', text: '会员 M021 尚未入会，可在顾客端一键入会', action: null, label: '' });
  if (!list.length) list.push({ type: 'success', text: '暂无待办，经营状态正常', action: null, label: '' });
  return list;
});

async function run(fn, ok) { try { await fn(); notify(ok); await refresh(); } catch (e) { notify(errText(e), 'error'); } }
const queueDemo = () => run(async () => {
  await member('subscribe', { memberId: MEMBER, channel: 'station', eventId: ev('sq') });
  await member('enqueue', { id: ev('msg'), memberId: MEMBER, channel: 'station', content: '午餐来吃碗面' });
  await member('unsubscribe', { memberId: MEMBER, channel: 'station', eventId: ev('uq') });
  const r = await member('flush');
  notify(`投递 ${r.sent.length} 条 · 拦截 ${r.skipped.length} 条`);
}, '已演示：排队后退订');
function reset() {
  dialog.warning({
    title: '重置演示数据', content: '将清空当前会员、积分、券与投递记录，恢复到基线（7/20）。确定继续？',
    positiveText: '重置', negativeText: '取消',
    onPositiveClick: async () => { try { await api('/api/state', { action: 'reset' }); notify('演示已重置'); await refresh(); } catch (e) { notify(errText(e), 'error'); } },
  });
}
</script>

<template>
  <div>
    <n-grid :cols="4" :x-gap="12" responsive="screen" item-responsive>
      <n-gi span="4 s:2 m:1">
        <n-card size="small"><n-statistic label="近 30 天复购率" :value="rate.percent ?? 0"><template #suffix>%</template></n-statistic><div class="sub">{{ rate.label }} · 按会员去重</div></n-card>
      </n-gi>
      <n-gi span="4 s:2 m:1">
        <n-card size="small"><n-statistic label="会员 M021 积分" :value="state.points.points" /></n-card>
      </n-gi>
      <n-gi span="4 s:2 m:1">
        <n-card size="small"><n-statistic label="投递拦截" :value="skipped.length" /></n-card>
      </n-gi>
      <n-gi span="4 s:2 m:1">
        <n-card size="small"><n-statistic label="引擎对账" :value="rec?.allMatch ? '一致' : '异常'" /></n-card>
      </n-gi>
    </n-grid>

    <n-card title="今日待办" size="small" style="margin-top: 16px">
      <n-list>
        <n-list-item v-for="(t, i) in todos" :key="i">
          <n-thing>
            <template #avatar><n-tag :type="t.type" size="small" round>{{ { error: '紧急', warning: '注意', info: '提示', success: '正常', default: '授权' }[t.type] }}</n-tag></template>
            <template #description>{{ t.text }}</template>
          </n-thing>
          <template #suffix><n-button v-if="t.action" size="tiny" type="primary" ghost @click="setPage(t.action)">{{ t.label }}</n-button></template>
        </n-list-item>
      </n-list>
    </n-card>

    <n-card title="快捷操作" size="small" style="margin-top: 16px">
      <n-space>
        <n-button type="primary" @click="setPage('redeem')">去核销台</n-button>
        <n-button @click="queueDemo">演示：排队后退订</n-button>
        <n-button type="error" ghost @click="reset">重置演示</n-button>
      </n-space>
    </n-card>
  </div>
</template>

<style scoped>
.sub { font-size: 12px; color: #6c7f7f; margin-top: 4px; }
</style>