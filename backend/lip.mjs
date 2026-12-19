// #21 产品版 · LIP 账本镜像（Apache-2.0 · @loyalty-interchange/reference）
// 会员核心 member.mjs 仍是积分权威（比赛口径：按最新净额重算、向下取整）。
// LIP 作为持久化、供应商中立的账本镜像：落单走协议 postAccrual，退款用 postManualAdjustment
// 携带核心算出的精确差额，从而引擎余额与核心积分恒等对账。镜像失败不阻断核心交易。
import { LoyaltyEngine } from '@loyalty-interchange/reference';

export const LIP_PROGRAM_ID = 'txj21';
const CURRENCY = 'CNY';
const money = (amount) => ({ amount, currency: CURRENCY });

export function createLipMirror({ now = '2026-12-18', state = null } = {}) {
  const program = {
    program_id: LIP_PROGRAM_ID,
    name: '陶仙居老顾客计划',
    description: '每实付 1 元积 1 分（向下取整），退款按净额冲回。',
    currency: CURRENCY,
    earn_rate: { points: 1, spend_minor_units: 100 },
    evaluation_ttl_seconds: 900,
    reservation_ttl_seconds: 900,
    rewards: [],
  };
  const clock = { now: () => new Date(now + 'T12:00:00.000Z') };
  let seq = 0;
  const ids = (prefix) => `${prefix}-${now.replace(/-/g, '')}-${++seq}`;
  const engine = new LoyaltyEngine(program, { clock, ids, state: state || undefined });

  const ctx = (key) => ({
    protocol_version: '1.0', profile: 'foodservice/1.0',
    request_id: ids('req'), idempotency_key: key,
    occurred_at: now + 'T12:00:00.000Z', source: { system: 'taoxianju', instance: '21' },
  });
  const scope = { program_id: LIP_PROGRAM_ID, brand_id: 'txj', merchant_id: 'txj-main', location_id: 'loc-1' };
  const order = (orderNo, grossCents, discountCents) => ({
    order_id: orderNo, scope, channel: 'counter', status: 'paid',
    business_date: now, placed_at: now + 'T12:00:00.000Z',
    lines: [{
      line_id: orderNo + '-L1', kind: 'item', product_id: 'noodle', quantity: 1,
      unit_price: money(grossCents), subtotal: money(grossCents), discount: money(discountCents), tax: money(0),
    }],
    totals: {
      subtotal: money(grossCents), discount: money(discountCents), tax: money(0),
      tip: money(0), service_charge: money(0), total: money(grossCents - discountCents),
    },
  });

  function enroll(memberId, eventId) {
    return engine.enroll({
      context: ctx('enroll:' + (eventId || memberId)), program_id: LIP_PROGRAM_ID,
      identity: { type: 'loyalty_id', value: memberId }, member_id: memberId,
    });
  }
  function accrue(memberId, orderNo, grossCents, discountCents, eventId) {
    return engine.postAccrual({ context: ctx('settle:' + (eventId || orderNo)), member_id: memberId, order: order(orderNo, grossCents, discountCents) });
  }
  function adjust(memberId, adjustmentId, delta, eventId) {
    if (delta === 0) return null; // 净额未跨整数元，积分不变，无需记账
    return engine.postManualAdjustment({
      context: ctx('refund:' + (eventId || adjustmentId)), member_id: memberId, program_id: LIP_PROGRAM_ID,
      adjustment_id: adjustmentId, unit: 'points', amount: delta, classification: 'correction', reason: 'refund-recompute',
    });
  }
  function balanceOf(memberId) {
    try {
      const res = engine.getAccount({ context: ctx('bal:' + memberId + ':' + (++seq)), member_id: memberId, program_id: LIP_PROGRAM_ID });
      return (res.balances || []).find((b) => b.unit === 'points')?.amount ?? 0;
    } catch { return 0; } // 未入会会员无账户，视为 0
  }
  function account(memberId) {
    return engine.getAccount({ context: ctx('acct:' + memberId + ':' + (++seq)), member_id: memberId, program_id: LIP_PROGRAM_ID });
  }

  return {
    enroll, accrue, adjust, balanceOf, account,
    ledger: () => engine.getLedger(),
    admin: () => engine.inspectAdmin(),
    exportState: () => engine.exportState(),
  };
}