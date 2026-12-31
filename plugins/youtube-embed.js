/**
 * XDLS 外掛：YouTube IFrame 嵌入（藍圖 §3：使用官方 IFrame API，不抓音檔、不繞過 DRM）
 * 以官方 IFrame Player 內嵌播放，需要網路連線到 youtube.com。
 */
export default {
  id: "youtube-embed",
  name: "YouTube 嵌入",
  version: "1.0.0",
  async init(api) {
    this.api = api;
    this.player = null;

    const ui = document.createElement("div");
    ui.className = "stack";
    ui.innerHTML = `
      <div class="row" style="display:flex;gap:10px">
        <input type="text" placeholder="輸入關鍵字或影片代碼（如 dQw4w9WgXcQ）" style="min-height:44px">
        <button type="button" class="embed" style="min-height:44px">嵌入播放</button>
        <button type="button" class="open" style="min-height:44px">在 YouTube 開啟</button>
      </div>
      <div class="host" style="display:none;position:relative;padding-top:56.25%;border-radius:12px;overflow:hidden;border:1px solid var(--line)"></div>
      <p class="st" style="margin:0;color:var(--muted);font-size:13px">使用官方 IFrame 播放器，需連線到 youtube.com。本 App 不下載、不解碼 YouTube 音檔。</p>
    `;
    const input = ui.querySelector("input");
    const embedBtn = ui.querySelector(".embed");
    const openBtn = ui.querySelector(".open");
    const host = ui.querySelector(".host");
    const st = ui.querySelector(".st");

    const loadYT = () => new Promise((res, rej) => {
      if (window.YT && window.YT.Player) return res(window.YT);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(window.YT); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => rej(new Error("無法連線到 YouTube"));
      document.head.appendChild(s);
      setTimeout(() => { if (!(window.YT && window.YT.Player)) rej(new Error("YouTube API 載入逾時")); }, 12000);
    });

    const isVideoId = v => /^[\w-]{11}$/.test(v);

    embedBtn.onclick = async () => {
      const q = input.value.trim();
      if (!q) { api.notify("請輸入關鍵字或影片代碼"); return; }
      try {
        st.textContent = "載入 YouTube 播放器…";
        const YT = await loadYT();
        host.style.display = "block";
        if (this.player) { try { this.player.destroy(); } catch (e) {} this.player = null; }
        const mount = document.createElement("div");
        host.innerHTML = ""; host.appendChild(mount);
        const opts = isVideoId(q)
          ? { videoId: q }
          : { listType: "search", list: q };
        this.player = new YT.Player(mount, {
          width: "100%", height: "100%",
          playerVars: { playsinline: 1, rel: 0 },
          events: {
            onReady: () => { st.textContent = "播放中：" + q; },
            onError: e => { st.textContent = "YouTube 播放器錯誤（代碼 " + e.data + "），部分影片不允許嵌入。可改用下方「在 YouTube 開啟」按鈕。"; }
          },
          ...opts
        });
        host.style.position = "relative";
        const iframe = host.querySelector("iframe");
        if (iframe) iframe.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0";
      } catch (e) {
        st.textContent = e.message + "。也可以改用「在 YouTube 開啟」。";
      }
    };

    openBtn.onclick = () => {
      const q = input.value.trim();
      if (!q) { api.notify("請輸入關鍵字"); return; }
      const url = isVideoId(q) ? "https://www.youtube.com/watch?v=" + q : "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
      window.open(url, "_blank");
    };

    this.panel = api.mountPanel(ui, {
      title: "YouTube 嵌入",
      onClose: () => this.destroy()
    });
  },
  async destroy() {
    if (this.player) { try { this.player.destroy(); } catch (e) {} this.player = null; }
    if (this.panel) { this.panel.remove(); this.panel = null; }
  }
};
