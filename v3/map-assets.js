/* Anoikis Traveler · Map v3 · map-assets.js
   Assets and Ansiblex jump bridges.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

const assetData = {};   // charId -> { name, t, bySys:{ sys: count }, err }
const assetChars = () => (tok ? [{ id:tok.charId, name:tok.charName, t:tok, ensure:ensureToken, get tk(){ return tok; } }] : [])
  .concat(canMulti() ? alts.map(a => ({ id:a.charId, name:a.charName, ensure:() => ensureAltToken(a), get tk(){ return a; } })) : []);
async function esiPages(tkObj, path){
  const out = []; let page = 1, pages = 1;
  do {
    const r = await fetch(`${ESI}${path}${path.includes('?') ? '&' : '?'}page=${page}`, { headers:{ Authorization:'Bearer ' + tkObj.access_token }, cache:'no-store' });
    if (!r.ok) throw Object.assign(new Error('ESI ' + r.status), { status:r.status });
    pages = Number(r.headers.get('X-Pages') || 1); out.push(...await r.json()); page++;
  } while (page <= pages && page <= 50);
  return out;
}
async function placeSystem(locId, type, tkObj){
  if (type === 'solar_system') return locId;
  if (type === 'station' || (locId >= 60000000 && locId < 64000000)){
    if (stationSys[locId] == null){ try{ stationSys[locId] = (await esi(`/universe/stations/${locId}/`)).system_id; store.set('whmap.stations', stationSys); }catch(e){ return null; } }
    return stationSys[locId];
  }
  if (locId >= 1e12){   // player structure (citadel…)
    if (structSys[locId] === undefined){
      if (!hasScope(tkObj, ST_SCOPE)) return null;
      try{ const r = await fetch(`${ESI}/universe/structures/${locId}/`, { headers:{ Authorization:'Bearer ' + tkObj.access_token } }); structSys[locId] = r.ok ? (await r.json()).solar_system_id : 0; }catch(e){ structSys[locId] = 0; }
      store.set('whmap.structs', structSys);
    }
    return structSys[locId] || null;
  }
  return null;
}
async function loadAssets(force){
  if (demoMode) return;
  for (const c of assetChars()){
    const cached = assetData[c.id] || store.get('whmap.assets.' + c.id, null);
    if (cached) assetData[c.id] = cached;
    if (!force && cached && Date.now() - cached.t < 60 * 60e3) continue;   // CCP refreshes assets once an hour
    try{
      await c.ensure();
      const tk = c.tk;
      if (!hasScope(tk, AS_SCOPE)){ assetData[c.id] = { name:c.name, t:Date.now(), bySys:{}, err:'scope' }; continue; }
      const list = await esiPages(tk, `/characters/${c.id}/assets/`);
      const byItem = {}; for (const a of list) byItem[a.item_id] = a;
      const bySys = {}, rootCache = {};
      for (const a of list){
        let x = a, guard = 0;
        while (x.location_type === 'item' && byItem[x.location_id] && guard++ < 10) x = byItem[x.location_id];
        if (x !== a) continue;   // count only top-level items (ships, containers, hangar stacks)
        const key = x.location_type + ':' + x.location_id;
        if (!(key in rootCache)) rootCache[key] = await placeSystem(x.location_id, x.location_type, tk);
        const sys = rootCache[key]; if (sys) bySys[sys] = (bySys[sys] || 0) + 1;
      }
      assetData[c.id] = { name:c.name, t:Date.now(), bySys };
      store.set('whmap.assets.' + c.id, assetData[c.id]);
    }catch(e){ assetData[c.id] = { ...(assetData[c.id] || { bySys:{} }), name:c.name, err:String(e.message || e) }; }
  }
  if (assetsOn) scheduleRender();
}
function assetsAt(sys){
  if (!assetsOn) return [];
  const ids = new Set(assetChars().map(c => String(c.id)));
  return Object.entries(assetData).filter(([id, d]) => ids.has(id) && d && d.bySys && d.bySys[sys]).map(([id, d]) => ({ name:d.name, n:d.bySys[sys] }));
}
/* Thera / Turnur and their exits are hidden while not connected to your chain, unless the player shows them */
function hubHidden(){
  const out = new Set();
  if (cfg.showHubs) return out;
  for (const h of HUB_IDS){
    if (!map.nodes[h]) continue;
    const st = hubState(h); if (st.inChain) continue;
    st.comp.forEach(id => { const n = map.nodes[id]; if (n && (n.scout || isHubId(id)) && String(id) !== String(me.current)) out.add(String(id)); });
  }
  return out;
}
function showHubs(on){
  cfg.showHubs = on; saveCfg(); const b = $('#btnHubs'); if (b) b.setAttribute('aria-pressed', String(!!on)); scheduleRender();
}
function renderAssetsBtn(){ const b = $('#btnAssets'); if (b) b.setAttribute('aria-pressed', String(assetsOn)); }
async function toggleAssets(){
  assetsOn = !assetsOn; cfg.showAssets = assetsOn; saveCfg(); renderAssetsBtn(); scheduleRender(); lastSelKey = '';
  if (!assetsOn) return;
  if (!tok){ toast('Log in with EVE to see your assets.', true); return; }
  toast('Loading your assets…');
  await loadAssets(false);
  const missing = assetChars().filter(c => assetData[c.id] && assetData[c.id].err === 'scope').map(c => c.name);
  const total = Object.values(assetData).reduce((s, d) => s + Object.keys((d && d.bySys) || {}).length, 0);
  if (missing.length) toast(`No permission to read assets for ${missing.join(', ')}: tick esi-assets.read_assets.v1 and esi-universe.read_structures.v1 in your EVE app, then Log out and log in again.`, true);
  else toast(`Assets found in ${total} system${total > 1 ? 's' : ''}. Only systems on the map show a 📦 badge.`);
}
/* ---------- Jump bridges (Ansiblex) your character can use, read from ESI ----------
   CCP's structure search returns the structures the character has docking rights on; every Ansiblex is
   named "FROM » TO - label". Kept in this browser only (never shared), refreshed once a day. */
const JB_TYPE = 35841;   // { t, char, charName, list:[{ a, b, an, bn, label }] }
const jbAllowed = t => hasScope(t, JB_SCOPE) && hasScope(t, ST_SCOPE);
// demo: a few sample bridges in Delve, never saved
let demoJb = null;
function demoJbList(){
  if (!demoJb){ demoJb = [['1DQ1-A', 'T5ZI-S'], ['1DQ1-A', 'NOL-M9'], ['T5ZI-S', 'J5A-IX'], ['NOL-M9', '49-U6U'], ['8WA-Z6', 'PUIG-F'], ['YZ9-F6', 'KBP7-G'], ['MJXW-P', 'Q-HESZ'], ['3-DMQT', '8WA-Z6']]
    .map(([an, bn]) => ({ a:sysIdByName(an), b:sysIdByName(bn), an, bn, label:'Demo bridge' })).filter(j => j.a && j.b); }
  return demoJb;
}
// bridges read for the character of this tab (never another character's list)
const jbOwn = () => (tok && jbData && jbData.char === tok.charId && Array.isArray(jbData.list)) ? jbData.list : [];
const jbList = () => !jbOn ? [] : demoMode ? demoJbList() : jbOwn();   // shown on the galaxy, used by CCP routes
// Set destination « Via jump bridges »: the character's bridges as soon as it has the permission, even with 🌉 JB off
const jbRouteList = () => demoMode ? jbList() : (jbOn || (tok && jbAllowed(tok))) ? jbOwn() : [];
const jbConnections = () => jbList().flatMap(j => [{ from:j.a, to:j.b }, { from:j.b, to:j.a }]);
function jbHelp(){
  toast('Jump bridges need two permissions in your EVE app: on developers.eveonline.com, tick esi-search.search_structures.v1 and esi-universe.read_structures.v1, save, then turn 🌉 JB on again.', true);
}
function renderJbBtn(){
  const b = $('#btnJb'); if (!b) return;
  const n = jbList().length;
  b.setAttribute('aria-pressed', String(jbOn));
  b.textContent = jbBusy ? '🌉 …' : '🌉 JB' + (jbOn && n ? ' ' + n : '');
  b.title = jbOn ? `Jump bridges shown and used for routes${jbData && jbData.t ? ` (${n}, read ${new Date(jbData.t).toLocaleString()} by ${jbData.charName || '?'})` : ''}. Click to hide.`
                 : 'Show the jump bridges (Ansiblex) your character can use, and use them for routes';
  b.classList.toggle('busy', jbBusy);
}
function jbChanged(){ renderJbBtn(); routeCache.clear(); window.dispatchEvent(new Event('anoikis:jb')); }
let galByName = null;
function sysIdByName(name){
  if (!galByName){
    const G = window.ANOIKIS_GALAXY; galByName = new Map();
    if (G) G.n.split('|').forEach((x, i) => galByName.set(x.toLowerCase(), G.id[i]));
  }
  return galByName.get(String(name || '').trim().toLowerCase()) || null;
}
async function loadJumpBridges(force){
  if (demoMode || jbBusy || !tok) return;
  if (!force && jbData && jbData.char === tok.charId && Date.now() - jbData.t < 24 * 3600e3){ jbChanged(); return; }
  if (!jbAllowed(tok)){ if (force) jbHelp(); return; }
  jbBusy = true; renderJbBtn(); window.dispatchEvent(new Event('anoikis:jb'));
  try{
    await ensureToken();
    const auth = { Accept:'application/json', Authorization:'Bearer ' + tok.access_token };
    const q = new URLSearchParams({ categories:'structure', search:' » ', strict:'false' });
    const r = await fetch(`${ESI}/characters/${tok.charId}/search/?${q}`, { headers:auth, cache:'no-store' });
    if (r.status === 401 || r.status === 403){ jbHelp(); return; }
    if (!r.ok) throw new Error('ESI ' + r.status);
    const ids = ((await r.json()) || {}).structure || [];
    const pairs = new Map();
    await pool(ids.slice(0, 3000).map(sid => async () => {
      try{
        const s = await fetch(`${ESI}/universe/structures/${sid}/`, { headers:auth, cache:'no-store' });
        if (!s.ok) return;
        const j = await s.json();
        if (j.type_id && Number(j.type_id) !== JB_TYPE) return;
        const m = /^(.+?)\s+»\s+(.+?)(?:\s+-\s+(.*))?$/.exec(String(j.name || '').trim()); if (!m) return;
        const a = Number(j.solar_system_id) || sysIdByName(m[1]), b = sysIdByName(m[2]);
        if (!a || !b || a === b) return;
        const key = Math.min(a, b) + '-' + Math.max(a, b);
        if (!pairs.has(key)) pairs.set(key, { a, b, an:m[1].trim(), bn:m[2].trim(), label:(m[3] || '').trim() });
      }catch(e){}
    }), 6);
    jbData = { t:Date.now(), char:tok.charId, charName:tok.charName, list:[...pairs.values()] };
    store.set('whmap.jb', jbData);
    try{ localStorage.removeItem('whmap.jbTried'); }catch(e){}
    const n = jbData.list.length;
    if (force || jbOn) toast(n ? `${n} jump bridge${n > 1 ? 's' : ''} found for ${tok.charName}. Shown on the 🌌 Galaxy map and used for routes.`
            : `No jump bridge found for ${tok.charName}: the character needs docking rights on your alliance's Ansiblex.`, !n);
  }catch(e){ toast('Could not load jump bridges: ' + (e.message || e), true); }
  finally{ jbBusy = false; jbChanged(); }
}
async function toggleJb(){
  if (demoMode){ jbOn = !jbOn; jbChanged(); return; }   // demo: sample bridges, nothing saved
  jbOn = !jbOn; cfg.showJb = jbOn; saveCfg(); jbChanged();
  if (!jbOn) return;
  if (!tok){ toast('Log in with EVE to load your jump bridges.', true); return; }
  if (!jbAllowed(tok)){
    // Never loop: if we already went to CCP for this and still have no permission, the EVE app lacks the scope
    let tried = 0; try{ tried = Number(localStorage.getItem('whmap.jbTried') || 0); }catch(e){}
    if (Date.now() - tried < 15 * 60e3){ jbHelp(); return; }
    try{ localStorage.setItem('whmap.jbTried', String(Date.now())); }catch(e){}
    toast('One-time step: CCP will ask you to allow structure search, to find your jump bridges. Redirecting…');
    setTimeout(() => login(false, true, true), 1500); return;
  }
  toast('Loading your jump bridges…');
  await loadJumpBridges(false);
}
