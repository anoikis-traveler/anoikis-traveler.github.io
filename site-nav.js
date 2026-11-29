/* Anoikis Traveler: the one banner shared by every page of the site.
   Add  <script src="/site-nav.js"></script>  right after <body>.
   A page can hand over an element for the right-hand side with the attribute data-sitebar-right
   (for example the "items loaded" badge); it is moved into the banner. */
(function () {
  if (window.__siteBar) return;
  window.__siteBar = 1;

  var P = location.pathname.replace(/index\.html$/, '');
  var inV2 = /^\/v2\//.test(P);
  var LINKS = [
    { k: 'map',     t: 'Map',              h: inV2 ? '/v2/' : '/regions/', on: /^\/(v2\/|regions\/|map\/)$/ },
    { k: 'fit',     t: 'Fitting',          h: '/fitting/',            on: /^\/fitting\// },
    { k: 'appr',    t: 'Appraisal',        h: '/v2/appraisal/',       on: /^\/(v2\/)?appraisal\/$/ },
    { k: 'buyrep',  t: 'Buy to reprocess', h: '/v2/buy-to-reprocess/', on: /^\/v2\/buy-to-reprocess\// },
    { k: 'maxbuy',  t: 'Max buy price',    h: '/v2/max-buy/',         on: /^\/v2\/max-buy\// },
    { k: 'trade',   t: 'Trade routes',     h: '/v2/trade-routes/',    on: /^\/v2\/trade-routes\// },
    { k: 'contracts', t: 'Contracts',      h: '/v2/contracts/',       on: /^\/v2\/contracts\// },
    { k: 'route',   t: 'Asset route',      h: '/v2/asset-route/',     on: /^\/v2\/asset-route\// },
    { k: 'wh',      t: 'WH residents',     h: '/v2/wh-residents/',    on: /^\/v2\/wh-residents\// },
    { k: 'guide',   t: 'Guide',            h: '/guide/',              on: /^\/guide\// },
    { k: 'mail',    t: 'Mail',             h: '/mail/',               on: /^\/mail\// }
  ];

  var css = '' +
    ':root{--sbh:46px}' +
    '#sitebar{position:sticky;top:0;left:0;right:0;z-index:2000;box-sizing:border-box;min-height:var(--sbh);display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 14px;' +
      'background:#0e1424;border-bottom:1px solid #24314c;color:#e2e8f3;font:14px "IBM Plex Sans",system-ui,sans-serif;text-align:left}' +
    '#sitebar *{box-sizing:border-box}' +
    '#sitebar .sb-brand{font-family:"Saira Condensed","Arial Narrow",sans-serif;font-size:1.35rem;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;color:inherit;text-decoration:none;margin-right:6px;line-height:1}' +
    '#sitebar .sb-brand b{color:#f2a74b;font-weight:inherit}' +
    '#sitebar nav{display:flex;flex-wrap:wrap;gap:2px;background:#070a12;border:1px solid #24314c;border-radius:4px;padding:2px}' +
    '#sitebar nav a{color:#8b98b0;text-decoration:none;padding:5px 9px;border-radius:3px;font-family:"Saira Condensed","Arial Narrow",sans-serif;font-size:.96rem;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}' +
    '#sitebar nav a:hover{color:#e2e8f3}' +
    '#sitebar nav a[aria-current="page"]{background:#141c30;color:#f2a74b}' +
    '#sitebar nav a[hidden]{display:none}' +
    '#sitebar nav a.navadm{color:#e8c25a}' +
    '#sitebar .sb-v2{font:600 11px "IBM Plex Mono",ui-monospace,monospace;color:#f2a74b;border:1px solid #f2a74b;border-radius:3px;padding:0 5px;margin-left:4px}' +
    '#sitebar .sb-grow{flex:1}' +
    '#sitebar .sb-right{display:flex;align-items:center;gap:8px}' +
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
  var nav = LINKS.map(function (l) {
    return '<a href="' + l.h + '"' + (l.on.test(P) ? ' aria-current="page"' : '') + '>' + l.t + '</a>';
  }).join('') ;
  bar.innerHTML = '<a class="sb-brand" href="/" title="Home">Anoikis <b>Traveler</b></a>' +
    '<nav aria-label="Site">' + nav + '</nav>' +
    (inV2 ? '<span class="sb-v2">v2</span>' : '') +
    '<span class="sb-grow"></span><span class="sb-right" id="sbRight"></span>';

  function put() {
    var body = document.body;
    body.insertBefore(bar, body.firstChild);
    if (document.getElementById('stage')) body.classList.add('sb-stage');
  }
  if (document.body) put(); else document.addEventListener('DOMContentLoaded', put);

  function fit() { document.documentElement.style.setProperty('--sbh', bar.offsetHeight + 'px'); }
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
