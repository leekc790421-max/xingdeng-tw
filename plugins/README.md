# XDLS 星鼎音樂播放器：外掛系統

外掛是 ES Module，預設不載入；使用者在外掛頁點「啟用」或貼上網址後才動態 `import()`。
只應載入可信任來源：外掛程式會在頁面內以完整權限執行。

## 外掛介面

```js
export default {
  id: "example-plugin",
  name: "範例行外掛",
  version: "1.0.0",
  async init(api) {
    // 註冊事件、建立面板
  },
  async destroy() {
    // 面板收起時釋放資源
  }
};
```

## 主程式提供的外掛 API（`window.XDLS_API`）

藍圖 §7 指定的 API：

| 方法 | 說明 |
|---|---|
| `addUrl(url, name)` | 把可直通播放的網址加入歌單 |
| `play()` / `pause()` | 播放 / 暫停 |
| `next()` / `prev()` | 下一首 / 上一首 |
| `getPlaylist()` | 回傳 `[{name, type, direct}]` |
| `getCurrentTrack()` | 回傳目前曲目（含 index），無則 null |
| `onTrackChange(handler)` | 換歌時回呼，回傳取消函式 |
| `setPreset(name)` | 套用預設（flat/spatial/vocal/bass/theater/night） |
| `setEq(values)` | 設定 10 段 EQ（dB 陣列） |
| `setTheme(name)` | 切換主題 |
| `notify(message)` | 在播放器狀態列顯示訊息 |

為了 HLS、歌詞等功能額外擴充的 API：

| 方法 | 說明 |
|---|---|
| `addCustomTrack({name, type, el, direct})` | 加入自帶媒體元素的曲目；`direct:false` 時元素會被接入 DSP 鏈（元素需 CORS 乾淨） |
| `removeTracksByEl(el)` | 移除指定媒體元素的所有曲目 |
| `seek(seconds)` | 跳轉播放位置 |
| `getTime()` / `getDuration()` | 目前播放位置 / 長度 |
| `mountPanel(element, {title, onClose})` | 把面板掛到外掛頁，標題列附帶「收起面板」按鈕 |

## 內建外掛

| 檔案 | 功能 | 依賴 |
|---|---|---|
| `hls-player.js` | m3u8 串流播放（MSE，可套 DSP） | hls.js 1.5.20（jsDelivr） |
| `lyrics.js` | LRC 歌詞同步顯示與點擊跳轉 | 無 |
| `ffmpeg-transcoder.js` | 轉 WAV / FLAC / MP3 / Opus / M4A | @ffmpeg/ffmpeg 0.12.10 單執行緒核心（jsDelivr，約 30 MB，啟用時才下載） |
| `youtube-embed.js` | 官方 IFrame 播放器嵌入 | YouTube IFrame API |

## 安全邊界

- 外掛不得上傳使用者檔案；轉檔與量測都在本機完成。
- 檔案處理類外掛必須顯示正在讀取的檔名。
- 不繞過 DRM、不抓取串流平台受保護音檔。
