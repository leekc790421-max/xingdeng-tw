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

  /* XD CTA 追蹤 v1.1（業主指令 2026-12-31：確認 CTA 點擊數據；無數據就建立必要追蹤）
   * 僅寫入本站既有 GA4 串流（dataLayer），不加廣告像素、不送個人資料。
   * 事件：cta_click（連結／按鈕）、line_click（LINE 入口）、lead_form_submit（詢價表單送出）。 */
  function send(ev, p) {
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: ev }, p));
    } catch (e) { /* 載入失敗不影響頁面 */ }
  }
  function label(el) {
    var t = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
    return (t.slice(0, 40) || el.getAttribute('title') || '').slice(0, 40);
  }
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a,button') : null;
    if (!el) return;
    var href = el.getAttribute('href') || '';
    var p = { cta_text: label(el), cta_href: href.slice(0, 100), page_path: location.pathname };
    if (/line\.me|lin\.ee/i.test(href)) {
      send('line_click', p); /* LINE 詢價入口點擊 */
    } else {
      send('cta_click', p);  /* 一般 CTA（含錨點與按鈕） */
    }
  }, true);
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.tagName !== 'FORM') return;
    if (!f.querySelector('input[name="name"],input[name="email"],input[name="phone"]')) return;
    send('lead_form_submit', { form_id: (f.id || '').slice(0, 40), page_path: location.pathname });
  }, true);
})();
