/* Noms EVE en anglais, comme dans le jeu : ESI traduit les noms (régions, objets…) selon la langue du navigateur.
   Toute lecture ESI (GET) de la page reçoit ?language=en, sauf si la page en donne déjà une. À charger avant les autres scripts. */
(function(){
  if (window.__esiEn) return; window.__esiEn = true;
  const f = window.fetch;
  window.fetch = function(input, init){
    try{
      const get = !(init && init.method && String(init.method).toUpperCase() !== 'GET');
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : null;
      if (get && url && /^https:\/\/esi\.evetech\.net\//.test(url) && !/[?&]language=/.test(url)){
        const u = new URL(url); u.searchParams.set('language', 'en'); input = u.href;
      }
    }catch(e){}
    return f.call(this, input, init);
  };
})();
