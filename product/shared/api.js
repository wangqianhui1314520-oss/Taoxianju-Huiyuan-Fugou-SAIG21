// 共享 API 层：读取会话 meta，统一请求与错误码中文映射。顾客端/店主端共用。
const meta = document.querySelector('meta[name="txj-session"]');
export const SESSION = meta ? meta.content : '';
export const MEMBER = 'M021';

let seq = 0;
export const ev = (tag) => `${tag}-${Date.now().toString(36)}-${++seq}`;
export const yuan = (cents) => '¥' + (cents / 100).toFixed(2);

export const ERR = {
  already_joined: '已经入过会了',
  member_not_found: '还没入会，请先在会员卡点「一键入会」',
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
  invalid_view: '视图参数不正确',
  intent_forbidden: '当前角色无权使用该问答能力',
  busy: '操作太频繁，请稍等几秒再试',
  refresh: '页面会话已过期，请刷新页面后重试',
  local_only: '仅允许本机访问本演示',
  json_required: '请求格式不正确',
  invalid_json: '请求内容无法解析',
  invalid_input: '请求内容过长或格式不正确',
  request_failed: '网络请求失败，请检查服务是否运行',
};
export const errText = (e) => ERR[e && e.message] || '操作未成功，请稍后重试或刷新页面';

export async function api(path, body) {
  let r;
  try {
    r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Demo-Session': SESSION },
      body: JSON.stringify(body),
    });
  } catch { throw new Error('request_failed'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'request_failed');
  return d;
}

export const getState = () => api('/api/state', {});
export const engine = (view, extra = {}) => api('/api/engine', { view, ...extra });
export const member = (op, extra = {}) => api('/api/member', { op, ...extra });
export const assistant = (question, role) => api('/api/assistant', { question, role, memberId: MEMBER });