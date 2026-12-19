const $ = (id) => document.getElementById(id);
const SESSION = document.querySelector('meta[name="txj-session"]').content;
const M = 'M021';
let state = null, tab = 'guest', lastOrder = null, evSeq = 0;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ev = (tag) => tag + '-' + Date.now().toString(36) + '-' + (++evSeq);

const ERR = {
  already_joined: '已经入过会了',
  member_not_found: '还没入会，请先在顾客端点「一键入会」',
  coupon_already_issued: '今年的生日券已经领过了',
  coupon_unavailable: '该券已使用（重复核销已拦截）',
  coupon_forbidden: '这张券不属于当前会员，已拦截',
  below_threshold: '未满 15 元，不能用生日券',
  duplicate_order: '这笔订单已经存在',
  order_not_found: '找不到这笔订单',
  refund_exceeds: '退款金额超过可退上限',
  duplicate_refund: '这笔退款已经处理过了',
  duplicate_event: '该操作已处理过（重复事件已拦截）',
  duplicate_message: '这条消息已在待发送队列中',
  invalid_amount: '金额无效：必须是 0.01～1000000 元之间的金额',
  invalid_order: '订单号格式不正确',
  invalid_refund: '退款单号格式不正确',
  invalid_event: '事件编号格式不正确',
  invalid_member: '会员编号格式不正确',
  invalid_channel: '提醒渠道不正确',
  invalid_consent: '授权状态不正确',
  invalid_content: '消息内容不正确（1～140 字）',
  invalid_question: '问题不能为空，且不超过 120 字',
  invalid_role: '角色不正确',
  intent_forbidden: '当前角色无权使用该问答能力',
  busy: '操作太频繁，请稍等几秒再试',
  refresh: '页面会话已过期，请刷新页面后重试',
  local_only: '仅允许本机访问本演示',
  json_required: '请求格式不正确',
  invalid_json: '请求内容无法解析',
  invalid_input: '请求内容过长或格式不正确',
  request_failed: '网络请求失败，请检查服务是否运行',
};
const errText = (e) => ERR[e.message] || '操作未成功，请稍后重试或刷新页面';

async function api(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Demo-Session': SESSION },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'request_failed');
  return d;
}

let toastTimer;
function notify(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

const WELCOME = { guest: '您好，我可以帮您查积分、生日券和提醒授权。', owner: '店主您好，我可以解读复购率、积分流水和退订拦截。' };
const QUICK = { guest: ['我有多少积分？', '我的券能用吗？', '怎么退订？'], owner: ['复购率怎么算？', '积分怎么冲回？', '有拦截记录吗？'] };
const chats = { guest: [{ role: 'ai', text: WELCOME.guest }], owner: [{ role: 'ai', text: WELCOME.owner }] };

function renderChat() {
  const log = $('chatLog');
  log.innerHTML = chats[tab].map((m) => `<div class="msg ${m.role}">${esc(m.text)}</div>`).join('');
  log.scrollTop = log.scrollHeight;
  $('chips').innerHTML = QUICK[tab].map((q) => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('');
}

async function ask(q) {
  const text = (typeof q === 'string' ? q : $('chatQ').value).trim();
  if (!text) return;
  $('chatQ').value = '';
  chats[tab].push({ role: 'me', text });
  renderChat();
  $('chatSrc').textContent = '正在思考…';
  try {
    const r = await api('/api/assistant', { question: text, role: tab, memberId: M });
    chats[tab].push({ role: 'ai', text: r.text });
    $('chatSrc').textContent = `${r.intent} · ${r.source === 'model' ? '在线模型 deepseek-flash' : '本地规则兜底'} · ${r.meta.ms}ms`;
  } catch (e) {
    chats[tab].push({ role: 'ai', text: e.message === 'member_not_found' ? '请先在会员卡点「一键入会」，再问我积分和券。' : '暂时无法回答，请稍后再试。' });
    $('chatSrc').textContent = '';
  }
  renderChat();
}

const stationConsent = () => {
  if (!state) return { granted: false, version: 0 };
  const row = state.consents.find((c) => c.memberId === M);
  return ((row && row.channels) || []).find((c) => c.channel === 'station') || { granted: false, version: 0 };
};

function render() {
  if (!state) return;
  const joined = !!state.joined;
  const ch = stationConsent();
  const coupon = (state.coupons.coupons || [])[0] || null;
  const rate = state.rate;

  $('joinBadge').textContent = joined ? '已入会' : '未入会';
  $('joinBadge').className = 'badge' + (joined ? ' on' : '');
  $('guestJoin').style.display = joined ? 'none' : '';
  $('guestJoined').style.display = joined ? '' : 'none';
  $('gPoints').textContent = state.points.points;

  if (coupon) {
    const used = coupon.status !== 'available';
    $('couponState').textContent = used ? '已使用' : '可用';
    $('couponState').className = 'state' + (used ? '' : ' ok');
    $('couponAction').style.display = 'none';
  } else {
    $('couponState').textContent = '未领取';
    $('couponState').className = 'state';
    $('couponAction').style.display = '';
  }
  $('consentState').textContent = ch.granted ? '已订阅 · 站内' : '未订阅';
  $('consentState').className = 'state' + (ch.granted ? ' ok' : '');
  $('consentBtn').textContent = ch.granted ? '一键退订' : '订阅站内提醒';
  $('consentBtn').className = 'btn ' + (ch.granted ? 'danger' : 'primary');

  $('rateNum').textContent = rate.rate === null ? '—' : rate.percent + '%';
  $('rateFrac').textContent = rate.rate === null ? '暂无消费会员' : `${rate.numerator} / ${rate.denominator}`;
  $('rateWin').textContent = `近 30 天 · ${rate.windowFrom} ~ ${rate.windowTo} · 按会员去重`;
  $('rateDetail').innerHTML = rate.detail.map((d) => `<div class="drow"><span>${esc(d.memberId)}</span><b>${d.validOrders} 单${d.validOrders >= 2 ? ' · 复购' : ''}</b></div>`).join('');

  $('inboxCount').textContent = state.inbox.length;
  $('skipCount').textContent = state.skipped.length;
  $('skipList').innerHTML = state.skipped.length
    ? state.skipped.map((s) => `<div class="srow"><span>${esc(s.id)}</span><b>已退订，跳过</b></div>`).join('')
    : '<div class="empty">还没有拦截记录</div>';
}

async function refresh() {
  state = await api('/api/state', {});
  render();
}

async function demo(op) {
  try {
    if (op === 'reset') {
      await api('/api/state', { action: 'reset' });
      lastOrder = null;
      $('settleResult').textContent = '实付与积分会自动核对。';
      notify('演示已重置');
    } else if (op === 'join') {
      await api('/api/member', { op: 'join', memberId: M, eventId: ev('join'), birthdayMonth: 12 });
      notify('已入会 · 未订阅任何提醒');
    } else if (op === 'coupon') {
      await api('/api/member', { op: 'coupon', memberId: M, year: 2026, eventId: ev('coupon') });
      notify('已领取生日券：满 15 减 3');
    } else if (op === 'consent') {
      const granted = stationConsent().granted;
      await api('/api/member', { op: granted ? 'unsubscribe' : 'subscribe', memberId: M, channel: 'station', eventId: ev('consent') });
      notify(granted ? '已退订站内提醒' : '已订阅站内提醒（仅站内）');
    } else if (op === 'settle') {
      const coupon = (state.coupons.coupons || [])[0];
      if (!coupon || coupon.status !== 'available') { notify('请先在顾客端领取生日券'); return; }
      const orderNo = ev('A');
      const r = await api('/api/member', { op: 'settle', orderNo, memberId: M, grossCents: 1800, couponCode: coupon.code, eventId: ev('pay') });
      lastOrder = orderNo;
      $('settleResult').innerHTML = `实付 <b>¥${(r.order.netCents / 100).toFixed(2)}</b>（18 − 3） · 本单 +${r.order.pointBasis} 分 · 券已核销`;
      notify('核销成功');
    } else if (op === 'refund') {
      if (!lastOrder) { notify('请先在上方完成一次核销'); return; }
      const r = await api('/api/member', { op: 'refund', refundNo: ev('R'), orderNo: lastOrder, cents: 50, eventId: ev('refund') });
      $('settleResult').innerHTML = `部分退款 ¥0.50 · 积分 ${r.delta} → 当前 ${r.points} 分`;
      notify('已退款并冲回积分');
    } else if (op === 'queue') {
      await api('/api/member', { op: 'subscribe', memberId: M, channel: 'station', eventId: ev('sq') });
      await api('/api/member', { op: 'enqueue', id: ev('msg'), memberId: M, channel: 'station', content: '午餐来吃碗面' });
      await api('/api/member', { op: 'unsubscribe', memberId: M, channel: 'station', eventId: ev('uq') });
      const r = await api('/api/member', { op: 'flush' });
      notify(`投递 ${r.sent.length} 条 · 拦截 ${r.skipped.length} 条`);
    }
    await refresh();
  } catch (e) {
    notify(errText(e));
  }
}

function switchTab(t) {
  tab = t;
  $('guestView').style.display = t === 'guest' ? '' : 'none';
  $('ownerView').style.display = t === 'owner' ? '' : 'none';
  $('tabGuest').classList.toggle('active', t === 'guest');
  $('tabOwner').classList.toggle('active', t === 'owner');
  $('chatRole').textContent = t === 'guest' ? '顾客端' : '店主端';
  $('chatSrc').textContent = '';
  renderChat();
}

$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (b) ask(b.dataset.q);
});
$('chatQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') ask(); });

refresh().then(() => { switchTab('guest'); renderChat(); }).catch((e) => {
  $('chatLog').innerHTML = `<div class="msg ai">加载失败：${esc(errText(e))}</div>`;
});
