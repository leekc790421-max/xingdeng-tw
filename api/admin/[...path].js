/**
 * SNT 管理後台 — 單一 catch-all 路由函式（P1-01 安全修復，Hobby 12-fn 上限相容）
 * xingdeng.tw/api/admin/[...path]
 *
 * 子端點（全數需伺服端會話，除登入外）：
 *   POST   /api/admin/auth     → 登入（比對 env SNT_ADMIN_PASSWORD，簽發 HttpOnly 會話 cookie）
 *   GET    /api/admin/auth     → 會話狀態
 *   DELETE /api/admin/auth     → 登出（清除 cookie）
 *   GET    /api/admin/session  → 會話狀態（同 GET auth，相容保留）
 *   GET    /api/admin/console  → 受閘門主控台（未登入→401+登入頁；已登入→200+主控台）
 *   GET    /api/admin/vercel   → Vercel API 唯讀代理（?path=…，白名單，僅 GET）
 *   POST   /api/admin/gemini  → Gemini AI 伺服端代理（prompt，env 金鑰）
 *
 * P1-01 修復要點：
 *   1. 客戶端硬編碼密碼（'700045Kc'）已自所有部署內容移除——密碼僅存於 env。
 *   2. 舊密碼停用：驗證完全以 env 為準。
 *   3. 會話＝HMAC-SHA256 簽章（SNT_ADMIN_SESSION_SECRET）之 HttpOnly Cookie，8 小時。
 *   4. 敏感 API（vercel/gemini 代理）一律先做伺服端會話檢查。
 *   5. 前端不再輸入/儲存任何 Vercel Token 或 Gemini Key（Token 只在伺服器 env）。
 *   6. Fail-closed：任一必要 env 未設定 → 503，不提供任何 fallback。
 *
 * 環境變數（值僅存於 Vercel env）：
 *   SNT_ADMIN_PASSWORD / SNT_ADMIN_SESSION_SECRET / VERCEL_TOKEN / GEMINI_API_KEY（可選）
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const COOKIE = 'snt_admin_sess';
const SESSION_MS = 8 * 60 * 60 * 1000;

/* ── 防爆破（實例記憶體） ── */
const fails = [];
function tooManyFails() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  while (fails.length && fails[0] < cutoff) fails.shift();
  return fails.length >= 10;
}

/* ── 會話 ── */
function configured() {
  return !!(process.env.SNT_ADMIN_PASSWORD && process.env.SNT_ADMIN_SESSION_SECRET);
}

function sessionOk(req) {
  if (!configured()) return { ok: false, code: 503, msg: 'auth-service-not-configured' };
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)snt_admin_sess=([^;]+)/);
  if (!m) return { ok: false, code: 401, msg: 'unauthorized' };
  const raw = decodeURIComponent(m[1]);
  const dot = raw.indexOf('.');
  if (dot < 1) return { ok: false, code: 401, msg: 'invalid-session' };
  const exp = raw.slice(0, dot), sig = raw.slice(dot + 1);
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return { ok: false, code: 401, msg: 'session-expired' };
  const expect = crypto.createHmac('sha256', process.env.SNT_ADMIN_SESSION_SECRET).update(exp).digest('hex');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, code: 401, msg: 'invalid-session' };
  return { ok: true };
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

function json(res, code, obj, headers) {
  res.writeHead(code, Object.assign({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store, max-age=0',
  }, headers || {}));
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body;
}

/* ── 各子端點 ── */

async function handleAuth(req, res, method) {
  if (!configured()) return json(res, 503, { ok: false, error: 'auth-service-not-configured' });
  if (method === 'GET') return json(res, 200, { ok: sessionOk(req).ok });
  if (method === 'DELETE') {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
    return json(res, 200, { ok: true });
  }
  if (method === 'POST') {
    if (tooManyFails()) return json(res, 429, { ok: false, error: 'too-many-attempts' });
    let password = '';
    try { password = String((JSON.parse((await readBody(req)) || '{}')).password || ''); } catch { /* 空視為錯誤 */ }
    if (!password) return json(res, 401, { ok: false, error: 'invalid-password' });
    const a = sha(password), b = sha(process.env.SNT_ADMIN_PASSWORD);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      fails.push(Date.now());
      return json(res, 401, { ok: false, error: 'invalid-password' });
    }
    const exp = Date.now() + SESSION_MS;
    const sig = crypto.createHmac('sha256', process.env.SNT_ADMIN_SESSION_SECRET).update(String(exp)).digest('hex');
    res.setHeader('Set-Cookie', `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MS / 1000}`);
    return json(res, 200, { ok: true });
  }
  return json(res, 405, { ok: false, error: 'method-not-allowed' });
}

function sendHtml(res, code, html) {
  res.writeHead(code, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store, max-age=0, must-revalidate',
    'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer',
  });
  res.end(html);
}

function handleConsole(req, res, method) {
  if (method !== 'GET' && method !== 'HEAD') return json(res, 405, { ok: false, error: 'method-not-allowed' });
  if (!configured()) return json(res, 503, { ok: false, error: 'auth-service-not-configured' });
  const s = sessionOk(req);
  const file = s.ok ? '_console.html' : '_login.html';
  let html;
  try { html = fs.readFileSync(path.join(__dirname, file), 'utf8'); } catch {
    return json(res, 500, { ok: false, error: 'console-template-missing' });
  }
  sendHtml(res, s.ok ? 200 : 401, html);
}

const VERCEL_ALLOWED = [
  /^\/v9\/projects(\?.*)?$/,
  /^\/v6\/deployments(\?.*)?$/,
  /^\/v9\/projects\/[A-Za-z0-9_.-]+(\?.*)?$/,
  /^\/v9\/projects\/[A-Za-z0-9_.-]+\/domains(\?.*)?$/,
];

async function handleVercel(req, res, method) {
  if (method !== 'GET') return json(res, 405, { ok: false, error: 'method-not-allowed' });
  const s = sessionOk(req);
  if (!s.ok) return json(res, s.code, { ok: false, error: s.msg });
  const token = process.env.VERCEL_TOKEN;
  if (!token) return json(res, 503, { ok: false, error: 'VERCEL_TOKEN-not-configured' });
  let target = '';
  try { target = decodeURIComponent(new URL(req.url, 'http://localhost').searchParams.get('path') || ''); } catch { /* 視為非法 */ }
  if (!target.startsWith('/') || !VERCEL_ALLOWED.some((r) => r.test(target))) {
    return json(res, 403, { ok: false, error: 'path-not-allowed' });
  }
  try {
    const upstream = await fetch('https://api.vercel.com' + target, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    const body = await upstream.text();
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store, max-age=0',
    });
    res.end(body);
  } catch {
    json(res, 502, { ok: false, error: 'vercel-proxy-failed' });
  }
}

async function handleGemini(req, res, method) {
  if (method !== 'POST') return json(res, 405, { ok: false, error: 'method-not-allowed' });
  const s = sessionOk(req);
  if (!s.ok) return json(res, s.code, { ok: false, error: s.msg });
  const key = process.env.GEMINI_API_KEY || process.env.GEMINI_API;
  if (!key) return json(res, 503, { ok: false, error: 'GEMINI_API_KEY-not-configured' });
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  let prompt = '';
  try { prompt = String((JSON.parse((await readBody(req)) || '{}')).prompt || ''); } catch { /* 空 */ }
  if (!prompt || prompt.length > 6000) return json(res, 400, { ok: false, error: 'invalid-prompt' });
  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: AbortSignal.timeout(30000),
      },
    );
    const data = await r.json().catch(() => null);
    if (!data) return json(res, 502, { ok: false, error: 'gemini-invalid-response' });
    if (data.error) return json(res, 502, { ok: false, error: 'gemini-error', message: String(data.error.message || '').slice(0, 200) });
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    return json(res, 200, { ok: true, text: text || '（無回覆內容）' });
  } catch {
    return json(res, 502, { ok: false, error: 'gemini-proxy-failed' });
  }
}

/* ── 路由 ── */
module.exports = async (req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  // req.url 形如 /api/admin/<segment>(/…) — 取第一段
  const m = String(req.url || '').match(/^\/api\/admin\/([^/?]+)/);
  const seg = m ? m[1] : '';
  switch (seg) {
    case 'auth': return handleAuth(req, res, method);
    case 'session': {
      const s = sessionOk(req);
      return json(res, s.code === 503 ? 503 : 200, { ok: s.ok, error: s.ok ? undefined : s.msg });
    }
    case 'console': return handleConsole(req, res, method);
    case 'vercel': return handleVercel(req, res, method);
    case 'gemini': return handleGemini(req, res, method);
    default: return json(res, 404, { ok: false, error: 'not-found' });
  }
};
