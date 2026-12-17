/* Une visite par entrée dans une appli. Dons et ?nocount excluent ce navigateur. */
(function(){
  'use strict';
  try{
    var me = document.currentScript, tag = me && me.getAttribute('data-app'), app = tag === 'roamer' || tag === 'killmap' ? tag : 'traveler';   // killmap = Anoikis Kill Map (17/12/2026)
    if (window.top !== window || /^test\./.test(location.hostname)) return;
    var q = new URLSearchParams(location.search);
    if (q.has('nocount')) localStorage.setItem('at.nocount', '1');
    if (localStorage.getItem('at.nocount') === '1') return;
    var key = app === 'traveler' ? 'at.counted' : 'at.counted.' + app;
    var current = 'at.visit.app';
    function id(){
      return Array.from(crypto.getRandomValues(new Uint8Array(16)), function(n){ return n.toString(16).padStart(2, '0'); }).join('');
    }
    var page = id();
    var entry = null;
    window.atVisit = function(){
      try{
        if (entry && Date.now() - entry.at < 30 * 86400000 && localStorage.getItem('at.nocount') !== '1') return entry.value;
      }catch(e){}
    };
    function enter(restored){
      try{
        if (localStorage.getItem('at.nocount') === '1') return;
        var previous = sessionStorage.getItem(current);
        var lastPage = sessionStorage.getItem('at.visit.page');
        var nav = performance.getEntriesByType('navigation')[0];
        var internal = document.referrer && new URL(document.referrer).origin === location.origin;
        var back = restored || (nav && nav.type === 'back_forward');
        var reload = !restored && nav && nav.type === 'reload';
        var callback = q.has('state') && (q.has('code') || q.has('error'));
        var homecoming = back && (restored ? lastPage === page : sessionStorage.getItem('at.visit.url') === location.pathname);
        sessionStorage.setItem(current, app);
        sessionStorage.setItem('at.visit.page', page);
        sessionStorage.setItem('at.visit.url', location.pathname);
        entry = null;
        if (reload || callback || (previous === app && (back ? !homecoming : internal))){
          if (previous === app) entry = JSON.parse(sessionStorage.getItem('at.visit.entry') || 'null');
          else sessionStorage.removeItem('at.visit.entry');
          return;
        }
        var first = !localStorage.getItem(key);
        entry = { at:Date.now(), value:(first ? '1:' : '0:') + id() };
        sessionStorage.setItem('at.visit.entry', JSON.stringify(entry));
        var visit = entry.value;
        window.dispatchEvent(new Event('at-entry'));
        fetch('/site.json', { cache:'no-store' }).then(function(r){ return r.json(); }).then(function(cfg){
          if (localStorage.getItem('at.nocount') === '1' || !cfg || !cfg.live) return;
          var url = cfg.live.replace(/\/+$/, '') + '/visit', body = app + ':' + visit;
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
