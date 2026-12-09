/* Compteur de visites privé : une visite par navigateur et par jour, envoyée au serveur Dons (/hit).
   Chargé par l'accueil et la v3 (le guide a le sien). Rien n'est affiché. Le téléphone du propriétaire
   a 'at.nocount' = 1 et n'est pas compté. 'at.counted' (une clé pour tout le site) évite de compter deux fois le même jour. */
(function(){
  'use strict';
  try{
    if (/^test\./.test(location.hostname)) return;   // la version de test n'est pas comptée
    var q = new URLSearchParams(location.search);
    if (q.has('nocount')) localStorage.setItem('at.nocount', '1');
    if (localStorage.getItem('at.nocount') === '1') return;
    var today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('at.counted') === today) return;
    var isNew = !localStorage.getItem('at.counted');
    var lang = (localStorage.getItem('at.lang') || navigator.language || 'en').slice(0, 2).toLowerCase();
    fetch('/dons/config.json', { cache:'no-store' }).then(function(r){ return r.json(); }).then(function(cfg){
      if (!cfg || !cfg.worker) return;
      var url = cfg.worker.replace(/\/+$/, '') + '/hit', body = JSON.stringify({ lang:lang, isNew:isNew });
      var sent = navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type:'text/plain' }));
      if (!sent) fetch(url, { method:'POST', body:body, headers:{ 'Content-Type':'text/plain' }, keepalive:true, mode:'cors' }).catch(function(){});
      localStorage.setItem('at.counted', today);
    }).catch(function(){});
  }catch(e){}
})();
