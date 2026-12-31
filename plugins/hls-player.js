/**
 * XDLS 外掛：HLS 串流播放
 * 藍圖 §7：外掛為 ES Module，懶載入，不進主程式初始包。
 * 來源需允許 CORS，串流經 MSE 餵入 media element，可套用主程式 DSP 鏈。
 */
const HLS_CDN = "https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.mjs";

export default {
  id: "hls-player",
  name: "HLS 串流播放",
  version: "1.0.0",
  async init(api) {
    const { Hls } = await import(HLS_CDN);
    this.api = api;
    this.hls = null;
    this.el = null;

    const ui = document.createElement("div");
    ui.className = "stack";
    ui.innerHTML = `
      <input type="url" placeholder="貼上 m3u8 串流網址（來源需允許 CORS）" style="min-height:44px">
      <div class="row" style="display:flex;gap:10px">
        <input type="text" placeholder="顯示名稱（可留空）" style="min-height:44px">
        <button type="button" style="min-height:44px">加入串流</button>
      </div>
      <p class="muted" style="margin:0;color:var(--muted);font-size:13px"></p>
    `;
    const [urlIn, nameRow, status] = [ui.querySelector("input[type=url]"), ui.querySelector(".row"), ui.querySelector("p")];
    const nameIn = nameRow.querySelector("input");
    const addBtn = nameRow.querySelector("button");

    const supported = Hls.isSupported();
    const nativeHls = document.createElement("video").canPlayType("application/vnd.apple.mpegurl") !== "";
    status.textContent = supported
      ? "hls.js 已載入。串流加入歌單後可套用 EQ 等音效。"
      : nativeHls
        ? "此瀏覽器不支援 MSE，將以原生 HLS 直通播放（不套用音效）。"
        : "此瀏覽器不支援 HLS 播放。";

    addBtn.onclick = () => {
      const url = urlIn.value.trim();
      if (!/^https?:\/\//i.test(url)) { api.notify("請輸入 http(s) 開頭的 m3u8 網址"); return; }
      const name = nameIn.value.trim() || (() => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop() || "HLS 串流"); } catch (e) { return "HLS 串流"; } })();

      const video = document.createElement("video");
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.crossOrigin = "anonymous";

      if (supported) {
        const hls = new Hls({ enableWorker: true });
        this.hls = hls;
        this.el = video; /* 停用外掛時據此移除所屬軌道 */
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            status.textContent = "串流錯誤：" + (data.details || data.type);
            hls.destroy();
          }
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          api.notify("HLS 串流已加入歌單");
        });
        api.addCustomTrack({ name, type: "video", el: video, direct: false, url });
      } else if (nativeHls) {
        video.src = url;
        api.addCustomTrack({ name, type: "video", el: video, direct: true });
        api.notify("已用原生 HLS 加入歌單（直通播放）");
      } else {
        api.notify("此瀏覽器無法播放 HLS");
        return;
      }
      urlIn.value = ""; nameIn.value = "";
      status.textContent = "已加入：" + name;
    };

    this.panel = api.mountPanel(ui, {
      title: "HLS 串流播放",
      onClose: () => this.destroy()
    });
  },
  async destroy() {
    try {
      if (this.hls) { this.hls.destroy(); this.hls = null; }
      if (this.api && this.el) this.api.removeTracksByEl(this.el);
    } catch (e) { /* 忽略重複銷毀 */ }
    if (this.panel) { this.panel.remove(); this.panel = null; }
  }
};
