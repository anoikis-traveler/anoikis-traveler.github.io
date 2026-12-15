/* Publicité Google AdSense, commune à l'accueil et à la v3.
   Réglage unique : CLIENT (ca-pub-…) et un numéro d'emplacement (data-ad-slot) par endroit.
   Tant que CLIENT est vide, rien n'est chargé (en local ou avec ?adpreview, un cadre gris montre l'emplacement).
   Règles AdSense : pas de rafraîchissement des annonces, pas d'incitation au clic, pas d'annonce sous un bouton de la carte. */
(function(){
  const CLIENT = 'ca-pub-9320427071067417';                       // ex. 'ca-pub-1234567890123456'
  const SLOTS = { home: '1722630728', v3: '5546325665', tool: '1722630728' };   // tool : mail, jump planner, asset route (réutilise le bloc responsive de l'accueil ; un bloc dédié possible plus tard)      // numéros d'emplacement créés dans AdSense > Annonces > Par bloc d'annonces
  const preview = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]adpreview\b/.test(location.search);
  function boxes(){ return [...document.querySelectorAll('[data-ad="home"]')]; }
  function run(){
    // Only the editorial home page carries manual ads, including when an older tool still loads this script.
    if (!document.querySelector('[data-ad="home"]') || window.top !== window.self) return;
    const list = boxes();
    if (!CLIENT || /^test\./.test(location.hostname)){   // version de test (test.anoikistraveler.com) : pas d'annonces
      list.forEach(b => { b.hidden = !preview; if (preview && !b.querySelector('.ad-ph')) b.insertAdjacentHTML('beforeend', '<div class="ad-ph">Ad slot · inactive</div>'); });
      return;
    }
    // le script AdSense : déjà dans la page (accueil, pour la vérification), sinon chargé ici s'il y a au moins un emplacement réglé
    if (!document.querySelector('script[src*="adsbygoogle.js"]') && list.some(b => SLOTS[b.dataset.ad])){
      const s = document.createElement('script');
      s.async = true; s.crossOrigin = 'anonymous';
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + CLIENT;
      document.head.appendChild(s);
    }
    list.forEach(b => {
      const slot = SLOTS[b.dataset.ad];
      if (!slot){ b.hidden = true; return; }
      b.hidden = false; b.querySelector('.ad-ph')?.remove();
      const w = b.dataset.adW, h = b.dataset.adH, ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.cssText = w ? `display:inline-block;width:${w}px;height:${h}px` : 'display:block';
      ins.dataset.adClient = CLIENT; ins.dataset.adSlot = slot;
      if (!w){ ins.dataset.adFormat = 'auto'; ins.dataset.fullWidthResponsive = 'true'; }
      (b.querySelector('.ad-in') || b).appendChild(ins);
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
