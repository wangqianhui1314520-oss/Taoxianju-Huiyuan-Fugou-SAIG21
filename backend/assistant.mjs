// #21 双端 AI 助手 · 意图层
// 模型只做一件事：把用户问题归类到白名单意图。数字与文案一律由本地程序按真实状态生成。
// 因此模型没有交易权、没有发送权，也无法编造积分/复购率/授权结论。

export const MODEL = 'deepseek-flash';
const URL = 'https://api.deepseek.com/v1/chat/completions';

// 顾客端意图：只读自己的资料；店主端意图：只读汇总与审计。
const GUEST_INTENTS = ['my_points', 'my_coupon', 'my_consent', 'how_to_join', 'how_to_unsubscribe'];
const OWNER_INTENTS = ['repeat_rate', 'repeat_detail', 'points_flow', 'coupon_status', 'consent_audit', 'birthday_rule'];
const ALL_INTENTS = [...GUEST_INTENTS, ...OWNER_INTENTS];
const ROLE_INTENTS = { guest: GUEST_INTENTS, owner: OWNER_INTENTS };

export class AssistantIssue extends Error {
  constructor(code, status = 422) { super(code); this.code = code; this.status = status; }
}
const fail = (code, status) => { throw new AssistantIssue(code, status); };
const ok = (c, code, status) => { if (!c) fail(code, status); };

// 本地兜底：无密钥/超时/模型异常时仍能演示，关键词命中白名单意图。
const KEYWORDS = [
  ['how_to_unsubscribe', /退订|取消提醒|不想要提醒|关闭提醒/],
  ['my_coupon', /券|优惠|生日|抵扣/],
  ['my_consent', /授权|订阅|提醒|接收/],
  ['my_points', /积分|多少分|分数/],
  ['how_to_join', /入会|加入会员|怎么成为|注册会员/],
  ['repeat_detail', /明细|清单|哪些会员|去重/],
  ['repeat_rate', /复购率|复购|回购|百分之/],
  ['points_flow', /流水|积分记录|积分明细/],
  ['coupon_status', /核销|用掉|券状态|已用/],
  ['consent_audit', /拦截|跳过|退订记录|投递|审计/],
  ['birthday_rule', /生日券规则|满15|减3|门槛/],
];
function localClassify(question, role) {
  const allowed = ROLE_INTENTS[role];
  for (const [intent, re] of KEYWORDS) if (re.test(question) && allowed.includes(intent)) return intent;
  return allowed.includes(role === 'owner' ? 'repeat_rate' : 'my_points')
    ? (role === 'owner' ? 'repeat_rate' : 'my_points') : allowed[0];
}

// 调真实网关：只传问题文本 + 角色允许的白名单意图，不传任何会员数据。
export async function classify(question, role, { key, transport = fetch } = {}) {
  ok(typeof question === 'string' && question.trim().length >= 1 && question.length <= 120, 'invalid_question', 400);
  ok(role === 'guest' || role === 'owner', 'invalid_role', 400);
  const allowed = ROLE_INTENTS[role];
  const q = question.trim();
  if (!key) return { intent: localClassify(q, role), source: 'local', meta: { model: MODEL, ms: 0 } };
  const start = Date.now();
  const system = '你是意图分类器。只输出一个 JSON 对象 {"intent":"..."}。intent 必须严格来自这个列表：'
    + allowed.join('、') + '。不要解释、不要加字段、不要编造数据。用户问的不是这些就选最相近的。';
  let raw;
  try {
    const res = await transport(URL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: MODEL, stream: false, max_tokens: 48,
        thinking: { type: 'disabled' }, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: q }],
      }),
    });
    if (!res.ok) fail([401, 403, 429].includes(res.status) ? 'upstream_' + res.status : 'upstream_error', 502);
    raw = await res.json();
  } catch (e) {
    // 上游异常（含 401/超时/网络）一律降级本地，助手不是关键路径，不能挡住演示。
    return { intent: localClassify(q, role), source: 'local_fallback', meta: { model: MODEL, ms: Date.now() - start, note: e.code || e.name } };
  }
  const choice = raw?.choices?.[0];
  ok(raw?.model === MODEL, 'unexpected_model', 502);
  ok(choice?.finish_reason === 'stop' && typeof choice.message?.content === 'string', 'empty_output', 502);
  let decoded;
  try { decoded = JSON.parse(choice.message.content.trim()); } catch { fail('invalid_json', 502); }
  const intent = decoded?.intent;
  if (!allowed.includes(intent)) return { intent: localClassify(q, role), source: 'intent_fallback', meta: { model: MODEL, ms: Date.now() - start } };
  return { intent, source: 'model', meta: { model: MODEL, ms: Date.now() - start, tokens: raw?.usage?.total_tokens ?? null } };
}

// 本地按真实状态回答；全部只读，不含任何交易或发送能力。
export function answer(intent, { role, memberId, system }) {
  ok(ALL_INTENTS.includes(intent), 'invalid_intent', 400);
  ok(ROLE_INTENTS[role].includes(intent), 'intent_forbidden', 403);
  const money = (c) => '¥' + (c / 100).toFixed(2);

  switch (intent) {
    case 'my_points': {
      const p = system.pointsOf(memberId).points;
      return { intent, text: `您当前有 ${p} 积分。积分按每笔实付的整数元累计，退款会按净额冲回。`, data: { points: p } };
    }
    case 'my_coupon': {
      const coupons = system.couponsOf(memberId).coupons;
      if (!coupons.length) return { intent, text: '您的券包里暂时没有券。生日月会有一张满 15 减 3 的券。', data: { coupons: [] } };
      const text = coupons.map((c) => `${c.code}：${c.status === 'available' ? '可用' : c.status === 'used' ? '已使用' : '已过期'}，满 ${money(c.minCents)} 减 ${money(c.discountCents)}`).join('；');
      return { intent, text, data: { coupons } };
    }
    case 'my_consent': {
      const consent = system.consentState(memberId);
      const s = consent.find((c) => c.channel === 'station');
      return { intent, text: s?.granted ? '您已同意站内到店提醒，可随时一键退订。' : '您未订阅站内提醒，我们不会向您发送任何消息。', data: { consent } };
    }
    case 'how_to_join':
      return { intent, text: '入会一步完成，不强制填写电话或生日；入会不等于同意接收提醒，提醒需单独选择。', data: {} };
    case 'how_to_unsubscribe':
      return { intent, text: '在会员卡或提醒里点一次退订即可，没有二次挽留。退订后排队中的提醒也会被跳过，不会送达。', data: {} };
    case 'repeat_rate': {
      const r = system.repeatRate();
      return { intent, text: r.rate === null ? '近 30 天暂无消费会员。' : `近 30 天复购率 ${r.percent}%（${r.label}）：${r.numerator} 位会员至少两笔有效消费 ÷ ${r.denominator} 位至少一笔。`, data: r };
    }
    case 'repeat_detail': {
      const r = system.repeatRate();
      return { intent, text: `统计窗口 ${r.windowFrom} 至 ${r.windowTo}，按会员去重、订单号去重，取消与全退不计。`, data: { detail: r.detail, windowFrom: r.windowFrom, windowTo: r.windowTo } };
    }
    case 'points_flow': {
      const flow = system.pointsOf(memberId).ledger;
      return { intent, text: flow.length ? `共 ${flow.length} 条积分流水，按订单号可追溯。` : '暂无积分流水。', data: { flow } };
    }
    case 'coupon_status': {
      const all = system.debugState();
      return { intent, text: '生日券一年一张，核销与落单在同一事务里完成，同一张券只能成功一次；全退后原券不恢复。', data: { note: '只读说明', orders: all.orders.length } };
    }
    case 'consent_audit': {
      const skipped = system.skipLog();
      return { intent, text: skipped.length ? `有 ${skipped.length} 条投递被拦截，原因是发送前重查发现已退订或授权版本已变。` : '目前没有拦截记录。', data: { skipped } };
    }
    case 'birthday_rule':
      return { intent, text: '生日券满 15 元减 3 元，14.99 元不可用；每位会员每年一张，只在券包内可查，不主动发送。', data: {} };
    default: fail('invalid_intent');
  }
}

export async function ask({ question, role, memberId, system, key, transport }) {
  ok(typeof memberId === 'string' && memberId.length <= 40, 'invalid_member', 400);
  // 顾客端只查自己；店主端也不能借助手触发任何写操作。memberId 由服务端从会话带入。
  if (role === 'guest') system.consentState(memberId);
  const classified = await classify(question, role, { key, transport });
  const result = answer(classified.intent, { role, memberId, system });
  return { ...result, role, source: classified.source, meta: classified.meta };
}
