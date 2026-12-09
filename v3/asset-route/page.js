/* Anoikis Traveler · Asset route page (v3/asset-route/)
   The route itself is the map's widget (../asset-route-widget.js, loaded after this file): one code for both places.
   This file only gives it what the map would: the EVE characters logged in on this browser, their ESI calls,
   their location, the EVE login (same EVE application as the rest of the site; the Appraisal page receives
   the answer and sends us back), and the toast. */
(() => {
'use strict';
const ESI = 'https://esi.evetech.net/latest', SSO = 'https://login.eveonline.com/v2/oauth';
const SCOPE_ASSETS = 'esi-assets.read_assets.v1', SCOPE_LOC = 'esi-location.read_location.v1', SCOPE_WP = 'esi-ui.write_waypoint.v1';
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
function toast(m, err){ const t = document.getElementById('toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }

const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
const scopesOf = t => { const s = jwt((t && t.access_token) || '').scp || []; return Array.isArray(s) ? s : [s]; };
async function clientIdOf(){ try{ const r = await fetch('../../site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); if (j.clientId) return j.clientId; } }catch(e){} const c = store.get('whmap.cfg', {}); return c && c.clientId; }
async function freshTok(t){
  if (Date.now() < t.exp - 60000) return t;
  const cid = await clientIdOf(); if (!cid || !t.refresh_token) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:cid }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token);
    const n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 }; store.set('whmap.tok.' + t.charId, n); return n; }catch(e){ return null; }
}
function tokens(){ const out = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) out.push(t); } } }catch(e){} return out.sort((a, b) => String(a.charName).localeCompare(String(b.charName))); }
async function login(t){
  const cid = await clientIdOf(); if (!cid){ toast('No EVE application set for the site', true); return; }
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'a3' + b64(crypto.getRandomValues(new Uint8Array(12)));
  sessionStorage.setItem('appr.pkce', JSON.stringify({ verifier, state })); sessionStorage.setItem('appr.back', 'route');
  // only scopes the map's EVE application has (skills and clones belong to the Fitting application, which would be refused here)
  const scope = [...new Set([...scopesOf(t), SCOPE_LOC, SCOPE_ASSETS, SCOPE_WP])].join(' ');
  const root = location.origin + location.pathname.replace(/v3\/asset-route\/(index\.html)?$/, '');
  location.href = `${SSO}/authorize/?` + new URLSearchParams({ response_type:'code', redirect_uri:root, client_id:cid, scope, code_challenge:challenge, code_challenge_method:'S256', state });
}
const tokOf = async id => { const t = store.get('whmap.tok.' + id, null); return t ? await freshTok(t) : null; };

window.AnoikisBridge = {
  standalone: true,
  demo: () => false,
  toast,
  chars: () => tokens().map(t => { const s = scopesOf(t); return { id:String(t.charId), name:t.charName, assets:s.includes(SCOPE_ASSETS), loc:s.includes(SCOPE_LOC), wp:s.includes(SCOPE_WP) }; }),
  esi: async (charId, path, method) => {
    const t = await tokOf(charId); if (!t) throw new Error('Character not logged in: log in with EVE again');
    const r = await fetch(ESI + path, { method:method || 'GET', headers:{ Accept:'application/json', Authorization:'Bearer ' + t.access_token }, cache:'no-store' });
    if (!r.ok) throw new Error((r.status === 401 || r.status === 403 ? 'Refused by CCP' : 'ESI') + ' (' + r.status + ')');
    return r;
  },
  // where the character is now (needs the location access), for an empty start
  current: async charId => {
    const t = await tokOf(charId); if (!t || !scopesOf(t).includes(SCOPE_LOC)) return null;
    const r = await window.AnoikisBridge.esi(charId, `/characters/${charId}/location/`);
    return { id:String((await r.json()).solar_system_id) };
  },
  loginAssets: (asAlt, charId) => login(charId ? store.get('whmap.tok.' + charId, null) : null),
};
})();
