/* XD GA4 對位 — 本站載入自己的 GA4 串流（僅流量分析）
 * 來源：業主提供之 GA4 串流截圖（2026-12-09）。不新增任何廣告像素。 */
(function () {
  'use strict';
  if (window.__XD_GA4__) return;
  window.__XD_GA4__ = true;
  var GA4_ID = 'G-KZPLTDRKGM';
  if (!GA4_ID || /^G-0+$/.test(GA4_ID) || window.gtag) return; /* 已有 gtag 就不重複載入 */
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4_ID;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', GA4_ID, { anonymize_ip: true, send_page_view: true });
})();
