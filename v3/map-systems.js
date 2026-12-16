/* Anoikis Traveler · Map v3 · map-systems.js
   Systems, ESI, gate routes, trade hubs, marks, navigation, hub cards, activity, kills.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

const typeInfo = code => code && whData.types[String(code).toUpperCase()];
const destTxt = t => t && t.dest && t.dest.length ? t.dest.map(d => DEST_LABEL[d] || d.toUpperCase()).join('/') : '?';

/* =========================================================
   Classification des systèmes
   ========================================================= */
const CLASS = {
  HS:{label:'HS',color:'var(--hs)'}, LS:{label:'LS',color:'var(--ls)'}, NS:{label:'NS',color:'var(--ns)'},
  C1:{label:'C1',color:'var(--c1)'}, C2:{label:'C2',color:'var(--c2)'}, C3:{label:'C3',color:'var(--c3)'},
  C4:{label:'C4',color:'var(--c4)'}, C5:{label:'C5',color:'var(--c5)'}, C6:{label:'C6',color:'var(--c6)'},
  THERA:{label:'Thera',color:'var(--thera)'}, C13:{label:'C13',color:'var(--c13)'}, DRIFT:{label:'Drifter',color:'var(--drift)'},
  POCH:{label:'Pochven',color:'var(--poch)'}, '?':{label:'?',color:'var(--dim)'}
};
// The displayed security status determines the class, including low-sec below 0.05.
const displaySecurity = s => s > 0 && s < 0.05 ? 0.1 : Math.round((s ?? 0) * 10) / 10;
function classify(region, sec){
  const m = /^([A-K])-R\d/.exec(region || '');
  if (m) return ({A:'C1',B:'C2',C:'C3',D:'C4',E:'C5',F:'C6',G:'THERA',H:'C13',K:'DRIFT'})[m[1]] || '?';
  if (region === 'Pochven') return 'POCH';
  const s = displaySecurity(sec);
  if (s >= 0.5) return 'HS';
  if (s > 0) return 'LS';
  return 'NS';
}
const isJ = c => ['C1','C2','C3','C4','C5','C6','THERA','C13','DRIFT'].includes(c);
const isK = c => ['HS','LS','NS','POCH'].includes(c);
const isRealId = id => /^\d+$/.test(String(id));
/* Abyssal Deadspace (filament, Proving Grounds): ids 32xxxxxx. Never put on the map: the pilot comes back where they left */
const isAbyss = id => Number(id) >= 32000000 && Number(id) < 33000000;

/* =========================================================
   ESI
   ========================================================= */
// Public universe data only. Private character responses are never shared or cached.
const publicEsiPending = new Map();
async function esi(path, auth){
  if (auth) return fetchMapEsi(path,true);
  if (cache.has(path)){
    const value=cache.get(path);
    cache.delete(path); cache.set(path,value);
    return value;
  }
  if (publicEsiPending.has(path)) return publicEsiPending.get(path);
  const request=fetchMapEsi(path,false);
  publicEsiPending.set(path,request);
  try{
    const value=await request;
    if (cache.size>=1024) cache.delete(cache.keys().next().value);
    cache.set(path,value);
    return value;
  }finally{ publicEsiPending.delete(path); }
}
async function fetchMapEsi(path,auth){
  const headers = { 'Accept':'application/json' };
  if (auth){ await ensureToken(); headers.Authorization = 'Bearer ' + tok.access_token; }
  const r = await fetch(ESI + path, { headers, cache: auth ? 'no-store' : 'default' });
  if (!r.ok) throw new Error('ESI ' + r.status + ' on ' + path);
  return r.json();
}
async function systemInfo(id){
  if (demoMode && DEMO_SYS[id]) return { ...DEMO_SYS[id], id, stargates:[] };
  const s = await esi(`/universe/systems/${id}/`);
  const c = await esi(`/universe/constellations/${s.constellation_id}/`);
  const g = await esi(`/universe/regions/${c.region_id}/`);
  return { id, name:s.name, sec:s.security_status, region:g.name, cls:classify(g.name, s.security_status), stargates:s.stargates || [] };
}
async function gateConnected(a, b){
  const na = map.nodes[a], nb = map.nodes[b];
  if (!na || !nb || isJ(na.cls) || isJ(nb.cls) || !na.stargates || !na.stargates.length) return false;
  for (const sg of na.stargates){
    try{ const g = await esi(`/universe/stargates/${sg}/`); if (g.destination && g.destination.system_id == b) return true; }catch(e){}
  }
  return false;
}   // les routes par portes ne changent pas : cache permanent
let gateSaveT = null;
let routeFails = 0, esiPauseUntil = 0;
function requestGateRoute(origin, dest, body){
  return fetch(`${ESI_ROOT}/route/${origin}/${dest}`, { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Compatibility-Date':'2025-09-30' }, body:JSON.stringify(body) });
}
async function saferDestinationRoute(origin, dest){
  const response = await requestGateRoute(origin, dest, { preference:'Safer' });
  if (!response.ok) throw new Error('EVE could not calculate the safer route (HTTP ' + response.status + ').');
  const data = await response.json();
  return Array.isArray(data) ? data : data.route || data.systems;
}
async function routeJumps(origin, dest, pref){
  if (demoMode) return null;   // demo systems carry made-up ids (d1, dt3…): nothing is asked to CCP in demo
  if (!/^\d+$/.test(String(origin)) || !/^\d+$/.test(String(dest))) return null;
  if (String(origin) === String(dest)) return 0;
  const safe = pref === 'safe', nohub = pref === 'nohub';
  if (nohub && (String(origin) === String(HUB.turnur.id) || String(dest) === String(HUB.turnur.id))) return null;
  const jbc = jbConnections();   // your jump bridges, when turned on: CCP's route then uses them like gates
  const tag = (safe ? 's:' : nohub ? 'n:' : '') + (jbc.length ? 'jb' + (jbData && jbData.t) + ':' : '');
  const key = tag + origin + '>' + dest;
  if (key in gateStore) return gateStore[key];
  if (routeCache.has(key)) return routeCache.get(key);
  let ids = null, hardFail = false;
  for (let attempt = 0; attempt < 3 && !ids && !hardFail; attempt++){
    if (Date.now() < esiPauseUntil) await new Promise(res => setTimeout(res, esiPauseUntil - Date.now()));
    if (attempt) await new Promise(res => setTimeout(res, 1000 * attempt));
    try{
      const body = { preference:safe ? 'Safer' : 'Shorter' }; if (nohub) body.avoid_systems = [HUB.turnur.id];
      if (jbc.length) body.connections = jbc;
      const r = await requestGateRoute(origin, dest, body);
      const remain = Number(r.headers.get('X-ESI-Error-Limit-Remain'));
      if (r.status === 420 || (remain && remain < 20)) esiPauseUntil = Date.now() + 60000;   // CCP is about to block us: stop for a minute
      if (r.ok){ const j = await r.json(); ids = Array.isArray(j) ? j : (j.route || j.systems || null); }
      else if (r.status >= 400 && r.status < 500 && r.status !== 420 && r.status !== 429) hardFail = true;   // a refused request is never retried
    }catch(e){}
  }
  if (hardFail){ routeCache.set(key, null); routeFails++; return null; }
  if (nohub && Array.isArray(ids) && ids.map(Number).includes(HUB.turnur.id)) ids = null;   // CCP ignored the avoid list: not a valid answer
  const n = Array.isArray(ids) ? Math.max(0, ids.length - 1) : null;
  if (n == null){ routeFails++; return null; }   // a failure is never remembered: next calculation asks again
  routeCache.set(key, n);
  // jump bridges change: only gate-only routes are kept for good
  if (n != null && !jbc.length){ gateStore[key] = n; gateStore[tag + dest + '>' + origin] = n; clearTimeout(gateSaveT); gateSaveT = setTimeout(() => store.set('whmap.gates', gateStore), 1000); }
  return n;
}
/* Lance des calculs en parallèle (6 à la fois) pour ne pas saturer ESI */
async function pool(tasks, n = 3){
  const out = new Array(tasks.length); let i = 0;
  await Promise.all(Array.from({ length:Math.min(n, tasks.length) }, async () => { while (i < tasks.length){ const k = i++; out[k] = await tasks[k](); } }));
  return out;
}

/* =========================================================
   Thera et Turnur : connexions publiques EVE-Scout
   ========================================================= */
const HUB = { thera:{ id:31000005, name:'Thera' }, turnur:{ id:30002086, name:'Turnur' } };
let hubData = { conns:[], t:0, error:false };
const SIZE_MAP = { small:'S', medium:'M', large:'L', xlarge:'XL', capital:'XL' };
async function loadHubs(){
  if (demoMode) return;
  try{
    const r = await fetch('https://api.eve-scout.com/v2/public/signatures');
    if (!r.ok) throw 0;
    const j = await r.json();
    hubData = { t:Date.now(), error:false, conns:(Array.isArray(j) ? j : []).filter(c => c && (c.signature_type || 'wormhole') === 'wormhole' && HUB_IDS.includes(Number(c.out_system_id)) && c.in_system_id).map(c => ({
      sid:String(c.id), hub:Number(c.out_system_id), sys:Number(c.in_system_id), name:c.in_system_name || '?', cls:String(c.in_system_class || ''),
      region:c.in_region_name || '', wh:c.wh_type || '', size:SIZE_MAP[String(c.max_ship_size || '').toLowerCase()] || '?', sizeTxt:c.max_ship_size || '',
      expires:Date.parse(c.expires_at) || null, outSig:c.out_signature || '', inSig:c.in_signature || '' })) };
  }catch(e){ hubData.error = true; }
  await syncHubLinks();
  renderHubCard();
}
const hubConns = hubId => hubData.conns.filter(c => c.hub === hubId && (!c.expires || c.expires > Date.now()));
const isKcls = c => /^(hs|ls|ns|high|low|null|0\.|pochven)/i.test(c) || ['hs','ls','ns'].includes(String(c).toLowerCase());
/* Si Thera ou Turnur est sur la carte : ajoute ses sorties et les relie (identifiant stable par signature : pas de doublon) */
let hubSyncing = false;
async function syncHubLinks(){
  if (hubSyncing || !canEdit() || hubData.error || !hubData.t) return;
  hubSyncing = true;
  try{
    await ensureHubNodes();
    for (const hubId of HUB_IDS){
      if (!map.nodes[hubId]) continue;
      const conns = hubConns(hubId);
      const keep = new Set(conns.map(c => 'scout-' + c.sid));
      // retire les connexions EVE-Scout disparues ou expirées
      for (const l of linksArr()) if (l.src === 'eve-scout' && (String(l.a) === String(hubId) || String(l.b) === String(hubId)) && !keep.has(l.id)){
        const other = String(l.a) === String(hubId) ? l.b : l.a;
        put(`links/${l.id}`, null);
        const o = map.nodes[other];
        if (o && o.scout && String(other) !== String(me.current) && !linksArr().some(x => x.a == other || x.b == other) && !(o.sigs || []).length && !o.notes && !sysNote(other)) put(`nodes/${other}`, null);
      }
      let i = 0, added = 0;
      for (const c of conns){
        if (!map.nodes[c.sys]){ added++;
          try{
            const d = await systemInfo(c.sys);
            const pos = hubSpot(hubId, i, conns.length);
            put(`nodes/${c.sys}`, { id:c.sys, name:d.name, sec:d.sec, region:d.region, cls:d.cls, stargates:d.stargates || [], x:pos.x, y:pos.y, notes:'', sigs:[], scout:true });
          }catch(e){ continue; }
        }
        i++;
        const id = 'scout-' + c.sid;
        if (linkBetween(hubId, c.sys) && !map.links[id]) continue;   // déjà relié à la main
        const cur = map.links[id];
        const rec = { id, a:hubId, b:c.sys, type:'wh', mass:(cur && cur.mass) || 'fresh', eol:!!(c.expires && c.expires - Date.now() < 4 * 3600e3), eolAt:null, size:c.size, wh:c.wh && c.wh !== 'K162' ? c.wh : '', created:(cur && cur.created) || Date.now(), passes:(cur && cur.passes) || [], src:'eve-scout', expires:c.expires, sigs:`${c.outSig} → ${c.inSig}` };
        if (!cur || cur.expires !== rec.expires || cur.size !== rec.size || cur.eol !== rec.eol) put(`links/${id}`, rec);
      }
      if (!placeHub(hubId) && (added || map.nodes[hubId].lay !== 2)){ layoutHub(hubId); if (map.nodes[hubId].lay !== 2) put(`nodes/${hubId}/lay`, 2); }
    }
  } finally { hubSyncing = false; }
}
/* Thera et Turnur sont toujours présents : s'ils manquent, on les place à droite de la chaîne, en groupes séparés */
async function ensureHubNodes(){
  const missing = HUB_IDS.filter(id => !map.nodes[id]);
  if (!missing.length) return;
  const others = Object.values(map.nodes).filter(n => n && !n.scout && !HUB_IDS.includes(Number(n.id)));
  const maxX = others.length ? Math.max(...others.map(n => n.x)) : 0, minY = others.length ? Math.min(...others.map(n => n.y)) : 0;
  for (const id of missing){
    try{
      const d = await systemInfo(id);
      const other = HUB_IDS.find(x => x !== id && map.nodes[x]);
      const x = other ? map.nodes[other].x : maxX + 2800, y = other ? map.nodes[other].y + 2600 : minY + 300;
      put(`nodes/${id}`, { id, name:d.name, sec:d.sec, region:d.region, cls:d.cls, stargates:d.stargates || [], x, y, notes:'', sigs:[], hub:true, place:'far' });
    }catch(e){}
  }
}
/* Place les sorties en étoile autour du hub, sans chevauchement */
function hubSpot(hubId, i, total){
  const h = map.nodes[hubId];
  const taken = (x, y) => Object.values(map.nodes).some(n => n && Math.abs(n.x - x) < NW + 30 && Math.abs(n.y - y) < NH + 40);
  const r0 = Math.max(460, total * (NW + 50) / (2 * Math.PI));
  for (let ring = 0; ring < 6; ring++){
    const r = r0 + ring * 190, a = (i / Math.max(1, total)) * Math.PI * 2 + ring * 0.11;
    const x = Math.round(h.x + Math.cos(a) * r * 1.3), y = Math.round(h.y + Math.sin(a) * r * 0.8);
    if (!taken(x, y)) return { x, y };
  }
  return freeSpot(hubId);
}
/* Thera / Turnur stay far from the main map, and move next to the chain only once the chain reaches them */
function hubComponent(hubId){
  const adj = {};
  for (const l of linksArr()){ const a = String(l.a), b = String(l.b); (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); }
  const seen = new Set([String(hubId)]), q = [String(hubId)];
  while (q.length){ const x = q.shift(); for (const y of adj[x] || []) if (!seen.has(y)){ seen.add(y); q.push(y); } }
  return seen;
}
const isHubId = id => HUB_IDS.includes(Number(id));
function hubState(hubId){
  const comp = hubComponent(hubId);
  // "In the chain" = linked to where you actually are: your characters, live pilots, Home, ENTER or EXIT.
  // A leftover system from an old trip that happens to touch a hub does not count.
  const anchors = new Set();
  if (me.current != null) anchors.add(String(me.current));
  for (const p of activePilots()) if (p.live && p.sys != null) anchors.add(String(p.sys));
  if (cfg.home) anchors.add(String(cfg.home.id));
  for (const k of ['enter', 'exit']) if (map[k]) anchors.add(String(map[k].id));
  const inChain = [...anchors].some(id => comp.has(id) && map.nodes[id] && (!isHubId(id) || String(id) === String(hubId)));
  let gateway = null;
  if (inChain){
    const adj = {};
    for (const l of linksArr()){ const a = String(l.a), b = String(l.b); (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); }
    const seen = new Set([String(hubId)]), q = [String(hubId)];
    while (q.length && !gateway){ const x = q.shift(); for (const y of adj[x] || []) if (!seen.has(y)){ seen.add(y); const n = map.nodes[y]; if (n && !n.scout && !isHubId(y)){ gateway = n; break; } q.push(y); } }
    if (!gateway){ const own = [...anchors].find(id => comp.has(id) && map.nodes[id] && !isHubId(id)); if (own) gateway = map.nodes[own]; }
  }
  return { comp, inChain:!!gateway, gateway };
}
function placeHub(hubId){
  const h = map.nodes[hubId]; if (!h || !canEdit()) return false;
  const st = hubState(hubId), comp = st.comp;
  const chainIn = st.gateway ? [st.gateway] : [];
  // main map = ordinary systems, minus everything hanging off a hub that is not in the chain
  const apart = new Set();
  for (const o of HUB_IDS) if (map.nodes[o]){ const so = o === Number(hubId) ? st : hubState(o); if (!so.inChain) so.comp.forEach(x => apart.add(x)); }
  const main = Object.values(map.nodes).filter(n => n && !n.scout && !isHubId(n.id) && !apart.has(String(n.id)) && !comp.has(String(n.id)));
  const own = linksArr().filter(l => l.a == hubId || l.b == hubId).length;
  const r = Math.max(470, (own > 14 ? own / 2 : own) * (NW + 60) / (2 * Math.PI)) * 1.35 + (own > 14 ? 290 : 0);
  let x, y, place;
  if (chainIn.length){
    if (h.place === 'chain') return false;
    // put the star beside the chain, on the side facing away from the rest of the map
    const anchor = chainIn[0], all = [...main, ...chainIn];
    const cx = all.reduce((s, n) => s + n.x, 0) / all.length, cy = all.reduce((s, n) => s + n.y, 0) / all.length;
    let dx = anchor.x - cx, dy = anchor.y - cy; const d = Math.hypot(dx, dy);
    if (d < 1){ dx = 1; dy = 0; } else { dx /= d; dy /= d; }
    x = Math.round(anchor.x + dx * (r + 450)); y = Math.round(anchor.y + dy * (r + 450) * 0.8); place = 'chain';
  } else {
    // Thera far to the LEFT of the main map, Turnur far to the RIGHT, both level with its middle
    const xs = main.map(n => n.x), ys = main.map(n => n.y);
    const minX = xs.length ? Math.min(...xs) : 0, maxX = xs.length ? Math.max(...xs) : 0;
    const midY = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0;
    const left = Number(hubId) === HUB.thera.id;
    // very far, and the bigger the chain, the further away (a big chain never catches up with them)
    const gap = Math.max(5000, (maxX - minX) * 0.8 + 3500, (ys.length ? Math.max(...ys) - Math.min(...ys) : 0) * 0.8 + 3500);
    const tx = left ? minX - r - gap - NW : maxX + r + gap;
    if (h.place === 'far' && h.side === (left ? 'L' : 'R') && (left ? h.x <= tx + 400 : h.x >= tx - 400) && Math.abs(h.y - midY) < gap) return false;
    x = Math.round(tx); y = Math.round(midY);
    h.side = left ? 'L' : 'R';
    place = 'far';
  }
  put(`nodes/${hubId}`, { ...h, x, y, place });
  layoutHub(hubId);
  if (h.lay !== 2) put(`nodes/${hubId}/lay`, 2);
  return true;
}
/* Re-arranges a hub's own exits (systems only linked to that hub) evenly around it, grouped by class */
const HUB_ORDER = { HS:0, LS:1, NS:2, Pochven:3 };
function layoutHub(hubId){
  const h = map.nodes[hubId]; if (!h || !canEdit()) return;
  const ls = linksArr();
  const own = Object.values(map.nodes).filter(n => n && n.scout && String(n.id) !== String(hubId) && !HUB_IDS.includes(Number(n.id)) &&
    ls.some(l => (l.a == hubId && l.b == n.id) || (l.b == hubId && l.a == n.id)) &&
    ls.every(l => !(l.a == n.id || l.b == n.id) || l.a == hubId || l.b == hubId));
  if (!own.length) return;
  own.sort((a, b) => ((HUB_ORDER[a.cls] ?? 9) - (HUB_ORDER[b.cls] ?? 9)) || String(a.cls).localeCompare(String(b.cls)) || a.name.localeCompare(b.name));
  const N = own.length, two = N > 14;
  const r0 = Math.max(470, (two ? N / 2 : N) * (NW + 60) / (2 * Math.PI));
  own.forEach((n, k) => {
    const a = -Math.PI / 2 + (k / N) * Math.PI * 2, r = r0 + (two && k % 2 ? 210 : 0);
    const x = Math.round(h.x + Math.cos(a) * r * 1.35), y = Math.round(h.y + Math.sin(a) * r * 0.85);
    if (Math.abs(n.x - x) > 2 || Math.abs(n.y - y) > 2) put(`nodes/${n.id}`, { ...n, x, y });
  });
}
/* ---------- Navigation : ma position, home, EXIT ---------- */
const MARKS = { exit:{ label:'EXIT', btn:'#btnExit', pin:'#btnExitSet', what:'return route' }, enter:{ label:'ENTER', btn:'#btnEnter', pin:'#btnEnterSet', what:'way in' } };
function markOf(kind){ const m = map[kind]; return m && map.nodes[m.id] ? m : null; }
function isMark(kind, id){ return !!(map[kind] && String(map[kind].id) === String(id)); }
function setMark(kind, id){
  const n = map.nodes[id]; if (!n) return;
  if (!canEdit()){ readOnlyToast(); return; }
  put(kind, { id:n.id, name:n.name, by:tok ? tok.charName : '', t:Date.now() });
  lastSelKey = ''; toast(`${MARKS[kind].label} set to ${n.name}.`);
}
function clearMark(kind){ if (!canEdit()){ readOnlyToast(); return; } put(kind, null); lastSelKey = ''; toast(`${MARKS[kind].label} removed.`); }
function markHere(kind){
  if (me.current == null || !map.nodes[me.current]){ toast('Your character\'s location is unknown: log in with EVE.', true); return; }
  setMark(kind, me.current);
}
// Button: first click sets it on your current system, clicking again removes it
function clickMark(kind){
  if (markOf(kind)) clearMark(kind); else markHere(kind);
}
function renderNav(){
  for (const kind of Object.keys(MARKS)){
    const M = MARKS[kind], m = markOf(kind), b = $(M.btn);
    b.textContent = m ? `${M.label}: ${m.name}` : M.label;
    b.classList.toggle('set', !!m);
    b.title = m ? `${M.label} is ${m.name}${m.by ? ' (set by ' + m.by + ')' : ''}. Click to remove it.` : `Set ${M.label} to your current system`;
    $(M.pin).hidden = !m;
  }
  const h = $('#btnHome');
  h.textContent = cfg.home ? `⌂ ${cfg.home.name}` : '⌂ Home';
  h.title = cfg.home ? `Center the map on ${cfg.home.name}` : 'Set your home system (Settings)';
}
async function gotoSystem(id, label){
  if (!map.nodes[id]){
    if (!canEdit()){ toast(`${label} is not on this map and you are read only.`, true); return; }
    try{ await ensureNode(id, map.nodes[me.current] ? me.current : null); }catch(e){ toast('Could not add ' + label + ': ' + e.message, true); return; }
  }
  focusSystem(id);
}
async function gotoHub(key){
  const hub = HUB[key];
  if (!map.nodes[hub.id]){
    if (!canEdit()){ toast(`${hub.name} is not on this map and you are read only.`, true); return; }
    try{ await ensureNode(hub.id, map.nodes[me.current] ? me.current : null); }catch(e){ toast('Could not add ' + hub.name + ': ' + e.message, true); return; }
    toast(`${hub.name} added with its ${hubConns(hub.id).length} known connections.`);
    await syncHubLinks();
  }
  focusSystem(hub.id);
  const star = [String(hub.id), ...linksArr().filter(l => l.a == hub.id || l.b == hub.id).map(l => String(l.a == hub.id ? l.b : l.a))];
  if (star.length > 1) fitRoute({ ids:star, links:[] });
}

/* ---------- Calcul des chemins : carte + portes + trous de ver ---------- */
// Points de départ en k-space : votre système s'il est en k-space, sinon les systèmes k-space de la carte que vous pouvez rejoindre
function routeOrigins(avoid){
  if (me.current == null || !map.nodes[me.current]) return [];
  const cur = map.nodes[me.current];
  if (isK(cur.cls) && isRealId(cur.id)) return [{ sys:cur.id, hops:0, path:[String(cur.id)] }];
  const out = [];
  for (const id in map.nodes){
    const n = map.nodes[id]; if (!n || !isK(n.cls) || !isRealId(id)) continue;
    if (avoid && avoid.has(String(id))) continue;
    const p = findPath(me.current, id, avoid); if (p && !p.none) out.push({ sys:Number(id), hops:p.ids.length - 1, path:p.ids });
  }
  return out.sort((a, b) => a.hops - b.hops).slice(0, 5);
}
const nm = id => (map.nodes[id] && map.nodes[id].name) || (HUBS.find(h => h.id == id) || {}).name || (cfg.home && cfg.home.id == id ? cfg.home.name : '') || (hubData.conns.find(c => c.sys == id) || {}).name || (Object.values(HUB).find(h => h.id == id) || {}).name || String(id);
const mapLeg = o => o.hops ? `Map: ${o.path.map(nm).join(' → ')} (${o.hops} jump${o.hops > 1 ? 's' : ''})` : null;
// Meilleur moyen d'atteindre un système k-space depuis votre position (carte, puis portes)
async function reachK(target, avoid, pref){
  let best = null;
  const origins = routeOrigins(avoid);
  const res = await pool(origins.map(o => async () => ({ o, g:await routeJumps(o.sys, target, pref) })));
  for (const { o, g } of res) if (g != null && (!best || o.hops + g < best.cost)) best = { cost:o.hops + g, legs:[mapLeg(o), g ? `${pref === 'safe' ? 'Safest gates' : pref === 'nohub' ? 'Gates, avoiding Turnur' : 'Gates'}: ${nm(o.sys)} → ${nm(target)} (${g} jump${g > 1 ? 's' : ''})` : null].filter(Boolean) };
  return best;
}
// Meilleur moyen d'entrer dans un hub (Thera ou Turnur)
async function reachHub(hubId, pref){
  let best = null;
  const cand = c => { if (c && (!best || c.cost < best.cost)) best = c; };
  if (map.nodes[hubId] && me.current != null){ const p = findPath(me.current, hubId); if (p && !p.none) cand({ cost:p.ids.length - 1, legs:[`Map: ${p.ids.map(nm).join(' → ')} (${p.ids.length - 1} jump${p.ids.length > 2 ? 's' : ''})`] }); }
  if (hubId === HUB.turnur.id){ const r = await reachK(hubId, null, pref); if (r) cand(r); }
  const exits = hubConns(hubId).filter(c => isKcls(c.cls));
  const rs = await pool(exits.map(c => async () => ({ c, r:await reachK(c.sys, null, pref) })));
  for (const { c, r } of rs) if (r) cand({ cost:r.cost + 1, legs:[...r.legs, `Wormhole: ${c.name} → ${nm(hubId)} (sig ${c.inSig || '?'}, max ${c.size})`] });
  return best;
}
// Meilleur moyen de sortir d'un hub vers un système k-space
async function leaveHub(hubId, target, pref){
  let best = null;
  const cand = c => { if (c && (!best || c.cost < best.cost)) best = c; };
  if (hubId === HUB.turnur.id){ const g = await routeJumps(hubId, target, pref); if (g != null) cand({ cost:g, legs:[`${pref === 'safe' ? 'Safest gates' : 'Gates'}: Turnur → ${nm(target)} (${g} jump${g > 1 ? 's' : ''})`] }); }
  const exits = hubConns(hubId).filter(c => isKcls(c.cls));
  const gs = await pool(exits.map(c => async () => ({ c, g:await routeJumps(c.sys, target, pref) })));
  for (const { c, g } of gs) if (g != null) cand({ cost:1 + g, legs:[`Wormhole: ${nm(hubId)} → ${c.name} (sig ${c.outSig || '?'}, max ${c.size})`, g ? `${pref === 'safe' ? 'Safest gates' : 'Gates'}: ${c.name} → ${nm(target)} (${g} jump${g > 1 ? 's' : ''})` : null].filter(Boolean) });
  return best;
}
// From one hub to the other: out through a wormhole of the first, stargates, in through a wormhole of the second
const hubLinkCache = {};
async function hubToHub(fromId, toId, pref){
  const key = (pref || '') + fromId + '>' + toId + '|' + hubData.t;
  if (key in hubLinkCache) return hubLinkCache[key];
  const fromEx = hubConns(fromId).filter(c => isKcls(c.cls)), toEx = hubConns(toId).filter(c => isKcls(c.cls));
  const starts = fromEx.map(c => ({ sys:c.sys, cost:1, leg:`Wormhole: ${nm(fromId)} → ${c.name} (sig ${c.outSig || '?'}, max ${c.size})` }));
  if (fromId === HUB.turnur.id) starts.push({ sys:fromId, cost:0, leg:null });   // Turnur is k-space: you can also leave it by its stargates
  const ends = toEx.map(c => ({ sys:c.sys, cost:1, leg:`Wormhole: ${c.name} → ${nm(toId)} (sig ${c.inSig || '?'}, max ${c.size})` }));
  if (toId === HUB.turnur.id) ends.push({ sys:toId, cost:0, leg:null });
  const pairs = []; for (const a of starts) for (const b of ends) pairs.push([a, b]);
  const gs = await pool(pairs.map(([a, b]) => async () => ({ a, b, g:await routeJumps(a.sys, b.sys, pref) })));
  let best = null;
  for (const { a, b, g } of gs) if (g != null){ const cost = a.cost + g + b.cost; if (!best || cost < best.cost) best = { cost, legs:[a.leg, g ? `${pref === 'safe' ? 'Safest gates' : 'Gates'}: ${nm(a.sys)} → ${nm(b.sys)} (${g} jump${g > 1 ? 's' : ''})` : null, b.leg].filter(Boolean) }; }
  if (best || !routeFails) hubLinkCache[key] = best;
  return best;
}
let hubTab = 'thera', hubCalc = {}, hubRoutes = null, hubBusy = false, hubOpen = null;
let probePer = 'month', probeKey = '';
function renderProbers(){
  const box = $('#probeBody'); if (!box) return;
  const now = new Date(), cur = probeMonth(now), last = probeMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)));
  let src = map.probe || {}, demo = false;
  if (demoMode && !Object.keys(src).length){ demo = true;   // carte de démonstration : un classement d'exemple
    const S = [['Demo pilot', 14], ['Corpmate (demo)', 11], ['Scout (demo)', 9], ['Kara Vex', 7], ['Odo Lune', 6], ['Mira Tal', 4], ['Jax Orn', 3], ['Lio Sen', 2], ['Ren Ka', 2], ['Tess Vey', 1], ['Ulf Brann', 1]];
    src = { [cur]:Object.fromEntries(S.map(([n, k], i) => ['d' + i, { name:n, n:k }])), [last]:Object.fromEntries(S.map(([n, k], i) => ['d' + i, { name:n, n:Math.max(1, 12 - k + i % 3) }])) }; }
  const months = probePer === 'month' ? [cur] : probePer === 'last' ? [last] : Object.keys(src);
  const tot = {};
  for (const m of months) for (const [id, r] of Object.entries(src[m] || {})){ if (!r) continue; const x = tot[id] || (tot[id] = { id, name:r.name, n:0 }); x.n += Number(r.n) || 0; if (r.name) x.name = r.name; }
  const list = Object.values(tot).filter(x => x.n > 0).sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name)));
  const k = JSON.stringify([probePer, list.slice(0, 12), demo]); if (k === probeKey) return; probeKey = k;
  document.querySelectorAll('#probeCard [data-pper]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pper === probePer)));
  const myId = tok ? String(tok.charId) : (demoMode ? 'd0' : ''), top = list.slice(0, 10), max = top.length ? top[0].n : 1;
  const mine = list.findIndex(x => x.id === myId);
  $('#probeMeta').textContent = list.length ? `${list.reduce((s, x) => s + x.n, 0)} WH` : '';
  const rank = i => i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
  const row = (x, i) => `<div class="pb-row${x.id === myId ? ' me' : ''}"><span class="pb-rk">${rank(i)}</span><span class="pb-nm">${esc(x.name || 'pilot ' + x.id)}</span><span class="pb-bar"><i style="width:${Math.max(6, x.n / max * 100)}%"></i></span><b class="pb-n">${x.n}</b></div>`;
  box.innerHTML = list.length ? `<div class="pb-list">${top.map(row).join('')}</div>${mine >= 10 ? `<div class="pb-list pb-mine">${row(list[mine], mine)}</div>` : ''}${demo ? '<p class="note"><b class="ar-demo">Sample ranking</b> (demo map).</p>' : ''}`
    : `<span class="empty">No wormhole opened ${probePer === 'month' ? 'this month' : probePer === 'last' ? 'last month' : 'yet'} on this map.</span>`;
}
/* Widget « Trade hubs route » (dock gauche) : itinéraires vers les hubs de commerce, avec Set dest. / Add waypoint */
let tradeOpen = null, tradeAutoT = null;
function renderTradeCard(){
  const box = $('#tradeBody'); if (!box) return;
  const origin = me.current != null && map.nodes[me.current] ? map.nodes[me.current].name : null;
  const dests = HUB_TRADE(), wpOk = !!tok || demoMode;
  const how = x => x ? `<span class="tr-how">${esc(x.how)}</span>` : '';
  box.innerHTML = `<div class="row tr-top"><button type="button" class="small" id="tradeCalc"${hubBusy || !origin ? ' disabled' : ''}>${hubBusy ? 'Calculating…' : 'Recalculate'}</button>
      <span class="note">${origin ? `From <b>${esc(origin)}</b>, by stargates, Thera or Turnur. Updated after each jump.` : 'Log in a character that is on the map.'}</span></div>
    ${!hubRoutes && hubData.error && !hubData.t ? '<span class="badline">EVE-Scout is unreachable: routes through Thera and Turnur are not available yet.</span>' : ''}
    <div class="tr-list">${dests.map(d => {
      const r = (hubRoutes || {})[d.id] || {}, a = r.short, b = r.safe, c = r.nohub, open = tradeOpen === String(d.id);
      return `<div class="tr-hub${open ? ' open' : ''}">
        <div class="tr-h" data-topen="${d.id}" title="Click for the detailed paths"><b>${esc(d.name)}</b>${cfg.home && d.id == cfg.home.id ? '<span class="dim"> · home</span>' : ''}
          <span class="tr-j" title="Fewest jumps">${a ? a.cost + ' j' : hubRoutes ? '–' : '·'}</span>${how(a)}</div>
        <div class="tr-b"><button type="button" class="small primary" data-tdest="${d.id}"${wpOk ? '' : ' disabled title="Log in with EVE first"'}>Set dest.</button><button type="button" class="small" data-twp="${d.id}"${wpOk ? '' : ' disabled title="Log in with EVE first"'}>Add waypoint</button>
          ${b && a && b.cost !== a.cost ? `<span class="tr-safe" title="Safest route">safest ${b.cost} j</span>` : ''}</div>
        ${open ? `<div class="legs tr-legs">${a ? `<b>Shortest: ${a.cost} jumps (${esc(a.how)})</b>${a.legs.map(l => `<span>${esc(l)}</span>`).join('')}` : '<b>No route found</b>'}
          ${b ? `<b>Safest: ${b.cost} jumps (${esc(b.how)})</b>${b.legs.map(l => `<span>${esc(l)}</span>`).join('')}` : ''}
          ${c ? `<b>Without Thera or Turnur: ${c.cost} jumps</b>${c.legs.map(l => `<span>${esc(l)}</span>`).join('')}` : ''}</div>` : ''}
      </div>`; }).join('')}</div>
    <p class="note">Set dest. offers Shorter, Safer and With wormholes. Wormhole routes send the first entrance to your in-game autopilot.</p>`;
  box.querySelectorAll('[data-topen]').forEach(h => h.onclick = () => { tradeOpen = tradeOpen === h.dataset.topen ? null : h.dataset.topen; renderTradeCard(); });
  box.querySelectorAll('[data-tdest]').forEach(b => b.onclick = () => setDestination(Number(b.dataset.tdest), false));
  box.querySelectorAll('[data-twp]').forEach(b => b.onclick = () => setDestination(Number(b.dataset.twp), true));
  $('#tradeCalc').onclick = () => calcHubRoutes(true);
  if (!hubBusy && origin && hubData.t && hubRoutesFor !== calcKey()){ clearTimeout(tradeAutoT); tradeAutoT = setTimeout(() => calcHubRoutes(false), 500); }
}
function renderHubCard(){
  renderTradeCard();
  const box = $('#hubBody'); if (!box) return;
  document.querySelectorAll('#hubCard [data-htab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.htab === hubTab)));
  if (hubData.error && !hubData.t){ box.innerHTML = '<span class="badline">EVE-Scout is unreachable right now. Retrying in 5 minutes.</span>'; return; }
  if (!hubData.t){ box.innerHTML = '<span class="empty">Loading EVE-Scout connections…</span>'; return; }
  const who = tok ? tok.charName : (demoMode ? 'you' : '');
  const origin = me.current != null && map.nodes[me.current] ? map.nodes[me.current].name : null;
  const now = Date.now();
  if (hubTab === 'hubs'){
    const dests = HUB_TRADE();
    box.innerHTML = `<p class="note">Routes from ${origin ? `<b>${esc(origin)}</b> (your current system, updated after each jump)` : 'your location'}: by stargates, through Thera, through Turnur, or chaining both. A wormhole jump counts as 1.</p>
      <div class="row"><button type="button" class="small" id="hubCalcRoutes"${hubBusy || !origin ? ' disabled' : ''}>${hubBusy ? 'Calculating…' : 'Recalculate'}</button>${origin ? '' : '<span class="note">Log in a character that is on the map.</span>'}</div>
      ${hubRoutes ? `<table class="htable"><thead><tr><th>Hub</th><th>Shortest</th><th class="r">J</th><th>Safest</th><th class="r">J</th><th class="r" title="Shortest route that never goes through Thera or Turnur">No hub</th></tr></thead><tbody>${dests.map(d => {
        const r = hubRoutes[d.id] || {}, a = r.short, b = r.safe, c = r.nohub;
        const open = hubOpen === 'h' + d.id;
        const cells = x => x ? `<td>${esc(x.how)}</td><td class="r mono best">${x.cost}</td>` : '<td class="dim">No route</td><td class="r dim">–</td>';
        return `<tr class="clk${open ? ' open' : ''}" data-hopen="h${d.id}"><td><b>${esc(d.name)}</b></td>${cells(a)}${cells(b)}${c ? `<td class="r mono">${c.cost}</td>` : '<td class="r dim">–</td>'}</tr>${open ? `<tr><td colspan="6">${a ? `<div class="legs"><b>Shortest: ${a.cost} jumps (${esc(a.how)})</b>${a.legs.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : ''}${b ? `<div class="legs"><b>Safest: ${b.cost} jumps (${esc(b.how)})</b>${b.legs.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : ''}${c ? `<div class="legs"><b>Without Thera or Turnur: ${c.cost} jumps</b>${c.legs.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : '<div class="legs"><b>Without Thera or Turnur: no route found</b></div>'}</td></tr>` : ''}`;
      }).join('')}</tbody></table><p class="note">Shortest = fewest jumps. No hub = fewest jumps without ever going through Thera or Turnur. Safest = stargate legs stay in high-sec as much as CCP's "safer" routing allows (wormhole jumps still count). Click a row for both detailed paths.</p>` : ''}`;
  } else {
    const hub = HUB[hubTab], jv = c => { const j = hubCalc[c.sid]; return j ? j.cost : j === null ? 1e6 : 1e7; };
    const conns = hubConns(hub.id).sort((a, b) => (jv(a) - jv(b)) || String(a.name).localeCompare(String(b.name)));   // closest first
    const onMap = !!map.nodes[hub.id];
    const reach = hubCalc['hub' + hub.id], via = hubCalc['via' + hub.id], otherName = hub.id === HUB.thera.id ? 'Turnur' : 'Thera';
    box.innerHTML = `<div class="row"><button type="button" class="small" id="hubGo">${onMap ? 'Center on ' + hub.name : 'Add ' + hub.name + ' to the map'}</button>
        <button type="button" class="small primary" id="hubDest"${tok || demoMode ? '' : ' disabled title="Log in with EVE first"'}>Set destination</button>
        <button type="button" class="small" id="hubCalcJ"${hubBusy || !origin ? ' disabled' : ''}>${hubBusy ? 'Calculating…' : 'Recalculate'}</button></div>
      ${origin ? `<p class="note">Jumps to each exit counted from <b>${esc(origin)}</b>${who ? ' (' + esc(who) + ')' : ''}, your current system, without going through Thera or Turnur. Updated after each jump.</p>` : '<p class="note">Log in a character that is on the map to count the jumps.</p>'}
      ${reach !== undefined ? `<div class="routebox">${reach ? `Reach <b>${hub.name}</b> from ${esc(who || origin)}: <b>${reach.cost} jump${reach.cost > 1 ? 's' : ''}</b><div class="legs">${reach.legs.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : `No route found to ${hub.name} from your location.`}</div>` : ''}
      ${via && (!reach || via.cost < reach.cost) ? `<div class="routebox" style="border-left-color:var(--drift)">${via ? `Reach <b>${hub.name}</b> through ${otherName}: <b>${via.cost} jump${via.cost > 1 ? 's' : ''}</b>${reach && via.cost < reach.cost ? ' <span class="best">(shorter)</span>' : ''}<div class="legs">${via.legs.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : `No route to ${hub.name} through ${otherName}.`}</div>` : ''}
      ${conns.length ? `<table class="htable"><thead><tr><th>Exit</th><th>Size</th><th>Left</th><th class="r">Jumps</th></tr></thead><tbody>${conns.map(c => {
        const rem = c.expires ? (c.expires - now) / 60000 : null;
        const j = hubCalc[c.sid]; const open = hubOpen === c.sid;
        return `<tr class="clk${open ? ' open' : ''}" data-hopen="${esc(c.sid)}"><td><b>${esc(c.name)}</b> <span class="dim">${esc(String(c.cls).toUpperCase())}</span><br><span class="dim">${esc(c.region)}</span></td><td class="mono">${esc(c.size)}</td>
          <td class="mono ${rem != null && rem < 240 ? 'exp-eol' : rem != null && rem < 480 ? 'exp-soon' : ''}">${rem != null ? fmtDur(rem) : '?'}</td>
          <td class="r mono">${j === undefined ? '·' : j ? j.cost : '–'}</td></tr>${open ? `<tr><td colspan="4"><div class="legs"><span>Signatures: ${esc(c.outSig || '?')} (${hub.name}) → ${esc(c.inSig || '?')} (${esc(c.name)})${c.wh ? ' · type ' + esc(c.wh) : ''}</span>${j ? `<b>From your location: ${j.cost} jumps</b>${j.legs.map(l => `<span>${esc(l)}</span>`).join('')}` : j === null ? '<span>No known route from your location without going through Thera or Turnur (wormhole system not on your chain).</span>' : '<span>Calculating…</span>'}</div>${map.nodes[c.sys] ? `<button type="button" class="small" data-hfocus="${c.sys}">Show on map</button>` : ''}</td></tr>` : ''}`;
      }).join('')}</tbody></table>` : '<span class="empty">No published connection right now.</span>'}
      ${hubCalc['fail' + hub.id] ? `<p class="badline">CCP did not answer ${hubCalc['fail' + hub.id]} route request(s): some numbers may be too high. Click Recalculate in a moment.</p>` : ''}
      <p class="note">Closest exits first. Updated ${fmtDur((now - hubData.t) / 60000)} ago. Click an exit for the detailed path.</p>`;
    $('#hubGo').addEventListener('click', () => gotoHub(hubTab));
    $('#hubCalcJ').addEventListener('click', () => calcHubJumps(hubTab, true));
    $('#hubDest')?.addEventListener('click', () => chooseDestination(hub.id));   // Thera / Turnur : Set destination avec les modes habituels (Thera : modes avec trous de ver)
  }
  box.querySelectorAll('[data-hopen]').forEach(tr => tr.addEventListener('click', () => { hubOpen = hubOpen === tr.dataset.hopen ? null : tr.dataset.hopen; renderHubCard(); }));
  box.querySelectorAll('[data-hfocus]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); focusSystem(b.dataset.hfocus); }));
  const cr = $('#hubCalcRoutes');
  if (cr) cr.addEventListener('click', () => calcHubRoutes(true));
  // Automatic: always from the system your character is in now, recalculated after each jump
  if (!hubBusy && origin){
    const key = calcKey();
    if (hubCalcFor[hubTab] !== key){
      clearTimeout(hubAutoT); hubAutoT = setTimeout(() => calcHubJumps(hubTab, false), 400);
    }
  }
}
let hubCalcFor = {}, hubRoutesFor = '', hubAutoT = null;
const calcKey = () => `${me.current}|${hubData.t}|${Object.keys(map.links).length}`;
async function calcHubJumps(key, manual){
  const hub = HUB[key]; if (!hub || hubBusy) return;
  const conns = hubConns(hub.id), stamp = calcKey();
  hubBusy = true; renderHubCard();
  const res = {}; routeFails = 0;
  try{
    const r = await reachHub(hub.id); res['hub' + hub.id] = r;
    // and through the other hub
    const otherId = hub.id === HUB.thera.id ? HUB.turnur.id : HUB.thera.id;
    const rO = await reachHub(otherId), link = rO ? await hubToHub(otherId, hub.id) : null;
    res['via' + hub.id] = rO && link ? { cost:rO.cost + link.cost, legs:[...rO.legs, ...link.legs] } : null;
    const ks = conns.filter(c => isKcls(c.cls));
    // distance to each exit WITHOUT going through Thera / Turnur: by stargates, or along your chain
    const avoid = new Set(HUB_IDS.map(String));
    const rs = await pool(ks.map(c => async () => ({ c, r:await reachK(c.sys, avoid) })));
    for (const { c, r:rk } of rs) res[c.sid] = rk || null;
    for (const c of conns.filter(c => !isKcls(c.cls))){ const p = me.current != null && map.nodes[c.sys] ? findPath(me.current, c.sys, avoid) : null; res[c.sid] = p && !p.none ? { cost:p.ids.length - 1, legs:[`Map: ${p.ids.map(nm).join(' → ')}`] } : null; }
    // drop results of the other hub's previous position, keep this hub's fresh ones
    for (const c of conns) delete hubCalc[c.sid];
    Object.assign(hubCalc, res); hubCalcFor[key] = stamp;
    hubCalc['fail' + hub.id] = routeFails;
  }catch(e){ if (manual) toast('Calculation failed: ' + e.message, true); hubCalcFor[key] = stamp; }
  hubBusy = false; renderHubCard();
}
async function calcHubRoutes(manual){
  if (hubBusy) return;
  const stamp = calcKey();
  hubBusy = true; renderHubCard();
  try{
    const res = {};
    const join = (...parts) => parts.every(Boolean) ? { cost:parts.reduce((s, x) => s + x.cost, 0), legs:parts.flatMap(x => x.legs) } : null;
    const bestOf = o => { const k = ['direct', 'thera', 'turnur', 'both'].filter(k => o[k]).sort((a, b) => o[a].cost - o[b].cost)[0]; return k ? { ...o[k], how:k === 'both' ? 'Via ' + o.both.order : { direct:'By stargates', thera:'Via Thera', turnur:'Via Turnur' }[k] } : null; };
    for (const pref of ['short', 'safe']){
      const P = pref === 'safe' ? 'safe' : undefined;
      const [toThera, toTurnur] = [await reachHub(HUB.thera.id, P), await reachHub(HUB.turnur.id, P)];
      const thTu = await hubToHub(HUB.thera.id, HUB.turnur.id, P), tuTh = await hubToHub(HUB.turnur.id, HUB.thera.id, P);
      for (const d of HUB_TRADE()){
        const direct = await reachK(d.id, null, P);
        const [lt, lu] = [await leaveHub(HUB.thera.id, d.id, P), await leaveHub(HUB.turnur.id, d.id, P)];
        // chaining both hubs: Thera then Turnur, or Turnur then Thera (the shorter one is kept)
        const a = join(toThera, thTu, lu), b = join(toTurnur, tuTh, lt);
        const both = a && (!b || a.cost <= b.cost) ? { ...a, order:'Thera → Turnur' } : b ? { ...b, order:'Turnur → Thera' } : null;
        (res[d.id] = res[d.id] || {})[pref] = bestOf({ direct, thera:join(toThera, lt), turnur:join(toTurnur, lu), both });
      }
    }
    // never through Thera or Turnur: stargates (avoiding the Turnur system) and your own chain only
    const avoidHubs = new Set(HUB_IDS.map(String));
    for (const d of HUB_TRADE()){ const x = await reachK(d.id, avoidHubs, 'nohub'); res[d.id].nohub = x ? { ...x, how:'By stargates' } : null; }
    hubRoutes = res;
  }catch(e){ if (manual) toast('Calculation failed: ' + e.message, true); }
  hubRoutesFor = stamp; hubBusy = false; renderHubCard();
}
const HUB_TRADE = () => HUBS.concat(cfg.home ? [cfg.home] : []);
async function loadActivity(){
  if (Date.now() - activity.t < 10 * 60000) return;
  try{
    const [k, j] = await Promise.all([ esi('/universe/system_kills/'), esi('/universe/system_jumps/') ]);
    cache.delete('/universe/system_kills/'); cache.delete('/universe/system_jumps/');
    const kills = {}, jumps = {};
    k.forEach(x => kills[x.system_id] = x); j.forEach(x => jumps[x.system_id] = x.ship_jumps);
    activity = { kills, jumps, t:Date.now() };
    scheduleRender();
  }catch(e){}
}
async function loadZkill(id){
  if (!isRealId(id) || (zkill[id] && Date.now() - zkill[id].t < 10 * 60000)) return;
  zkill[id] = { t:Date.now(), n:null };
  try{
    const r = await fetch(`https://zkillboard.com/api/kills/solarSystemID/${id}/pastSeconds/86400/`);
    if (r.ok){ const j = await r.json(); zkill[id].n = Array.isArray(j) ? j.length : null; }
  }catch(e){ zkill[id].n = null; }
  if (sel && sel.kind === 'node' && sel.id == id) renderSel();
}

/* =========================================================
   Kills récents : zKillboard (liste de la dernière heure) + ESI (heure exacte et vaisseau)
   ========================================================= */
const KILL_RECENT_MIN = 15, ALARM_WINDOW_MIN = 10, ALARM_COUNT = 3;
const killFeed = {};      // système -> [{ id, time, ship }]
const kmCache = {};       // killmail -> { time, ship }
const alarmSeen = {};     // système -> heure du dernier kill déjà signalé
const alarmHidden = {};   // système -> bandeau fermé jusqu'à ce kill
let killPolling = false;
async function pollKills(){
  if (killPolling || demoMode) return;
  killPolling = true;
  try{
    const ids = Object.keys(map.nodes).filter(id => map.nodes[id] && isRealId(id)).slice(0, 40);
    for (const id of ids){
      try{
        const r = await fetch(`https://zkillboard.com/api/kills/solarSystemID/${id}/pastSeconds/3600/`);
        if (r.status === 429){ await new Promise(res => setTimeout(res, 5000)); continue; }
        if (!r.ok) continue;
        const list = await r.json();
        const kills = [];
        for (const k of (Array.isArray(list) ? list : []).slice(0, 30)){
          if (!k || !k.killmail_id || !k.zkb || !k.zkb.hash) continue;
          let km = kmCache[k.killmail_id];
          if (!km){
            try{
              const e = await fetch(`${ESI}/killmails/${k.killmail_id}/${k.zkb.hash}/`);
              if (!e.ok) continue;
              const j = await e.json();
              let ship = ''; try{ ship = (await esi(`/universe/types/${j.victim.ship_type_id}/`)).name; }catch(err){}
              km = kmCache[k.killmail_id] = { time:Date.parse(j.killmail_time), ship };
            }catch(err){ continue; }
          }
          kills.push({ id:k.killmail_id, time:km.time, ship:km.ship });
        }
        killFeed[id] = kills.sort((a, b) => b.time - a.time);
      }catch(e){}
      await new Promise(res => setTimeout(res, 350));   // reste courtois avec zKillboard
    }
  } finally { killPolling = false; }
  scheduleRender();
}
/* État d'un système : 'alarm' (kills répétés), 'recent' (kill de moins de 15 min) ou '' */
function killState(id){
  const ks = killFeed[id]; if (!ks || !ks.length) return '';
  const now = Date.now();
  const inWin = ks.filter(k => now - k.time < ALARM_WINDOW_MIN * 60000).length;
  if (inWin >= ALARM_COUNT) return 'alarm';
  return now - ks[0].time < KILL_RECENT_MIN * 60000 ? 'recent' : '';
}
function renderKillAlarms(){
  const box = $('#killAlarm'); if (!box) return;
  const now = Date.now(), items = [];
  for (const id in killFeed){
    if (!map.nodes[id] || killState(id) !== 'alarm') continue;
    const ks = killFeed[id], n = ks.filter(k => now - k.time < ALARM_WINDOW_MIN * 60000).length;
    if (alarmHidden[id] && alarmHidden[id] >= ks[0].time) continue;
    items.push({ id, n, last:ks[0].time });
    if (!alarmSeen[id] || alarmSeen[id] < ks[0].time){ alarmSeen[id] = ks[0].time; alarmToast('kill', `⚠ Alarm: ${n} kills in ${ALARM_WINDOW_MIN} min in ${map.nodes[id].name}`); }
  }
  box.innerHTML = items.map(it => `<div class="kbanner" role="button" tabindex="0" data-k="${esc(it.id)}"><span class="alarm-copy">⚠ Heavy activity in <u>${esc(map.nodes[it.id].name)}</u>. ${it.n} kills in ${ALARM_WINDOW_MIN} min (last ${fmtDur((now - it.last) / 60000)} ago)</span><button type="button" class="x" data-close="${esc(it.id)}" aria-label="Hide this alert">×</button></div>`).join('');
  box.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', e => {
    if (e.target.dataset.close){ alarmHidden[e.target.dataset.close] = (killFeed[e.target.dataset.close] || [{}])[0].time || Date.now(); renderKillAlarms(); return; }
    focusSystem(b.dataset.k);
  }));
}
