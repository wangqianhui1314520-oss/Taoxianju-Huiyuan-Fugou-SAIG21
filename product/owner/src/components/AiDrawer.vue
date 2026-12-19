<script setup>
import { ref, nextTick } from 'vue';
import { assistant } from '../../../shared/api.js';

const QUICK = ['复购率怎么算？', '积分怎么冲回？', '有拦截记录吗？', '生日券规则'];
const msgs = ref([{ who: 'ai', text: '店主您好，我可以解读复购率、积分流水和退订拦截。' }]);
const input = ref('');
const src = ref('');
const busy = ref(false);
const logEl = ref(null);
function scroll() { nextTick(() => { if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight; }); }
async function send(q) {
  const text = (typeof q === 'string' ? q : input.value).trim();
  if (!text || busy.value) return;
  input.value = '';
  msgs.value.push({ who: 'me', text });
  busy.value = true; src.value = '正在思考…'; scroll();
  try {
    const r = await assistant(text, 'owner');
    msgs.value.push({ who: 'ai', text: r.text });
    src.value = `${r.intent} · ${r.source === 'model' ? '在线模型 deepseek-flash' : '本地规则兜底'} · ${r.meta.ms}ms`;
  } catch {
    msgs.value.push({ who: 'ai', text: '暂时无法回答，请稍后再试。' });
    src.value = '';
  } finally { busy.value = false; scroll(); }
}
</script>

<template>
  <div class="aid">
    <div class="log" ref="logEl">
      <div v-for="(m, i) in msgs" :key="i" class="msg" :class="m.who">{{ m.text }}</div>
    </div>
    <div class="chips">
      <n-button v-for="q in QUICK" :key="q" size="tiny" secondary @click="send(q)">{{ q }}</n-button>
    </div>
    <n-input-group>
      <n-input v-model:value="input" placeholder="问点什么…" @keydown.enter="send()" />
      <n-button type="primary" :loading="busy" @click="send()">发送</n-button>
    </n-input-group>
    <div class="src">{{ src }}</div>
  </div>
</template>

<style scoped>
.aid { display: flex; flex-direction: column; height: 100%; }
.log { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 4px 2px; min-height: 200px; }
.msg { padding: 9px 12px; border-radius: 12px; max-width: 92%; font-size: 13px; line-height: 1.55; word-break: break-word; }
.msg.ai { background: #f1ede3; align-self: flex-start; }
.msg.me { background: #1f5c63; color: #fff; align-self: flex-end; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
.src { font-size: 11px; color: #6c7f7f; margin-top: 8px; min-height: 14px; }
</style>