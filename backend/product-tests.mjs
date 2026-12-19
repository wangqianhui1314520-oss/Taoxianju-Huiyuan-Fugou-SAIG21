// #21 产品版回归：持久化往返 / 重置 / LIP 对账 / 接口守卫 / 金额校验。
// 用临时 SQLite 文件隔离，不污染演示库。从真实 HTTP 边界验证。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { createApp21 } from './server21.mjs';

const tmpDb = () => join(tmpdir(), 'txj21-test-' + randomBytes(6).toString('hex') + '.db');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start(dbFile) {
  const server = createApp21({ dbFile, persist: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;
  const html = await (await fetch(base + '/')).text();
  const session = html.match(/name="txj-session" content="([a-f0-9]+)"/)[1];
  const api = async (path, body, headers = {}) => {
    const r = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base, 'X-Demo-Session': session, ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  };
  const close = () => new Promise((r) => server.close(r));
  return { base, session, api, close, port };
}
let n = 0;
const ev = (t) => t + '-pt-' + (++n) + '-' + randomBytes(3).toString('hex');

test('持久化往返：核销/退款后重启服务，状态与对账保持', async () => {
  const db = tmpDb();
  let app = await start(db);
  try {
    let s = (await app.api('/api/state', {})).data;
    assert.equal(s.rate.label, '7/20');
    await app.api('/api/member', { op: 'join', memberId: 'M021', eventId: ev('J'), birthdayMonth: 12 });
    const c = (await app.api('/api/member', { op: 'coupon', memberId: 'M021', year: 2026, eventId: ev('C') })).data;
    const orderNo = ev('A');
    const settled = (await app.api('/api/member', { op: 'settle', orderNo, memberId: 'M021', grossCents: 1800, couponCode: c.code, eventId: ev('P') })).data;
    assert.equal(settled.order.netCents, 1500);
    assert.equal(settled.points, 15);
    let rec = (await app.api('/api/engine', { view: 'reconcile' })).data;
    assert.equal(rec.allMatch, true);
    assert.equal(rec.pairs.find((p) => p.memberId === 'M021').engine, 15);
    const refund = (await app.api('/api/member', { op: 'refund', refundNo: ev('R'), orderNo, cents: 50, eventId: ev('RF') })).data;
    assert.equal(refund.delta, -1);
    assert.equal(refund.points, 14);
    rec = (await app.api('/api/engine', { view: 'reconcile' })).data;
    assert.equal(rec.pairs.find((p) => p.memberId === 'M021').engine, 14);
    assert.equal(rec.allMatch, true);
  } finally { await app.close(); }
  await sleep(50);
  // 重启：同一数据库文件，状态应恢复
  app = await start(db);
  try {
    const s = (await app.api('/api/state', {})).data;
    assert.equal(s.joined, true);
    assert.equal(s.points.points, 14);
    assert.equal(s.rate.label, '7/21');
    const rec = (await app.api('/api/engine', { view: 'reconcile' })).data;
    assert.equal(rec.allMatch, true);
    assert.equal(rec.pairs.find((p) => p.memberId === 'M021').engine, 14);
    // 重置回基线
    const rs = (await app.api('/api/state', { action: 'reset' })).data;
    assert.equal(rs.joined, false);
    assert.equal(rs.points.points, 0);
    assert.equal(rs.rate.label, '7/20');
    const rec2 = (await app.api('/api/engine', { view: 'reconcile' })).data;
    assert.equal(rec2.allMatch, true);
  } finally { await app.close(); rmSync(db, { force: true }); }
});

test('引擎只读视图与接口守卫', async () => {
  const db = tmpDb();
  const app = await start(db);
  try {
    await app.api('/api/member', { op: 'join', memberId: 'M021', eventId: ev('J'), birthdayMonth: 12 });
    const ledger = (await app.api('/api/engine', { view: 'ledger' })).data;
    assert.ok(Array.isArray(ledger.entries));
    const admin = (await app.api('/api/engine', { view: 'admin' })).data;
    assert.equal(admin.summary.active_members >= 1, true);
    const badView = await app.api('/api/engine', { view: 'nope' });
    assert.equal(badView.status, 400);
    // 无会话 → 403
    const noSession = await app.api('/api/engine', { view: 'reconcile' }, { 'X-Demo-Session': 'wrong' });
    assert.equal(noSession.status, 403);
    // 金额非法 → 400，且不落单
    const bad = await app.api('/api/member', { op: 'settle', orderNo: ev('BAD'), memberId: 'M021', grossCents: -100, eventId: ev('E') });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.error, 'invalid_amount');
  } finally { await app.close(); rmSync(db, { force: true }); }
});

test('助手与旧版回滚页可用', async () => {
  const db = tmpDb();
  const app = await start(db);
  try {
    await app.api('/api/member', { op: 'join', memberId: 'M021', eventId: ev('J') });
    const g = (await app.api('/api/assistant', { question: '我有多少积分', role: 'guest', memberId: 'M021' })).data;
    assert.equal(g.data.points, 0);
    const legacy = await fetch(app.base + '/legacy');
    assert.equal(legacy.status, 200);
    assert.ok((await legacy.text()).includes('txj-session'));
    const health = (await (await fetch(app.base + '/health')).json());
    assert.equal(health.persisted, true);
    assert.equal(health.mode, 'member-product');
  } finally { await app.close(); rmSync(db, { force: true }); }
});