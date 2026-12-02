/* v2 gate.
   - Every v2 page is open to everyone, except the four market tools (Trade routes, Buy to reprocess, Max buy price, Contracts):
     they are for maps on the 10-characters tier or above (a paid subscription of at least 10), and for the site owner's characters.
   - The subscription is learnt by the map page (it asks the live server about your map) and kept in localStorage "at.ent";
     this is a convenience check in the browser, not a security barrier (the site is static). */
(function(){
  const PAID = /\/(trade-routes|buy-to-reprocess|max-buy|contracts)\//.test(location.pathname), PRIVATE = /\/wallet\//.test(location.pathname);   // PRIVATE: the site owner's characters only
  if (!PAID && !PRIVATE) return;
  const OWNERS = ['cloporte', 'Sava Yesh', 'Calimeroombrageux', 'le bourdon'];
  let ok = false;
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = JSON.parse(localStorage.getItem(k) || 'null'); if (t && OWNERS.includes(t.charName)) ok = true; } } }catch(e){}
  try{ for (const t of JSON.parse(localStorage.getItem('fit.chars') || '[]')) if (OWNERS.includes(t.charName)) ok = true; }catch(e){}
  if (!PRIVATE) try{ const e = JSON.parse(localStorage.getItem('at.ent') || 'null'); if (e && (e.site || e.tools || (e.paidMax >= 10 && e.paidUntil > Date.now()))) ok = true; }catch(e){}
  if (ok || (!PRIVATE && /[?&]code=/.test(location.search))) return;
  let fr = false; try{ fr = (new URLSearchParams(location.search).get('lang') || localStorage.getItem('at.lang') || navigator.language || '').slice(0, 2) === 'fr'; }catch(e){}
  document.documentElement.style.background = '#03050b';
  document.write(`<div style="position:fixed;inset:0;z-index:99999;background:#03050b;color:#e2e8f3;font:16px/1.5 'IBM Plex Sans',system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px">
    <div style="max-width:520px"><div style="font:700 34px 'Saira Condensed','Arial Narrow',sans-serif;letter-spacing:.08em;text-transform:uppercase">Anoikis <b style="color:#f2a74b">Traveler</b></div>
    <p style="color:#9aa6bd;margin:12px 0 10px">${PRIVATE ? (fr ? 'Cet outil est en préparation et réservé au propriétaire du site.' : 'This tool is being prepared and is for the site owner only.') : fr ? 'Cet outil est réservé aux cartes à partir de l\'accès 10 personnages.' : 'This tool is for maps from the 10-characters tier up.'}</p>
    <p style="color:#9aa6bd;margin:0 0 18px;font-size:14px">${fr ? 'Ouvre la carte (connecté avec EVE) pour que ton abonnement soit reconnu, ou consulte les tarifs.' : 'Open the map (logged in with EVE) so your subscription is recognised, or see the pricing.'}</p>
    <a href="../../guide/#pricing" style="color:#f2a74b">${fr ? 'Voir les tarifs' : 'See the pricing'}</a> · <a href="../" style="color:#f2a74b">${fr ? 'Ouvrir la carte' : 'Open the map'}</a></div></div>`);
  document.write('<plaintext style="display:none">');
})();
