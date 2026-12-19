// #21 端到端：本机服务真实 HTTP 流程 + 真实 deepseek-flash 助手意图分类。
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:8718';
const html = await (await fetch(base)).text();
const session = html.match(/name="txj-session" content="([a-f0-9]+)"/)[1];
const M = 'M021';
let n = 0;
const ev = (t) => t + '-e2e-' + (++n);
async function api(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base, 'X-Demo-Session': session },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  return { status: r.status, data: d };
}
const log = [];
const step = async (name, path, body, check) => {
  const r = await api(path, body);
  const pass = check ? check(r.data) : r.status === 200;
  log.push({ name, status: r.status, pass, data: r.data });
  return r.data;
};

// 先重置，保证可重复执行
await api('/api/state', { action: 'reset' });
// 基线
let s = await step('基线复购率', '/api/state', {});
assert.equal(s.rate.label, '7/20');

// B01–B21 关键路径
await step('入会', '/api/member', { op: 'join', memberId: M, eventId: ev('J'), birthdayMonth: 12 });
await step('订阅站内', '/api/member', { op: 'subscribe', memberId: M, channel: 'station', eventId: ev('S') }, (d) => d.granted === true);
await step('退订站内', '/api/member', { op: 'unsubscribe', memberId: M, channel: 'station', eventId: ev('U') }, (d) => d.granted === false);
await step('排队后退订', '/api/member', { op: 'subscribe', memberId: M, channel: 'station', eventId: ev('SQ') });
await step('入队提醒', '/api/member', { op: 'enqueue', id: ev('MSG'), memberId: M, channel: 'station', content: '午餐来吃面' });
await step('执行前退订', '/api/member', { op: 'unsubscribe', memberId: M, channel: 'station', eventId: ev('UQ') });
const flush = await step('flush 零投递', '/api/member', { op: 'flush' }, (d) => d.sent.length === 0);
assert.equal(flush.sent.length, 0);
assert.ok(flush.skipped.length >= 1);

const coupon = await step('领生日券', '/api/member', { op: 'coupon', memberId: M, year: 2026, eventId: ev('C') }, (d) => d.status === 'available');
let orderNo = ev('A');
const settled = await step('用券结算 18-3=15', '/api/member', { op: 'settle', orderNo, memberId: M, grossCents: 1800, couponCode: coupon.code, eventId: ev('P') }, (d) => d.order.netCents === 1500 && d.points === 15);
s = await step('结算后复购率 7/21', '/api/state', {}, (d) => d.rate.label === '7/21');
assert.equal(s.rate.label, '7/21');
await step('重复核销拦截', '/api/member', { op: 'settle', orderNo: ev('A2'), memberId: M, grossCents: 1800, couponCode: coupon.code, eventId: ev('P2') }, (d) => d.error === 'coupon_unavailable');
const refund = await step('部分退 0.50 冲 1 分', '/api/member', { op: 'refund', refundNo: ev('R'), orderNo, cents: 50, eventId: ev('RF') }, (d) => d.delta === -1 && d.points === 14);

// 真实模型助手：顾客端 + 店主端各一次
const g = await step('AI 顾客·我的积分', '/api/assistant', { question: '我有多少积分', role: 'guest', memberId: M }, (d) => d.data.points === 14);
const o = await step('AI 店主·复购率', '/api/assistant', { question: '复购率怎么算', role: 'owner', memberId: M }, (d) => d.data.rate !== null);

console.log(JSON.stringify({
  time: new Date().toISOString(),
  total: log.length,
  passed: log.filter((x) => x.pass).length,
  modelSources: { guest: g.source, owner: o.source },
  modelMs: { guest: g.meta.ms, owner: o.meta.ms },
  steps: log.map((x) => ({ name: x.name, status: x.status, pass: x.pass, key: x.data.error || x.data.intent || x.data.label || x.data.code || '' })),
}, null, 2));
if (log.some((x) => !x.pass)) process.exitCode = 1;
