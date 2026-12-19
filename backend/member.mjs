// #21 老顾客复购助手 · 交易层
// 纯函数式内存库：一步入会/退订、按渠道授权+版本、积分按分向下取整、
// 生日券原子核销、30 天按人数去重复购率。金额一律用「分」，时钟固定可注入。
// 所有读操作返回快照副本，调用方改不动内部状态。

const DAY_MS = 86400000;
const WINDOW_DAYS = 30;
const BIRTHDAY_DISCOUNT_CENTS = 300; // 满 15 减 3
const BIRTHDAY_MIN_CENTS = 1500;
const CHANNELS = ['station', 'sms'];

export class MemberIssue extends Error {
  constructor(code, status = 422) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const fail = (code, status) => { throw new MemberIssue(code, status); };
const ok = (condition, code, status) => { if (!condition) fail(code, status); };
const yuanToCents = (n) => Math.round(n * 100);
const centsToYuan = (c) => c / 100;
const dayShift = (isoDate, deltaDays) =>
  new Date(Date.parse(isoDate + 'T00:00:00Z') + deltaDays * DAY_MS).toISOString().slice(0, 10);

// 单笔应记积分：按折后净实付的整数元向下取整。
const pointsFor = (netCents) => Math.floor(netCents / 100);

// CSV 工具：会员订单样例 → 历史订单数组。跳过表头与 BOM。
export function parseHistoryCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1);
  return lines.filter(Boolean).map((line) => {
    const [date, memberId, orderNo, status, paid, refunded] = line.split(',').map((s) => s.trim());
    return {
      date, memberId, orderNo, status,
      grossCents: yuanToCents(Number(paid)),
      refundCents: yuanToCents(Number(refunded)),
    };
  });
}

export function createMemberSystem({ now = '2026-12-18', history = [], persisted = null } = {}) {
  ok(/^\d{4}-\d{2}-\d{2}$/.test(now), 'invalid_clock', 400);
  const windowFrom = dayShift(now, -(WINDOW_DAYS - 1));
  const windowTo = now;
  const inWindow = (date) => date >= windowFrom && date <= windowTo;

  const state = {
    members: new Map(),      // memberId -> {joinedAt, birthdayMonth}
    consents: new Map(),     // memberId -> Map<channel, {granted, version, at}>
    coupons: new Map(),      // code -> {code, memberId, year, status, minCents, discountCents}
    issued: new Map(),       // memberId|year -> code
    orders: new Map(),       // orderNo -> {orderNo, memberId, date, grossCents, couponCode,
                             //   netCents, refundCents, status, pointBasis, version}
    points: new Map(),       // memberId -> number
    refunds: new Map(),      // refundNo -> {orderNo, cents}
    ledger: [],              // {eventId, memberId, orderNo, delta, reason, at}
    inbox: [],               // {memberId, channel, content, at} 已投递
    queue: [],               // {id, memberId, channel, content, consentVersion}
    skipped: [],             // {id, memberId, reason, at}
    events: new Set(),       // 幂等键
  };

  if (persisted) {
    // 产品版：从持久化快照恢复，不再载入历史样本（快照已含全部订单与会员）。
    for (const [k, v] of persisted.members) state.members.set(k, v);
    for (const [k, v] of persisted.consents) state.consents.set(k, new Map(v));
    for (const [k, v] of persisted.coupons) state.coupons.set(k, v);
    for (const [k, v] of persisted.issued) state.issued.set(k, v);
    for (const [k, v] of persisted.orders) state.orders.set(k, v);
    for (const [k, v] of persisted.points) state.points.set(k, v);
    for (const [k, v] of persisted.refunds) state.refunds.set(k, v);
    state.ledger.push(...persisted.ledger);
    state.inbox.push(...persisted.inbox);
    state.queue.push(...persisted.queue);
    state.skipped.push(...persisted.skipped);
    for (const e of persisted.events) state.events.add(e);
  } else {
    // 载入历史样本：窗口外、取消、全退不进有效单；部分退按净额。
    for (const row of history) {
      const { date, memberId, orderNo, status, grossCents, refundCents } = row;
      const netCents = grossCents - refundCents;
      const valid = status !== '取消' && status !== '全退' && netCents > 0 && inWindow(date);
      state.orders.set(orderNo, {
        orderNo, memberId, date, grossCents, refundCents, netCents,
        status, couponCode: null, pointBasis: 0, valid, version: 1,
      });
      if (!state.members.has(memberId)) state.members.set(memberId, { joinedAt: date, birthdayMonth: null });
    }
  }

  const snapshot = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const requireMember = (id) => ok(state.members.has(id), 'member_not_found', 404);
  const requireOrder = (no) => ok(state.orders.has(no), 'order_not_found', 404);
  const consentOf = (id, channel) => state.consents.get(id)?.get(channel) || { granted: false, version: 0 };

  function eventGuard(eventId) {
    ok(typeof eventId === 'string' && eventId.length >= 1 && eventId.length <= 80, 'invalid_event', 400);
    ok(!state.events.has(eventId), 'duplicate_event');
    state.events.add(eventId);
  }

  // ① 一步入会：不强制电话/生日，默认所有渠道未订阅。
  function join(memberId, eventId, { birthdayMonth = null } = {}) {
    ok(typeof memberId === 'string' && memberId.length <= 40, 'invalid_member', 400);
    eventGuard(eventId);
    ok(!state.members.has(memberId), 'already_joined');
    state.members.set(memberId, { joinedAt: now, birthdayMonth });
    state.consents.set(memberId, new Map());
    return snapshot({ memberId, joinedAt: now, channels: CHANNELS.map((c) => ({ channel: c, ...consentOf(memberId, c) })) });
  }

  // ② 订阅/退订各一步完成；按渠道独立，站内授权不覆盖短信。
  function setConsent(memberId, channel, granted, eventId) {
    requireMember(memberId);
    ok(CHANNELS.includes(channel), 'invalid_channel', 400);
    ok(typeof granted === 'boolean', 'invalid_consent', 400);
    eventGuard(eventId);
    const table = state.consents.get(memberId);
    const prev = consentOf(memberId, channel);
    table.set(channel, { granted, version: prev.version + 1, at: now });
    return snapshot(consentOf(memberId, channel));
  }

  const hasConsent = (memberId, channel) => {
    ok(CHANNELS.includes(channel), 'invalid_channel', 400);
    return consentOf(memberId, channel).granted;
  };

  // ③ 排队提醒：入队时记下授权版本；flush 发送前重查当前版本与授权。
  function enqueue({ id, memberId, channel, content }) {
    requireMember(memberId);
    ok(CHANNELS.includes(channel), 'invalid_channel', 400);
    ok(typeof content === 'string' && content.length >= 1 && content.length <= 140, 'invalid_content', 400);
    ok(!state.queue.some((m) => m.id === id), 'duplicate_message');
    const msg = { id, memberId, channel, content, consentVersion: consentOf(memberId, channel).version, at: now };
    state.queue.push(msg);
    return snapshot(msg);
  }

  function flush() {
    const pending = state.queue.splice(0);
    const sent = [];
    for (const msg of pending) {
      const current = consentOf(msg.memberId, msg.channel);
      // 退订、授权版本变化（含撤销后重新订阅）都跳过。
      if (!current.granted || current.version !== msg.consentVersion) {
        state.skipped.push({ id: msg.id, memberId: msg.memberId, reason: 'consent_revoked', at: now });
        continue;
      }
      state.inbox.push({ memberId: msg.memberId, channel: msg.channel, content: msg.content, at: now });
      sent.push({ id: msg.id, memberId: msg.memberId, channel: msg.channel });
    }
    return { sent, skipped: snapshot(state.skipped), inbox: snapshot(state.inbox) };
  }

  // ④ 生日券：每会员每年限一张，生日月有效；不看授权。
  function issueBirthdayCoupon(memberId, year, eventId) {
    requireMember(memberId);
    eventGuard(eventId);
    const key = memberId + '|' + year;
    ok(!state.issued.has(key), 'coupon_already_issued');
    const code = 'BD-' + memberId + '-' + year;
    state.issued.set(key, code);
    state.coupons.set(code, {
      code, memberId, year, status: 'available',
      minCents: BIRTHDAY_MIN_CENTS, discountCents: BIRTHDAY_DISCOUNT_CENTS,
    });
    return snapshot(state.coupons.get(code));
  }

  // 试算：不扣券，只返回应付与门槛结论。
  function quote({ memberId, grossCents, couponCode = null }) {
    requireMember(memberId);
    ok(Number.isInteger(grossCents) && grossCents > 0 && grossCents <= 100000000, 'invalid_amount', 400);
    if (couponCode === null) return { grossCents, discountCents: 0, netCents: grossCents, usable: true };
    const c = state.coupons.get(couponCode);
    ok(c && c.memberId === memberId, 'coupon_forbidden');
    ok(c.status === 'available' && c.year === Number(now.slice(0, 4)), 'coupon_unavailable');
    ok(grossCents >= c.minCents, 'below_threshold');
    return { grossCents, discountCents: c.discountCents, netCents: grossCents - c.discountCents, usable: true };
  }

  // ⑤ 核销+落单+积分：同一函数内先全量校验，再一次性写入（JS 单线程原子）。
  function settle({ orderNo, memberId, grossCents, couponCode = null, eventId }) {
    requireMember(memberId);
    ok(typeof orderNo === 'string' && orderNo.length <= 40, 'invalid_order', 400);
    if (state.orders.has(orderNo)) fail('duplicate_order');
    eventGuard(eventId);
    // 与 quote() 同口径：金额必须是 1 分～100 万元的整数分，拒绝负数/0/小数/超限。
    ok(Number.isInteger(grossCents) && grossCents > 0 && grossCents <= 100000000, 'invalid_amount', 400);
    let discountCents = 0;
    let coupon = null;
    if (couponCode !== null) {
      coupon = state.coupons.get(couponCode);
      ok(coupon && coupon.memberId === memberId, 'coupon_forbidden');
      // 条件更新：只有 still available 才能占用，并发两次只有一次生效。
      ok(coupon.status === 'available' && coupon.year === Number(now.slice(0, 4)), 'coupon_unavailable');
      ok(grossCents >= coupon.minCents, 'below_threshold');
      discountCents = coupon.discountCents;
    }
    const netCents = grossCents - discountCents;
    const basis = pointsFor(netCents);
    // 全部校验通过后才落笔。
    if (coupon) coupon.status = 'used';
    const order = {
      orderNo, memberId, date: now, grossCents, couponCode, netCents,
      refundCents: 0, status: 'paid', pointBasis: basis, valid: netCents > 0, version: 1,
    };
    state.orders.set(orderNo, order);
    state.points.set(memberId, (state.points.get(memberId) || 0) + basis);
    state.ledger.push({ eventId, memberId, orderNo, delta: basis, reason: 'settle', at: now });
    return snapshot({ order, points: state.points.get(memberId), couponStatus: coupon?.status ?? null });
  }

  // ⑥ 退款：退款号去重；按「本单最新净额重算积分」冲差额，不用退款额直接乘。
  function refund({ refundNo, orderNo, cents, eventId }) {
    const order = state.orders.get(orderNo);
    requireOrder(orderNo);
    ok(typeof refundNo === 'string' && refundNo.length <= 40, 'invalid_refund', 400);
    ok(Number.isInteger(cents) && cents > 0 && cents <= 100000000, 'invalid_amount', 400);
    eventGuard(eventId);
    ok(!state.refunds.has(refundNo), 'duplicate_refund');
    const remaining = order.netCents - order.refundCents;
    ok(cents <= remaining, 'refund_exceeds');
    state.refunds.set(refundNo, { orderNo, cents });
    order.refundCents += cents;
    const newNet = order.netCents - order.refundCents;
    const newBasis = pointsFor(newNet);
    const delta = newBasis - order.pointBasis;
    order.pointBasis = newBasis;
    order.status = newNet === 0 ? 'refunded' : 'partial';
    order.valid = newNet > 0;
    const total = (state.points.get(order.memberId) || 0) + delta;
    state.points.set(order.memberId, total);
    state.ledger.push({ eventId, memberId: order.memberId, orderNo, delta, reason: 'refund', at: now });
    // 全退不恢复券：券状态保持 used。
    return snapshot({ order, delta, points: total, couponStatus: order.couponCode ? state.coupons.get(order.couponCode)?.status : null });
  }

  // ⑦ 复购率：按会员去重，非订单数；>=2 笔有效单算复购，>=1 笔进分母。
  function repeatRate() {
    const counts = new Map();
    for (const order of state.orders.values()) {
      if (!order.valid || !inWindow(order.date)) continue;
      if (!state.members.has(order.memberId)) continue;
      counts.set(order.memberId, (counts.get(order.memberId) || 0) + 1);
    }
    const denominator = counts.size;
    const numerator = [...counts.values()].filter((n) => n >= 2).length;
    return {
      numerator, denominator,
      rate: denominator === 0 ? null : numerator / denominator,
      label: denominator === 0 ? '暂无消费会员' : `${numerator}/${denominator}`,
      percent: denominator === 0 ? null : Number((numerator / denominator * 100).toFixed(2)),
      windowFrom, windowTo,
      detail: [...counts.entries()].map(([memberId, n]) => ({ memberId, validOrders: n })).sort((a, b) => a.memberId.localeCompare(b.memberId)),
    };
  }

  const pointsOf = (memberId) => ({ memberId, points: state.points.get(memberId) || 0, ledger: snapshot(state.ledger.filter((l) => l.memberId === memberId)) });
  const couponsOf = (memberId) => ({ memberId, coupons: snapshot([...state.coupons.values()].filter((c) => c.memberId === memberId)) });
  const consentState = (memberId) => {
    requireMember(memberId);
    return snapshot(CHANNELS.map((channel) => ({ channel, ...consentOf(memberId, channel) })));
  };
  const inboxOf = (memberId) => snapshot(state.inbox.filter((m) => m.memberId === memberId));

  return {
    now, windowFrom, windowTo,
    join, setConsent, hasConsent, consentState,
    enqueue, flush, inboxOf,
    issueBirthdayCoupon, quote, settle, refund,
    repeatRate, pointsOf, couponsOf,
    hasMember: (memberId) => state.members.has(memberId),
    skipLog: () => snapshot(state.skipped),
    orderOf: (no) => snapshot(state.orders.get(no)),
    debugState: () => snapshot({ members: [...state.members], orders: [...state.orders], events: [...state.events] }),
    // 产品版持久化：导出可 JSON 序列化的全量快照（深拷贝，外部改不动内部）。
    exportState: () => snapshot({
      now,
      members: [...state.members],
      consents: [...state.consents].map(([k, v]) => [k, [...v]]),
      coupons: [...state.coupons],
      issued: [...state.issued],
      orders: [...state.orders],
      points: [...state.points],
      refunds: [...state.refunds],
      ledger: state.ledger,
      inbox: state.inbox,
      queue: state.queue,
      skipped: state.skipped,
      events: [...state.events],
    }),
  };
}
