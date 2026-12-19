<script setup>
import { inject, ref, reactive, computed } from 'vue';
import { MEMBER, member, ev, errText, yuan } from '../../../shared/api.js';

const state = inject('state');
const refresh = inject('refresh');
const notify = inject('notify');

const form = reactive({ memberId: MEMBER, code: '', amount: '18.00' });
const quoteResult = ref(null);
const settleResult = ref(null);
const refundResult = ref(null);
const recentOrders = ref([]);
const refund = reactive({ orderNo: '', amount: '0.50' });
const busy = ref(false);

const availableCoupons = computed(() => (state.value?.coupons?.coupons || []).filter((c) => c.status === 'available'));
const toCents = (s) => Math.round(Number(s) * 100);
const validAmount = (s) => Number.isFinite(Number(s)) && Number(s) > 0;

async function doQuote() {
  if (!validAmount(form.amount)) { notify('请输入有效金额（元）', 'error'); return; }
  busy.value = true; quoteResult.value = null;
  try {
    quoteResult.value = await member('quote', { memberId: form.memberId, grossCents: toCents(form.amount), couponCode: form.code || null });
  } catch (e) { notify(errText(e), 'error'); }
  finally { busy.value = false; }
}
async function doSettle() {
  if (!validAmount(form.amount)) { notify('请输入有效金额（元）', 'error'); return; }
  busy.value = true;
  try {
    const orderNo = ev('A');
    const r = await member('settle', { orderNo, memberId: form.memberId, grossCents: toCents(form.amount), couponCode: form.code || null, eventId: ev('pay') });
    settleResult.value = r;
    recentOrders.value.unshift({ orderNo, netCents: r.order.netCents, refundCents: 0 });
    refund.orderNo = orderNo;
    quoteResult.value = null;
    notify('核销成功');
    await refresh();
  } catch (e) { notify(errText(e), 'error'); }
  finally { busy.value = false; }
}
async function doRefund() {
  if (!refund.orderNo) { notify('请选择要退款的订单', 'error'); return; }
  if (!validAmount(refund.amount)) { notify('请输入有效退款金额（元）', 'error'); return; }
  busy.value = true;
  try {
    const r = await member('refund', { refundNo: ev('R'), orderNo: refund.orderNo, cents: toCents(refund.amount), eventId: ev('refund') });
    refundResult.value = r;
    const o = recentOrders.value.find((x) => x.orderNo === refund.orderNo);
    if (o) o.refundCents += toCents(refund.amount);
    notify('已退款并冲回积分');
    await refresh();
  } catch (e) { notify(errText(e), 'error'); }
  finally { busy.value = false; }
}
function pickCoupon(code) { form.code = code; }
</script>

<template>
  <div>
    <n-card title="核销台 · 先查证，再确认" size="small">
      <n-space vertical :size="14">
        <n-grid :cols="3" :x-gap="12" item-responsive responsive="screen">
          <n-gi span="3 s:1"><n-input v-model:value="form.memberId" placeholder="会员号"><template #prefix>会员</template></n-input></n-gi>
          <n-gi span="3 s:1"><n-input v-model:value="form.code" placeholder="券码（可留空＝无券）"><template #prefix>券码</template></n-input></n-gi>
          <n-gi span="3 s:1"><n-input v-model:value="form.amount" placeholder="金额（元）"><template #prefix>¥</template></n-input></n-gi>
        </n-grid>

        <n-space v-if="availableCoupons.length" :size="8">
          <span class="hint">可用券：</span>
          <n-button v-for="c in availableCoupons" :key="c.code" size="tiny" secondary type="primary" @click="pickCoupon(c.code)">{{ c.code }}（满{{ yuan(c.minCents) }}减{{ yuan(c.discountCents) }}）</n-button>
        </n-space>

        <n-space>
          <n-button :loading="busy" @click="doQuote">查证试算</n-button>
          <n-button type="primary" :loading="busy" @click="doSettle">确认核销</n-button>
        </n-space>

        <n-alert v-if="quoteResult" type="info" title="试算结果（不扣券）">
          原价 {{ yuan(quoteResult.grossCents) }} − 优惠 {{ yuan(quoteResult.discountCents) }} ＝ 应付 <b>{{ yuan(quoteResult.netCents) }}</b>
        </n-alert>
        <n-alert v-if="settleResult" type="success" title="核销成功">
          实付 <b>{{ yuan(settleResult.order.netCents) }}</b> · 本单 +{{ settleResult.order.pointBasis }} 分 · 当前 {{ settleResult.points }} 分
          <span v-if="settleResult.couponStatus"> · 券状态：{{ settleResult.couponStatus === 'used' ? '已核销' : settleResult.couponStatus }}</span>
        </n-alert>
      </n-space>
    </n-card>

    <n-card title="退款 · 按净额冲回积分" size="small" style="margin-top: 16px">
      <n-space vertical :size="14">
        <n-grid :cols="3" :x-gap="12" item-responsive responsive="screen">
          <n-gi span="3 s:2">
            <n-select v-model:value="refund.orderNo" :options="recentOrders.map(o => ({ label: `${o.orderNo} · 净 ${yuan(o.netCents - o.refundCents)}`, value: o.orderNo }))" placeholder="选择本次核销的订单" />
          </n-gi>
          <n-gi span="3 s:1"><n-input v-model:value="refund.amount" placeholder="退款金额（元）"><template #prefix>¥</template></n-input></n-gi>
        </n-grid>
        <n-button type="error" ghost :loading="busy" @click="doRefund">退款并冲回</n-button>
        <n-alert v-if="refundResult" type="warning" title="退款完成">
          积分变动 <b>{{ refundResult.delta }}</b> · 当前 {{ refundResult.points }} 分 · 订单状态 {{ refundResult.order.status }}
        </n-alert>
        <p class="hint">退款按本单最新净额重算积分冲差额；全退后原券不恢复。重复退款会被拦截。</p>
      </n-space>
    </n-card>
  </div>
</template>

<style scoped>
.hint { font-size: 12px; color: #6c7f7f; margin: 0; }
</style>