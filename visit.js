/* Une visite par entrée dans une appli. Dons et ?nocount excluent ce navigateur. */
(function(){
  'use strict';
  try{
    var me = document.currentScript, app = me && me.getAttribute('data-app') === 'roamer' ? 'roamer' : 'traveler';
    if (window.top !== window || /^test\./.test(location.hostname)) return;
    var q = new URLSearchParams(location.search);
    if (q.has('nocount')) localStorage.setItem('at.nocount', '1');
    if (localStorage.getItem('at.nocount') === '1') return;
    var key = app === 'roamer' ? 'at.counted.roamer' : 'at.counted';
    var current = 'at.visit.app';
    function enter(restored){
      try{
        if (localStorage.getItem('at.nocount') === '1') return;
        var previous = sessionStorage.getItem(current);
        sessionStorage.setItem(current, app);
        var nav = performance.getEntriesByType('navigation')[0];
        var internal = document.referrer && new URL(document.referrer).origin === location.origin;
        if (previous === app && (restored || internal || (nav && nav.type !== 'navigate'))) return;
        var first = !localStorage.getItem(key);
        fetch('/site.json', { cache:'no-store' }).then(function(r){ return r.json(); }).then(function(cfg){
          if (localStorage.getItem('at.nocount') === '1' || !cfg || !cfg.live) return;
          var url = cfg.live.replace(/\/+$/, '') + '/visit', body = app + ':' + (first ? '1' : '0');
          var sent = navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type:'text/plain' }));
          if (!sent) fetch(url, { method:'POST', body:body, headers:{ 'Content-Type':'text/plain' }, keepalive:true, mode:'cors' }).catch(function(){});
          localStorage.setItem(key, new Date().toISOString().slice(0, 10));
        }).catch(function(){});
      }catch(e){}
    }
    enter(false);
    window.addEventListener('pageshow', function(e){ if (e.persisted) enter(true); });
  }catch(e){}
})();
