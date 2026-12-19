<script setup>
import { ref, nextTick } from 'vue';
import { assistant } from './api.js';

const props = defineProps({ role: { type: String, default: 'guest' }, open: Boolean });
const emit = defineEmits(['update:open']);
const WELCOME = { guest: '您好，我可以帮您查积分、生日券和提醒授权。', owner: '店主您好，我可以解读复购率、积分流水和退订拦截。' };
const QUICK = { guest: ['我有多少积分？', '我的券能用吗？', '怎么退订？'], owner: ['复购率怎么算？', '积分怎么冲回？', '有拦截记录吗？'] };
const msgs = ref([{ who: 'ai', text: WELCOME[props.role] }]);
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
    const r = await assistant(text, props.role);
    msgs.value.push({ who: 'ai', text: r.text });
    src.value = `${r.intent} · ${r.source === 'model' ? '在线模型 deepseek-flash' : '本地规则兜底'} · ${r.meta.ms}ms`;
  } catch (e) {
    msgs.value.push({ who: 'ai', text: e.message === 'member_not_found' ? '请先在会员卡点「一键入会」，再问我积分和券。' : '暂时无法回答，请稍后再试。' });
    src.value = '';
  } finally { busy.value = false; scroll(); }
}
</script>

<template>
  <van-popup :show="open" position="bottom" round :style="{ height: '72%' }" @update:show="emit('update:open', $event)">
    <div class="chat">
      <div class="chat-head">
        <b>AI 助手</b>
        <van-tag plain type="primary">{{ role === 'guest' ? '顾客端' : '店主端' }}</van-tag>
        <button class="chat-close" @click="emit('update:open', false)">收起</button>
      </div>
      <div class="chat-log" ref="logEl">
        <div v-for="(m, i) in msgs" :key="i" class="msg" :class="m.who">{{ m.text }}</div>
      </div>
      <div class="chat-chips">
        <button v-for="q in QUICK[role]" :key="q" class="chip" @click="send(q)">{{ q }}</button>
      </div>
      <div class="chat-input">
        <input v-model="input" placeholder="问点什么…" aria-label="向 AI 助手提问" @keydown.enter="send()" />
        <van-button type="primary" size="small" :loading="busy" @click="send()">发送</van-button>
      </div>
      <div class="chat-src">{{ src }}</div>
    </div>
  </van-popup>
</template>

<style scoped>
.chat { display: flex; flex-direction: column; height: 100%; padding: 16px; box-sizing: border-box; }
.chat-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.chat-head b { font-size: 15px; }
.chat-close { margin-left: auto; border: none; background: transparent; color: var(--txj-muted); font-size: 13px; cursor: pointer; }
.chat-log { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 4px 2px; }
.msg { padding: 9px 12px; border-radius: 12px; max-width: 90%; font-size: 14px; line-height: 1.55; word-break: break-word; }
.msg.ai { background: #f1ede3; align-self: flex-start; }
.msg.me { background: var(--txj-teal); color: #fff; align-self: flex-end; }
.chat-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
.chip { border: 1px solid var(--txj-line); background: #fff; color: var(--txj-muted); font-size: 12px; padding: 4px 10px; border-radius: 99px; cursor: pointer; }
.chip:hover { border-color: var(--txj-teal); color: var(--txj-teal); }
.chat-input { display: flex; gap: 8px; }
.chat-input input { flex: 1; min-width: 0; border: 1px solid var(--txj-line); border-radius: 10px; padding: 9px 12px; font-size: 14px; }
.chat-src { font-size: 11px; color: var(--txj-muted); margin-top: 8px; min-height: 14px; }
</style>