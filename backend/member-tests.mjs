// #21 会员边界回归：会员边界.csv B01–B21 连续执行，中途不重置。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemberSystem, parseHistoryCsv, MemberIssue } from './member.mjs';

const historyUrl = new URL('../验收素材/会员订单.csv', import.meta.url);
const seed = () => parseHistoryCsv(readFileSync(historyUrl, 'utf8'));
const sys = () => createMemberSystem({ now: '2026-12-18', history: seed() });
const expectCode = (fn, code) => assert.throws(fn, (e) => e instanceof MemberIssue && e.code === code);

test('历史基线：窗口外/取消/全退剔除，部分退按净额，7/20 = 35%', () => {
  const s = sys();
  const r = s.repeatRate();
  assert.equal(r.label, '7/20');
  assert.equal(r.percent, 35);
  assert.equal(r.windowFrom, '2026-11-19');
  assert.equal(r.windowTo, '2026-12-18');
  assert.equal(r.denominator, 20);
  assert.equal(r.numerator, 7);
  assert.equal(s.orderOf('H000').valid, false); // 11-18 在窗口外，剔除
  assert.equal(s.orderOf('H028').valid, false);
  assert.equal(s.orderOf('H029').valid, false);
  assert.equal(s.orderOf('H024').netCents, 1850); // 20.00 - 1.50
  assert.equal(s.orderOf('H024').valid, true);
});

test('B01–B21 连续执行：入会/授权/券/积分/退款/复购逐步对齐', () => {
  const s = sys();
  const M = 'M021';
  const rate = () => s.repeatRate().label;
  const pts = () => s.pointsOf(M).points;
  const coupon = (code) => s.couponsOf(M).coupons.find((c) => c.code === code);

  // B01 入会：加入成功，默认未订阅
  s.join(M, 'B01', { birthdayMonth: 12 });
  assert.equal(s.hasConsent(M, 'station'), false);
  assert.equal(pts(), 0);
  assert.equal(rate(), '7/20');

  // B02 检查站内提醒：跳过
  assert.equal(s.hasConsent(M, 'station'), false);
  // B03 订阅站内
  s.setConsent(M, 'station', true, 'B03');
  // B04 检查站内：有资格
  assert.equal(s.hasConsent(M, 'station'), true);
  // B05 检查短信：跳过（站内授权不含短信）
  assert.equal(s.hasConsent(M, 'sms'), false);
  // B06 退订站内
  s.setConsent(M, 'station', false, 'B06');
  // B07 检查站内：跳过
  assert.equal(s.hasConsent(M, 'station'), false);

  // B08 领生日券
  const cd = s.issueBirthdayCoupon(M, 2026, 'B08');
  assert.equal(cd.status, 'available');
  // B09 本年已领
  expectCode(() => s.issueBirthdayCoupon(M, 2026, 'B09'), 'coupon_already_issued');

  // B10 试算 14.99：未达门槛，试算不扣券
  expectCode(() => s.quote({ memberId: M, grossCents: 1499, couponCode: cd.code }), 'below_threshold');
  assert.equal(coupon(cd.code).status, 'available');
  // B11 试算 15.00：应付 12.00
  const q = s.quote({ memberId: M, grossCents: 1500, couponCode: cd.code });
  assert.equal(q.netCents, 1200);
  assert.equal(coupon(cd.code).status, 'available');

  // B12 用券结算 A1 18.00：实付 15.00，积 15 分，7÷21
  const a1 = s.settle({ orderNo: 'A1', memberId: M, grossCents: 1800, couponCode: cd.code, eventId: 'B12' });
  assert.equal(a1.order.netCents, 1500);
  assert.equal(pts(), 15);
  assert.equal(coupon(cd.code).status, 'used');
  assert.equal(rate(), '7/21');

  // B13 原单重放：不变
  expectCode(() => s.settle({ orderNo: 'A1', memberId: M, grossCents: 1800, couponCode: cd.code, eventId: 'B13' }), 'duplicate_order');
  assert.equal(pts(), 15);
  assert.equal(rate(), '7/21');

  // B14 A2 用同券：券已用
  expectCode(() => s.settle({ orderNo: 'A2', memberId: M, grossCents: 1800, couponCode: cd.code, eventId: 'B14' }), 'coupon_unavailable');
  assert.equal(pts(), 15);

  // B15 A2 无券 12.80：实付 12.80，积 12，累计 27，8÷21
  s.settle({ orderNo: 'A2', memberId: M, grossCents: 1280, eventId: 'B15' });
  assert.equal(pts(), 27);
  assert.equal(rate(), '8/21');

  // B16 退款 A1 R1 0.50：A1 净 14.50，积 14，冲回 1 → 26 分，仍 8÷21
  const b16 = s.refund({ refundNo: 'R1', orderNo: 'A1', cents: 50, eventId: 'B16' });
  assert.equal(b16.delta, -1);
  assert.equal(pts(), 26);
  assert.equal(rate(), '8/21');

  // B17 原退款重放：不变
  expectCode(() => s.refund({ refundNo: 'R1', orderNo: 'A1', cents: 50, eventId: 'B17' }), 'duplicate_refund');
  assert.equal(pts(), 26);

  // B18 退款 A1 R2 14.51：超过可退额（剩 14.50）
  expectCode(() => s.refund({ refundNo: 'R2', orderNo: 'A1', cents: 1451, eventId: 'B18' }), 'refund_exceeds');
  assert.equal(pts(), 26);

  // B19 退款 A1 R3 14.50：全退，A1 积 0，冲回 14 → 12 分，7÷21；券不恢复
  const b19 = s.refund({ refundNo: 'R3', orderNo: 'A1', cents: 1450, eventId: 'B19' });
  assert.equal(b19.delta, -14);
  assert.equal(pts(), 12);
  assert.equal(coupon(cd.code).status, 'used');
  assert.equal(rate(), '7/21');

  // B20 A3 用券：券已用
  expectCode(() => s.settle({ orderNo: 'A3', memberId: M, grossCents: 1800, couponCode: cd.code, eventId: 'B20' }), 'coupon_unavailable');

  // B21 退款 A2 R4 12.80：全退，冲回 12 → 0 分，7÷20
  const b21 = s.refund({ refundNo: 'R4', orderNo: 'A2', cents: 1280, eventId: 'B21' });
  assert.equal(b21.delta, -12);
  assert.equal(pts(), 0);
  assert.equal(rate(), '7/20');
});

test('排队后退订：发送前重查授权，退订后零投递并留 skipped 审计', () => {
  const s = sys();
  s.join('M021', 'J', { birthdayMonth: 12 });
  s.setConsent('M021', 'station', true, 'S1');
  s.enqueue({ id: 'MSG-1', memberId: 'M021', channel: 'station', content: '午餐来吃面' });
  const before = s.debugState();
  assert.ok(before);
  s.setConsent('M021', 'station', false, 'S2'); // 队列执行前退订
  const out = s.flush();
  assert.equal(out.sent.length, 0);
  assert.equal(s.inboxOf('M021').length, 0);
  assert.equal(s.skipLog().filter((x) => x.id === 'MSG-1' && x.reason === 'consent_revoked').length, 1);
});

test('授权未授予时不投递；重新订阅后旧版本消息仍跳过', () => {
  const s = sys();
  s.join('M021', 'J', { birthdayMonth: 12 });
  s.enqueue({ id: 'MSG-A', memberId: 'M021', channel: 'station', content: '未授权测试' });
  assert.equal(s.flush().sent.length, 0);
  s.setConsent('M021', 'station', true, 'S1');
  s.setConsent('M021', 'station', false, 'S2');
  s.setConsent('M021', 'station', true, 'S3');
  s.enqueue({ id: 'MSG-B', memberId: 'M021', channel: 'station', content: '新授权' });
  const out = s.flush();
  assert.equal(out.sent.length, 1);
  assert.equal(out.sent[0].id, 'MSG-B');
});

test('积分取整：15.99 积 15；部分退 1.20 后净 14.79 留 14，仅冲回 1；重复退款不重复扣', () => {
  const s = sys();
  s.join('M099', 'J');
  s.settle({ orderNo: 'X1', memberId: 'M099', grossCents: 1599, eventId: 'E1' });
  assert.equal(s.pointsOf('M099').points, 15);
  s.refund({ refundNo: 'RX1', orderNo: 'X1', cents: 120, eventId: 'E2' });
  assert.equal(s.pointsOf('M099').points, 14);
  expectCode(() => s.refund({ refundNo: 'RX1', orderNo: 'X1', cents: 120, eventId: 'E3' }), 'duplicate_refund');
  assert.equal(s.pointsOf('M099').points, 14);
});

test('复购率按人数去重：新会员首单 7/21，第二单 8/21，先退首单保持 8/21，再退第二单回 7/20', () => {
  const s = sys();
  const M = 'M021';
  s.join(M, 'J');
  assert.equal(s.repeatRate().label, '7/20');
  s.settle({ orderNo: 'N1', memberId: M, grossCents: 1000, eventId: 'N1E' });
  assert.equal(s.repeatRate().label, '7/21');
  s.settle({ orderNo: 'N2', memberId: M, grossCents: 1000, eventId: 'N2E' });
  assert.equal(s.repeatRate().label, '8/21');
  s.refund({ refundNo: 'NR1', orderNo: 'N1', cents: 400, eventId: 'NR1E' }); // 部分退仍有效
  assert.equal(s.repeatRate().label, '8/21');
  s.refund({ refundNo: 'NR2', orderNo: 'N1', cents: 600, eventId: 'NR2E' }); // 全退
  assert.equal(s.repeatRate().label, '7/21');
  s.refund({ refundNo: 'NR3', orderNo: 'N2', cents: 1000, eventId: 'NR3E' });
  assert.equal(s.repeatRate().label, '7/20');
});

test('空分母显示暂无消费会员', () => {
  const s = createMemberSystem({ now: '2026-12-18', history: [] });
  const r = s.repeatRate();
  assert.equal(r.label, '暂无消费会员');
  assert.equal(r.rate, null);
});

test('所有读接口返回副本，外部修改不改内部', () => {
  const s = sys();
  const snap = s.repeatRate();
  snap.detail[0].validOrders = 999;
  assert.notEqual(s.repeatRate().detail[0].validOrders, 999);
  const consents = s.consentState('M001');
  consents[0].granted = true;
  assert.equal(s.hasConsent('M001', 'station'), false);
});

test('settle 金额校验：负数/0/小数/超上限/非数字一律 400，不落单不加分（SEC-11 回归）', () => {
  const s = sys();
  const M = 'M021';
  s.join(M, 'J');
  const bad = [-100, 0, 18.5, 100000001, NaN, '1800', null, undefined];
  bad.forEach((grossCents, i) => {
    expectCode(() => s.settle({ orderNo: 'BAD' + i, memberId: M, grossCents, eventId: 'BADE' + i }), 'invalid_amount');
    assert.equal(s.orderOf('BAD' + i), undefined);
  });
  assert.equal(s.pointsOf(M).points, 0);
  assert.equal(s.repeatRate().label, '7/20');
  // 边界内金额仍正常：1 分与 100 万元（100000000 分）
  s.settle({ orderNo: 'OK1', memberId: M, grossCents: 1, eventId: 'OKE1' });
  s.settle({ orderNo: 'OK2', memberId: M, grossCents: 100000000, eventId: 'OKE2' });
  assert.equal(s.orderOf('OK1').netCents, 1);
  assert.equal(s.orderOf('OK2').netCents, 100000000);
});
