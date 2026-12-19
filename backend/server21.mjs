// #21 独立联调服务 · 产品版：会员交易 + 双端 AI 助手 + LIP 账本镜像 + SQLite 持久化。
// 仅监听 127.0.0.1。安全中间件、/api/state、/api/member、/api/assistant 契约与原版一致；
// 新增只读 /api/engine；静态伺服顾客端 /m/、店主端 /admin/、旧版回滚 /legacy。
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { deepseekKey } from './deepseek-credentials.mjs';
import { createMemberSystem, parseHistoryCsv, MemberIssue } from './member.mjs';
import { ask, AssistantIssue } from './assistant.mjs';
import { createLipMirror } from './lip.mjs';
import { createStore } from './store.mjs';

const pageURL = new URL('../21会员助手.html', import.meta.url);
const historyURL = new URL('../验收素材/会员订单.csv', import.meta.url);
const clientURL = new URL('./ui21.js', import.meta.url);
const webRoot = fileURLToPath(new URL('./web/', import.meta.url));
const NOW = '2026-12-18';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.map': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.webp': 'image/webp',
};

export function createApp21({ key, transport = fetch, html = readFileSync(pageURL, 'utf8'), dbFile = fileURLToPath(new URL('./data/taoxianju21.db', import.meta.url)), persist = true } = {}) {
  const session = randomBytes(24).toString('hex');
  const ui = readFileSync(clientURL, 'utf8');
  const seedHistory = () => parseHistoryCsv(readFileSync(historyURL, 'utf8'));
  const store = persist ? createStore(dbFile) : null;
  let inflight = 0, requests = [];

  let system, mirror, mirrorHealthy = true, mirrorError = null;

  function save() {
    if (!store) return;
    store.set('member', system.exportState());
    if (mirrorHealthy) store.set('lip', mirror.exportState());
    store.set('meta', { version: 2, savedAt: new Date().toISOString(), mirrorHealthy });
  }
  function reseed() {
    system = createMemberSystem({ now: NOW, history: seedHistory() });
    mirror = createLipMirror({ now: NOW });
    mirrorHealthy = true; mirrorError = null;
    if (store) { store.del('member'); store.del('lip'); store.del('meta'); }
    save();
  }
  function boot() {
    const pm = store && store.get('member');
    const pl = store && store.get('lip');
    if (pm) {
      system = createMemberSystem({ now: NOW, persisted: pm });
      mirror = createLipMirror({ now: NOW, state: pl || null });
    } else {
      system = createMemberSystem({ now: NOW, history: seedHistory() });
      mirror = createLipMirror({ now: NOW });
      save();
    }
  }
  boot();

  // 镜像：核心交易成功后同步到 LIP；失败仅降级标记，绝不阻断核心交易。
  function mirrorOp(body, r) {
    try {
      if (body.op === 'join') mirror.enroll(body.memberId, body.eventId);
      else if (body.op === 'settle') mirror.accrue(body.memberId, r.order.orderNo, r.order.grossCents, r.order.grossCents - r.order.netCents, body.eventId);
      else if (body.op === 'refund') mirror.adjust(r.order.memberId, body.refundNo, r.delta, body.eventId);
      mirrorHealthy = true; mirrorError = null;
    } catch (e) {
      mirrorHealthy = false; mirrorError = String(e && e.message || e);
    }
  }

  // 对账：核心积分 vs 引擎余额。
  function reconcile() {
    const ids = new Set(['M021']);
    for (const [id] of system.debugState().members) ids.add(id);
    const pairs = [...ids].sort().map((memberId) => {
      const core = system.pointsOf(memberId).points;
      const engine = mirror.balanceOf(memberId);
      return { memberId, core, engine, match: core === engine };
    });
    return { pairs, allMatch: pairs.every((p) => p.match), mirrorHealthy, mirrorError, persisted: Boolean(store) };
  }

  const injectSession = (text) => text.includes('__TXJ_SESSION__')
    ? text.replaceAll('__TXJ_SESSION__', session)
    : text.replace('</head>', `<meta name="txj-session" content="${session}"></head>`);

  const server = createServer(async (req, res) => {
    const end = (code, obj, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self';connect-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';font-src 'self' data:;img-src 'self' data:;object-src 'none';base-uri 'none';form-action 'none';frame-ancestors 'none'",
      });
      res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
    };
    const host = '127.0.0.1:' + server.address().port;
    if (req.headers.host !== host) return end(403, { error: 'local_only' });

    const sendFile = (file) => {
      const ext = extname(file).toLowerCase();
      let text = readFileSync(file, 'utf8');
      if (ext === '.html') text = injectSession(text);
      end(200, text, MIME[ext] || 'application/octet-stream');
    };
    const serveStatic = (prefix, dir, url) => {
      let rel;
      try { rel = decodeURIComponent(url.slice(prefix.length)); } catch { return end(400, { error: 'invalid_input' }); }
      if (rel === '' || rel === '/') rel = '/index.html';
      const file = resolve(dir, './' + rel);
      if (file !== dir && !file.startsWith(dir + sep)) return end(403, { error: 'forbidden' });
      if (existsSync(file) && statSync(file).isFile()) return sendFile(file);
      if (!extname(rel)) return sendFile(resolve(dir, 'index.html')); // SPA 路由回退
      return end(404, { error: 'not_found' });
    };

    if (req.method === 'GET') {
      if (req.url === '/') return end(200, injectSession(LANDING), 'text/html');
      if (req.url === '/legacy') return end(200, injectSession(html), 'text/html');
      if (req.url === '/ui21.js') return end(200, ui, 'text/javascript');
      if (req.url === '/health') return end(200, { model: 'deepseek-flash', configured: Boolean(key), mode: 'member-product', persisted: Boolean(store), mirrorHealthy, window: system.repeatRate().windowFrom + '~' + system.repeatRate().windowTo });
      if (req.url === '/favicon.ico') { res.writeHead(204); return res.end(); }
      if (req.url === '/m' || req.url === '/admin') { res.writeHead(302, { Location: req.url + '/' }); return res.end(); }
      if (req.url.startsWith('/m/')) return serveStatic('/m/', resolve(webRoot, 'm'), req.url);
      if (req.url.startsWith('/admin/')) return serveStatic('/admin/', resolve(webRoot, 'admin'), req.url);
      return end(404, { error: 'not_found' });
    }
    if (req.method !== 'POST' || !['/api/state', '/api/member', '/api/assistant', '/api/engine'].includes(req.url)) return end(404, { error: 'not_found' });
    if (req.headers.origin !== 'http://' + host || req.headers['x-demo-session'] !== session) return end(403, { error: 'refresh' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(415, { error: 'json_required' });

    const now = Date.now(); requests = requests.filter((t) => now - t < 60000);
    if (requests.length >= 40 || inflight >= 3) return end(429, { error: 'busy' });
    inflight++; requests.push(now);
    try {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 4096) return end(413, { error: 'invalid_input' }); chunks.push(c); }
      let body; try { body = JSON.parse(Buffer.concat(chunks)); } catch { return end(400, { error: 'invalid_json' }); }

      if (req.url === '/api/state') {
        if (body.action === 'reset') reseed();
        return end(200, {
          rate: system.repeatRate(),
          consents: ['M021', 'M001'].map((id) => {
            let channels = [];
            try { channels = system.consentState(id); } catch { /* 未入会会员暂无授权记录 */ }
            return { memberId: id, channels };
          }),
          joined: system.hasMember('M021'),
          points: system.pointsOf('M021'),
          coupons: system.couponsOf('M021'),
          inbox: system.inboxOf('M021'),
          skipped: system.skipLog(),
        });
      }

      if (req.url === '/api/member') {
        const r = dispatchMember(system, body);
        mirrorOp(body, r);
        save();
        return end(200, r);
      }

      // 只读引擎视图：对账 / 账户 / 账本 / 管理快照。
      if (req.url === '/api/engine') {
        const view = body.view || 'reconcile';
        if (view === 'reconcile') return end(200, reconcile());
        if (view === 'account') return end(200, mirror.account(body.memberId || 'M021'));
        if (view === 'ledger') return end(200, { entries: mirror.ledger() });
        if (view === 'admin') return end(200, mirror.admin());
        return end(400, { error: 'invalid_view' });
      }

      if (req.url === '/api/assistant') {
        const result = await ask({
          question: body.question, role: body.role, memberId: body.memberId || 'M021',
          system, key, transport,
        });
        return end(200, result);
      }
    } catch (e) {
      const code = e instanceof MemberIssue || e instanceof AssistantIssue ? e.code : 'internal';
      const status = e instanceof MemberIssue || e instanceof AssistantIssue ? e.status : 500;
      return end(status, { error: code });
    } finally { inflight--; }
  });
  server.requestTimeout = 15000; server.headersTimeout = 8000;
  server.on('close', () => { if (store) store.close(); });
  return server;
}

function dispatchMember(system, body) {
  const op = body.op;
  switch (op) {
    case 'join': return system.join(body.memberId, body.eventId, { birthdayMonth: body.birthdayMonth || null });
    case 'subscribe': return system.setConsent(body.memberId, body.channel || 'station', true, body.eventId);
    case 'unsubscribe': return system.setConsent(body.memberId, body.channel || 'station', false, body.eventId);
    case 'coupon': return system.issueBirthdayCoupon(body.memberId, body.year || 2026, body.eventId);
    case 'quote': return system.quote({ memberId: body.memberId, grossCents: body.grossCents, couponCode: body.couponCode || null });
    case 'settle': return system.settle({ orderNo: body.orderNo, memberId: body.memberId, grossCents: body.grossCents, couponCode: body.couponCode || null, eventId: body.eventId });
    case 'refund': return system.refund({ refundNo: body.refundNo, orderNo: body.orderNo, cents: body.cents, eventId: body.eventId });
    case 'enqueue': return system.enqueue({ id: body.id, memberId: body.memberId, channel: body.channel || 'station', content: body.content });
    case 'flush': return system.flush();
    default: throw new MemberIssue('invalid_op', 400);
  }
}

// 产品入口落地页：两个角色入口 + 旧版回滚。含会话 meta 供 e2e 与前端读取。
const LANDING = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="txj-session" content="__TXJ_SESSION__">
<title>陶仙居 · 老顾客复购助手</title>
<style>
:root{--ink:#1b3a40;--muted:#6c7f7f;--teal:#1f5c63;--red:#b23a2e;--paper:#f6f2e9;--card:#fffdf8;--line:#e6dfd0}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:48px 20px}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:8px}
.seal{width:44px;height:44px;border-radius:50%;background:var(--red);color:#fff;display:grid;place-items:center;font-size:22px;font-weight:700}
h1{font-size:22px;margin:0}.sub{color:var(--muted);font-size:13px;margin:2px 0 28px}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:16px}
a.card{display:block;text-decoration:none;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:24px;transition:transform .15s,box-shadow .15s}
a.card:hover{transform:translateY(-2px);box-shadow:0 6px 20px rgba(30,60,60,.08)}
.card b{font-size:17px;display:block;margin-bottom:6px}.card span{color:var(--muted);font-size:13px}
.card .tag{display:inline-block;margin-top:14px;font-size:12px;color:var(--teal);border:1px solid var(--teal);border-radius:99px;padding:3px 12px}
.foot{margin-top:28px;font-size:13px;color:var(--muted)}.foot a{color:var(--teal)}
@media(max-width:560px){.cards{grid-template-columns:1fr}}
</style></head><body><div class="wrap">
<div class="brand"><span class="seal">陶</span><div><h1>陶仙居 · 老顾客复购助手</h1><div class="sub">#21 产品版 · 虚构演示数据 · 仅本机访问</div></div></div>
<div class="cards">
<a class="card" href="/m/"><b>顾客端</b><span>会员卡 · 券包 · 订阅管理，一步入会、一步退订。</span><div class="tag">手机 H5 →</div></a>
<a class="card" href="/admin/"><b>店主端</b><span>今日待办 · 核销台 · 复购率下钻 · 引擎对账。</span><div class="tag">经营控制台 →</div></a>
</div>
<div class="foot">数据已持久化（SQLite），重启不丢；可在店主端「设置」重置演示。<a href="/legacy">旧版演示（回滚）</a> · <a href="/health">服务状态</a></div>
</div></body></html>`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const key = deepseekKey();
  const server = createApp21({ key });
  server.on('error', (e) => { console.error('Server:', e.code); process.exitCode = 1; });
  server.listen(8718, '127.0.0.1', () => console.log('http://127.0.0.1:8718/ | #21 product | 顾客 /m/ · 店主 /admin/ · 旧版 /legacy | deepseek-flash ' + (key ? 'configured' : 'not configured (local fallback)')));
}