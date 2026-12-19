// #21 助手回归：模型只分类、程序只回答、双端权限隔离、无 key 兜底。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemberSystem, parseHistoryCsv } from './member.mjs';
import { classify, answer, ask, MODEL, AssistantIssue } from './assistant.mjs';

const history = parseHistoryCsv(readFileSync(new URL('../验收素材/会员订单.csv', import.meta.url), 'utf8'));
const base = () => {
  const s = createMemberSystem({ now: '2026-12-18', history });
  s.join('M021', 'J', { birthdayMonth: 12 });
  s.settle({ orderNo: 'A1', memberId: 'M021', grossCents: 1800, eventId: 'E1' });
  return s;
};
const modelReply = (intent) => () => Response.json({ model: MODEL, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ intent }) } }] });
const expectCode = (fn, code) => assert.throws(fn, (e) => e instanceof AssistantIssue && e.code === code);

test('无 key 也能演示：本地关键词兜底分类', async () => {
  const r = await classify('我的积分有多少', 'guest', { key: '' });
  assert.equal(r.intent, 'my_points');
  assert.equal(r.source, 'local');
  const o = await classify('复购率是多少', 'owner', { key: '' });
  assert.equal(o.intent, 'repeat_rate');
});

test('模型返回白名单意图时直接使用，并记录来源', async () => {
  const r = await classify('最近回头客比例', 'owner', { key: 'k', transport: modelReply('repeat_rate') });
  assert.equal(r.intent, 'repeat_rate');
  assert.equal(r.source, 'model');
  assert.equal(r.meta.model, MODEL);
});

test('模型给出越权或不存在意图时回退本地，不采纳', async () => {
  const r = await classify('帮我发消息给所有人', 'guest', { key: 'k', transport: modelReply('send_message') });
  assert.ok(['my_points', 'my_coupon', 'my_consent', 'how_to_join', 'how_to_unsubscribe'].includes(r.intent));
  assert.equal(r.source, 'intent_fallback');
});

test('顾客端不能问店主端意图，店主端不能问顾客端意图', () => {
  const s = base();
  expectCode(() => answer('repeat_rate', { role: 'guest', memberId: 'M021', system: s }), 'intent_forbidden');
  expectCode(() => answer('my_points', { role: 'owner', memberId: 'M021', system: s }), 'intent_forbidden');
});

test('数字来自真实状态，模型无法编造积分或复购率', async () => {
  const s = base();
  const r = await ask({ question: '我有多少分', role: 'guest', memberId: 'M021', system: s, key: 'k', transport: modelReply('my_points') });
  assert.equal(r.data.points, 18);
  assert.match(r.text, /18 积分/);
  const o = await ask({ question: '复购率', role: 'owner', memberId: 'M021', system: s, key: '', transport: undefined });
  // base() 已为 M021 结算一单，故分母 21。
  assert.equal(o.data.rate, 7 / 21);
});

test('完整回答不含写操作字段：无 send/transaction/refund 能力', async () => {
  const s = base();
  for (const intent of ['my_points', 'my_coupon', 'my_consent', 'repeat_rate', 'consent_audit']) {
    const role = ['my_points', 'my_coupon', 'my_consent'].includes(intent) ? 'guest' : 'owner';
    const r = answer(intent, { role, memberId: 'M021', system: s });
    const keys = Object.keys(r).sort();
    assert.deepEqual(keys, ['data', 'intent', 'text']);
    assert(!/已发送|已投递|已退款/.test(r.text));
  }
});

test('顾客只能查自己：传入陌生会员号被服务端拒绝', async () => {
  const s = base();
  await assert.rejects(ask({ question: '我的积分', role: 'guest', memberId: 'NOT_EXIST', system: s, key: '' }), /member_not_found/);
});

test('网关异常自动降级本地，不把错误体暴露给页面', async () => {
  const r = await classify('复购率', 'owner', { key: 'k', transport: async () => new Response('secret upstream', { status: 401 }) });
  assert.equal(r.source, 'local_fallback');
  assert.equal(r.intent, 'repeat_rate');
  assert(!JSON.stringify(r).includes('secret upstream'));
});
