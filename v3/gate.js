/* v3 gate — the site is entirely free: every tool is open to everyone.
   Only the Wallet page (/v3/wallet/), still being prepared, is kept for the site owner's characters.
   This is a convenience check in the browser, not a security barrier (the site is static). */
(function(){
  if (!/\/wallet\//.test(location.pathname)) return;
  const OWNERS = ['cloporte', 'Sava Yesh', 'Calimeroombrageux', 'le bourdon'];
  let ok = false;
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = JSON.parse(localStorage.getItem(k) || 'null'); if (t && OWNERS.includes(t.charName)) ok = true; } } }catch(e){}
  try{ for (const t of JSON.parse(localStorage.getItem('fit.chars') || '[]')) if (OWNERS.includes(t.charName)) ok = true; }catch(e){}
  if (ok) return;
  let fr = false; try{ fr = (new URLSearchParams(location.search).get('lang') || localStorage.getItem('at.lang') || navigator.language || '').slice(0, 2) === 'fr'; }catch(e){}
  document.documentElement.style.background = '#03050b';
  document.write(`<div style="position:fixed;inset:0;z-index:99999;background:#03050b;color:#e2e8f3;font:16px/1.5 'IBM Plex Sans',system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px">
    <div style="max-width:520px"><div style="font:700 34px 'Saira Condensed','Arial Narrow',sans-serif;letter-spacing:.08em;text-transform:uppercase">Anoikis <b style="color:#f2a74b">Traveler</b></div>
    <p style="color:#9aa6bd;margin:12px 0 18px">${fr ? 'Cet outil est en préparation.' : 'This tool is being prepared.'}</p>
    <a href="../" style="color:#f2a74b">${fr ? 'Ouvrir la carte' : 'Open the map'}</a></div></div>`);
  document.write('<plaintext style="display:none">');
})();
