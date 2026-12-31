/**
 * XDLS 外掛：LRC 歌詞顯示
 * 使用者自備 LRC 檔案（藍圖 §7 建議順序 3）。
 * 支援 [mm:ss.xx] 與 [mm:ss] 時間標籤、一行多個時間標籤、offset 標籤。
 * 點擊歌詞行可跳轉播放位置。
 */

function parseLrc(text) {
  const lines = [];
  let offsetMs = 0;
  const timeRe = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  for (const raw of String(text).split(/\r\n|\n|\r/)) {
    const offsetMatch = raw.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i);
    if (offsetMatch) { offsetMs = parseInt(offsetMatch[1], 10); continue; }
    const metaMatch = raw.match(/^\s*\[(ti|ar|al|by|re|ve):/i);
    if (metaMatch) continue;
    const stamps = [];
    let m;
    timeRe.lastIndex = 0;
    while ((m = timeRe.exec(raw)) !== null) {
      const min = parseInt(m[1], 10);
      const sec = parseFloat(m[2].replace(":", "."));
      stamps.push(min * 60 + sec);
    }
    if (!stamps.length) continue;
    const content = raw.replace(timeRe, "").trim();
    if (!content) continue;
    for (const t of stamps) lines.push({ time: Math.max(0, t - offsetMs / 1000), text: content });
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function baseName(name) {
  return String(name || "").replace(/\.[^.]+$/, "").trim().toLowerCase();
}

export default {
  id: "lyrics",
  name: "LRC 歌詞",
  version: "1.0.0",
  async init(api) {
    this.api = api;
    /** Map<基底檔名, 歌詞行陣列> */
    this.library = new Map();
    this.current = null;
    this.timer = null;
    this.unsub = null;

    const ui = document.createElement("div");
    ui.className = "stack";
    ui.innerHTML = `
      <div class="row" style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" class="lrc-file" style="min-height:44px">載入 LRC 檔案</button>
        <button type="button" class="lrc-paste" style="min-height:44px">貼上 LRC 文字</button>
        <button type="button" class="lrc-clear" style="min-height:44px">清除目前歌詞</button>
      </div>
      <p class="lrc-status" style="margin:0;color:var(--muted);font-size:13px">載入 .lrc 檔案後，播放同名歌曲時自動配對顯示。</p>
      <div class="lyrics-box"></div>
    `;
    const fileBtn = ui.querySelector(".lrc-file");
    const pasteBtn = ui.querySelector(".lrc-paste");
    const clearBtn = ui.querySelector(".lrc-clear");
    const status = ui.querySelector(".lrc-status");
    const box = ui.querySelector(".lyrics-box");
    box.id = "lyricsBox";

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".lrc,text/plain";
    fileInput.multiple = true;
    fileInput.hidden = true;
    ui.appendChild(fileInput);

    fileBtn.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      for (const f of fileInput.files) {
        try {
          const text = await f.text();
          this.addLrc(f.name, text);
        } catch (e) { api.notify("讀取 " + f.name + " 失敗"); }
      }
      fileInput.value = "";
      this.applyToCurrent();
    };

    pasteBtn.onclick = () => {
      const existing = this.library.get(baseName(api.getCurrentTrack()?.name)) ? "" : (api.getCurrentTrack()?.name || "") + "\n";
      const text = prompt("貼上 LRC 歌詞文字（第一行可輸入歌名，之後為歌詞）：", existing);
      if (!text) return;
      const firstLineEnd = text.indexOf("\n");
      const first = (firstLineEnd === -1 ? text : text.slice(0, firstLineEnd)).trim();
      const body = firstLineEnd === -1 ? "" : text.slice(firstLineEnd + 1);
      const name = /\[/.test(first) ? (api.getCurrentTrack()?.name || "貼上的歌詞") : first;
      this.addLrc(name, /\[/.test(first) ? text : body);
      this.applyToCurrent();
    };

    clearBtn.onclick = () => { this.current = null; box.innerHTML = ""; status.textContent = "已清除目前歌詞顯示。"; };

    this.box = box;
    this.status = status;

    this.panel = api.mountPanel(ui, {
      title: "LRC 歌詞",
      onClose: () => this.destroy()
    });

    this.unsub = api.onTrackChange(track => this.applyToTrack(track));
    this.timer = setInterval(() => this.tick(), 300);
    this.applyToCurrent();
  },
  addLrc(fileName, text) {
    const lines = parseLrc(text);
    if (!lines.length) { this.api.notify("沒有解析到時間標籤，請確認是 LRC 格式"); return; }
    const key = baseName(fileName);
    this.library.set(key, lines);
    this.api.notify("已載入歌詞：" + fileName + "（" + lines.length + " 行）");
  },
  applyToTrack(track) {
    if (!this.box) return;
    this.current = null;
    this.box.innerHTML = "";
    if (!track) return;
    const lines = this.library.get(baseName(track.name));
    if (!lines) {
      this.status.textContent = "找不到「" + baseName(track.name) + "」的歌詞，請載入對應 LRC 檔。";
      return;
    }
    this.current = { lines, lastIdx: -1 };
    this.status.textContent = "顯示中：" + track.name + "（" + lines.length + " 行）";
    lines.forEach((line, i) => {
      const p = document.createElement("p");
      p.textContent = line.text;
      p.onclick = () => this.api.seek(Math.max(0, line.time - 0.2));
      this.box.appendChild(p);
    });
  },
  applyToCurrent() {
    this.applyToTrack(this.api.getCurrentTrack());
  },
  tick() {
    if (!this.current || !this.box) return;
    const t = this.api.getTime();
    const { lines, lastIdx } = this.current;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) { if (lines[i].time <= t + 0.05) idx = i; else break; }
    if (idx === lastIdx) return;
    this.current.lastIdx = idx;
    const ps = this.box.children;
    for (let i = 0; i < ps.length; i++) ps[i].classList.toggle("now", i === idx);
    if (idx >= 0 && ps[idx]) ps[idx].scrollIntoView({ block: "nearest", behavior: "smooth" });
  },
  async destroy() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.unsub) { try { this.unsub(); } catch (e) {} this.unsub = null; }
    if (this.panel) { this.panel.remove(); this.panel = null; }
    this.box = null;
  }
};
