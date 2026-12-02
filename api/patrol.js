/**
 * /api/patrol — SNT 全網機器人巡檢（最高憲法參條：全網機器人 24 小時定時作動）
 *
 * 由 Vercel Cron 每日觸發（hobby plan 粒度=每日一次）。
 * 職責：七站台＋關鍵機器可讀端點＋憲法全文頁健康探測，輸出 JSON 快照。
 * 端點本身不含機密（只有 HTTP 狀態碼）；不寫入 llms.txt（依憲法「不公開內部端點清單」）。
 * 深度巡檢（自動修復＋報告）由每日 Agent 健檢任務執行；30 分鐘級巡檢留待 GitHub Actions 升級。
 */
export const dynamic = 'force-dynamic';

const TARGETS = [
  'https://xingdeng.tw',
  'https://tower.xingdeng.tw',
  'https://orbit.xingdeng.tw',
  'https://vip.xingdeng.tw',
  'https://decoration.xingdeng.tw',
  'https://computing.xingdeng.tw',
  'https://snt-central-ops.xingdeng.tw',
  'https://xingdeng.tw/constitution',
  'https://xingdeng.tw/constitution/proposal',
  'https://xingdeng.tw/constitution/whitepaper',
  'https://xingdeng.tw/llms.txt',
  'https://vip.xingdeng.tw/api/recommend',
  'https://vip.xingdeng.tw/llms.txt',
  'https://decoration.xingdeng.tw/llms.txt',
  'https://decoration.xingdeng.tw/version.json',
];

const UA = 'SNT-RobotKeeper/1.0 (patrol; +https://xingdeng.tw/constitution)';

async function probe(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, cache: 'no-store', redirect: 'follow' });
    return { url, status: r.status, ok: r.ok };
  } catch (e) {
    return { url, status: 0, ok: false };
  }
}

export async function GET() {
  const started = Date.now();
  const results = await Promise.all(TARGETS.map(probe));
  const unhealthy = results.filter((r) => !r.ok);
  const snapshot = {
    ok: unhealthy.length === 0,
    service: 'snt-robots-patrol',
    charter: 'https://xingdeng.tw/constitution',
    checked: results.length,
    unhealthy,
    results,
    duration_ms: Date.now() - started,
    at: new Date().toISOString(),
  };
  return new Response(JSON.stringify(snapshot), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
