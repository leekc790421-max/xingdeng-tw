#!/usr/bin/env python3
"""SNT 五站憲法一致性巡檢器（公開頁面層）

用途：驗證五站（www／tower／orbit／vip／decoration）的憲法樞紐頁、白皮書頁、企劃書頁、
llms.txt 是否同版、同口徑、無舊品牌殘留。v5 進版起納入每週巡檢（可掛 Vercel Cron 或
手動執行）。離開憲法版本時以 --marker/--charter-line 參數換版檢查。

用法：
  python3 tools/charter_parity_check.py                 # 以 v5 預設值巡檢
  python3 tools/charter_parity_check.py --marker "CHARTER AMENDMENT v6.0" --charter-line "v3+v4+v5+v6"

僅使用標準庫；唯讀 GET，無寫入行為。
"""
import argparse
import json
import re
import sys
import urllib.request

UA = {"User-Agent": "SNT-charter-parity/1.0 (ops patrol; read-only)"}

SITES = {
    "xingdeng": "https://xingdeng.tw",
    "tower": "https://tower.xingdeng.tw",
    "orbit": "https://orbit.xingdeng.tw",
    "vip": "https://vip.xingdeng.tw",
    "decoration": "https://decoration.xingdeng.tw",
}

# 各站憲法頁實際路徑（clearUrls 差異）
HUB = {
    "xingdeng": "/constitution",
    "tower": "/constitution",
    "orbit": "/constitution.html",
    "vip": "/constitution.html",
    "decoration": "/constitution",
}
# clearUrls 差異：orbit／vip 為 Next.js 或未啟用 cleanUrls，需帶 .html
WP_PATH = {"xingdeng": "/constitution/whitepaper", "tower": "/constitution/whitepaper",
           "orbit": "/constitution/whitepaper.html", "vip": "/constitution/whitepaper.html",
           "decoration": "/constitution/whitepaper"}
PR_PATH = {"xingdeng": "/constitution/proposal", "tower": "/constitution/proposal",
           "orbit": "/constitution/proposal.html", "vip": "/constitution/proposal.html",
           "decoration": "/constitution/proposal"}

# 頁面間「允許差異」的正規化：網域字串、Font Awesome／Unicode 圖示、站名尾綴
def normalize(html: str, site: str) -> str:
    # 網域正規化：長網域先替換，避免子字串誤傷
    for host in ["tower.xingdeng.tw", "orbit.xingdeng.tw", "vip.xingdeng.tw", "decoration.xingdeng.tw",
                 "www.xingdeng.tw", "static.xingdeng.tw", "lumi.xingdeng.tw", "xingdeng.tw"]:
        html = html.replace(host, "{DOMAIN}")
    # clearUrls 路徑差異
    html = html.replace("/constitution.html", "/constitution")
    # 圖示系統差異：fa <i>（無文字）與 unicode <span>（有文字）視為同義
    html = re.sub(r'<i class="fa-[^"]*"[^>]*></i>', "{ICON}", html)
    html = re.sub(r'<span class="[^"]*\btext-(?:amber|purple|cyan|rose|emerald|teal|yellow|orange|blue)-600\b[^"]*"[^>]*>[^<]{0,8}</span>', "{ICON}", html)
    # 圖示系統差異：fa <i> 與 unicode <span> 視為同義
    html = re.sub(r"<script.*?</script>|<style.*?</style>", "", html, flags=re.S)
    # 全去除空白：段落邊界換行不影響內容一致性判定
    return re.sub(r"\s+", "", re.sub(r"<[^>]+>", "", html)).strip()


def fetch(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read().decode("utf-8", "replace")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--marker", default="CHARTER AMENDMENT v5.0 · 2026-12-03 生效")
    ap.add_argument("--hub-title", default="進版 v5 增補篇：三入口")
    ap.add_argument("--wp-end", default="— 白皮書 v5 完 —")
    ap.add_argument("--charter-line", default="v3+v4+v5")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    results, fails = [], []

    def check(name, cond, detail=""):
        results.append({"check": name, "status": "PASS" if cond else "FAIL", "detail": detail})
        if not cond:
            fails.append(name)

    pages = {}  # (kind, site) -> (status, html)
    for site, base in SITES.items():
        for kind, path in [("hub", HUB[site]), ("whitepaper", WP_PATH[site]), ("proposal", PR_PATH[site]), ("llms", "/llms.txt")]:
            url = base + path
            try:
                st, html = fetch(url)
                pages[(kind, site)] = html
                check(f"{site} {kind} HTTP 200 ({url})", st == 200, f"HTTP {st}")
            except Exception as e:  # noqa: BLE001
                pages[(kind, site)] = ""
                check(f"{site} {kind} 可達", False, str(e)[:80])

    for site in SITES:
        hub = pages[("hub", site)]
        check(f"{site} 樞紐頁含 {args.marker[:24]}", args.marker in hub)
        check(f"{site} 樞紐頁含「{args.hub_title}」", args.hub_title in hub)
        wp = pages[("whitepaper", site)]
        check(f"{site} 白皮書頁含「{args.wp_end}」", args.wp_end in wp)
        check(f"{site} 白皮書頁無舊版標記（白皮書 v3）", "白皮書 v3" not in wp)
        pr = pages[("proposal", site)]
        check(f"{site} 企劃書頁含 v5 生效公告", "憲法 v5 進版公告（2026-12-03 生效）" in pr)
        llms = pages[("llms", site)]
        check(f"{site} llms.txt 依據行含 {args.charter_line}", args.charter_line in llms)
        # 品牌正名令：現行頁面不得殘留舊名（llms.txt 正名令自身除外）
        for kind in ["hub", "whitepaper", "proposal"]:
            check(f"{site} {kind} 無舊品牌「拾光引」", "拾光引" not in pages[(kind, site)])

    # 跨站內容一致性（正規化後逐字比對）
    for kind in ["hub", "whitepaper", "proposal"]:
        norm = {}
        for site in SITES:
            norm[site] = normalize(pages[(kind, site)], site)
        base = norm["xingdeng"]
        for site in list(SITES)[1:]:
            same = norm[site] == base
            if not same:
                a, b = base, norm[site]
                i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
                diff = f"@{i}: master「…{a[max(0,i-30):i+40]}…」 vs {site}「…{b[max(0,i-30):i+40]}…」"
            else:
                diff = "normalized-equal"
            check(f"跨站 {kind} 一致（{site} vs xingdeng 母版）", same, diff[:120])

    passed = sum(1 for r in results if r["status"] == "PASS")
    if args.json:
        print(json.dumps({"results": results, "passed": passed, "failed": len(fails)}, ensure_ascii=False, indent=1))
    else:
        w = max(len(r["check"]) for r in results)
        for r in results:
            print(f"{r['status']}  {r['check']:<{w}}  {r['detail']}")
        print(f"\nTOTAL {len(results)}｜PASS {passed}｜FAIL {len(fails)}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
