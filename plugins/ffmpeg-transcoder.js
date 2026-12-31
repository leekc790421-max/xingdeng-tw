/**
 * XDLS 外掛：FFmpeg.wasm 轉檔（藍圖 §8）
 * - 單執行緒核心（@ffmpeg/core，非 -mt），不需 SharedArrayBuffer / COOP / COEP
 * - 懶載入：按下轉檔才從 CDN 下載約 30 MB 核心
 * - FFmpeg 程式庫（worker 等）vendored 在 ./vendor/ffmpeg/，同源載入，
 *   避免 blob worker 無法解析相對匯入的問題
 * - wasm 在 Worker 內執行，不卡播放介面
 * - 輸出：WAV、FLAC、MP3、OGG Opus、M4A AAC
 * - 檔名保留原名，只換副檔名；大檔警示；失敗如實顯示原因
 */
const VENDOR_FFMPEG = "./vendor/ffmpeg/index.js";
const CORE_ESM = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js";
const CORE_WASM = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.wasm";

/** fetch URL 轉 blob: URL（等價 @ffmpeg/util 的 toBlobURL，免去多一個 CDN 依賴） */
async function toBlobURL(url, type) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error("下載失敗：" + url + "（" + resp.status + "）");
  return URL.createObjectURL(new Blob([await resp.arrayBuffer()], { type }));
}

const FORMATS = {
  wav:  { ext: "wav",  args: ["-c:a", "pcm_s16le"],                                      label: "WAV（PCM 16-bit）" },
  flac: { ext: "flac", args: ["-c:a", "flac"],                                           label: "FLAC（無損）" },
  mp3:  { ext: "mp3",  args: ["-c:a", "libmp3lame", "-b:a", "192k"],                     label: "MP3 192k" },
  opus: { ext: "opus", args: ["-c:a", "libopus", "-b:a", "128k"],                        label: "OGG Opus 128k" },
  m4a:  { ext: "m4a",  args: ["-c:a", "aac", "-b:a", "192k"],                            label: "M4A AAC 192k" }
};

export default {
  id: "ffmpeg-transcoder",
  name: "FFmpeg 轉檔",
  version: "1.0.0",
  async init(api) {
    this.api = api;
    this.ffmpeg = null;
    this.running = false;

    const ui = document.createElement("div");
    ui.className = "stack";
    ui.innerHTML = `
      <select class="fmt" style="min-height:44px"></select>
      <div class="row" style="display:flex;gap:10px">
        <button type="button" class="pick" style="min-height:44px">選擇本機檔案</button>
        <button type="button" class="go primary" style="min-height:44px">開始轉檔</button>
      </div>
      <input type="file" hidden accept="*/*">
      <p class="src" style="margin:0;color:var(--muted);font-size:13px">先選擇要轉檔的檔案（也可以直接選歌單裡的本機檔案）。</p>
      <div class="bar" style="display:none">
        <div class="inner" style="height:14px;border:1px solid var(--line);border-radius:999px;overflow:hidden;background:rgba(0,0,0,.18)"><div class="fill" style="height:100%;width:0;background:var(--accent);transition:width .2s"></div></div>
        <div class="row" style="display:flex;gap:10px;margin-top:8px"><span class="pct" style="flex:1;align-self:center;color:var(--muted);font-size:13px">0%</span><button type="button" class="cancel" style="min-height:40px">取消</button></div>
      </div>
      <p class="log" style="margin:0;color:var(--muted);font-size:13px"></p>
      <div class="result" style="display:grid;gap:8px"></div>
    `;
    const fmtSel = ui.querySelector(".fmt");
    for (const [k, v] of Object.entries(FORMATS)) {
      const o = document.createElement("option");
      o.value = k; o.textContent = "輸出格式：" + v.label;
      fmtSel.appendChild(o);
    }
    const fileInput = ui.querySelector('input[type=file]');
    const pickBtn = ui.querySelector(".pick");
    const goBtn = ui.querySelector(".go");
    const srcP = ui.querySelector(".src");
    const bar = ui.querySelector(".bar");
    const fill = ui.querySelector(".fill");
    const pct = ui.querySelector(".pct");
    const cancelBtn = ui.querySelector(".cancel");
    const log = ui.querySelector(".log");
    const result = ui.querySelector(".result");

    let pickedFile = null;
    const isMobile = matchMedia("(pointer:coarse)").matches;
    const WARN_MB = isMobile ? 200 : 500;

    pickBtn.onclick = () => fileInput.click();
    fileInput.onchange = () => {
      pickedFile = fileInput.files[0] || null;
      updateSrc();
    };
    function updateSrc() {
      if (!pickedFile) { srcP.textContent = "先選擇要轉檔的檔案。"; return; }
      const mb = pickedFile.size / 1048576;
      srcP.textContent = "已選擇：" + pickedFile.name + "（" + mb.toFixed(1) + " MB）" + (mb > WARN_MB ? "。警告：超過 " + WARN_MB + " MB，記憶體可能不足，轉檔有失敗風險。" : "");
    }

    const loadCore = async () => {
      if (this.ffmpeg) return this.ffmpeg;
      log.textContent = "下載 FFmpeg.wasm 核心中（約 30 MB，只需一次）…";
      // FFmpeg 程式庫從本地 vendor 載入（同源 worker，相對匯入可解析）
      const { FFmpeg } = await import(new URL(VENDOR_FFMPEG, import.meta.url).href);
      const ffmpeg = new FFmpeg();
      ffmpeg.on("progress", ({ progress }) => {
        const p = Math.round(clamp01(progress) * 100);
        fill.style.width = p + "%";
        pct.textContent = p + "%";
      });
      await ffmpeg.load({
        coreURL: await toBlobURL(CORE_ESM, "text/javascript"),
        wasmURL: await toBlobURL(CORE_WASM, "application/wasm")
      });
      this.ffmpeg = ffmpeg;
      log.textContent = "核心就緒。";
      return ffmpeg;
    };
    const clamp01 = v => Math.min(1, Math.max(0, isFinite(v) ? v : 0));

    cancelBtn.onclick = () => {
      if (this.ffmpeg && this.running) {
        this.ffmpeg.terminate();
        this.ffmpeg = null;
        this.running = false;
        log.textContent = "已取消轉檔（核心已釋放，下次轉檔會重新下載）。";
        bar.style.display = "none";
      }
    };

    goBtn.onclick = async () => {
      if (this.running) { api.notify("已有轉檔進行中"); return; }
      if (!pickedFile) {
        const t = api.getCurrentTrack();
        api.notify("請先選擇檔案");
        return;
      }
      const fmt = FORMATS[fmtSel.value];
      const mb = pickedFile.size / 1048576;
      if (mb > WARN_MB && !confirm("檔案 " + mb.toFixed(0) + " MB 超過 " + WARN_MB + " MB 上限，行動裝置記憶體可能不足導致失敗，仍要繼續？")) return;
      this.running = true;
      bar.style.display = "block";
      fill.style.width = "0%"; pct.textContent = "0%";
      result.innerHTML = "";
      try {
        const ffmpeg = await loadCore();
        const inName = "in." + (pickedFile.name.split(".").pop() || "bin");
        const outName = pickedFile.name.replace(/\.[^.]+$/, "") + "." + fmt.ext;
        log.textContent = "寫入檔案並轉檔中…";
        await ffmpeg.writeFile(inName, new Uint8Array(await pickedFile.arrayBuffer()));
        const ret = await ffmpeg.exec(["-i", inName, ...fmt.args, outName]);
        if (ret !== 0) throw new Error("FFmpeg 結束碼 " + ret);
        const data = await ffmpeg.readFile(outName);
        const blob = new Blob([data.buffer], { type: "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        const row = document.createElement("div");
        row.className = "row";
        row.style.display = "flex";
        const dl = document.createElement("a");
        dl.href = url; dl.download = outName; dl.textContent = "下載 " + outName + "（" + (blob.size / 1048576).toFixed(1) + " MB）";
        dl.style.cssText = "flex:1;align-self:center;color:var(--accent);word-break:break-all";
        const add = document.createElement("button");
        add.textContent = "加入歌單"; add.style.minHeight = "40px";
        add.onclick = () => {
          const a = document.createElement("audio");
          a.src = url;
          window.XDLS_API.addCustomTrack({ name: outName, type: "audio", el: a, direct: false });
          api.notify("已加入歌單：" + outName);
        };
        row.append(dl, add);
        result.appendChild(row);
        log.textContent = "轉檔完成：" + outName;
        try { await ffmpeg.deleteFile(inName); await ffmpeg.deleteFile(outName); } catch (e) {}
      } catch (e) {
        log.textContent = "轉檔失敗：" + (e && e.message ? e.message : "未知錯誤") + "。若為記憶體不足，請改用較小檔案。";
        if (this.ffmpeg) { try { this.ffmpeg.terminate(); } catch (e2) {} this.ffmpeg = null; }
      } finally {
        this.running = false;
        bar.style.display = "none";
      }
    };

    this.panel = api.mountPanel(ui, {
      title: "FFmpeg 轉檔",
      onClose: () => this.destroy()
    });
  },
  async destroy() {
    if (this.ffmpeg) { try { this.ffmpeg.terminate(); } catch (e) {} this.ffmpeg = null; }
    if (this.panel) { this.panel.remove(); this.panel = null; }
  }
};
