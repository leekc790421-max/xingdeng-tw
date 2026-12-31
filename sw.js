/* XDLS 星鼎音樂播放器 Service Worker v3
 * P0-01 規格：
 * - 版本化快取（XDLS 專屬名稱），activate 清理舊版
 * - index.html / manifest 採 network-first：上線時能取得新版本，離線退回快取
 * - 圖示與字體 cache-first：不可變資產
 * - Range 請求與音訊/視訊/串流副檔名一律直通，不攔截、不快取
 * - 不快取使用者音樂、外部串流、轉檔核心（跨站一律不處理）
 * - 更新採使用者可控：收到 SKIP_WAITING 才接管，頁面收到 controllerchange 顯示更新通知
 */
const CACHE_NAME = "xdls-music-v3b";
const FONT_CACHE = "xdls-fonts-v3b";
const ASSET_CACHE = "xdls-assets-v3b";
const VERSION = "v3b";

/* App 本體（network-first，確保更新可達） */
const NAV_FILES = ["./", "./index.html", "./manifest.json"];
/* 不可變靜態資產（cache-first） */
const STATIC_FILES = [
  "./icon-64.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-192.png",
  "./icon-maskable-512.png"
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
/* 媒體與串流副檔名：一律直通網路，不做任何快取 */
const MEDIA_RE = /\.(mp3|m4a|aac|ogg|opus|wav|flac|mp4|webm|mov|m3u8|ts|m3u|mpd|dash|xml|lrc)(\?|#|$)/i;

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(ASSET_CACHE)
      .then(cache => cache.addAll(STATIC_FILES))
      .then(() => self.skipWaiting()) // 等待頁面確認後由 SKIP_WAITING 訊息接管；skipWaiting 僅登記候補
      .catch(() => {})
  );
});

self.addEventListener("message", event => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => ![CACHE_NAME, FONT_CACHE, ASSET_CACHE].includes(k)).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const req = event.request;
  const url = new URL(req.url);

  /* Range 請求（音訊/視訊跳轉與串流分塊）：必須直通，快取層不支援 206 */
  if (req.headers.has("range")) return;

  /* 媒體檔與播放清單：直通，不攔截、不快取 */
  if (MEDIA_RE.test(url.pathname)) return;

  /* 品牌字體（Google Fonts）：cache-first */
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(FONT_CACHE).then(cache =>
        cache.match(req).then(cached =>
          cached || fetch(req).then(resp => {
            if (resp && (resp.ok || resp.type === "opaque")) {
              cache.put(req, resp.clone());
            }
            return resp;
          }).catch(() => cached)
        )
      )
    );
    return;
  }

  /* 非同源（外掛 CDN、串流來源、轉檔核心等）：一律不處理 */
  if (url.origin !== self.location.origin) return;

  /* App 本體與 manifest：network-first，離線退回快取 */
  if (NAV_FILES.some(f => url.pathname === new URL(f, self.location.href).pathname || url.pathname.endsWith(f.replace("./", "/")))) {
    event.respondWith(
      fetch(req).then(resp => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return resp;
      }).catch(() =>
        caches.match(req).then(cached => cached || caches.match("./index.html"))
      )
    );
    return;
  }

  /* 其他同源 GET（外掛模組等小檔）：stale-while-revalidate */
  event.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req).then(resp => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return resp;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
