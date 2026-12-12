/* Anoikis Traveler · Map v3 · map-auth.js
   EVE login (SSO), tokens, callback, alts, logout.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';


/* =========================================================
   Connexion EVE (SSO avec PKCE, sans secret)
   ========================================================= */
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function jwt(t){ try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))); }catch(e){ return {}; } }
async function login(asAlt, askWp, askJb){
  if (!cfg.clientId){ openSetup(); toast('Enter your EVE application Client ID first.', true); return; }
  if (location.protocol === 'file:'){ toast('Open the map from its online address (or http://localhost) to log in.', true); return; }
  if (!window.crypto || !crypto.subtle){ toast('This browser blocks login: use an https address or http://localhost.', true); return; }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'm3' + b64url(crypto.getRandomValues(new Uint8Array(12)));
  try{ sessionStorage.setItem(K.pkce, JSON.stringify({ verifier, state, alt:asAlt === true })); }catch(e){}
  // Every login asks for "Set destination" too. If the last such login never came back (CCP error page:
  // the scope is not enabled in the EVE app), this one goes without it so the player is never stuck.
  let lastWp = 0; try{ lastWp = Number(localStorage.getItem('whmap.loginWp') || 0); }catch(e){}
  const failedWp = lastWp && Date.now() - lastWp < 30 * 60e3;
  const withWp = askWp || askJb || !failedWp;
  if (withWp){ try{ localStorage.setItem('whmap.loginWp', String(Date.now())); }catch(e){} }
  else toast('Logging in without the optional permissions (Set destination, assets): enable them in your EVE app on developers.eveonline.com.', true);
  // Jump bridges: their permission is only asked once the player turned them on, so an EVE app without it never blocks login
  const withJb = withWp && (askJb || cfg.wantJb === true);
  try{ if (askJb) sessionStorage.setItem('whmap.jbAsk', String(Date.now())); else sessionStorage.removeItem('whmap.jbAsk'); }catch(e){}
  const p = new URLSearchParams({ response_type:'code', redirect_uri:callbackUrl, client_id:cfg.clientId, scope:SCOPES + (withWp ? ' ' + OPT_SCOPES.join(' ') : '') + (withJb ? ' ' + JB_SCOPE : ''), code_challenge:challenge, code_challenge_method:'S256', state });
  location.href = `${SSO}/authorize/?${p}`;
}
/* ---------- Set destination in game (ESI autopilot waypoint) ---------- */
const hasScope = (t, sc) => { const c = jwt((t && t.access_token) || '').scp; return Array.isArray(c) ? c.includes(sc) : c === sc; };
async function tokenRequest(params){
  const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams(params) });
  if (!r.ok) throw new Error('Login refused by CCP (' + r.status + ')');
  const j = await r.json();
  const claims = jwt(j.access_token);
  return { access_token:j.access_token, refresh_token:j.refresh_token, exp:(claims.exp || 0) * 1000,
           charId:Number(String(claims.sub || '').split(':').pop()), charName:claims.name || '' };
}
async function handleCallback(){
  const q = new URLSearchParams(location.search);
  let jbAsk = 0; try{ jbAsk = Number(sessionStorage.getItem('whmap.jbAsk') || 0); sessionStorage.removeItem('whmap.jbAsk'); }catch(e){}
  jbAsk = jbAsk && Date.now() - jbAsk < 10 * 60e3;
  if (q.get('error')){
    history.replaceState(null, '', appUrl);
    if (jbAsk && /scope/i.test(q.get('error') + ' ' + (q.get('error_description') || ''))){ delete cfg.wantJb; jbOn = false; cfg.showJb = false; saveCfg(); renderJbBtn(); jbHelp(); }
    else if (/scope/i.test(q.get('error') + ' ' + (q.get('error_description') || ''))){ cfg.wpOk = false; delete cfg.wantWaypoint; saveCfg(); try{ sessionStorage.removeItem('whmap.pendDest'); }catch(e){} toast('CCP refused the "Set destination" permission: in your app on developers.eveonline.com, tick esi-ui.write_waypoint.v1, then try again.', true); }
    else toast('Login cancelled by CCP (' + q.get('error') + ').', true);
    return;
  }
  if (!q.has('code')) return;
  let saved = null; try{ saved = JSON.parse(sessionStorage.getItem(K.pkce) || 'null'); }catch(e){}
  history.replaceState(null, '', appUrl);
  if (!saved || saved.state !== q.get('state')){ toast('Login interrupted, try again.', true); return; }
  try{
    const t = await tokenRequest({ grant_type:'authorization_code', code:q.get('code'), client_id:cfg.clientId, code_verifier:saved.verifier });
    if (saved.alt && tok){
      if (t.charId === tok.charId){ toast(`${t.charName} is already your main character. On the CCP page, switch account to pick the other character.`, true); return; }
      alts = alts.filter(a => a.charId !== t.charId).concat([t]); saveAlts();
      toast('Character added: ' + t.charName);
    } else {
      switchTabChar(t.charId, t);
      toast('Logged in: ' + tok.charName + ' (in this tab)');
    }
    if (!saved.alt){ cfg.wpOk = hasScope(t, WP_SCOPE); delete cfg.wantWaypoint; saveCfg(); }
    try{ localStorage.removeItem('whmap.loginWp'); localStorage.removeItem('whmap.wpTried'); }catch(e){}
    let pend = null; try{ pend = JSON.parse(sessionStorage.getItem('whmap.pendDest') || 'null'); sessionStorage.removeItem('whmap.pendDest'); }catch(e){}
    if (pend && Date.now() - pend.t < 10 * 60e3){ if (hasScope(tok, WP_SCOPE)) setTimeout(() => setDestination(pend.id, pend.add, pend.mode), 1500); else setTimeout(wpHelp, 1500); }
    if (jbAsk && !saved.alt){
      if (jbAllowed(tok)){ cfg.wantJb = true; saveCfg(); setTimeout(() => loadJumpBridges(true), 1500); }
      else { delete cfg.wantJb; jbOn = false; cfg.showJb = false; saveCfg(); renderJbBtn(); setTimeout(jbHelp, 1500); }
    }
  }
  catch(e){ toast(e.message, true); }
}
async function ensureToken(){
  if (!tok) throw new Error('Not logged in');
  if (Date.now() < tok.exp - 60000) return;
  await withLock('whmap-tok-' + tok.charId, async () => {
    const latest = store.get(CK.tok + tok.charId, null);          // un autre onglet l'a peut-être déjà renouvelé
    if (latest && latest.exp > tok.exp) tok = latest;
    if (Date.now() < tok.exp - 60000) return;
    tok = await tokenRequest({ grant_type:'refresh_token', refresh_token:tok.refresh_token, client_id:cfg.clientId });
    saveTok();
  });
}
async function withLock(name, fn){
  if (navigator.locks && navigator.locks.request) return navigator.locks.request(name, fn);
  return fn();
}
async function ensureAltToken(a){
  if (Date.now() < a.exp - 60000) return;
  await withLock('whmap-tok-' + a.charId, async () => {
    if (Date.now() < a.exp - 60000) return;
    Object.assign(a, await tokenRequest({ grant_type:'refresh_token', refresh_token:a.refresh_token, client_id:cfg.clientId }));
    saveAlts();
  });
}
async function esiAs(a, path){
  await ensureAltToken(a);
  const r = await fetch(ESI + path, { headers:{ Accept:'application/json', Authorization:'Bearer ' + a.access_token }, cache:'no-store' });
  if (r.status === 401 || r.status === 403) throw new Error('Login refused by CCP (' + r.status + ')');
  if (!r.ok) throw new Error('ESI ' + r.status);
  return r.json();
}
/* Droit de suivre plusieurs personnages : toujours en local et pour le propriétaire, sinon accordé dans « Accès » */
const canMulti = () => !shared() || myRole === 'owner' || myMulti;
function logout(){
  if (fb && shared() && !(locked() && lockState !== 'ok')) remote('DELETE', `pilots/${fb.uid}`);
  if (tok){ [CK.tok, CK.fb].forEach(k => store.del(k + tok.charId)); if (store.get('whmap.lastChar', null) === tok.charId) store.del('whmap.lastChar'); }
  sess.del('whmap.tabChar');
  liveClose(); tok = null; fb = null; tabChar = null; slot = { mapOwner:'' }; me = { current:null, alts:{} }; alts = [];
  stopTracking(); map = normalize(store.get(K.map, null)); connectShared(); renderAll();
}
/* Lie cet onglet à un personnage (déjà connecté dans le navigateur, ou qui vient de se connecter) puis recharge l'état */
function switchTabChar(charId, newTok){
  if (newTok) store.set(CK.tok + charId, newTok);
  sess.set('whmap.tabChar', String(charId)); store.set('whmap.lastChar', charId);
  tabChar = charId;
  tok = store.get(CK.tok + charId, null);
  fb = store.get(CK.fb + charId, null);
  me = store.get(CK.me + charId, null) || { current:null }; if (!me.alts) me.alts = {};
  alts = (store.get(CK.alts + charId, null) || []).filter(a => a.charId !== charId);
  slot = loadSlot(charId);
  pilot.online = false; pilot.ship = ''; pilot.shipType = ''; pilot.shipTypeId = 0; lastOnlineCheck = 0; lastShipCheck = 0;
  for (const k in altState) delete altState[k];
}
