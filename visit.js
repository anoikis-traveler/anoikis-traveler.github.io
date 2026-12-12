/* Compteur de visites privé : une visite par navigateur, par jour et par appli, envoyée au serveur de la carte (anoikis-live, /visit).
   Appli : data-app="roamer" sur la balise (page Anoikis Roamer), sinon « traveler » (accueil, guide, carte v3 et ses outils).
   « Déjà venu » = ce navigateur a déjà été compté pour cette appli un autre jour. Rien n'est affiché.
   Le téléphone du propriétaire a 'at.nocount' = 1 et n'est pas compté ; la version de test (test.*) non plus. */
(function(){
  'use strict';
  try{
    var me = document.currentScript, app = me && me.getAttribute('data-app') === 'roamer' ? 'roamer' : 'traveler';
    if (/^test\./.test(location.hostname)) return;
    var q = new URLSearchParams(location.search);
    if (q.has('nocount')) localStorage.setItem('at.nocount', '1');
    if (localStorage.getItem('at.nocount') === '1') return;
    var key = app === 'roamer' ? 'at.counted.roamer' : 'at.counted';
    var today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(key) === today) return;
    var first = !localStorage.getItem(key);
    fetch('/site.json', { cache:'no-store' }).then(function(r){ return r.json(); }).then(function(cfg){
      if (!cfg || !cfg.live) return;
      var url = cfg.live.replace(/\/+$/, '') + '/visit', body = app + ':' + (first ? '1' : '0');
      var sent = navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type:'text/plain' }));
      if (!sent) fetch(url, { method:'POST', body:body, headers:{ 'Content-Type':'text/plain' }, keepalive:true, mode:'cors' }).catch(function(){});
      localStorage.setItem(key, today);
    }).catch(function(){});
  }catch(e){}
})();
