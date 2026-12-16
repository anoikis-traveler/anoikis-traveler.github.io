/* Anoikis Traveler: the one banner shared by every page of the site.
   Add  <script src="/site-nav.js"></script>  right after <body>.
   A page can hand over an element for the right-hand side with the attribute data-sitebar-right
   (for example the "items loaded" badge); it is moved into the banner. */
(function () {
  if (window.__siteBar) return;
  window.__siteBar = 1;

  var P = location.pathname.replace(/index\.html$/, '');
  var inV3 = /^\/v3\//.test(P);
  var LINKS = [
    { k: 'map',     t: 'Map',              h: '/v3/', on: /^\/(v3\/|regions\/|map\/)$/ },
    { k: 'appr',    t: 'Appraisal',        h: '/v3/appraisal/',       on: /^\/(v3\/)?appraisal\/$/, g: 'Market' },
    { k: 'trade',   t: 'Trade routes',     h: '/v3/trade-routes/',    on: /^\/v3\/trade-routes\//, g: 'Market' },
    { k: 'buyrep',  t: 'Buy to reprocess', h: '/v3/buy-to-reprocess/', on: /^\/v3\/buy-to-reprocess\//, g: 'Market' },
    { k: 'maxbuy',  t: 'Max buy price',    h: '/v3/max-buy/',         on: /^\/v3\/max-buy\//, g: 'Market' },
    { k: 'contracts', t: 'Contracts',      h: '/v3/contracts/',       on: /^\/v3\/contracts\//, g: 'Market' },
    { k: 'wh',      t: 'WH residents',     h: '/v3/wh-residents/',    on: /^\/v3\/wh-residents\//, g: 'Tools' },
    { k: 'route',   t: 'Asset route',      h: '/v3/asset-route/',     on: /^\/v3\/asset-route\//, g: 'Tools' },
    { k: 'jump',    t: 'Jump planner',     h: '/v3/jump-planner/',    on: /^\/v3\/jump-planner\//, g: 'Tools' },
    { k: 'pi',      t: 'PI planner',       h: '/v3/pi-planner/',      on: /^\/v3\/pi-planner\//, g: 'Tools' },
    { k: 'wallet',  t: 'Wallet',           h: '/v3/wallet/',          on: /^\/v3\/wallet\//, g: 'Tools' },
    { k: 'fit',     t: 'Fitting',          h: '/fitting/',            on: /^\/fitting\//, g: 'Tools' },
    { k: 'mail',    t: 'Mail',             h: '/mail/',               on: /^\/mail\//, g: 'Tools' },
    { k: 'guide',   t: 'Guide',            h: '/guide/',              on: /^\/guide\// }
  ];

  // the wallet is for the site owner's characters only, for now: the link only shows for them
  var OWN = false;
  try { var OWNERS = ['cloporte', 'Sava Yesh', 'Calimeroombrageux', 'le bourdon'];
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('whmap.tok.') === 0) { var t = JSON.parse(localStorage.getItem(k) || 'null'); if (t && OWNERS.indexOf(t.charName) >= 0) OWN = true; } }
    JSON.parse(localStorage.getItem('fit.chars') || '[]').forEach(function (t) { if (OWNERS.indexOf(t.charName) >= 0) OWN = true; });
  } catch (e) {}
  if (!OWN) LINKS = LINKS.filter(function (l) { return l.k !== 'wallet'; });
  /* pages outils (menu Pages de la carte et outils du dock, 16/12/2026) : en-tête comme celui de la carte (thème Graphite, /v3/graphite.css),
     sans les menus Marché / Outils de l'ancienne bannière commune : retour à la carte, menu Pages (mêmes liens que la carte), Anoikis Roamer (plus de Guide depuis le 16/12/2026) */
  var PAGE = /^\/(v3\/(appraisal|buy-to-reprocess|max-buy|pi-planner|jump-planner|trade-routes|contracts|asset-route|wh-residents|wallet)|mail|fitting)\/$/.test(P);   // pages outils au thème Graphite (/v3/graphite.css)
  if (PAGE) LINKS = [
    { k: 'map',     t: '← Map',            h: '/v3/', on: /^$/ },
    { k: 'margins', t: 'Market margins',   h: '/v3/?open=margins', on: /^$/, g: 'Pages' },
    { k: 'buyrep',  t: 'Buy to reprocess', h: '/v3/buy-to-reprocess/', on: /^\/v3\/buy-to-reprocess\//, g: 'Pages' },
    { k: 'maxbuy',  t: 'Max buy price',    h: '/v3/max-buy/',         on: /^\/v3\/max-buy\//, g: 'Pages' },
    { k: 'appr',    t: 'Appraisal',        h: '/v3/appraisal/',       on: /^\/v3\/appraisal\/$/, g: 'Pages' },
    { k: 'pi',      t: 'PI planner',       h: '/v3/pi-planner/',      on: /^\/v3\/pi-planner\//, g: 'Pages' },
    { k: 'mail',    t: 'EVE mail',         h: '/mail/',               on: /^\/mail\//, g: 'Pages' },
    { k: 'roam',    t: 'Anoikis Roamer ↗', h: '/roamer/',             on: /^$/ }   // plus de lien Guide dans l'en-tête des pages outils (choix du propriétaire, 16/12/2026)
  ];

  var css = '' +
    ':root{--sbh:46px}' +
    '#sitebar{position:sticky;top:0;left:0;right:0;z-index:2000;box-sizing:border-box;min-height:var(--sbh);display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 14px;' +
      'background:#0e1424;border-bottom:1px solid #24314c;color:#e2e8f3;font:14px "IBM Plex Sans",system-ui,sans-serif;text-align:left}' +
    '#sitebar *{box-sizing:border-box}' +
    '#sitebar .sb-brand{font-family:"Saira Condensed","Arial Narrow",sans-serif;font-size:1.35rem;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;color:inherit;text-decoration:none;margin-right:6px;line-height:1}' +
    '#sitebar .sb-brand b{color:#f2a74b;font-weight:inherit}' +
    '#sitebar .sb-brand.sb-tr{display:inline-flex;align-items:center;gap:7px}#sitebar .sb-brand.sb-tr svg{color:var(--accent,#95c7eb);flex:none}' +
    '#sitebar nav{display:flex;flex-wrap:wrap;gap:2px;background:#070a12;border:1px solid #24314c;border-radius:4px;padding:2px}' +
    '#sitebar nav a{color:#8b98b0;text-decoration:none;padding:5px 9px;border-radius:3px;font-family:"Saira Condensed","Arial Narrow",sans-serif;font-size:.96rem;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}' +
    '#sitebar nav a:hover{color:#e2e8f3}' +
    '#sitebar nav a[aria-current="page"]{background:#141c30;color:#f2a74b}' +
    '#sitebar nav a[hidden]{display:none}' +
    '#sitebar nav a.navadm{color:#e8c25a}' +
    /* Market and Tools: drop-down menus, so the banner holds on one row in every language */
    '#sitebar .sb-ddb{background:none;border:0;cursor:pointer;color:#8b98b0;padding:5px 9px;border-radius:3px;font-family:"Saira Condensed","Arial Narrow",sans-serif;font-size:.96rem;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}' +
    '#sitebar .sb-ddb::after{content:" \\25BE";font-size:.8em;opacity:.8}' +
    '#sitebar .sb-ddb:hover,#sitebar .sb-ddb[aria-expanded="true"]{color:#e2e8f3}#sitebar .sb-ddb.on{background:#141c30;color:#f2a74b}' +
    '#sitebar .sb-menu{position:fixed;z-index:2101;display:grid;gap:1px;min-width:210px;padding:4px;background:#0e1424;border:1px solid #24314c;border-radius:4px;box-shadow:0 8px 24px rgba(0,0,0,.5)}' +
    '#sitebar .sb-menu[hidden]{display:none}#sitebar .sb-menu a{display:block}#sitebar .sb-menu a:hover{background:#141c30}' +
    '#sitebar .sb-v3{font:600 11px "IBM Plex Mono",ui-monospace,monospace;color:#f2a74b;border:1px solid #f2a74b;border-radius:3px;padding:0 5px;margin-left:4px}' +
    '#sitebar .sb-grow{flex:1}' +
    /* wide screens, menu too long for one row (French, German…): logo and buttons on a thin first row, the whole menu below, tight rows */
    '@media (min-width:761px){#sitebar.sb-two{row-gap:4px;padding-top:4px;padding-bottom:4px}#sitebar.sb-two nav{order:3;flex:1 0 100%;row-gap:0}#sitebar.sb-two nav a{padding:3px 9px}}' +
    '#sitebar .sb-right{display:flex;align-items:center;gap:8px}' +
    '#sitebar .sb-lang{display:flex;gap:2px;border:1px solid #24314c;border-radius:4px;padding:2px;background:#070a12}' +
    '#sitebar .sb-lang button{font:600 12px "IBM Plex Mono",ui-monospace,monospace;background:none;border:0;color:#8b98b0;padding:4px 7px;border-radius:3px;cursor:pointer}' +
    '#sitebar .sb-lang button:hover{color:#e2e8f3}#sitebar .sb-lang button[aria-pressed="true"]{background:#f2a74b;color:#1b1206}' +
    '#sitebar .sde{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11px;color:#8b98b0;border:1px solid #24314c;border-radius:3px;padding:2px 6px}' +
    /* pages made of a full-screen stage with floating windows: leave room for the banner */
    'body.sb-stage #stage{top:var(--sbh)!important}' +
    'body.sb-stage #bgsky{top:var(--sbh)!important}' +
    '@media (max-width:760px){#sitebar{padding:4px 8px;gap:4px}#sitebar .sb-brand{font-size:1.15rem}#sitebar nav{flex-wrap:nowrap;overflow-x:auto;max-width:100%;order:3;flex:1 0 100%;scrollbar-width:none}#sitebar nav a{padding:4px 8px;font-size:.9rem}#sitebar .sb-grow{display:none}#sitebar .sb-right{margin-left:auto}}';

  var st = document.createElement('style');
  st.id = 'sitebar-css';
  st.textContent = css;
  document.head.appendChild(st);

  var bar = document.createElement('div');
  bar.id = 'sitebar';
  bar.setAttribute('role', 'banner');
  var link = function (l) { return '<a href="' + l.h + '"' + (l.on.test(P) ? ' aria-current="page"' : '') + '>' + l.t + '</a>'; };
  var done = {};
  var nav = LINKS.map(function (l) {
    if (!l.g) return link(l);
    if (done[l.g]) return '';
    done[l.g] = 1;
    var items = LINKS.filter(function (x) { return x.g === l.g; });
    var here = items.some(function (x) { return x.on.test(P); });
    return '<span class="sb-dd"><button type="button" class="sb-ddb' + (here ? ' on' : '') + '" aria-expanded="false" aria-haspopup="true">' + l.g + '</button>' +
      '<span class="sb-menu" hidden>' + items.map(link).join('') + '</span></span>';
  }).join('') ;
  bar.innerHTML = (PAGE ? '<a class="sb-brand sb-tr" href="/v3/" title="Map"><svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 3v6M16 23v6M3 16h6M23 16h6" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="16" r="3" fill="currentColor"/></svg>Anoikis <b>Traveler</b></a>'
    : '<a class="sb-brand" href="/" title="Home">Anoikis <b>Traveler</b></a>') +
    '<nav aria-label="Site">' + nav + '</nav>' +
    '<span class="sb-grow"></span><span class="sb-right" id="sbRight"></span><span class="sb-lang" role="group" aria-label="Language" data-noi18n></span>';

  /* language: one choice for the whole site (localStorage "at.lang"); pages are written in English and i18n.js translates the interface, never the game's own names */
  var LANGS = ['en', 'fr', 'de', 'es'], cur = 'en';
  (function () {
    var q = new URLSearchParams(location.search).get('lang'), sv = null;
    try { sv = localStorage.getItem('at.lang'); } catch (e) {}
    if (LANGS.indexOf(q) >= 0) cur = q; else if (LANGS.indexOf(sv) >= 0) cur = sv;
    else { var nl = (navigator.languages || [navigator.language || 'en']); for (var i = 0; i < nl.length; i++) { var c = String(nl[i]).slice(0, 2).toLowerCase(); if (LANGS.indexOf(c) >= 0) { cur = c; break; } } }
  })();
  var lb = bar.querySelector('.sb-lang');
  lb.innerHTML = LANGS.map(function (l) { return '<button type="button" data-l="' + l + '" aria-pressed="' + (l === cur) + '">' + l.toUpperCase() + '</button>'; }).join('');
  lb.addEventListener('click', function (e) {
    var l = e.target && e.target.getAttribute && e.target.getAttribute('data-l'); if (!l || l === cur) return;
    try { localStorage.setItem('at.lang', l); } catch (x) {}
    var u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString();
  });
  if (!window.I18N) {
    /* the guide has its own translations: only the banner goes through i18n.js there */
    if (/^\/guide\//.test(P)) document.addEventListener('DOMContentLoaded', function () { for (var c = document.body.firstElementChild; c; c = c.nextElementSibling) if (c.id !== 'sitebar') c.setAttribute('data-noi18n', ''); });
    var sc = document.createElement('script'); sc.src = '/v3/i18n.js?v=94'; document.head.appendChild(sc);
  }

  /* sound & voice, on by default on every page. localStorage "at.voice": "mute" = off, anything else = on; "at.voice.vol" = volume 0..1.
     ?voice=0 / ?voice=1 turn it off / on. Pages call window.atVoice('sent' | 'waypoint' | 'fail', characterName) once EVE has answered;
     the jump planner calls atVoice('jp', '', p), the maps atVoice('home' | 'travel', '', p). Any future sound: check atSoundOn(), use atVolume(). */
  var VK = 'at.voice';
  try {
    var vq = new URLSearchParams(location.search).get('voice');
    if (vq === '1') localStorage.setItem(VK, '1'); else if (vq === '0') localStorage.setItem(VK, 'mute');
  } catch (e) {}
  window.atSoundOn = function () { try { return localStorage.getItem(VK) !== 'mute'; } catch (e) { return true; } };
  window.atVolume = function () { var v = 0.8; try { var x = parseFloat(localStorage.getItem(VK + '.vol')); if (x >= 0 && x <= 1) v = x; } catch (e) {} return v; };
  var VTXT = {
    en: { sent: 'Route sent to {n}', waypoint: 'Waypoint added for {n}', fail: 'Could not send the route to {n}' },
    fr: { sent: 'Route envoyée à {n}', waypoint: 'Waypoint ajouté pour {n}', fail: "Échec de l'envoi de la route à {n}" },
    de: { sent: 'Route an {n} gesendet', waypoint: 'Wegpunkt für {n} hinzugefügt', fail: 'Route an {n} konnte nicht gesendet werden' },
    es: { sent: 'Ruta enviada a {n}', waypoint: 'Punto de ruta añadido para {n}', fail: 'No se pudo enviar la ruta a {n}' }
  };
  // jump planner: p = { j: jumps, partial, alt: { why: 'jumps' | 'fuel', g: gate jumps, d: jumps fewer, f: isotopes saved, pct } }
  var S = function (n, one, many) { return n + ' ' + (n > 1 ? many : one); };
  var JP = {
    en: function (p) { var a = p.alt, t = p.partial ? 'No complete route with these settings.' : 'Route ready: ' + S(p.j, 'jump', 'jumps') + '.';
      if (!a) return t; var gg = S(a.g, 'high-sec gate', 'high-sec gates');
      if (p.partial) return t + ' Alternative: a complete route through ' + gg + '.';
      if (a.why === 'jumps') return t + ' Alternative: through ' + gg + ', ' + S(a.d, 'jump', 'jumps') + ' fewer' + (a.f > 0 ? ', and ' + a.f + ' isotopes saved.' : '.');
      return t + ' Alternative: through ' + gg + ', no jump fewer, but ' + a.f + ' isotopes saved, ' + a.pct + ' percent.'; },
    fr: function (p) { var a = p.alt, t = p.partial ? 'Pas de route complète avec ces réglages.' : 'Route prête : ' + S(p.j, 'saut', 'sauts') + '.';
      if (!a) return t; var gg = S(a.g, 'gate', 'gates') + ' en high-sec';
      if (p.partial) return t + ' Alternative : une route complète en passant par ' + gg + '.';
      if (a.why === 'jumps') return t + ' Alternative : en passant par ' + gg + ', ' + S(a.d, 'saut', 'sauts') + ' de moins' + (a.f > 0 ? ', et ' + a.f + ' isotopes économisés.' : '.');
      return t + ' Alternative : en passant par ' + gg + ', pas de saut en moins, mais ' + a.f + ' isotopes économisés, soit ' + a.pct + ' pour cent.'; },
    de: function (p) { var a = p.alt, t = p.partial ? 'Keine vollständige Route mit diesen Einstellungen.' : 'Route bereit: ' + S(p.j, 'Sprung', 'Sprünge') + '.';
      if (!a) return t; var gg = S(a.g, 'High-Sec-Gate', 'High-Sec-Gates');
      if (p.partial) return t + ' Alternative: eine vollständige Route über ' + gg + '.';
      if (a.why === 'jumps') return t + ' Alternative: über ' + gg + ' ' + S(a.d, 'Sprung', 'Sprünge') + ' weniger' + (a.f > 0 ? ', und ' + a.f + ' Isotope gespart.' : '.');
      return t + ' Alternative: über ' + gg + ' kein Sprung weniger, aber ' + a.f + ' Isotope gespart, ' + a.pct + ' Prozent.'; },
    es: function (p) { var a = p.alt, t = p.partial ? 'No hay ruta completa con estos ajustes.' : 'Ruta lista: ' + S(p.j, 'salto', 'saltos') + '.';
      if (!a) return t; var gg = S(a.g, 'gate', 'gates') + ' en high-sec';
      if (p.partial) return t + ' Alternativa: una ruta completa pasando por ' + gg + '.';
      if (a.why === 'jumps') return t + ' Alternativa: pasando por ' + gg + ', ' + S(a.d, 'salto', 'saltos') + ' menos' + (a.f > 0 ? ', y ' + a.f + ' isótopos ahorrados.' : '.');
      return t + ' Alternativa: pasando por ' + gg + ', ningún salto menos, pero ' + a.f + ' isótopos ahorrados, un ' + a.pct + ' por ciento.'; }
  };
  for (var jl in JP) VTXT[jl].jp = JP[jl];
  // the map, when your pilot changes system: p = { who: [names] } for a wormhole on your WH holders list, or { region, sov }
  var AND = { en: ' and ', fr: ' et ', de: ' und ', es: ' y ' }, list = function (a, l) { return a.length > 1 ? a.slice(0, -1).join(', ') + AND[l] + a[a.length - 1] : a[0]; };
  VTXT.en.home = function (p) { return 'You are probably entering the home of ' + list(p.who, 'en') + '.'; };
  VTXT.fr.home = function (p) { return 'Vous entrez a priori chez ' + list(p.who, 'fr') + '.'; };
  VTXT.de.home = function (p) { return 'Sie betreten vermutlich das Zuhause von ' + list(p.who, 'de') + '.'; };
  VTXT.es.home = function (p) { return 'En principio, entra en casa de ' + list(p.who, 'es') + '.'; };
  VTXT.en.travel = function (p) { return (p.region ? 'You are entering the region ' + p.region + '. ' : '') + (p.sov ? 'You are in ' + p.sov + ' sovereignty.' : ''); };
  VTXT.fr.travel = function (p) { return (p.region ? 'Vous entrez dans la région ' + p.region + '. ' : '') + (p.sov ? 'Vous êtes en souveraineté ' + p.sov + '.' : ''); };
  VTXT.de.travel = function (p) { return (p.region ? 'Sie betreten die Region ' + p.region + '. ' : '') + (p.sov ? 'Sie sind in der Souveränität von ' + p.sov + '.' : ''); };
  VTXT.es.travel = function (p) { return (p.region ? 'Entra en la región ' + p.region + '. ' : '') + (p.sov ? 'Está en la soberanía de ' + p.sov + '.' : ''); };
  var VLOC = { en: 'en-US', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };
  // the voices of this language, best first: Edge "Natural" voices, then online voices (Google…), then the computer's own
  function voicesHere() {
    var rank = function (v) { var n = String(v.name); return /natural/i.test(n) ? 0 : /online|google|neural|premium|enhanced/i.test(n) ? 1 : v.localService ? 3 : 2; };
    return speechSynthesis.getVoices().filter(function (v) { return String(v.lang).replace('_', '-').toLowerCase().indexOf(cur) === 0; })
      .sort(function (a, b) { return rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)); });
  }
  function pickVoice() {
    var vv = voicesHere(), want = null; try { want = localStorage.getItem(VK + '.name.' + cur); } catch (e) {}
    return vv.filter(function (v) { return v.name === want; })[0] || vv[0] || null;
  }
  window.atVoice = function (kind, who, p) {
    try {
      if (!window.atSoundOn() || !window.speechSynthesis) return;
      var t = (VTXT[cur] || VTXT.en)[kind]; if (!t) return;
      var u = new SpeechSynthesisUtterance((typeof t === 'function' ? t(p || {}) : t.replace('{n}', who || '')).replace(/\.{2,}/g, '.').replace(/\s+$/, ''));
      u.lang = VLOC[cur] || 'en-US'; u.volume = window.atVolume();
      var v = pickVoice(); if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  };
  // the 🔊 button of the banner: a small panel with on / off, volume, voice and a test
  var UI = { en: ['Sound', 'Volume', 'Voice', 'Best voice', 'Test'], fr: ['Son', 'Volume', 'Voix', 'Meilleure voix', 'Tester'],
    de: ['Ton', 'Lautstärke', 'Stimme', 'Beste Stimme', 'Testen'], es: ['Sonido', 'Volumen', 'Voz', 'Mejor voz', 'Probar'] }[cur] || ['Sound', 'Volume', 'Voice', 'Best voice', 'Test'];
  var vb = document.createElement('button'); vb.type = 'button'; vb.className = 'sb-voice'; vb.setAttribute('data-noi18n', '');
  vb.style.cssText = 'background:none;border:1px solid #24314c;border-radius:4px;color:#e2e8f3;padding:2px 7px;margin-right:6px;cursor:pointer;font-size:14px';
  var vp = document.createElement('div'); vp.className = 'sb-voicepanel'; vp.setAttribute('data-noi18n', ''); vp.hidden = true;
  vp.style.cssText = 'position:fixed;z-index:100000;background:#0d1322;border:1px solid #24314c;border-radius:6px;padding:10px 12px;width:250px;box-shadow:0 8px 24px rgba(0,0,0,.5);font:13px "IBM Plex Sans",system-ui,sans-serif;color:#e2e8f3';
  var lab = 'display:flex;align-items:center;gap:8px;margin:0 0 8px';
  vp.innerHTML = '<label style="' + lab + ';cursor:pointer"><input type="checkbox" class="vOn"> <b>' + UI[0] + '</b></label>' +
    '<label style="' + lab + '">' + UI[1] + ' <input type="range" class="vVol" min="0" max="100" step="5" style="flex:1"> <span class="vPct" style="width:36px;text-align:right;color:#8b98b0"></span></label>' +
    '<label style="' + lab + '">' + UI[2] + ' <select class="vSel" style="flex:1;min-width:0;background:#070a12;border:1px solid #24314c;border-radius:4px;color:#e2e8f3;font-size:12px;padding:2px 4px"></select></label>' +
    '<button type="button" class="vTest" style="background:#f2a74b;border:0;border-radius:4px;color:#1b1206;font-weight:600;padding:4px 10px;cursor:pointer">▶ ' + UI[4] + '</button>';
  var q = function (c) { return vp.querySelector(c); };
  var vset = function () { var on = window.atSoundOn(), vol = Math.round(window.atVolume() * 100); vb.textContent = !on || !vol ? '🔇' : '🔊'; vb.title = UI[0] + ': ' + (on ? vol + ' %' : 'off');
    q('.vOn').checked = on; q('.vVol').value = vol; q('.vPct').textContent = vol + ' %'; q('.vVol').disabled = q('.vSel').disabled = !on; };
  var vfill = function () {
    if (!window.speechSynthesis) return; var vv = voicesHere(), want = '', sel = q('.vSel'); try { want = localStorage.getItem(VK + '.name.' + cur) || ''; } catch (e) {}
    var nm = function (v) { return v.name.replace(/^Microsoft /, '').replace(/ - .*$/, ''); };
    sel.innerHTML = '<option value="">' + UI[3] + (vv[0] ? ' (' + nm(vv[0]) + ')' : '') + '</option>' + vv.map(function (v) { return '<option value="' + v.name.replace(/"/g, '&quot;') + '">' + nm(v) + '</option>'; }).join('');
    sel.value = vv.some(function (v) { return v.name === want; }) ? want : '';
  };
  var test = function () { window.atVoice('sent', 'test'); };
  q('.vOn').onchange = function () { try { localStorage.setItem(VK, this.checked ? '1' : 'mute'); } catch (e) {} vset(); if (this.checked) test(); else if (window.speechSynthesis) speechSynthesis.cancel(); };
  q('.vVol').oninput = function () { try { localStorage.setItem(VK + '.vol', String(this.value / 100)); } catch (e) {} vset(); };
  q('.vVol').onchange = test;
  q('.vSel').onchange = function () { try { if (this.value) localStorage.setItem(VK + '.name.' + cur, this.value); else localStorage.removeItem(VK + '.name.' + cur); } catch (e) {} test(); };
  q('.vTest').onclick = test;
  vb.onclick = function (e) { e.stopPropagation(); if (!vp.hidden){ vp.hidden = true; return; } vfill(); vset(); var r = vb.getBoundingClientRect(); vp.style.top = (r.bottom + 6) + 'px'; vp.style.left = Math.max(8, Math.min(innerWidth - 270, r.right - 250)) + 'px'; vp.hidden = false; };
  vp.onclick = function (e) { e.stopPropagation(); };
  document.addEventListener('click', function () { vp.hidden = true; });
  lb.parentNode.insertBefore(vb, lb);
  var addVp = function () { document.body.appendChild(vp); }; if (document.body) addVp(); else document.addEventListener('DOMContentLoaded', addVp);
  vset();
  if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.addEventListener('voiceschanged', function () { if (!vp.hidden) vfill(); }); }   // Chrome and Edge load the voices a little later

  /* drop-down menus: fixed position under their button (the menu row can scroll sideways on a phone) */
  var closeMenus = function (keep) {
    var bs = bar.querySelectorAll('.sb-ddb');
    for (var i = 0; i < bs.length; i++) if (bs[i] !== keep) { bs[i].setAttribute('aria-expanded', 'false'); bs[i].nextElementSibling.hidden = true; }
  };
  bar.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('.sb-ddb'); if (!b) return;
    e.stopPropagation(); closeMenus(b);
    var m = b.nextElementSibling, open = m.hidden;
    m.hidden = !open; b.setAttribute('aria-expanded', String(open));
    if (open) { var r = b.getBoundingClientRect(); m.style.top = (r.bottom + 4) + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px'; }
  });
  document.addEventListener('click', function () { closeMenus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });
  window.addEventListener('resize', function () { closeMenus(); });
  window.addEventListener('scroll', function () { closeMenus(); }, true);

  function put() {
    var body = document.body;
    body.insertBefore(bar, body.firstChild);
    if (document.getElementById('stage')) body.classList.add('sb-stage');
  }
  if (document.body) put(); else document.addEventListener('DOMContentLoaded', put);

  function fit() {
    // two rows only when the menu does not fit beside the logo and the buttons
    if (window.innerWidth > 760) { bar.classList.remove('sb-two'); var nv = bar.querySelector('nav'), br = bar.querySelector('.sb-brand');
      var lg = bar.querySelector('.sb-lang'), low = function (e) { return e && e.offsetTop > br.offsetTop + 8; };   // anything pushed to a second row
      if (nv && br && (low(nv) || low(lg) || nv.offsetHeight > 40)) bar.classList.add('sb-two'); } else bar.classList.remove('sb-two');
    document.documentElement.style.setProperty('--sbh', bar.offsetHeight + 'px');
  }
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(bar);

  function adopt() {
    fit();
    if (document.getElementById('stage')) document.body.classList.add('sb-stage');
    var r = document.getElementById('sbRight');
    var els = document.querySelectorAll('[data-sitebar-right]');
    for (var i = 0; i < els.length; i++) { els[i].removeAttribute('data-sitebar-right'); r.appendChild(els[i]); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', adopt); else adopt();
})();

// Shared audience counter, kept separate from navigation.
{
  const audienceScript = document.createElement('script');
  audienceScript.src = '/site-audience.js?v=2';
  document.head.append(audienceScript);
}
