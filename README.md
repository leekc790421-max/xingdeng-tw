# XDLS 星鼎音樂播放器（music.xingdeng.tw）

Pixel 7 與 Surface Pro 5 共用的本機音樂 PWA。純靜態前端，無後端、不收集資料。

- 播放：MP3 / M4A / AAC / OGG / Opus / WAV / FLAC / MP4 / WebM、直接媒體網址
- 音效：10 段 EQ、低頻增益、殘響、動態壓縮、HRTF 空間模擬（Web Audio，非 Dolby Atmos）
- 量測：麥克風近似 EQ 補償（非 Dirac / Audyssey），錄音僅在本機處理
- 外掛：HLS 串流、LRC 歌詞、FFmpeg.wasm 轉檔、YouTube 官方 IFrame（皆為同源內建、點選才載入）
- 離線：Service Worker 快取 App 本體；不快取使用者音樂與外部串流

部署：任何靜態主機（Vercel / GitHub Pages / Nginx）直接上架本目錄即可，需 HTTPS。

規格文件見 `BLUEPRINT_FOR_ZAI.md` 與 `plugins/README.md`。
