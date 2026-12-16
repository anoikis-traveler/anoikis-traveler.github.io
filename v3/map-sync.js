/* Anoikis Traveler · Map v3 · map-sync.js
   Shared map server: cloud login, live connection, writes, Global view, connectShared, wormhole data.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';


/* =========================================================
   Stockage : local ou partagé (Firebase Realtime Database, REST + flux)
   ========================================================= */
const cloudReady = () => !!(cfg.cloud && (cfg.cloud.live || (cfg.cloud.worker && cfg.cloud.db && cfg.cloud.apiKey)));
const liveMode = () => !!(cfg.cloud && cfg.cloud.live);
let overviewCheck = 0;
let myRole = 'owner';                     // owner | edit | view
const shared = () => !overview && cloudReady() && !!fb && !!slot.mapOwner && !demoMode;
const dbRoot = () => cfg.cloud.db.replace(/\/+$/, '');
const mapBase = () => `${dbRoot()}/maps/${slot.mapOwner}`;
const cacheKey = () => shared() ? 'whmap.cache.' + slot.mapOwner : K.map;
const remotePath = p => p.startsWith('pilots') ? p : 'data/' + p;
/* ---------- Site lock (site.json next to index.html): only the owner's map exists on this site ---------- */
let SITE_LOCK = null, lockState = 'out';   // out (not logged in) · pending · ok · noaccess
const locked = () => !!SITE_LOCK && !demoMode;
const canEdit = () => !overview && (!locked() || lockState === 'ok') && (!shared() || myRole !== 'view');
let streams = [], persistT = null, renderT = null, reconnectT = null, roToast = 0;
function persistLocal(){ if (overview) return; if (locked() && (!shared() || lockState !== 'ok')) return; clearTimeout(persistT); persistT = setTimeout(() => { if (!demoMode) store.set(cacheKey(), map); }, 300); }
function scheduleRender(){ clearTimeout(renderT); renderT = setTimeout(renderAll, 60); }
function setAt(obj, parts, val){
  if (!parts.length) return val;
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++){ if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {}; o = o[parts[i]]; }
  const last = parts[parts.length - 1];
  if (val === null || val === undefined) delete o[last]; else o[last] = val;
  return obj;
}

/* ---------- Connexion sécurisée : EVE → serveur Cloudflare → jeton Firebase ---------- */
async function cloudLogin(){
  if (!cloudReady() || !tok) return false;
  if (liveMode()){
    liveClose(); await liveOpen();
    fb = { live:true, uid:live.uid, name:live.name, exp:Date.now() + 365 * 864e5 };
    store.set(CK.fb + tok.charId, fb);
    if (!slot.mapOwner && !SITE_LOCK) slot.mapOwner = fb.uid;
    saveCfg();
    fbReq('PUT', `maps/${fb.uid}/ownerName`, fb.name).catch(() => {});
    $('#btnAccess').hidden = false;
    return true;
  }
  await ensureToken();
  let r, j;
  try{ r = await fetch(cfg.cloud.worker.replace(/\/+$/, '') + '/token', { method:'POST', headers:{ Authorization:'Bearer ' + tok.access_token } }); }
  catch(e){ throw new Error('Access server unreachable: check its address in Settings.'); }
  try{ j = await r.json(); }catch(e){ j = {}; }
  if (!r.ok) throw new Error('Access server: ' + (j.error || ('error ' + r.status)));
  const s2 = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${encodeURIComponent(cfg.cloud.apiKey)}`,
    { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ token:j.token, returnSecureToken:true }) });
  const sj = await s2.json().catch(() => ({}));
  if (!s2.ok) throw new Error('Firebase refused the connection: check the Web API key and that Authentication is enabled (' + ((sj.error && sj.error.message) || s2.status) + ').');
  fb = { idToken:sj.idToken, refresh:sj.refreshToken, exp:Date.now() + Number(sj.expiresIn || 3600) * 1000, uid:j.uid, name:j.name };
  store.set(CK.fb + tok.charId, fb);
  if (!slot.mapOwner && !SITE_LOCK) slot.mapOwner = fb.uid;
  saveCfg();
  fbReq('PUT', `maps/${fb.uid}/ownerName`, fb.name).catch(() => {});
  $('#btnAccess').hidden = false;
  return true;
}
async function ensureFb(){
  if (!fb) throw new Error('Not connected to sharing');
  if (liveMode()){
    if (tok && live.uid && live.uid !== 'eve-' + tok.charId) liveClose();
    await liveOpen();
    if (live.uid !== fb.uid || !fb.live){ fb = { live:true, uid:live.uid, name:live.name, exp:Date.now() + 365 * 864e5 }; if (tok) store.set(CK.fb + tok.charId, fb); }
    return;
  }
  if (Date.now() < fb.exp - 120000) return;
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(cfg.cloud.apiKey)}`,
    { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:fb.refresh }) });
  if (!r.ok){ fb = null; if (tok) store.del(CK.fb + tok.charId); throw new Error('Sharing session expired, log in with EVE again.'); }
  const j = await r.json();
  fb.idToken = j.id_token; fb.refresh = j.refresh_token; fb.exp = Date.now() + Number(j.expires_in || 3600) * 1000;
  if (tok) store.set(CK.fb + tok.charId, fb);
}
async function fbReq(method, path, body){
  await ensureFb();
  if (liveMode()) return liveCall(method, path, body);
  const r = await fetch(`${dbRoot()}/${path}.json?auth=${encodeURIComponent(fb.idToken)}`,
    { method, headers:{ 'Content-Type':'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok){ const e = new Error('Firebase ' + r.status); e.status = r.status; throw e; }
  return r.json();
}
/* ---------- Live server (Cloudflare Durable Object): one WebSocket per tab, replaces Firebase ---------- */
const live = { ws:null, ready:null, uid:'', name:'', seq:0, wait:new Map(), sub:null, onEv:null, backoff:1000, byUs:false, pingT:null };
window.addEventListener('at-entry', () => {
  const ws = live.ws, visit = window.atVisit?.();
  if (visit && ws?.readyState === 1) liveSend({ op:'visit', from:'traveler', visit }, ws).catch(() => {});
});
function liveOpen(){
  if (live.ready) return live.ready;
  live.ready = new Promise(async (res, rej) => {
    let ws, opened = false;
    try{ await ensureToken(); ws = new WebSocket(cfg.cloud.live.replace(/\/+$/, '').replace(/^http/, 'ws') + '/ws'); }
    catch(e){ live.ready = null; return rej(new Error('Live server unreachable: check its address.')); }
    live.ws = ws;
    ws.onopen = async () => {
      opened = true;
      try{
        const a = await liveSend({ op:'auth', visit:window.atVisit?.(), token:tok.access_token }, ws);
        live.uid = a.uid; live.name = a.name; live.backoff = 1000;
        clearInterval(live.pingT);
        let lastAffiliation = Date.now();
        live.pingT = setInterval(() => {
          if (ws.readyState !== 1) return;
          try{ ws.send('ping'); }catch(e){}
          if (Date.now() - lastAffiliation < 13 * 60e3) return;
          lastAffiliation = Date.now();
          liveSend({ op:'refreshChainAffiliation' }, ws).catch(() => {});
        }, 45000);
        res();
        if (live.sub) liveSend({ op:'sub', map:live.sub }).catch(liveSubFail);
      }catch(e){ if (live.ws === ws){ live.ws = null; live.ready = null; } rej(new Error('Live server refused the login: ' + e.message)); try{ ws.close(); }catch(x){} }
    };
    ws.onmessage = ev => {
      if (ev.data === 'pong') return;
      let m; try{ m = JSON.parse(ev.data); }catch(e){ return; }
      if (m.id != null){ const w = live.wait.get(m.id); if (w){ live.wait.delete(m.id); m.ok ? w.res(m) : w.rej(Object.assign(new Error(m.error || 'Refused'), { status:m.status })); } return; }
      if (m.ev === 'globalChainChanged'){
        if (overview && overviewAllowed(m.owner)) queueOverviewRefresh(overview, m.owner);
        return;
      }
      if (m.ev === 'globalChainsRevoked'){ loseOverview(); return; }
      if (m.ev === 'chainRevoked'){ liveSubFail({ status:403 }); return; }
      if (m.ev && live.onEv) live.onEv(m);
    };
    ws.onclose = () => {
      clearInterval(live.pingT);
      for (const [id, w] of live.wait){ if (w.ws === ws){ live.wait.delete(id); w.rej(Object.assign(new Error('Connection lost'), { status:0 })); } }
      if (live.ws === ws){ live.ws = null; live.ready = null; }
      if (!opened) rej(new Error('Live server unreachable: check its address.'));
      if (live.byUs === ws) return;
      if (live.sub && !live.ws){
        setSync('err', 'Sharing: reconnecting…');
        const d = live.backoff; live.backoff = Math.min(30000, live.backoff * 2);
        setTimeout(() => { if (live.sub && !live.ws) liveOpen().catch(() => {}); }, d);
      }
    };
  });
  return live.ready;
}
function liveSend(msg, wsArg){
  const ws = wsArg || live.ws;
  return new Promise((res, rej) => {
    if (!ws || ws.readyState !== 1) return rej(Object.assign(new Error('Not connected'), { status:0 }));
    const id = ++live.seq; live.wait.set(id, { res, rej, ws });
    ws.send(JSON.stringify({ ...msg, id }));
    setTimeout(() => { if (live.wait.has(id)){ live.wait.delete(id); rej(Object.assign(new Error('No answer from the live server'), { status:0 })); } }, 20000);
  });
}
async function liveCall(method, path, body){
  await liveOpen();
  const op = method === 'GET' ? 'get' : method === 'PUT' ? 'put' : method === 'PATCH' ? 'patch' : 'del';
  const r = await liveSend({ op, path, data:body });
  return op === 'get' ? (r.data ?? null) : (body ?? null);
}
function liveSubFail(e){
  if (e?.status !== 403) return;
  live.sub = null; live.onEv = null;
  clearTimeout(persistT);
  store.del(cacheKey());
  map = emptyMap(); sel = null; lastSelKey = '';
  lockState = 'noaccess';
  setSync('err', 'Access removed');
  renderLock(); renderAll();
  toast('You no longer have access to this map.', true);
  slot.mapOwner = ''; saveCfg();
  connectShared().then(() => { renderAll(); center(); }).catch(() => {});

}
function liveClose(){
  live.sub = null; live.onEv = null;
  if (live.ws){ live.byUs = live.ws; try{ live.ws.close(); }catch(e){} }
  live.ws = null; live.ready = null; live.uid = '';
}
async function remote(method, path, body){
  if (!shared()) return;
  try{ await fbReq(method, `maps/${slot.mapOwner}/${remotePath(path)}`, body); }
  catch(e){
    if (e.status === 401 || e.status === 403){ setSync('err', 'Write refused'); toast(myRole === 'view' ? 'You have read-only access to this map.' : 'The database refused the change: your access may have been removed.', true); }
    else {
      setSync('err', 'Sharing: write error');
      // sans ce message, une modification refusée par le serveur semble enregistrée puis disparaît au rechargement
      if (!path.startsWith('pilots')) toast('Not saved on the shared map' + (e.message ? ': ' + e.message : '') + '. Try again in a moment.', true);
    }
  }
}
function readOnlyToast(){ if (locked() && lockState !== 'ok') return; if (Date.now() - roToast > 4000){ roToast = Date.now(); toast('Read only: the map owner has not given you the right to edit it.', true); } }
/* Écrit une valeur (null = supprimer) localement et dans la base partagée */
function put(path, val){
  if (!canEdit() && !path.startsWith('pilots')){ readOnlyToast(); return; }
  setAt(map, path.split('/'), val === undefined ? null : JSON.parse(JSON.stringify(val)));
  persistLocal(); scheduleRender();
  if (val === null || val === undefined) remote('DELETE', path); else remote('PUT', path, val);
}
function patch(path, obj){
  if (!canEdit()){ readOnlyToast(); return; }
  const parts = path.split('/');
  let o = map; for (const p of parts){ if (typeof o[p] !== 'object' || o[p] === null) o[p] = {}; o = o[p]; }
  Object.assign(o, JSON.parse(JSON.stringify(obj)));
  persistLocal(); scheduleRender();
  remote('PATCH', path, obj);
}
function setSync(state, text){ const s = $('#syncState'); s.className = 'sync' + (state ? ' ' + state : ''); s.textContent = text;
  s.title = 'Sharing status';
}
const liveLabel = () => map.title ? `${map.title}${myRole === 'view' ? ' · read only' : ''} · live` : myRole === 'view' ? 'Read only · live' : (myRole === 'owner' ? 'Shared · live' : (mapOwnerName || 'an ally') + '\'s map · live');
let mapOwnerName = '';


function renderOverviewWidget(){
  const allowed = !!fb && SITE_CHARS.includes(fb.uid) && overviewUid === fb.uid;
  $('#globalChainWidget').hidden = !allowed;
  $('#adminMenu').hidden = !allowed;
  if (!allowed){
    $('#hm-admin').hidden = true;
    $('#adminToggle').setAttribute('aria-expanded', 'false');
  }
  $('#globalChainFilter').hidden = !overview;
  $('#globalChainToggle').textContent = overview ? 'Single map' : 'All chains';
  const status = $('#globalChainStatus');
  status.hidden = !overview;
  if (!overview) status.textContent = '';
}
function clearOverview(revoked){
  if (!overview) return;
  clearTimeout(overview.timer);
  clearInterval(overview.interval);
  overview = null;
  map = emptyMap(); sel = null; lastSelKey = '';
  if (!revoked && live.ws?.readyState === 1) liveSend({ op:'stopGlobalChains' }).catch(() => {});
}
function loseOverview(){
  clearOverview(true);
  overviewUid = ''; renderOverviewWidget();
  renderAll();
  connectShared().then(() => { renderAll(); center(); }).catch(() => {});
}
async function openOverview(check){
  const uid = fb.uid;
  let rows;
  try{ ({ data:rows } = await liveSend({ op:'globalChains' })); rows = (rows || []).filter(r => overviewAllowed(r.owner)); }
  catch(e){
    if (e.status === 403 && check === overviewCheck){ overviewUid = ''; renderOverviewWidget(); }
    return false;
  }
  if (check !== overviewCheck || fb?.uid !== uid) return false;
  overviewUid = uid;
  if (overviewChoice === 'single'){
    liveSend({ op:'stopGlobalChains' }).catch(() => {});
    renderOverviewWidget();
    return false;
  }
  clearTimeout(persistT);
  const state = { rows, maps:new Map(), selected:'', pending:new Set(), full:false, timer:null, interval:null, busy:false };
  overview = state;
  map = emptyMap(); sel = null; lastSelKey = '';
  myRole = 'view'; myMulti = false; lockState = 'ok';
  $('#btnAccess').hidden = false;
  renderOverviewWidget(); renderLock();
  setSync('', 'Loading all chains…');
  $('#globalChainStatus').textContent = 'Loading chains…';
  state.interval = setInterval(() => queueOverviewRefresh(state), 45000);
  await refreshOverview(state, rows);
  return true;
}
/* Global view: only the maps of my own characters, the site map, and the maps whose owner gave me access (Access) */
const overviewAllowed = o => !!fb && (o === fb.uid || (SITE_LOCK && o === SITE_LOCK.owner) || SITE_CHARS.includes(o) || !!(myAccess && myAccess[o]));
function queueOverviewRefresh(state, owner){
  if (owner && state.maps.has(owner)) state.pending.add(owner);
  else state.full = true;
  if (state.timer || state.busy) return;
  state.timer = setTimeout(() => {
    state.timer = null;
    refreshOverview(state);
  }, 350);
}
async function refreshOverview(state, initialRows){
  if (overview !== state || state.busy) return;
  state.busy = true;
  const full = !!initialRows || state.full;
  state.full = false;
  const pending = state.pending;
  state.pending = new Set();
  try{
    await liveOpen();
    const rows = (initialRows || (full ? (await liveSend({ op:'globalChains' })).data : state.rows) || []).filter(r => overviewAllowed(r.owner));
    const targets = full ? rows : rows.filter(row => pending.has(row.owner));
    const maps = new Map(state.maps);
    for (let i = 0; i < targets.length; i += 6){
      await Promise.all(targets.slice(i, i + 6).map(async row => {
        if (overview !== state) return;
        try{
          const reply = await liveSend({ op:'globalChain', map:row.owner });
          maps.set(row.owner, normalize(reply.data));
        }catch(e){ if (e.status !== 404) throw e; maps.delete(row.owner); }
      }));
      if (overview !== state) return;
    }
    const first = !state.ready;
    state.rows = rows.filter(row => maps.has(row.owner));
    state.maps = new Map(state.rows.map(row => [row.owner, maps.get(row.owner)]));
    state.ready = true;
    redrawOverview(state, first);
  }catch(e){
    if (overview !== state) return;
    if (e.status === 403){ loseOverview(); return; }
    $('#globalChainStatus').textContent = 'Could not refresh chains. Retrying…';
    setSync('err', 'Global map · reconnecting');
  }finally{
    state.busy = false;
    if (overview === state && (state.full || state.pending.size) && !state.timer){
      state.timer = setTimeout(() => { state.timer = null; refreshOverview(state); }, 350);
    }
  }
}
function overviewBounds(nodes){
  return nodes.reduce((b, n) => ({
    left:Math.min(b.left,n.x), right:Math.max(b.right,n.x + NW),
    top:Math.min(b.top,n.y), bottom:Math.max(b.bottom,n.y + NH)
  }), { left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity });
}
function combineOverviewChains(chains){
  const merged = emptyMap();
  const groups = chains.map(chain => {
    const nodes = Object.values(chain.nodes).filter(n => n && Number.isFinite(n.x) && Number.isFinite(n.y));
    return { chain, nodes, bounds:overviewBounds(nodes) };
  }).filter(group => group.nodes.length);
  const columns = Math.max(1, Math.ceil(Math.sqrt(groups.length)));
  const gap = 240;
  let top = 0;
  for (let i = 0; i < groups.length; i += columns){
    let left = 0, height = 0;
    for (const { chain, nodes, bounds } of groups.slice(i, i + columns)){
      for (const n of nodes){
        if (!Object.hasOwn(merged.nodes, n.id)) merged.nodes[n.id] = { ...n, x:n.x - bounds.left + left, y:n.y - bounds.top + top };
      }
      for (const link of Object.values(chain.links)){
        if (link && !Object.hasOwn(merged.links, link.id)) merged.links[link.id] = link;
      }
      left += bounds.right - bounds.left + gap;
      height = Math.max(height, bounds.bottom - bounds.top);
    }
    top += height + gap;
  }
  return merged;
}
function redrawOverview(state, refit){
  const ownerSelect = $('#globalChainOwner');
  const rows = [...state.rows].sort((a,b) => a.name.localeCompare(b.name) || a.owner.localeCompare(b.owner));
  if (state.selected && !state.maps.has(state.selected)){ state.selected = ''; refit = true; }
  const options = JSON.stringify(rows);
  if (ownerSelect.dataset.options !== options){
    ownerSelect.replaceChildren(new Option('All owners', ''), ...rows.map(row => new Option(row.title ? row.name + ' · ' + row.title : row.name, row.owner)));
    ownerSelect.dataset.options = options;
  }
  ownerSelect.value = state.selected;
  if (state.selected){
    const chain = state.maps.get(state.selected);
    map = { ...emptyMap(), nodes:chain.nodes, links:chain.links };
  }else{
    map = combineOverviewChains(rows.map(row => state.maps.get(row.owner)));
  }
  if (refit){ sel = null; lastSelKey = ''; }
  const systems = Object.values(map.nodes).filter(n => n && isJ(n.cls)).length;
  $('#globalChainStatus').textContent = systems + ' wormhole systems · read only';
  setSync('on', 'Global chains · live');
  renderAll();
  if (refit) fitOverview();
}
function fitOverview(){
  const nodes = Object.values(map.nodes).filter(n => n && Number.isFinite(n.x) && Number.isFinite(n.y));
  const rect = svg.getBoundingClientRect();
  if (!nodes.length || !rect.width || !rect.height) return;
  const { left, right, top, bottom } = overviewBounds(nodes);
  const scale = Math.min(1, rect.width * .86 / Math.max(1,right-left), rect.height * .82 / Math.max(1,bottom-top));
  view = { x:rect.width / 2 - (left + right) * scale / 2, y:rect.height / 2 - (top + bottom) * scale / 2, k:scale };
  applyView();
}

async function connectShared(){
  const check = ++overviewCheck;
  $('#hostileExitNotice').hidden = true;
  clearOverview(false);
  if (!fb || (overviewUid && overviewUid !== fb.uid)){ overviewUid = ''; overviewChoice = 'global'; }
  renderOverviewWidget();
  streams.forEach(e => e.close()); streams = []; clearTimeout(reconnectT);
  if (locked() && fb && tok){
    try{ await ensureFb(); }catch(e){ toast(e.message, true); setSync('err', 'Sharing: log in again'); lockState = 'out'; renderLock(); return; }
    const mo = await lockResolve();
    if (check !== overviewCheck) return;
    if (mo) slot.mapOwner = mo;
    if (liveMode() && SITE_CHARS.includes(fb.uid) && await openOverview(check)) return;
    if (check !== overviewCheck) return;
    if (!mo){ lockState = 'noaccess'; map = emptyMap(); $('#btnAccess').hidden = true; setSync('err', 'No access'); renderLock(); renderAll(); return; }
    slot.mapOwner = mo;
  }
  $('#btnAccess').hidden = !(cloudReady() && fb);
  if (!shared()){ lockState = tok ? 'pending' : 'out'; renderLock(); if (locked()){ map = emptyMap(); setSync('', tok ? 'Opening your map' : 'Log in to open your map'); return; } myRole = 'owner'; setSync('', demoMode ? 'Demo' : (cloudReady() && !tok ? 'Local map · log in' : 'Local map')); return; }
  try{ await ensureFb(); }catch(e){ toast(e.message, true); setSync('err', 'Sharing: log in again'); return; }
  map = normalize(store.get(cacheKey(), null));
  setSync('', 'Connecting to sharing…');
  // Rôle sur la carte affichée
  myMulti = false;
  if (slot.mapOwner === fb.uid || (isSiteChar() && slot.mapOwner === SITE_LOCK.owner)){ myRole = 'owner'; if (slot.mapOwner !== fb.uid){ mapOwnerName = SITE_LOCK.ownerName || ''; lockState = 'ok'; connectShared.retry = 0; } else { mapOwnerName = fb.name; lockState = 'ok'; connectShared.retry = 0; if (locked() && fb.uid !== SITE_LOCK.owner){ remote('PUT', 'ownerName', fb.name); if (isSiteChar()) shareWithMyChars().catch(() => {}); } } }
  else {
    try{
      const acl = await fbReq('GET', `maps/${slot.mapOwner}/acl/${fb.uid}`);
      if (!acl){ throw Object.assign(new Error('x'), { status:403 }); }
      myRole = acl.role === 'edit' ? 'edit' : 'view';
      myMulti = acl.multi === true;
      mapOwnerName = await fbReq('GET', `maps/${slot.mapOwner}/ownerName`).catch(() => '') || '';
      lockState = 'ok'; connectShared.retry = 0;
    }catch(e){
      if (SITE_LOCK){ delete myAccess[slot.mapOwner]; slot.mapOwner = ''; saveCfg(); if ((connectShared.retry = (connectShared.retry || 0) + 1) < 3) return connectShared(); lockState = 'noaccess'; map = emptyMap(); setSync('err', 'No access'); renderLock(); renderAll(); return; }
      toast('You no longer have access to this map. Back to your own map.', true);
      slot.mapOwner = fb.uid; saveCfg(); return connectShared();
    }
  }
  renderLock();
  let firstData = true;
  const open = (sub, apply) => {
    if (liveMode()){
      live.onEv = m => {
        if (m.ev === 'put') apply(m.path, m.data);
        persistLocal(); scheduleRender();
        if (live.sub) setSync('on', liveLabel());   // not after "Access removed"
      };
      live.sub = slot.mapOwner;
      liveSend({ op:'sub', map:slot.mapOwner }).catch(liveSubFail);
      streams.push({ close(){ if (live.sub){ live.sub = null; live.onEv = null; liveSend({ op:'unsub' }).catch(() => {}); } } });
      return;
    }
    const es = new EventSource(`${mapBase()}${sub ? '/' + sub : ''}.json?auth=${encodeURIComponent(fb.idToken)}`);
    es.addEventListener('put', ev => { const { path, data } = JSON.parse(ev.data); apply(path, data); setSync('on', liveLabel()); persistLocal(); scheduleRender(); });
    es.addEventListener('patch', ev => {
      const { path, data } = JSON.parse(ev.data);
      for (const k in data) apply((path === '/' ? '' : path) + '/' + k, data[k]);
      persistLocal(); scheduleRender();
    });
    es.addEventListener('cancel', () => { setSync('err', 'Access removed'); toast('The owner of this map removed your access.', true); streams.forEach(x => x.close()); });
    es.addEventListener('auth_revoked', () => { connectShared(); });
    es.onerror = () => setSync('err', 'Sharing: reconnecting…');
    streams.push(es);
  };
  const onData = (path, data) => {
    if (path === '/'){
      if (firstData && !data && myRole === 'owner'){
        const local = normalize(store.get(K.map, null));
        if (Object.keys(local.nodes).length){
          remote('PUT', 'nodes', local.nodes); remote('PUT', 'links', local.links);
          map.nodes = local.nodes; map.links = local.links; firstData = false;
          toast('Your local map was uploaded to your shared map.');
          return;
        }
      }
      firstData = false;
      const d = data || {};
      map.nodes = d.nodes || {}; map.links = d.links || {}; map.log = d.log || {}; map.exit = d.exit || null; map.enter = d.enter || null; map.chainNames = d.chainNames || null; map.probe = d.probe || {}; map.dellog = d.dellog || {}; map.title = d.title || ''; map.postit = d.postit || null; map.postits = d.postits || {};
    } else setAt(map, path.slice(1).split('/'), data);
    map = normalize(map);
  };
  const onPilots = (path, data) => {
    if (path === '/') map.pilots = data || {};
    else setAt(map.pilots, path.slice(1).split('/'), data);
    // our own record comes back stamped by the server: measure the gap between server time and this PC's clock
    const mineRec = map.pilots[fb.uid];
    if (mineRec && typeof mineRec.t === 'number' && (path === '/' || path.startsWith('/' + fb.uid))){ const off = mineRec.t - Date.now(); if (Math.abs(off) < 24 * 3600e3 && Math.abs(Date.now() - lastPilotPub) < 20000) srvOffset = off; }
  };
  // Pour un invité : suit son propre droit en direct (changement de droit ou retrait)
  let onAcl = null;
  if (myRole !== 'owner'){
    onAcl = (path, data) => {
      if (path === '/' && data) myMulti = data.multi === true;
      if (path === '/multi'){ const before = myMulti; myMulti = data === true; if (before !== myMulti){ toast(myMulti ? 'You can now track several characters on this map.' : 'Multi-character tracking was turned off for you on this map.'); publishPilot(true); renderPilot(); } }
      const role = path === '/' ? (data && data.role) : (path === '/role' ? data : undefined);
      if (path === '/' && !data){ setSync('err', 'Access removed'); toast('The owner of this map removed your access.', true); streams.forEach(x => x.close()); return; }
      if (role !== undefined){ const before = myRole; myRole = role === 'edit' ? 'edit' : 'view'; if (before !== myRole){ toast(myRole === 'edit' ? 'You can now edit this map.' : 'Your access is now read only.'); lastSelKey = ''; } }
    };
  }
  // ONE connection per tab when the database rules allow reading the whole map; otherwise the older 2-3 connections
  let single = liveMode();
  if (!single) try{ const r = await fetch(`${mapBase()}.json?shallow=true&auth=${encodeURIComponent(fb.idToken)}`); single = r.ok; }catch(e){}
  streamMode = single ? 'single' : 'legacy';
  if (single){
    open('', (path, data) => {
      if (path === '/'){ const d = data || {}; onData('/', d.data ?? null); onPilots('/', d.pilots ?? null); if (onAcl) onAcl('/', (d.acl || {})[fb.uid] ?? null); return; }
      const parts = path.slice(1).split('/'), head = parts[0];
      if (head === 'data' || head === 'pilots'){ const rest = '/' + parts.slice(1).join('/'); (head === 'data' ? onData : onPilots)(rest, data); }
      else if (head === 'acl' && onAcl){
        if (parts.length === 1) onAcl('/', (data || {})[fb.uid] ?? null);
        else if (parts[1] === fb.uid) onAcl('/' + parts.slice(2).join('/'), data);
      }
    });
  } else {
    open('data', onData); open('pilots', onPilots); if (onAcl) open(`acl/${fb.uid}`, onAcl);
  }
  // Renouvelle le jeton et les flux avant expiration (jetons Firebase : 1 h)
  if (!liveMode()) reconnectT = setTimeout(connectShared, Math.max(60000, fb.exp - Date.now() - 180000));
  publishPilot(true);
}

/* =========================================================
   Données de référence : types de trous et statics (Wanderer, licence MIT)
   ========================================================= */
/* Copy hosted by the site (v3/wh-data.json, built from Wanderer's files) first: raw.githubusercontent.com can be blocked by an extension
   or a network, and then every system showed its region instead of its statics. Wanderer stays the fallback. */
const whDataOk = d => d && d.types && d.systems && Object.keys(d.types).length > 20 && Object.keys(d.systems).length > 1000;
async function loadWhData(){
  const saved = store.get(K.data, null);
  if (whDataOk(saved) && Date.now() - saved.t < 7 * 864e5){ whData = { types:saved.types, systems:saved.systems, loaded:true }; scheduleRender(); return; }
  try{
    const own = await fetch('wh-data.json?v=1').then(r => r.ok ? r.json() : null).catch(() => null);
    if (whDataOk(own)){
      whData = { types:own.types, systems:own.systems, loaded:true };
      store.set(K.data, { t:Date.now(), types:own.types, systems:own.systems });
      scheduleRender(); return;
    }
    const [types, systems] = await Promise.all([
      fetch(DATA_URL + 'wormholes.json').then(r => { if (!r.ok) throw 0; return r.json(); }),
      fetch(DATA_URL + 'wormholeSystems.json').then(r => { if (!r.ok) throw 0; return r.json(); })
    ]);
    const t = {}, s = {};
    for (const w of types){ if (!w || !w.name) continue;
      t[w.name] = { dest:(w.dest || []).map(String), total:Number(w.total_mass) || 0, jump:Number(w.max_mass_per_jump) || 0,
                    life:parseFloat(w.lifetime) || 0, regen:Number(w.mass_regen) || 0, isStatic:!!w.static }; }
    for (const y of systems){ if (!y || !y.solarSystemID) continue;
      s[y.solarSystemID] = { st:y.statics || [], eff:y.effectName || null }; }
    whData = { types:t, systems:s, loaded:true };
    store.set(K.data, { t:Date.now(), types:t, systems:s });
    scheduleRender();
  }catch(e){
    if (whDataOk(saved)){ whData = { types:saved.types, systems:saved.systems, loaded:true }; }
    else { whData.error = true; }
    scheduleRender();
  }
}
