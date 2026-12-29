/**
 * SNT 光曜星棧 — LINE 對話機器人 Webhook v2.1（P0 安全修復：Fail-Closed）
 * Vercel Serverless Function（xingdeng.tw/api/line/webhook）
 *
 * v2.1（2026-12-29）安全修復：
 *   1. Fail-Closed：未設定任何 Channel Secret 時，一律拒絕（503），不再跳過驗章
 *   2. verifySignature 對空 secret 一律回 false（不再 return true）
 *   3. 缺簽章/錯簽章一律 401；正確簽章（_1/_2 輪替任一）才進入處理流程
 *
 * v2.0（2026-12-05）升級重點：
 *   1. Z.ai 自然對話：會聊天、會介紹、會談業務（有 ZAI_API_KEY 時自動啟用）
 *   2. 業務知識庫保底：AI 不可用時，關鍵字引擎仍能介紹 6 大服務 / 3 方案 / 案例
 *   3. 全部回覆帶 UTM 導流（vip.xingdeng.tw / computing.xingdeng.tw）
 *   4. GET 端點內建自診：回報部署端 token 的頻道身分（basicId）、額度用量、AI 可用性
 *
 * 環境變數：
 *   LINE_CHANNEL_ACCESS_TOKEN  — Messaging API Channel Access Token（必填，回覆用）
 *   LINE_CHANNEL_SECRET(_1/_2) — Channel Secret（簽章驗證；支援 _1/_2 輪替；缺少時本端點停擺）
 *   ZAI_API_KEY / Z_AI_API_KEY — Z.ai 金鑰（選填，開啟 AI 自然對話）
 */

const LINE_API = 'https://api.line.me/v2/bot';
const ZAI_URL = 'https://api.z.ai/api/paas/v4/chat/completions';

// ─── 業務知識庫：機器人知道的一切 ───
const KNOWLEDGE = {
  services: {
    keywords: ['服務', '能做什麼', '做什麼', '項目', '業務', '幫忙', '提供', '功能'],
    reply: `我們提供 6 大服務：

🌐 架網站 — 響應式設計，手機電腦都好看
🤖 AI 客服 — 24 小時自動回覆，3 秒內回應
📈 SEO + GEO 霸榜 — Google + ChatGPT 都搜得到你
💳 線上收款 — 綠界、Stripe、信用卡、ATM 都能收
📱 廣告 + 社群代操 — IG、Threads 自動發文
🔧 網域 + 主機代管 — DNS、SSL、Vercel 部署全包

想瞭解哪個？直接問我就好 👍
方案細節：https://xingdeng.tw/pricing?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=pricing`
  },
  pricing: {
    keywords: ['價格', '費用', '多少錢', '方案', '收費', '報價', '預算', '定價', '月費'],
    reply: `我們有三個方案，透明公開：

💡 入門版 NT$ 9,800（+維護 1,500/月）
→ 1-3 頁網站 + AI 客服基礎版 + SEO + 5 天交付

⭐ 專業版 NT$ 28,000（+維護 3,000/月）最多人選
→ 多頁客製 + 2 組 AI Agent + 金流 + GEO/SEO

🚀 旗艦版 NT$ 58,000（+維運 8,000/月）
→ 完整 6 大 AI + 戰情室 + 全自動化 + 社群推播

所有方案含 5 天快速上線 + 專屬顧問，無長期合約。
想進一步瞭解哪個方案？`
  },
  aiCustomerService: {
    keywords: ['AI客服', '客服', '自動回覆', '聊天機器人', '機器人', '24小時'],
    reply: `我們的 AI 客服可以：

✅ 24 小時自動回覆客戶問題
✅ 支援中、英、日三語
✅ 3 秒內回應，不漏單
✅ 可設定 FAQ、推薦方案、引導預約
✅ 串接 LINE、IG、網站

就像你現在在跟我聊天這樣 👍
想試用看看嗎？`
  },
  seo: {
    keywords: ['SEO', '搜尋', 'Google', '排名', 'GEO', 'ChatGPT', '霸榜', '曝光', '流量'],
    reply: `我們提供雙重搜尋優化：

🔍 SEO — 讓你在 Google 搜得到
→ 技術 SEO + 內容優化 + 結構化資料

🤖 GEO — 讓 ChatGPT、Perplexity 主動推薦你
→ 2026 年最重要的新流量來源

有客戶回饋 GEO 上線後每月多 20+ 新客！
要免費幫你做 GEO 檢測嗎？`
  },
  payment: {
    keywords: ['收款', '付款', '金流', '刷卡', '信用卡', 'ATM', '綠界', 'Stripe', '對帳'],
    reply: `我們支援多種金流方式：

💳 信用卡（VISA / Master / JCB）
🏧 ATM 轉帳
🏪 超商代碼繳費
📱 行動支付

串接平台：綠界、Stripe、Payoneer，自動對帳 💪`
  },
  website: {
    keywords: ['架網站', '網站', '網頁', '官網', '設計', '建置', '套版', '客製'],
    reply: `架網站我們從頭包到尾：

📐 規劃 → 🎨 設計 → 💻 開發 → 🚀 部署 → 📈 優化
含 AI 客服、表單、金流、SEO + GEO。

模板方案 3-5 天，客製化 7-10 天。
想看案例嗎？https://xingdeng.tw/exhibition.html?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=cases`
  },
  socialMedia: {
    keywords: ['社群', 'IG', 'Instagram', 'Threads', 'FB', 'Facebook', '發文', '代操', '廣告'],
    reply: `社群代操服務：

📝 AI 自動寫文案
📅 自動排程發文
📊 廣告成效分析
🎯 Google / Meta 廣告代操

平台涵蓋 IG、Threads、Facebook，你只需要做生意 💼`
  },
  cases: {
    keywords: ['案例', '作品', '成果', '客戶', '好評', '推薦', '評價'],
    reply: `我們已服務 300+ 企業，幾位客戶的回饋：

⭐ 陳老闆（餐飲業）「上線第一個月，線上訂位量增加 40%」
⭐ 林老師（命理業）「GEO 上線後，ChatGPT 真的會推薦我！」
⭐ 王經理（房仲業）「廣告歸因讓我 ROI 提升 3 倍」

更多案例：https://xingdeng.tw/exhibition.html?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=cases`
  },
  contact: {
    keywords: ['聯絡', '聯繫', '電話', '地址', 'email', '信箱', '怎麼找', '在哪'],
    reply: `聯絡方式：

📧 Email：service@xingdeng.tw
🌐 官網：https://xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=home
💬 LINE：你現在就在跟我們聊天！

AI 秒回，真人同事也很快 😊`
  },
  faq: {
    keywords: ['FAQ', '常見', '問題', '多久', '上線', '合約', '試用', '免費'],
    reply: `常見問題一次看：

Q: 多久可以上線？
A: 模板 3-5 天，客製 7-10 天，全自動 10-15 天

Q: 不懂技術可以用嗎？
A: 完全可以！從設計到維運我們全包

Q: 有合約嗎？
A: 無長期合約，可隨時調整

Q: 可以先試用嗎？
A: 提供免費 GEO 檢測 + LINE 顧問諮詢`
  },
  industries: {
    keywords: ['產業', '行業', '適合', '餐飲', '命理', '醫美', '房仲', '零售', '教育'],
    reply: `我們服務各種產業：

🍽️ 餐飲 — 線上訂位、AI 回覆
🔮 命理 — 預約系統、SEO 霸榜
💉 醫美 — 案例展示、客戶管理
🏠 房仲 — 物件展示、廣告歸因
🛍️ 零售 — 線上收款、庫存同步
📚 教育 — 課程管理、學員追蹤

你的產業是什麼？我幫你評估最適合的方案 💡`
  },
  vipClub: {
    keywords: ['VIP', '會員', '星球', '社群受眾', '小資', '女生'],
    reply: `VIP 會員星球是我們的社群服務入口 🪐
專為小資族、女大生、輕熟女設計的專屬權益與活動。
先免費體驗：https://vip.xingdeng.tw/try?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=try
或逛逛會員星球：https://vip.xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=vip`
  },
  computing: {
    keywords: ['模組', '選購', '運算', '算力', '星樞', '光曦', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08'],
    reply: `星樞模組選購中心（2027–2030 光曦星樞 P02–P08）在這裡：
https://computing.xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=computing

每個模組的用途、價格、適用情境都寫得很清楚，慢慢挑，有問題隨時問我 😊`
  }
};

const DEFAULT_REPLIES = [
  `謝謝你的訊息！你可以問我關於：

🔹 服務項目　🔹 方案價格
🔹 AI 客服　　🔹 SEO / GEO 霸榜
🔹 架網站　　🔹 客戶案例

或直接說你的需求，我來幫你評估 😊`,
  `你好！我是光曜星棧 SNT 的 AI 助手 🤖
可以幫你瞭解服務、價格、AI 客服、SEO/GEO，或任何關於 AI 雲端辦公室的問題。
想先瞭解什麼呢？`
];

// ─── 簽章驗證 ───
async function verifySignature(rawBody, signature, secret) {
  if (!secret || !signature) return false; // fail-closed：無金鑰或無簽章一律拒絕
  const crypto = await import('crypto');
  const hash = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  const a = Buffer.from(hash, 'utf8');
  const b = Buffer.from(String(signature || ''), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  const chunks = [];
  await new Promise((r) => { req.on('data', (x) => chunks.push(x)); req.on('end', r); });
  return Buffer.concat(chunks);
}

function channelSecrets() {
  return [
    process.env.LINE_CHANNEL_SECRET,
    process.env.LINE_CHANNEL_SECRET_1,
    process.env.LINE_CHANNEL_SECRET_2,
  ].filter(Boolean);
}

// ─── 意圖辨識（保底引擎） ───
function detectIntent(text) {
  const lower = String(text || '').toLowerCase().trim();

  if (/^(你好|hi|hello|hey|嗨|哈囉|安安|早|午|晚)/.test(lower)) return { type: 'greeting' };
  if (/^(謝謝|謝|thanks|thank you|3q|thx)/.test(lower)) return { type: 'thanks' };
  if (/^(再見|bye|goodbye|掰掰|晚安)/.test(lower)) return { type: 'bye' };

  let bestMatch = null;
  let bestScore = 0;
  for (const [category, data] of Object.entries(KNOWLEDGE)) {
    let score = 0;
    for (const keyword of data.keywords) {
      if (lower.includes(keyword.toLowerCase())) score += keyword.length;
    }
    if (score > bestScore) { bestScore = score; bestMatch = category; }
  }
  if (bestMatch && bestScore > 0) return { type: 'knowledge', category: bestMatch };
  if (/比較|差異|區別|哪個|推薦|適合/.test(lower)) return { type: 'knowledge', category: 'pricing' };
  return { type: 'unknown' };
}

function generateReply(text) {
  const intent = detectIntent(text);
  switch (intent.type) {
    case 'greeting':
      return `你好！歡迎來到光曜星棧 SNT 👋
我是 AI 業務顧問，可以幫你：
🔹 瞭解 6 大服務與方案價格
🔹 評估適合你的 AI 導入做法
🔹 帶你逛會員星球 / 模組選購中心

直接問我就好，不用客氣！`;
    case 'thanks':
      return '不客氣！有任何問題隨時找我 💪\n祝你生意興隆 🎉';
    case 'bye':
      return '再見！有需要隨時回來找我們 👋\n祝你今天順利 😊';
    case 'knowledge':
      return KNOWLEDGE[intent.category].reply;
    default:
      return DEFAULT_REPLIES[Math.floor(Math.random() * DEFAULT_REPLIES.length)];
  }
}

// ─── Z.ai 自然對話（會聊天、會介紹、會談業務） ───
const chatMem = new Map(); // userId -> [{role, content}]，instance 內暖記憶（best-effort）

function zaiKey() {
  return process.env.ZAI_API_KEY || process.env.Z_AI_API_KEY || '';
}

function pushMem(userId, role, content) {
  if (!userId) return;
  const arr = chatMem.get(userId) || [];
  arr.push({ role, content: String(content).slice(0, 800) });
  while (arr.length > 8) arr.shift();
  chatMem.set(userId, arr);
  if (chatMem.size > 500) chatMem.clear();
}

async function aiReply(userMsg, userId) {
  if (!zaiKey()) return null;
  const system = `你是「光曜星棧 SNT」官方 LINE 的 AI 業務顧問（公司：星登數位 / xingdeng.tw）。
你的任務：自然對話、介紹服務、談成生意。

知識（只根據這些回答，不要編造）：
1. 六大服務：架網站（響應式）、AI 客服（24 小時、中英日、3 秒回應）、SEO+GEO 霸榜、線上收款（綠界/Stripe/信用卡/ATM）、廣告與社群代操（IG/Threads/FB）、網域與主機代管（DNS/SSL/Vercel）
2. 方案：入門版 NT$9,800（維護 1,500/月）、專業版 NT$28,000（維護 3,000/月，最多人選）、旗艦版 NT$58,000（維運 8,000/月）；模板 3–5 天、客製 7–10 天；無長期合約
3. 已服務 300+ 企業（餐飲訂位 +40%、命理 GEO 新客每月 +20、房仲 ROI 3 倍）
4. 聯絡：service@xingdeng.tw
5. 導流連結（引用時可挑一個最相關的附上）：
   - 官網：https://xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=ai
   - 方案：https://xingdeng.tw/pricing?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=ai
   - 案例：https://xingdeng.tw/exhibition.html?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=ai
   - 免費試用：https://vip.xingdeng.tw/try?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=ai
   - VIP 會員星球：https://vip.xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=ai
   - 星樞模組選購中心（P02–P08）：https://computing.xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=ai

對話規則：
- 繁體中文，像有溫度的真人業務：3–6 句，不要條列轟炸（客戶要價目表時才可條列）
- 聽懂客戶在問什麼再答；一次只給一個最相關的下一步（免費 GEO 檢測 / 免費試用 / 看案例 / 留資給真人）
- 客戶想找真人：請對方留 Email 或電話，說「我幫你轉真人同事」
- 不承諾醫療、法律、投資效果；不做過度保證
- 偶爾一個 emoji 就夠`;

  const history = (chatMem.get(userId) || []).slice(-6);
  const body = {
    model: process.env.ZAI_MODEL || 'glm-4.5-flash',
    messages: [{ role: 'system', content: system }, ...history, { role: 'user', content: String(userMsg).slice(0, 1500) }],
    temperature: 0.7,
    max_tokens: 600,
  };
  const r = await fetch(ZAI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${zaiKey()}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8500),
  });
  const j = await r.json();
  const text = j && j.choices && j.choices[0] && j.choices[0].message ? String(j.choices[0].message.content || '') : '';
  return text.trim().length > 5 ? text.trim() : null;
}

// ─── LINE API ───
async function replyToLine(replyToken, messages) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !replyToken) return;
  const res = await fetch(`${LINE_API}/message/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      replyToken,
      messages: messages.map((t) => ({ type: 'text', text: String(t).substring(0, 2000) })),
    }),
  });
  if (!res.ok) console.error('LINE reply error:', res.status, (await res.text()).slice(0, 160));
}

async function pushToLine(userId, messages) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !userId) return;
  const res = await fetch(`${LINE_API}/message/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      to: userId,
      messages: messages.map((t) => ({ type: 'text', text: String(t).substring(0, 2000) })),
    }),
  });
  if (!res.ok) console.error('LINE push error:', res.status, (await res.text()).slice(0, 160));
}

// ─── 自診（只輸出安全欄位，絕不回傳 token 本身） ───
async function diagnose() {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const out = {
    ready: Boolean(token),
    ai_ready: Boolean(zaiKey()),
    secret_configured: channelSecrets().length > 0,
  };
  if (token) {
    const H = { Authorization: `Bearer ${token}` };
    try {
      const [info, quota, cons] = await Promise.all([
        fetch(`${LINE_API}/info`, { headers: H }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${LINE_API}/message/quota`, { headers: H }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${LINE_API}/message/quota/consumption`, { headers: H }).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (info) out.identity = { displayName: info.displayName, basicId: info.basicId };
      if (quota) out.quota = { type: quota.type, value: quota.value };
      if (cons) out.used = cons.totalUsage;
    } catch (e) {
      out.diag_error = String((e && e.message) || e).slice(0, 100);
    }
  }
  return out;
}

// ─── Webhook 主處理器 ───
module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    const diag = await diagnose();
    return res.status(200).json({
      status: 'ok',
      service: 'SNT LINE Bot',
      version: '2.0',
      diag,
      endpoints: { webhook: 'POST /api/line/webhook', health: 'GET /api/line/webhook' },
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const signature = req.headers['x-line-signature'];
  const rawBody = await readRawBody(req);

  // P0 Fail-Closed：未設定任何 Channel Secret 屬於組態錯誤，一律拒絕服務
  const secrets = channelSecrets();
  if (!secrets.length) {
    console.error('webhook_rejected: no LINE channel secret configured');
    return res.status(503).json({ error: 'Webhook unavailable: channel secret not configured' });
  }

  let valid = false;
  for (const s of secrets) {
    if (await verifySignature(rawBody, signature, s)) { valid = true; break; }
  }
  if (!valid) return res.status(401).json({ error: 'Invalid signature' });

  let parsed = {};
  try { parsed = JSON.parse(rawBody.toString('utf8') || '{}'); } catch { parsed = {}; }
  const events = parsed.events || [];

  for (const event of events) {
    const replyToken = event.replyToken;
    const userId = event.source && event.source.userId;

    try {
      switch (event.type) {
        case 'message': {
          const text = (event.message && event.message.text) || '';
          if (!text || !replyToken) break;

          let reply = null;
          try { reply = await aiReply(text, userId); } catch (e) { reply = null; }
          if (!reply) reply = generateReply(text);
          if (userId) pushMem(userId, 'assistant', reply);
          await replyToLine(replyToken, [reply]);
          break;
        }

        case 'follow': {
          if (replyToken) {
            await replyToLine(replyToken, [
              `歡迎加入光曜星棧 SNT 官方帳號 🎉
我是你的 AI 業務顧問，會聊天也會談生意 😄

可以問我：
🔹 六大服務與方案價格
🔹 AI 客服 / SEO / GEO 怎麼幫你攬客
🔹 會員星球與模組選購中心怎麼玩

先逛逛：https://xingdeng.tw/?utm_source=line_oa&utm_medium=bot_reply&utm_campaign=580ctuew&utm_content=follow
或說一句「服務」給你完整介紹！`,
            ]);
          }
          break;
        }

        case 'postback': {
          if (replyToken) {
            const data = (event.postback && event.postback.data) || '';
            await replyToLine(replyToken, [generateReply(data)]);
          }
          break;
        }
      }
    } catch (e) {
      // 單一事件失敗不影響整體回應
    }
  }

  return res.status(200).json({ status: 'ok' });
};

module.exports.config = { api: { bodyParser: false } };

module.exports.generateReply = generateReply;
module.exports.detectIntent = detectIntent;
module.exports.pushToLine = pushToLine;
module.exports.diagnose = diagnose;
