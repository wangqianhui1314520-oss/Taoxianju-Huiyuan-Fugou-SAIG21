<script setup>
import { inject, ref, computed, onMounted } from 'vue';
import { engine, errText } from '../../../shared/api.js';

const state = inject('state');
const rec = inject('rec');
const notify = inject('notify');
const ledger = ref([]);
const admin = ref(null);

const rate = computed(() => state.value?.rate || {});
const detailRows = computed(() => (rate.value.detail || []).map((d) => ({ ...d, repeat: d.validOrders >= 2 })));
const detailColumns = [
  { title: '会员号', key: 'memberId' },
  { title: '有效订单数', key: 'validOrders' },
  { title: '计入复购', key: 'repeat', render: (r) => r.repeat ? '是（≥2 笔）' : '否' },
];
const recColumns = [
  { title: '会员号', key: 'memberId' },
  { title: '核心积分', key: 'core' },
  { title: '引擎余额', key: 'engine' },
  { title: '对账', key: 'match', render: (r) => r.match ? '一致' : '不一致' },
];
const ledgerColumns = [
  { title: '操作', key: 'operation' },
  { title: '会员', key: 'member_id' },
  { title: '变动', key: 'amount', render: (r) => (r.amount >= 0 ? '+' : '') + r.amount },
  { title: '订单', key: 'order_id', render: (r) => r.order_id || '—' },
];

onMounted(async () => {
  try {
    ledger.value = (await engine('ledger')).entries || [];
    admin.value = await engine('admin');
  } catch (e) { notify(errText(e), 'error'); }
});
</script>

<template>
  <div>
    <n-card title="老顾客复购率（可逐人复算）" size="small">
      <n-space align="center" :size="24">
        <n-statistic label="近 30 天复购率" :value="rate.percent ?? 0"><template #suffix>%</template></n-statistic>
        <div>
          <div class="frac">{{ rate.label }}</div>
          <div class="win">{{ rate.windowFrom }} ~ {{ rate.windowTo }} · 按会员去重</div>
        </div>
      </n-space>
      <n-data-table style="margin-top: 14px" :columns="detailColumns" :data="detailRows" :bordered="false" size="small" :max-height="280" />
      <p class="hint">复购率 ＝ 近 30 天 ≥2 笔有效消费的会员数 ÷ ≥1 笔有效消费的会员数（不是订单数之比）。取消、全退、窗口外不计；部分退按净额。</p>
    </n-card>

    <n-card title="引擎对账（核心积分 vs LIP 余额）" size="small" style="margin-top: 16px">
      <template #header-extra>
        <n-tag v-if="rec" :type="rec.allMatch ? 'success' : 'error'" size="small" round>{{ rec.allMatch ? '全部一致' : '存在差异' }}</n-tag>
      </template>
      <n-alert v-if="rec && !rec.mirrorHealthy" type="warning" :title="'镜像降级：' + (rec.mirrorError || '未知')" style="margin-bottom: 12px" />
      <n-data-table :columns="recColumns" :data="rec?.pairs || []" :bordered="false" size="small" :max-height="260" />
    </n-card>

    <n-grid :cols="2" :x-gap="16" item-responsive responsive="screen" style="margin-top: 16px">
      <n-gi span="2 m:1">
        <n-card :title="`LIP 账本流水（${ledger.length}）`" size="small">
          <n-data-table :columns="ledgerColumns" :data="ledger" :bordered="false" size="small" :max-height="260" />
        </n-card>
      </n-gi>
      <n-gi span="2 m:1">
        <n-card title="LIP 管理快照" size="small">
          <n-descriptions v-if="admin" bordered :column="1" label-placement="left" size="small">
            <n-descriptions-item label="活跃会员">{{ admin.summary.active_members }}</n-descriptions-item>
            <n-descriptions-item label="积分存量">{{ admin.summary.points_outstanding }}</n-descriptions-item>
            <n-descriptions-item label="累计发放">{{ admin.summary.points_issued }}</n-descriptions-item>
            <n-descriptions-item label="账本条目">{{ admin.summary.ledger_entries }}</n-descriptions-item>
            <n-descriptions-item label="主单位">{{ admin.summary.primary_unit }}</n-descriptions-item>
          </n-descriptions>
        </n-card>
      </n-gi>
    </n-grid>
  </div>
</template>

<style scoped>
.frac { font-size: 22px; font-weight: 700; color: #b23a2e; }
.win { font-size: 12px; color: #6c7f7f; }
.hint { font-size: 12px; color: #6c7f7f; margin: 12px 0 0; }
</style>