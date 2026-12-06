/* Publicité Google AdSense, commune à l'accueil et à la v3.
   Réglage unique : CLIENT (ca-pub-…) et un numéro d'emplacement (data-ad-slot) par endroit.
   Tant que CLIENT est vide, rien n'est chargé (en local ou avec ?adpreview, un cadre gris montre l'emplacement).
   Règles AdSense : pas de rafraîchissement des annonces, pas d'incitation au clic, pas d'annonce sous un bouton de la carte. */
(function(){
  const CLIENT = '';                       // ex. 'ca-pub-1234567890123456'
  const SLOTS = { home: '', v3: '' };      // numéros d'emplacement créés dans AdSense > Annonces > Par bloc d'annonces
  const preview = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]adpreview\b/.test(location.search);
  function boxes(){ return [...document.querySelectorAll('[data-ad]')]; }
  function run(){
    const list = boxes();
    if (!CLIENT){
      list.forEach(b => { b.hidden = !preview; if (preview && !b.querySelector('.ad-ph')) b.insertAdjacentHTML('beforeend', '<div class="ad-ph">Ad slot · inactive</div>'); });
      return;
    }
    const s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + CLIENT;
    document.head.appendChild(s);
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
