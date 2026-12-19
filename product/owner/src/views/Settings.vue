<script setup>
import { inject } from 'vue';
import { useDialog } from 'naive-ui';
import { api, errText } from '../../../shared/api.js';

const refresh = inject('refresh');
const notify = inject('notify');
const dialog = useDialog();

function reset() {
  dialog.warning({
    title: '重置演示数据', content: '清空会员、积分、券、投递与引擎账本，恢复基线（复购率 7/20）。确定继续？',
    positiveText: '重置', negativeText: '取消',
    onPositiveClick: async () => { try { await api('/api/state', { action: 'reset' }); notify('演示已重置'); await refresh(); } catch (e) { notify(errText(e), 'error'); } },
  });
}
</script>

<template>
  <div>
    <n-card title="业务规则与红线" size="small">
      <n-descriptions bordered :column="1" label-placement="left" size="small">
        <n-descriptions-item label="积分">每实付满 1 元积 1 分（按分计算向下取整）；退款按本单最新净额重算冲回；全退订单不计复购。</n-descriptions-item>
        <n-descriptions-item label="生日券">满 15 减 3，每位会员每年一张；核销与落单同一事务完成，同券不可二次核销；全退后原券不恢复。</n-descriptions-item>
        <n-descriptions-item label="复购率">近 30 天 ≥2 笔有效消费会员数 ÷ ≥1 笔会员数，按人去重；分母为 0 显示「暂无消费会员」。</n-descriptions-item>
        <n-descriptions-item label="授权红线">入会默认不订阅；按渠道单独同意；退订一步完成；投递前逐条重查授权，退订即拦截并留痕。未经同意零发送。</n-descriptions-item>
        <n-descriptions-item label="AI 边界">模型只做意图分类，答案由本地真实数据生成；模型无交易权、无发送权。异常自动本地兜底。</n-descriptions-item>
      </n-descriptions>
    </n-card>

    <n-card title="数据与持久化" size="small" style="margin-top: 16px">
      <n-space vertical :size="10">
        <n-alert type="info" title="SQLite 持久化">会员核心状态与 LIP 引擎账本均落盘（backend/data/taoxianju21.db），重启不丢；重置恢复基线。仅本机监听，校验 Host/Origin/会话，CSP 禁外连，限流 40 次/60 秒。</n-alert>
        <n-alert type="success" title="LIP 引擎镜像">落单走协议 postAccrual，退款用核心精确差额 postManualAdjustment，引擎余额与核心积分恒等对账（见数据对账页）。镜像失败仅降级，不阻断核心交易。</n-alert>
        <n-button type="error" ghost @click="reset">重置演示数据</n-button>
      </n-space>
    </n-card>

    <n-card title="入口" size="small" style="margin-top: 16px">
      <n-space>
        <n-button tag="a" href="/m/" target="_blank" type="primary" ghost>顾客端 H5</n-button>
        <n-button tag="a" href="/legacy" target="_blank" ghost>旧版演示（回滚）</n-button>
        <n-button tag="a" href="/health" target="_blank" ghost>服务状态</n-button>
      </n-space>
    </n-card>
  </div>
</template>