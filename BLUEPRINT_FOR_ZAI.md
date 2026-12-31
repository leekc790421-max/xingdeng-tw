# XDLS 星鼎音樂播放器：Z.AI 執行藍圖

## 0. 給 Z.AI 的總指令

以本包 `index.html` 為可執行原型，升級成可部署的 PWA。先在工作區或沙箱完成與驗證，不要直接在部署區施工。不要覆蓋 xdls.xingdeng.tw 根目錄，建議部署在 `/music/` 子路徑，部署前先盤點現站路由。

最高原則：不假標規格。模擬效果就寫模擬，硬體或授權技術不能用前端程式碼冒充。

## 1. 目標裝置

| 裝置 | 環境 | 必須驗證 |
|---|---|---|
| Pixel 7 | Android Chrome，約 412 x 915 CSS px，觸控，直式為主 | 安裝 PWA、背景播放、MediaSession、檔案選取、藍牙耳機、省電模式 |
| Surface Pro 5 | Windows Edge，2736 x 1824，常見 150% 到 200% 縮放，鍵盤、觸控、筆 | 雙欄版面、拖放檔案、鍵盤快捷鍵、視窗縮放、檔案總管開啟方式 |

共用方案定案：PWA 單一程式碼庫。不要同時維護 Android 原生版與 Windows 原生版。第二階段若要 bit-perfect 輸出，再評估 Capacitor 加 Android AAudio，或 Tauri 加 Windows WASAPI。

## 2. 功能可行性分級

### A. App 可直接做到

- 本機 MP3、M4A、AAC、OGG、Opus、WAV、FLAC 播放，實際支援以 Chrome 與 Edge 解碼器為準
- MP4、WebM 影音播放，H.264 與 AAC 相容性最高
- 直接媒體網址播放，來源必須允許跨站播放；要套 DSP，來源還必須提供 CORS
- 歌單、拖放、搜尋本機歌單、隨機、循環、倍速、鍵盤控制
- 10 段 EQ、低頻增益、動態壓縮、殘響、HRTF 聲源位置、聲源環繞移動
- 麥克風量測後計算近似 EQ 補償
- 多主題、多版面、字體大小、設定保存
- MediaSession 播放控制與封面
- 瀏覽器可解碼格式轉出 WAV
- 外掛 API、外掛懶載入

### B. 只能模擬，介面必須明寫模擬

- 空間音訊：用 PannerNode HRTF、殘響與 EQ 模擬包圍感，不是 Dolby Atmos 物件解碼
- 劇院模式：EQ、壓縮、殘響與聲源移動組合，不是實體天空聲道
- 房間校正：麥克風加粉紅噪音量測後做 EQ 補償，不是 Dirac Live，也不是 Audyssey
- AI 細節還原：只能做激勵器式高頻補償或動態 EQ，不能把遺失的母帶細節真的找回來
- 人聲清晰：中頻 EQ 與壓縮，不能保證分離人聲

### C. App 程式碼做不到，禁止假標

- Dolby Atmos FlexConnect 喇叭自動定位：由喇叭系統與授權韌體處理，App 只能把音訊送過去
- Dolby Atmos、DTS:X、360 Reality Audio、THX Spatial Audio 正式解碼與認證
- Dirac Live、Audyssey 授權演算法
- aptX Lossless、LE Audio、Auracast 編碼切換：由手機、電腦、藍牙晶片與作業系統決定
- Wi-Fi 6E、Wi-Fi 7 無損串流能力：由網路與接收喇叭決定
- 單體材料、主動分音、DAC、擴大機等硬體規格
- 瀏覽器 bit-perfect 輸出：Web Audio 通常經系統混音與取樣率轉換，Pixel 與 Surface 常見輸出為 48 kHz

介面可顯示目前輸出裝置與系統取樣率，但不可宣稱 App 已啟用上述授權技術。

## 3. 格式與來源策略

| 類型 | 第一階段 | 外掛階段 |
|---|---|---|
| MP3、AAC、OGG、Opus、WAV、FLAC | 瀏覽器原生播放 | FFmpeg.wasm 轉檔 |
| MP4、WebM | 原生播放，抽音軌轉 WAV | FFmpeg.wasm 抽音軌與轉檔 |
| HLS m3u8 | 不保證原生 | hls.js 外掛，來源需 CORS |
| DASH mpd | 不保證原生 | dash.js 外掛，來源需 CORS |
| ALAC、APE、WMA、DSD、DSF、DFF | 不保證播放 | FFmpeg.wasm 轉 PCM、FLAC 或 WAV |
| YouTube | 開啟搜尋或 IFrame 嵌入播放 | 使用官方 IFrame API，不抓音檔 |
| Spotify | 開啟原平台 | Web Playback SDK 需 OAuth 與 Premium，不繞過 DRM |

禁止加入繞過 DRM、抓取串流平台受保護音檔、破解付費牆的功能。轉檔只處理使用者自有或已授權檔案。

## 4. DSP 音訊鏈

```text
本機檔案或 CORS 網址
  -> MediaElementSource
  -> 低頻 Shelf
  -> 10 段 Peaking EQ
  -> Dry 路徑
  -> Convolver 殘響 Wet 路徑
  -> DynamicsCompressor
  -> PannerNode HRTF
  -> Master Gain
  -> Analyser 視覺化
  -> 系統輸出
```

無 CORS 的網址走直通播放，不進 DSP 鏈。原因很直接：硬進 Web Audio 會被瀏覽器靜音。原型已做自動退回直通，Z.AI 保留此邏輯。

第二階段可加：

- Crossfeed 耳機模式：左右聲道低通後少量交叉混合
- Loudness Normalization：以 Analyser 與慢速增益調整近似，不宣稱精準 LUFS
- 激勵器：高頻諧波補償，預設關閉，避免刺耳
- 左右平衡、單聲道模式、相位反轉測試
- 輸出裝置選擇：`navigator.mediaDevices.enumerateDevices` 加 `HTMLMediaElement.setSinkId`，只在瀏覽器支援時顯示

## 5. 房間量測規格

1. 使用者按下量測，先警告調低音量、不要戴耳機、保持安靜。
2. 播放 3 秒低音量粉紅噪音。
3. 麥克風關閉 echoCancellation、noiseSuppression、autoGainControl。
4. 以 FFT 量測 31 Hz 到 16 kHz 十個頻段平均能量。
5. 以平均值為目標，補償量限制在正負 6 dB，避免把喇叭推爆。
6. 顯示量測前後 EQ 數值，允許一鍵還原。
7. 手機麥克風與 Surface 麥克風頻響不校準，結果只作近似，介面明寫。

禁止在未警告時自動播放測試噪音。禁止把麥克風音訊上傳，量測只在本機處理。

## 6. 面板與視覺

附件圖是視覺母版：深海軍藍底、黑金藍流體、金色鏈環、木火水土四象。

面板外側品牌字：頁首外框、控制面板之外，標明 `SNT Power Music`，使用草寫體。字體順序為 Great Vibes、Segoe Script、Brush Script MT、cursive。草寫體只用於品牌字，不用於按鈕、歌名與內文，避免 Pixel 7 小螢幕難讀。離線或字體載入失敗時，自動退回系統草寫字體。

主題至少四款：

- 星鼎黑金：預設，深底金字
- 水波藍金：深藍底，藍金對比
- 木火水土：深綠底，火色點綴
- 清亮面板：淺底，深字，適合白天與 Surface 辦公環境

版面至少三款：

- 標準：Surface 橫式雙欄，Pixel 直式單欄
- 專注播放：隱藏側欄，只留封面、進度、控制
- 大字：字體放大，觸控目標至少 48 px

App 圖示使用附件中央鏈環裁切，不使用整張海報。文字在小圖示尺寸不可讀，必須裁掉上方網址文字。輸出 192 x 192、512 x 512，另做 maskable 版本，四周保留安全邊距。

## 7. 外掛系統

外掛是 ES Module，懶載入，不進主程式初始包。載入前必須讓使用者確認來源。

```js
export default {
  id: "example-plugin",
  name: "範例外掛",
  version: "1.0.0",
  async init(api) {
    api.onTrackChange(track => {
      console.log(track.name);
    });
  },
  async destroy() {}
};
```

Z.AI 需補齊 API：

```js
api.addUrl(url, name)
api.play()
api.pause()
api.next()
api.prev()
api.getPlaylist()
api.getCurrentTrack()
api.onTrackChange(handler)
api.setPreset(name)
api.setEq(values)
api.setTheme(name)
api.notify(message)
```

外掛權限分級：播放控制、歌單讀取、音效控制、檔案處理。檔案處理外掛必須顯示正在讀取哪個檔案。外掛不可默默上傳檔案。

建議外掛順序：

1. FFmpeg.wasm 轉檔
2. hls.js 串流
3. 歌詞顯示，使用者自備 LRC 檔案優先
4. YouTube IFrame 嵌入
5. 音訊分析：波形、頻譜、響度估計

## 8. FFmpeg.wasm 轉檔外掛規格

- 使用單執行緒核心優先，避免 SharedArrayBuffer 與 COOP、COEP 部署限制。
- 若要用多執行緒核心，伺服器必須設定 Cross-Origin-Opener-Policy 與 Cross-Origin-Embedder-Policy，並完整回歸測試現站其他功能。
- 懶載入，使用者按轉檔才下載核心。
- 顯示載入進度、轉檔進度、取消按鈕。
- 輸出格式：WAV、FLAC、MP3、OGG Opus、M4A AAC。
- 輸入格式：瀏覽器不支援的 ALAC、APE、WMA、DSD 等，先轉 PCM 再輸出。
- Pixel 7 大檔案限制：單檔超過 200 MB 先警告記憶體風險；Surface Pro 5 超過 500 MB 警告。
- 轉檔在 Web Worker 執行，不可卡住播放介面。
- 檔名保留原名，只換副檔名。
- 失敗時顯示原因，不可假裝成功。

## 9. 資料保存

- 設定：localStorage 保存主題、EQ、預設、字體。
- 歌單中繼資料：IndexedDB 保存歌名、來源類型、加入時間。
- 本機檔案本體：瀏覽器安全限制下不可任意保存路徑。Surface Edge 可評估 File System Access API 保存檔案 handle；Pixel Chrome 以重新選檔為準。
- 不上傳使用者音樂，不做雲端同步，除非使用者另外明確要求。

## 10. 部署檔案

```text
music/
  index.html
  manifest.json
  sw.js
  icon-192.png
  icon-512.png
  plugins/
    ffmpeg-transcoder.js
    hls-player.js
    lyrics.js
```

必須 HTTPS 才能安裝 PWA 與使用麥克風。Service Worker 只快取 App 本體與圖示，不快取使用者音樂與外掛大型核心，除非使用者同意。

## 11. Z.AI 執行順序

### 第一階段：可安裝 MVP

1. 盤點現站路由，確認 `/music/` 不衝突。
2. 部署原型到測試路徑。
3. Pixel 7 與 Surface Pro 5 實機或等效尺寸驗證。
4. 修播放、歌單、主題、EQ、MP4、網址直通。
5. 驗證 PWA 安裝與離線開啟。

### 第二階段：外掛

1. FFmpeg.wasm 轉檔。
2. hls.js。
3. LRC 歌詞。
4. YouTube IFrame 嵌入。

### 第三階段：進階音訊

1. Crossfeed。
2. 輸出裝置選擇。
3. 響度估計與自動增益。
4. 評估原生封裝與 bit-perfect 需求，不要先做。

## 12. 驗收清單

- Pixel 7 直式不橫向捲動，控制按鈕可單手點按
- Surface Pro 5 橫式雙欄，視窗縮到一半寬仍可操作
- MP3、FLAC、WAV、M4A、OGG 各一首可播
- MP4 可播，畫面與聲音同步，切歌後舊影片停止
- 無 CORS 網址可直通播放，不會無聲
- CORS 網址可套 EQ 與殘響
- EQ 十段都有可聽變化，歸零後回到原音
- 空間模擬、劇院、人聲、低音、夜間預設可切換
- 房間量測有警告、有取消或失敗訊息、不上傳錄音
- WAV 轉出檔案可下載且可播放
- 四種主題可切換，重新整理後保留
- PWA 可安裝，離線可開啟介面
- 鍵盤空白鍵與左右方向鍵可用
- 介面沒有把模擬效果標成 Dolby Atmos、Dirac、aptX Lossless 等正式規格

## 13. 回報格式

Z.AI 完成每個大項目後一次回報，不要每改一小步就回報。回報只給：

1. 完成項目
2. 測試裝置與結果
3. 已知限制
4. 預覽網址
5. 變更檔案清單
