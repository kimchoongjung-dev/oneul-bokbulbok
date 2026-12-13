/* GitHub Pages 전용 부트스트랩 — 미니앱·로컬에서는 아무 것도 하지 않는다.
   1) GA4 이벤트(game_play / game_rating) 전송  2) PWA 서비스워커 등록 */
(function () {
  'use strict';
  var host = location.hostname || '';
  var isWeb = /\.github\.io$/i.test(host);
  if (!isWeb) return;            /* 미니앱: 외부 스크립트 로드 없음 */

  /* --- GA4 : 측정 ID를 넣으면 바로 집계 시작 --- */
  var GA_ID = 'G-GHH2JBQN6Z';      /* GA4 측정 ID (속성: 오늘 밤 복불복) */
  if (GA_ID) {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, { anonymize_ip: true });
  } else {
    /* ID가 없어도 이벤트는 dataLayer에 쌓아 둔다(추후 연결 시 그대로 사용) */
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
  }

  /* --- PWA --- */
  var link = document.createElement('link');
  link.rel = 'manifest';
  link.href = './manifest.json';
  document.head.appendChild(link);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { });
    });
  }
})();
