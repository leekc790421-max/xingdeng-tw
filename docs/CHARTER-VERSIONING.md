# SNT 集團最高憲法 — 進版 SOP（v6 起適用）

> 本 SOP 由 v5 進版（2026-12-03）執行經驗沉澱而成。母版正本：`xingdeng.tw/constitution`；
> 各站為等價複本（內容一致，僅網域、圖示系統兩類受控差異）。

## 一、不變式（巡檢器以此為準）

1. **五站同版**：www／tower／vip／decoration／orbit 的 `/constitution`、
   `/constitution/whitepaper`、`/constitution/proposal` 三頁內容逐字一致
   （正規化網域與圖示後）。
2. **llms.txt 憲法依據行同版**：五站皆含同一版本字串（如 `v3+v4+v5`）。
3. **品牌正名**：現行頁面不得殘留「拾光引」等舊名（`news.json` 歷史條目與
   vip `llms.txt` 正名令本身除外）。
4. **內部文件不上站**：`AUTOMATION_SETUP.md`、`REVIEW-NEEDED.md`、`seo-kit/`、
   `tools/`、各站 `README` 不進部署樹（`tools/charter_parity_check.py` 屬
   repo 工具，非站點內容）。tower 的 `governance/*.md` 為「公開可驗」設計，
   由 `/builder/version` 頁連結，**必須保留**。

## 二、進版七步（每次憲法修憲照此執行）

1. **修母版**：只改 `repos/xingdeng-tw` 的 `constitution.html`、
   `constitution/whitepaper.html`、`constitution/proposal.html`、`llms.txt`。
2. **寫內容套件**：新版增補文字集中成一個內容模組（參照 `scripts/v5_content.py`
   的做法：所有錨點與新段集中定義，套用腳本只做 replace＋錨點斷言）。
3. **套用四站**：tower／orbit／vip（public＋根目錄鏡射）／decoration 逐檔套用；
   每個編輯點必須有唯一錨點斷言，缺錨即停（禁止無錨點的全文重寫）。
   - 圖示變體：xingdeng／decoration 用 Font Awesome；tower／orbit／vip 用
     unicode 符號（✦ ⌬ ⚖ ★ ⚙ ▤ ✎）。新區塊需兩種寫法。
   - vip 注意：`public/` 為實際服務路徑，根目錄同名檔為鏡射，需同步。
4. **parity 巡檢**：`python3 tools/charter_parity_check.py`（v6 起換
   `--marker "CHARTER AMENDMENT v6.0 · <生效日>"` 與 `--charter-line`）。
   全綠才進下一步。
5. **GitHub 同步**：五 repo 各自 commit＋push（decoration 為
   `leekc790421-max/decoration-muogong`）。commit 訊息格式沿用
   「憲法 vN 進版：<內容摘要>；llms.txt 憲法依據行升級 <版本鏈>」。
6. **Vercel 部署**：以最後一次 production 部署檔案樹為基底（sha 重用），
   僅 inline 上傳變更檔，meta 標 `source=snt-vN-charter-deploy`。Next.js 站
   （vip／ops）框架標 `nextjs` 遠端建置。部署順序建議：decoration（先行驗證）
   → xingdeng → tower → orbit → vip → ops。
7. **驗收**：五站憲法頁全 200＋vN 標記＋llms.txt 口徑＋跨站 parity 全綠＋
   關鍵 API（`vip /api/ai/health`、`decoration /api/glm-recommend`）健康。

## 三、部署安全規則

- **零意外變更**：部署檔案清單以上一次部署樹為準；repo 與部署樹不一致的非進版
  檔案一律以線上版本為準並記錄，不得順手帶上。
- **preview 先行**：結構性改動（如首次走新部署方式）先開 preview 驗證再上
  production；內容進版可直接 production＋事後全站驗收。
- **衛生移除**：進版時順帶檢查部署樹是否殘留內部文件／工具／草稿，於部署清單
  中排除（v5 已移除：xingdeng 的 `AUTOMATION_SETUP.md`、`REVIEW-NEEDED.md`、
  `seo-kit/`、`tools/i18n-scan.py`；tower 的兩份 README）。
- **deploy protection**：preview URL 受 SSO 保護，驗證用專案的
  `protectionBypass` automation secret（`x-vercel-protection-bypass` header）。

## 四、巡檔掛排程

每週一次（建議每週一 09:00 亞洲台北時區）執行
`tools/charter_parity_check.py`，非零退出碼即告警（可接 ops 的
`/api/ceo/notify` 通道）。版本更換後同步更新 cron 內的 marker 參數。
