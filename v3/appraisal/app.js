(() => {
'use strict';
const ESI = 'https://esi.evetech.net/latest';
const HUBS = [
  { k:'jita', name:'Jita IV - Moon 4', short:'Jita', region:10000002, station:60003760 },
  { k:'amarr', name:'Amarr VIII (Oris)', short:'Amarr', region:10000043, station:60008494 },
  { k:'dodixie', name:'Dodixie IX - Moon 20', short:'Dodixie', region:10000032, station:60011866 },
  { k:'rens', name:'Rens VI - Moon 8', short:'Rens', region:10000030, station:60004588 },
  { k:'hek', name:'Hek VIII - Moon 12', short:'Hek', region:10000042, station:60005686 },
];
const PAGE = document.body.dataset.page || 'appraise';   // 'appraise' | 'buyrep' | 'maxbuy': one script, three pages
const PAGE_URL = { appraise:'../appraisal/', buyrep:'../buy-to-reprocess/', maxbuy:'../max-buy/', route:'../asset-route/', pi:'../pi-planner/', wallet:'../wallet/' };   // every tool lives in /v3/
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmtU = n => n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
function short(n){ const a = Math.abs(n); return a >= 1e12 ? (n / 1e12).toFixed(2) + ' t' : a >= 1e9 ? (n / 1e9).toFixed(2) + ' b' : a >= 1e6 ? (n / 1e6).toFixed(2) + ' m' : a >= 1e3 ? (n / 1e3).toFixed(1) + ' k' : fmt(n); }
const fmtM3 = v => v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits:2 });

/* ---------- Settings ---------- */
const S = Object.assign({ hub:'jita', basis:'buy', pct:100, depth:true, merge:true, mode:'flat', bb:{ name:'', rates:{} }, tab:'items',
  yieldOre:50, yieldScrap:50, freight:{ rate:1000, coll:1, collOn:'sell', min:0, max:0 } }, store.get('appr.cfg', {}));
// the tab of the Appraisal page is remembered; the two other pages always show their own tool and must not overwrite it
if (PAGE === 'buyrep') S.tab = 'buyrep'; else if (PAGE === 'maxbuy') S.tab = 'maxbuy'; else if (!['items', 'hubs', 'reproc', 'freight'].includes(S.tab)) S.tab = 'items';
const saveS = () => { const o = Object.assign({}, S); if (PAGE !== 'appraise') o.tab = (store.get('appr.cfg', {}).tab) || 'items'; store.set('appr.cfg', o); };

/* ---------- Items (CCP static data, built into data/types.json) ---------- */
let T = null;                 // { byId:Map, idx:Map(lowercase name -> id), g, c }
async function loadTypes(){
  const r = await fetch('../../appraisal/data/types.json'); if (!r.ok) throw new Error('Item list missing');
  const d = await r.json();
  const byId = new Map(), idx = new Map();
  for (const [id, en, fr, de, vol, grp, mg, por] of d.t){
    byId.set(id, { id, name:en, vol, grp, mg, por });
    for (const n of [en, fr, de]) if (n){ const k = n.toLowerCase(); if (!idx.has(k)) idx.set(k, id); }
  }
  T = { byId, idx, g:d.g, c:d.c, z:d.z || {}, build:d.build };
  $('#sdeVer').textContent = `${fmt(byId.size)} items · SDE ${d.build || ''}`;
}
const catOf = it => { const g = T.g[it.grp]; return g ? (T.c[g[1]] || 'Other') : 'Other'; };
const grpOf = it => { const g = T.g[it.grp]; return g ? g[0] : ''; };

/* ---------- Your station: a character logged in on the site and docked in an NPC station adds it as a market ---------- */
const SSO = 'https://login.eveonline.com/v2/oauth';
const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
async function clientIdOf(){ try{ const r = await fetch('../../site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); if (j.clientId) return j.clientId; } }catch(e){} const c = store.get('whmap.cfg', {}); return c && c.clientId; }
async function freshTok(t){
  if (Date.now() < t.exp - 60000) return t;
  const cid = await clientIdOf(); if (!cid || !t.refresh_token) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:cid }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token);
    const n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 }; store.set('whmap.tok.' + t.charId, n); return n; }catch(e){ return null; }
}
/* Destination / waypoint in the EVE client, through a map login that allowed "Set destination" (esi-ui.write_waypoint.v1) */
async function sendWp(dest, add, label){
  const all = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) all.push(t); } } }catch(e){}
  const ok = all.filter(t => { const sc = jwt(t.access_token || '').scp || []; return (Array.isArray(sc) ? sc : [sc]).includes('esi-ui.write_waypoint.v1'); });
  const t0 = ok.find(t => t.charId === rtChar()) || (CH && ok.find(t => t.charId === CH.id)) || ok[0];
  if (!t0){ toast('No character can receive destinations: on the map, log in with the "Set destination" option ticked', true); return; }
  const t = await freshTok(t0); if (!t){ toast(`${t0.charName}: login expired, log in again on the map`, true); return; }
  try{ const q = new URLSearchParams({ add_to_beginning:'false', clear_other_waypoints:String(!add), destination_id:String(dest) });
    const r = await fetch(`${ESI}/ui/autopilot/waypoint/?${q}`, { method:'POST', headers:{ Authorization:'Bearer ' + t.access_token } });
    if (!r.ok) throw new Error(r.status);
    toast(`${t.charName}: ${add ? 'waypoint added' : 'destination set'}: ${label}`); window.atVoice && atVoice(add ? 'waypoint' : 'sent', t.charName); routeAdd(t, dest, add, label); }
  catch(e){ toast(`EVE refused the waypoint (${e.message}). Is ${t.charName} online?`, true); window.atVoice && atVoice('fail', t.charName); }
}
const wpBtns = (dest, label) => dest ? `<span class="wp" style="white-space:nowrap"><button type="button" class="small" data-wpfl title="Route: shorter or safer (click to switch)">${prefTxt()}</button> <button type="button" class="small" data-wpset="${dest}" data-wpl="${esc(label)}" title="Set destination in EVE">⤳ Set dest.</button> <button type="button" class="small" data-wpadd="${dest}" data-wpl="${esc(label)}" title="Add a waypoint in EVE">+ Waypoint</button></span>` : '';
function wireWp(root){
  root.querySelectorAll('[data-wpfl]').forEach(b => b.onclick = async e => { e.stopPropagation(); setPref(rtPref() === 'Safer' ? 'Shorter' : 'Safer');
    if (RT && RT.path && RT.path.length){ await routeBuild(rtHere || RT.path[0]); routeShow(); } });
  root.querySelectorAll('[data-wpset],[data-wpadd]').forEach(b => b.onclick = e => { e.stopPropagation(); sendWp(b.dataset.wpset || b.dataset.wpadd, !!b.dataset.wpadd, b.dataset.wpl); }); }
/* Route window: the destination / waypoints sent from this page, the path, where the character is now; analyse the market where you are */
let SYS = null, RT = store.get('appr.route', null), rtTimer = 0, rtHere = null, rtDock = null;
async function sysInfo(){ if (!SYS){ try{ SYS = await (await fetch('../../appraisal/data/sys.json')).json(); }catch(e){ SYS = {}; } } return SYS; }
const secOf = sy => SYS && SYS[sy] ? SYS[sy][1] : null, sysNm = sy => SYS && SYS[sy] ? SYS[sy][0] : 'system ' + sy;
const secColor = v => v == null ? 'var(--dim)' : v >= 0.45 ? (v >= 0.75 ? '#5fb8f2' : '#5fd68a') : v > 0 ? '#f2a74b' : '#ef5a5a';
const secTxt = v => v == null ? '' : (v > 0 && v < 0.05 ? 0.1 : Math.round(v * 10) / 10).toFixed(1);
async function sysOfDest(dest){ dest = Number(dest); if (dest >= 30000000 && dest < 33000000) return dest;
  try{ const r = await fetch(`${ESI}/universe/stations/${dest}/`); if (r.ok) return (await r.json()).system_id; }catch(e){} return null; }
async function tokFor(charId){ const t0 = store.get('whmap.tok.' + charId, null); return t0 ? await freshTok(t0) : null; }
const hasScope = (t, sc) => { const x = jwt(t.access_token || '').scp || []; return (Array.isArray(x) ? x : [x]).includes(sc); };
async function whereIs(charId){
  const t = await tokFor(charId); if (!t || !hasScope(t, 'esi-location.read_location.v1')) return null;
  try{ const r = await fetch(`${ESI}/characters/${t.charId}/location/`, { headers:{ Authorization:'Bearer ' + t.access_token } }); if (!r.ok) return null; return await r.json(); }catch(e){ return null; }
}
// the route is the map's own: same destinations (whmap.reg.ap.<character>), same preference, and its path when the map has computed it (holes and jump bridges included)
const apKeyOf = id => 'whmap.reg.ap.' + id;
const mapAp = id => { const a = store.get(apKeyOf(id), null); return a && Array.isArray(a.dests) ? a : null; };
const rtPref = () => { const a = RT && mapAp(RT.charId); return (a && a.pref) || store.get('whmap.reg.pref', 'Shorter'); };
const rtFlag = () => rtPref() === 'Safer' ? 'secure' : 'shortest';
const prefTxt = () => rtPref() === 'Safer' ? '🛡 Safer' : rtPref() === 'LessSecure' ? '☠ Less secure' : '⚡ Shorter';
function setPref(pref){
  store.set('whmap.reg.pref', pref);
  if (RT){ const a = mapAp(RT.charId) || { dests:RT.stops.map(x => String(x.sys)), open:true }; a.pref = pref; a.path = null; a.t = Date.now(); store.set(apKeyOf(RT.charId), a); }
  document.querySelectorAll('[data-wpfl]').forEach(x => x.textContent = prefTxt());
}
const routeCache = new Map();
async function legPath(a, b){   // CCP's route service, like the map (else our own graph: a jump out of high-sec costs 50 when safer)
  if (a === b) return [a];
  const pref = rtPref(), key = `${a}>${b}>${pref}`; if (routeCache.has(key)) return routeCache.get(key);
  try{ const r = await fetch(`https://esi.evetech.net/route/${a}/${b}`, { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Compatibility-Date':'2025-09-30' }, body:JSON.stringify({ preference:pref, connections:[] }) });
    if (r.ok){ const j = await r.json(), p = (Array.isArray(j) ? j : j.route || []).map(Number); if (p.length){ routeCache.set(key, p); return p; } } }catch(e){}
  await ensureGates(); await sysInfo();
  const hs = y => (secOf(y) ?? 1) >= 0.45, cost = y => pref === 'Safer' ? (hs(y) ? 1 : 50) : pref === 'LessSecure' ? (hs(y) ? 50 : 1) : 1;
  const dist = new Map([[a, 0]]), prev = new Map(), todo = [[0, a]], done = new Set();
  while (todo.length){ let k = 0; for (let i = 1; i < todo.length; i++) if (todo[i][0] < todo[k][0]) k = i;
    const [d, x] = todo.splice(k, 1)[0]; if (done.has(x)) continue; done.add(x); if (x === b) break;
    for (const y of (GATES[x] || []).slice(1)){ const nd = d + cost(y); if (nd < (dist.get(y) ?? Infinity)){ dist.set(y, nd); prev.set(y, x); todo.push([nd, y]); } } }
  if (!prev.has(b)) return [a, b]; const p = [b]; while (p[0] !== a) p.unshift(prev.get(p[0])); return p;
}
async function routeBuild(from){
  if (!RT || !RT.stops.length) return;
  // the map's path, when it leads to the same destinations and goes through where you are
  const a = mapAp(RT.charId), last = RT.stops[RT.stops.length - 1].sys;
  if (a && Array.isArray(a.path) && a.path.length && Number(a.path[a.path.length - 1]) === last && a.pref === rtPref()){
    const P = a.path.map(Number), i = P.indexOf(from);
    if (i >= 0){ RT.path = P.slice(i); RT.whp = a.whp || null; RT.fromMap = true; RT.from = from; store.set('appr.route', RT); return; } }
  RT.fromMap = false; RT.whp = null;
  const path = [from]; let cur = from;
  for (const st of RT.stops){ const leg = await legPath(cur, st.sys); path.push(...leg.slice(1)); cur = st.sys; }
  RT.path = path; RT.from = from; store.set('appr.route', RT);
}
async function routeAdd(t, dest, add, label){
  await sysInfo(); const sys = await sysOfDest(dest); if (!sys) return;
  const stop = { dest:Number(dest), sys, label };
  if (!add || !RT || RT.charId !== t.charId) RT = { charId:t.charId, char:t.charName, stops:[stop], path:[], min:false };
  else RT.stops.push(stop);
  const old = mapAp(t.charId), pref = (old && old.pref) || store.get('whmap.reg.pref', 'Shorter');
  store.set(apKeyOf(t.charId), { dests:RT.stops.map(x => String(x.sys)), pref, open:old ? old.open !== false : true, arrived:null, path:null, t:Date.now() });   // the map shows the same route
  const loc = await whereIs(t.charId); rtHere = loc ? loc.solar_system_id : null; rtDock = loc ? (loc.station_id || loc.structure_id || null) : null;
  await routeBuild(rtHere || (RT.path && RT.path[0]) || sys);
  routeShow(); routePoll();
}
// the map changed the route (new destination there, path computed with your holes, preference): follow it
window.addEventListener('storage', async e => {
  if (!e.key || !e.key.startsWith('whmap.reg.ap.')) return;
  const id = Number(e.key.slice(13)), a = mapAp(id);
  if (!a || !a.dests.length){ if (RT && RT.charId === id && !a){ RT = null; store.set('appr.route', null); routeShow(); } return; }
  if (id !== rtChar()) return;
  await sysInfo();
  const keep = new Map((RT ? RT.stops : []).map(x => [x.sys, x]));
  const stops = a.dests.map(d => keep.get(Number(d)) || { dest:Number(d), sys:Number(d), label:sysNm(Number(d)) });
  const tk = store.get('whmap.tok.' + id, null);
  RT = { charId:id, char:(RT && RT.char) || (tk && tk.charName) || '', stops, path:RT ? RT.path : [], min:RT ? RT.min : false };
  await routeBuild(rtHere || (a.path && Number(a.path[0])) || (RT.path && RT.path[0]) || stops[0].sys);
  document.querySelectorAll('[data-wpfl]').forEach(x => x.textContent = prefTxt());
  routeShow(); if (!rtTimer) routePoll();
});
function routePoll(){ clearInterval(rtTimer); rtTimer = 0; if (!RT && !S.autoAn) return;
  rtTimer = setInterval(async () => { if (!RT && !S.autoAn){ clearInterval(rtTimer); rtTimer = 0; return; }
    const id = RT ? RT.charId : rtChar(); if (!id) return;
    const loc = await whereIs(id); if (!loc) return;
    const was = rtHere; rtHere = loc.solar_system_id; rtDock = loc.station_id || loc.structure_id || null;
    if (RT && RT.path && !RT.path.includes(rtHere)) await routeBuild(rtHere);   // off the route: computed again from here
    if (was !== rtHere){ if (RT) routeShow();
      if (S.autoAn && PAGE === 'buyrep' && was != null && !(rtHere >= 31000000 && rtHere < 32000000)){ toast(`${sysNm(rtHere)}: market analysis…`); analyseHere(autoScope()); } }   // auto: each new system (not in wormhole space)
  }, 15000); }
const autoScope = () => ['station', 'system', 'jumps', 'region'].includes(S.autoScope) ? S.autoScope : 'system';
const autoRange = () => `<span style="display:inline-flex;gap:4px;align-items:center;font-size:12.5px" class="dim">range <select data-autosc style="padding:2px 4px;font-size:12px;width:auto">${[['station', 'the station'], ['system', 'the system'], ['jumps', 'within N jumps'], ['region', 'the region']].map(([v, l]) => `<option value="${v}"${autoScope() === v ? ' selected' : ''}>${l}</option>`).join('')}</select><input data-autoj type="number" min="1" max="15" value="${jumpsN()}" aria-label="Number of jumps" style="width:3.4em;padding:2px 4px;font-size:12px${autoScope() === 'jumps' ? '' : ';display:none'}"></span>`;
function autoBtn(){ if (PAGE !== 'buyrep') return ''; return `<label class="dim" style="display:inline-flex;gap:6px;align-items:center;font-size:12.5px;cursor:pointer" title="Every 15 s the position of ${esc((store.get('whmap.tok.' + (RT ? RT.charId : rtChar()), null) || {}).charName || 'your character')} is read; in each new system, Buy to reprocess runs from its station (range: ${autoScope() === 'jumps' ? 'within ' + jumpsN() + ' jumps' : 'the ' + autoScope()})"><input type="checkbox" data-auto${S.autoAn ? ' checked' : ''}> 🔁 Auto-analyse at each new system</label> ${autoRange()}`; }
function wireAuto(root){
  root.querySelectorAll('[data-autosc]').forEach(sel => sel.onchange = () => { S.autoScope = sel.value; saveS();
    document.querySelectorAll('[data-autosc]').forEach(x => x.value = S.autoScope); document.querySelectorAll('[data-autoj]').forEach(x => x.style.display = S.autoScope === 'jumps' ? '' : 'none'); });
  root.querySelectorAll('[data-autoj]').forEach(i => i.onchange = () => { S.jumps = i.value; S.jumps = jumpsN(); saveS();
    document.querySelectorAll('[data-autoj]').forEach(x => x.value = S.jumps); const j = $('#jumpsN'); if (j) j.value = S.jumps; });
  root.querySelectorAll('[data-auto]').forEach(c => c.onchange = async () => { S.autoAn = c.checked; saveS();
  document.querySelectorAll('[data-auto]').forEach(x => x.checked = S.autoAn);
  if (S.autoAn){ await sysInfo(); const loc = await whereIs(RT ? RT.charId : rtChar()); if (!loc){ toast('Position unknown: log the character in on the map with the location option', true); } else { rtHere = loc.solar_system_id; rtDock = loc.station_id || loc.structure_id || null; toast(`Auto-analysis on: next system after ${sysNm(rtHere)}`); } }
  routePoll(); }); }
// the window can be moved by its title bar; its place is kept (and kept inside the screen)
const sbH = () => { const b = document.getElementById('sitebar'); return b ? b.offsetHeight : 0; };   // floating windows stop under the site banner
let rtPos = store.get('appr.routePos', null);
function rtPlace(w){
  if (!rtPos){ w.style.left = ''; w.style.top = ''; w.style.right = ''; return; }
  const W = w.offsetWidth || 330, H = Math.min(w.offsetHeight || 60, 60);
  const x = Math.max(0, Math.min(innerWidth - W, rtPos.x)), y = Math.max(sbH(), Math.min(innerHeight - H, rtPos.y));
  w.style.left = x + 'px'; w.style.top = y + 'px'; w.style.right = 'auto';
}
addEventListener('resize', () => { const w = $('#routeW'); if (w && !w.hidden) rtPlace(w); });
function routeShow(){
  const w = $('#routeW'); if (!RT || !RT.path || !RT.path.length){ w.hidden = true; return; }
  const P = RT.path, at = Math.max(0, rtHere != null ? P.indexOf(rtHere) : 0), last = RT.stops[RT.stops.length - 1];
  const left = P.length - 1 - at, arrived = rtHere === last.sys && (!rtDock || rtDock === last.dest || last.dest === last.sys);
  const stopAt = new Map(); for (const st of RT.stops){ const l = stopAt.get(st.sys) || []; l.push(st); stopAt.set(st.sys, l); }
  w.className = RT.min ? 'min' : ''; w.hidden = false;
  w.innerHTML = `<div class="hd" data-rtmin title="Drag to move · click to fold / unfold"><b>🧭 Route</b><span class="dim">${esc(RT.char)}</span><span class="sp"></span><span class="seg" style="font-size:11px" title="Same setting as the map's route window; EVE follows its own autopilot setting"><button type="button" data-rtfl="Shorter" aria-pressed="${rtPref() === 'Shorter'}" style="padding:2px 6px">Shorter</button><button type="button" data-rtfl="Safer" aria-pressed="${rtPref() === 'Safer'}" style="padding:2px 6px">Safer</button></span><span>${arrived ? '<span style="color:var(--ok)">arrived</span>' : `${left} jump${left > 1 ? 's' : ''} left`}</span><button type="button" class="small" data-rtx title="Forget this route (EVE keeps its own)">✕</button></div>
    <div class="bd">
      <div class="dim">${rtHere ? `Now in <b style="color:var(--text)">${esc(sysNm(rtHere))}</b> <span style="color:${secColor(secOf(rtHere))}">${secTxt(secOf(rtHere))}</span>${rtDock ? ' · docked' : ''}` : 'Position unknown: the map login needs "location"'}</div>
      ${RT.fromMap ? '<div class="dim" style="font-size:11.5px">Route from the map (your wormholes and jump bridges included)</div>' : ''}
      <ol>${P.map((sy, i) => `<li class="${i < at ? 'past' : i === at && rtHere != null ? 'here' : ''}"${i === at ? ' data-here' : ''}><span class="sec" style="color:${secColor(secOf(sy))}">${secTxt(secOf(sy))}</span><span>${i === at && rtHere != null ? '▶ ' : ''}${esc(sysNm(sy))}${(stopAt.get(sy) || []).map(st => `<div class="stop">📍 ${esc(st.label)}</div>`).join('')}</span></li>`).join('')}</ol>
      <div class="row">${autoBtn()}</div>
      <div class="row"><button type="button" class="small" data-rtgo="system"${rtHere ? '' : ' disabled'}>🔎 Analyse market: this system</button><button type="button" class="small" data-rtgo="jumps"${rtHere ? '' : ' disabled'}>🔎 Within ${jumpsN()} jumps</button></div>
    </div>`;
  rtPlace(w);
  const hd = w.querySelector('[data-rtmin]'); let drag = null, moved = false;
  hd.style.cursor = 'move'; hd.style.touchAction = 'none';
  hd.onpointerdown = e => { if (e.button || e.target.closest('button')) return; const b = w.getBoundingClientRect(); drag = { x:e.clientX - b.left, y:e.clientY - b.top, sx:e.clientX, sy:e.clientY }; moved = false; hd.setPointerCapture(e.pointerId); };
  hd.onpointermove = e => { if (!drag) return; if (!moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return; moved = true;
    rtPos = { x:e.clientX - drag.x, y:e.clientY - drag.y }; rtPlace(w); };
  hd.onpointerup = e => { if (!drag) return; drag = null; if (moved){ store.set('appr.routePos', rtPos); return; } RT.min = !RT.min; store.set('appr.route', RT); routeShow(); };
  w.querySelector('[data-rtx]').onclick = () => { RT = null; store.set('appr.route', null); clearInterval(rtTimer); w.hidden = true; };
  w.querySelectorAll('[data-rtgo]').forEach(b => b.onclick = () => analyseHere(b.dataset.rtgo)); wireAuto(w);
  w.querySelectorAll('[data-rtfl]').forEach(b => b.onclick = async e => { e.stopPropagation(); if (rtPref() === b.dataset.rtfl) return; setPref(b.dataset.rtfl); await routeBuild(rtHere || RT.path[0]); routeShow(); });
  const h = w.querySelector('[data-here]'); if (h && !RT.min) h.scrollIntoView({ block:'nearest' });
}
async function analyseHere(scope){
  if (!rtHere) return; await sysInfo();
  const st = rtDock && rtDock < 100000000 ? rtDock : null;
  $('#stIn').value = sysNm(rtHere);
  if (!await pickStation(st, true)) return;   // picks the station you are docked in, else the first that can reprocess
  S.scope = scope; saveS(); syncControls();
  if (PAGE !== 'buyrep'){ store.set('appr.autoRun', Date.now()); location.href = PAGE_URL.buyrep; return; }   // the search runs on its own page
  renderTab(); setTimeout(() => { const g = $('#brGo'); if (g) g.click(); }, 150);
}
// whose route: the character chosen at the top left (when it is logged in on the map), else the map's last active character
function rtChar(){
  const ids = chars().map(t => t.charId);
  if (S.char && ids.includes(Number(S.char))) return Number(S.char);
  const last = Number(store.get('whmap.lastChar', 0)); if (ids.includes(last)) return last;
  return ids[0] || null;
}
async function routeFor(id){
  clearInterval(rtTimer); rtTimer = 0; rtHere = null; rtDock = null;
  if (!id){ RT = null; routeShow(); routePoll(); return; }
  await sysInfo();
  const mine = store.get('appr.route', null), a = mapAp(id), tk = store.get('whmap.tok.' + id, null);
  if (a && a.dests.length){
    const keep = new Map((mine && mine.charId === id ? mine.stops : []).map(x => [x.sys, x]));
    RT = { charId:id, char:(tk && tk.charName) || '', stops:a.dests.map(d => keep.get(Number(d)) || { dest:Number(d), sys:Number(d), label:sysNm(Number(d)) }), path:[], min:!!(mine && mine.min) };
  } else if (mine && mine.charId === id && mine.stops && mine.stops.length) RT = mine;
  else { RT = null; routeShow(); routePoll(); return; }
  const loc = await whereIs(id); if (loc){ rtHere = loc.solar_system_id; rtDock = loc.station_id || loc.structure_id || null; }
  await routeBuild(rtHere || (a && a.path && Number(a.path[0])) || (RT.path && RT.path[0]) || RT.stops[0].sys);
  routeShow(); routePoll();
}
async function dockedHubs(){
  const out = [], toks = [];
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) toks.push(t); } } }catch(e){}
  for (const t0 of toks){
    const sc = jwt(t0.access_token || '').scp || []; if (!(Array.isArray(sc) ? sc : [sc]).includes('esi-location.read_location.v1')) continue;
    const t = await freshTok(t0); if (!t) continue;
    try{
      const loc = await (await fetch(`${ESI}/characters/${t.charId}/location/`, { headers:{ Authorization:'Bearer ' + t.access_token } })).json();
      if (loc.structure_id){ out.push({ k:'dock' + t.charId, name:`📍 ${t.charName}: in a structure (no access)`, short:'Structure', disabled:true }); continue; }
      if (!loc.station_id) continue;
      const st = await (await fetch(`${ESI}/universe/stations/${loc.station_id}/`)).json();
      const sy = await (await fetch(`${ESI}/universe/systems/${st.system_id}/`)).json();
      const co = await (await fetch(`${ESI}/universe/constellations/${sy.constellation_id}/`)).json();
      out.push({ k:'dock' + t.charId, name:`📍 ${st.name} (${t.charName})`, short:st.name.split(' - ')[0], region:co.region_id, station:loc.station_id, dock:true });
    }catch(e){}
  }
  return out;
}
const STRUCT_SCOPES = ['esi-markets.structure_markets.v1', 'esi-universe.read_structures.v1'];
async function dockHubOf(t){
  const h = { headers:{ Authorization:'Bearer ' + t.access_token } };
  const lr = await fetch(`${ESI}/characters/${t.charId}/location/`, h); if (!lr.ok) throw new Error('location ' + lr.status);   // no permission or session expired: said, not taken for 'in space'
  const loc = await lr.json();
  const sysId = loc.solar_system_id; let region = null;
  try{ const sy = await (await fetch(`${ESI}/universe/systems/${sysId}/`)).json(); const co = await (await fetch(`${ESI}/universe/constellations/${sy.constellation_id}/`)).json(); region = co.region_id; }catch(e){}
  if (loc.station_id){ const st = await (await fetch(`${ESI}/universe/stations/${loc.station_id}/`)).json();
    return { k:'dock' + t.charId, name:`📍 ${st.name}`, short:st.name.split(' - ')[0], region, station:loc.station_id, dock:true, who:t.charName, noRep:!(st.services || []).includes('reprocessing-plant') }; }
  if (loc.structure_id){
    if (!STRUCT_SCOPES.every(x => scopesOf(t).includes(x))) return { k:'dock' + t.charId, name:'📍 Structure (no access yet)', short:'Structure', region, structure:loc.structure_id, needScope:true, disabled:true, who:t.charName };
    let name = 'Structure'; try{ const r = await fetch(`${ESI}/universe/structures/${loc.structure_id}/`, h); if (r.ok) name = (await r.json()).name; }catch(e){}
    return { k:'dock' + t.charId, name:`📍 ${name}`, short:name.split(' - ')[0], region, structure:loc.structure_id, dock:true, tok:t, who:t.charName };
  }
  return null;                                                   // in space
}
// a structure's market: every order at once (EVE gives them all together), kept a few minutes
const structOrders = new Map();
async function structBook(hub){
  const c = structOrders.get(hub.structure); if (c && Date.now() - c.t < 5 * 60000) return c.by;
  const t = await freshTok(hub.tok); if (!t) throw new Error('EVE session expired');
  const by = new Map(); let page = 1, pages = 1;
  do{ const r = await fetch(`${ESI}/markets/structures/${hub.structure}/?page=${page}`, { headers:{ Authorization:'Bearer ' + t.access_token } });
    if (!r.ok) throw new Error('This structure does not share its market with you (' + r.status + ')');
    pages = Number(r.headers.get('x-pages')) || 1;
    for (const o of await r.json()){ let b = by.get(o.type_id); if (!b) by.set(o.type_id, b = { buy:[], sell:[] }); (o.is_buy_order ? b.buy : b.sell).push([o.price, o.volume_remain]); }
  } while (++page <= pages);
  for (const b of by.values()){ b.buy.sort((x, y) => y[0] - x[0]); b.sell.sort((x, y) => x[0] - y[0]); }
  structOrders.set(hub.structure, { t:Date.now(), by }); return by;
}
// the chosen character's dock: the market of everything on this page
async function useDock(t){
  setTimeout(checkHubsRep, 1500);
  const st = $('#dockSt');
  try{ const h = await dockHubOf(await freshTok(t) || t);
    if (!h){ st.innerHTML = `<span class="warn">${esc(t.charName)} is not docked: the market stays ${esc((HUBS.find(x => x.k === S.hub) || HUBS[0]).short)}.</span>`; return; }
    const i = HUBS.findIndex(x => x.k === h.k); if (i >= 0) HUBS.splice(i, 1, h); else HUBS.unshift(h);
    fillHubs();
    if (h.needScope){ st.innerHTML = `${esc(t.charName)} is docked in a structure: reading its market needs the permissions <code>esi-markets.structure_markets.v1</code> and <code>esi-universe.read_structures.v1</code> on the site's EVE application (developers.eveonline.com). The market stays ${esc((HUBS.find(x => x.k === S.hub) || HUBS[0]).short)}.`; $('#hub').value = S.hub; return; }
    S.hub = h.k; saveS(); $('#hub').value = h.k;
    st.innerHTML = `Market: <b>${esc(h.name.replace('📍 ', ''))}</b>, where ${esc(t.charName)} is docked.${h.noRep ? ' <span class="warn">⚠ This station has no reprocessing plant: type the system of one below.</span>' : ''}`;
    if (A && A.rows.length && !A.snap) appraise(); else if ((S.tab === 'buyrep' || S.tab === 'maxbuy') && $('#tabBody')) renderTab();
  }catch(e){ st.innerHTML = `<span class="warn">⚠ Could not read where ${esc(t.charName)} is docked (log it in again on the <a href="../" target="_blank" rel="noopener">map</a>), or type the station's system below.</span>`; }
}
// stations: has it a reprocessing plant? (EVE's services list, asked once per station)
const repCache = store.get('appr.repst', {});
async function canReprocess(h){
  if (!h.station) return null;                                   // structures: unknown here
  if (repCache[h.station] == null){ try{ const x = await (await fetch(`${ESI}/universe/stations/${h.station}/`)).json(); repCache[h.station] = (x.services || []).includes('reprocessing-plant'); store.set('appr.repst', repCache); }catch(e){ return null; } }
  return repCache[h.station];
}
function fillHubs(){
  const sel = $('#hub'), shown = HUBS.filter(h => !S.repOnly || h.disabled || repCache[h.station] !== false);
  sel.innerHTML = shown.map(h => `<option value="${h.k}"${h.disabled ? ' disabled' : ''}>${esc(h.name)}${repCache[h.station] === false ? ' · no reprocessing' : ''}</option>`).join('');
  if (!shown.some(h => h.k === S.hub && !h.disabled)){ const f = shown.find(h => !h.disabled); if (f){ S.hub = f.k; saveS(); } }
  sel.value = S.hub;
  const b = $('#repOnly'); if (b){ b.setAttribute('aria-pressed', String(!!S.repOnly)); b.textContent = S.repOnly ? '♻ Reprocessing stations only ✓' : '♻ Reprocessing stations only'; }
}
async function checkHubsRep(){ await Promise.all(HUBS.map(canReprocess)); fillHubs(); }
async function pickStation(prefer, auto){
  const name = $('#stIn').value.trim(), out = $('#stPick'); if (!name) return;
  out.innerHTML = '<span class="dim">…</span>';
  try{
    const r = await fetch(`${ESI}/universe/ids/`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify([name]) });
    const sys = ((r.ok ? await r.json() : {}).systems || [])[0]; if (!sys){ out.innerHTML = `<span class="bad">Unknown system: ${esc(name)}</span>`; return; }
    const sy = await (await fetch(`${ESI}/universe/systems/${sys.id}/`)).json(), co = await (await fetch(`${ESI}/universe/constellations/${sy.constellation_id}/`)).json();
    const sts = await Promise.all((sy.stations || []).map(id => fetch(`${ESI}/universe/stations/${id}/`).then(x => x.json()).then(x => ({ id, name:x.name, rep:(x.services || []).includes('reprocessing-plant') })).catch(() => null)));
    const all = sts.filter(Boolean); for (const x of all) repCache[x.id] = x.rep; store.set('appr.repst', repCache);
    const list = S.repOnly ? all.filter(x => x.rep) : all;
    if (!list.length){ if (auto) toast(`${sys.name}: no ${S.repOnly ? 'station that can reprocess' : 'NPC station'}, nothing analysed`); out.innerHTML = `<span class="bad">${all.length ? `None of the ${all.length} NPC station(s) of ${esc(sys.name)} can reprocess.` : `${esc(sys.name)} has no NPC station.`}</span>`; return; }
    const use = st => { const h = { k:'st' + st.id, name:`📍 ${st.name}`, short:st.name.split(' - ')[0], region:co.region_id, station:st.id };
      const i = HUBS.findIndex(x => x.k === h.k); if (i < 0) HUBS.unshift(h);
      fillHubs();
      S.hub = h.k; saveS(); $('#hub').value = h.k; out.innerHTML = `Market: <b>${esc(st.name)}</b>`; $('#stIn').value = '';
      if (A && A.rows.length && !A.snap) appraise(); else if ((S.tab === 'buyrep' || S.tab === 'maxbuy') && $('#tabBody')) renderTab(); };
    if (auto){ use(list.find(x => x.id === prefer) || list.find(x => x.rep) || list[0]); return true; }
    if (list.length === 1){ use(list[0]); return; }
    out.innerHTML = list.map((x, i) => `<button type="button" class="small" data-sti="${i}" style="margin:2px">${esc(x.name)}${x.rep ? '' : ' · no reprocessing'}</button>`).join('');
    out.querySelectorAll('[data-sti]').forEach(b => b.onclick = () => use(list[+b.dataset.sti]));
  }catch(e){ out.innerHTML = '<span class="bad">EVE did not answer, try again.</span>'; }
}
// a whole region as the market, wherever the character is: every station of it
let REGIONS = null;
const regionHub = (id, name) => ({ k:'rg' + id, name:`🌐 Whole region: ${name}`, short:name, region:id, whole:true });
async function loadRegions(){
  try{ REGIONS = ((await (await fetch('../../regions/data/index.json')).json()).regions || []).filter(x => x.id < 11000000 && x.n).sort((a, b) => a.name.localeCompare(b.name)); }catch(e){ REGIONS = []; }
  for (const x of REGIONS) REGION_NAMES[x.id] = REGION_NAMES[x.id] || x.name;
  const sel = $('#regIn'); sel.innerHTML = '<option value="">Choose a region…</option>' + REGIONS.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  const m = /^rg(\d+)$/.exec(S.hub || ''), saved = m && REGIONS.find(x => x.id === Number(m[1]));
  if (saved){ if (!HUBS.some(h => h.k === S.hub)) HUBS.unshift(regionHub(saved.id, saved.name)); fillHubs(); syncControls(); }
  sel.onchange = () => { const x = REGIONS.find(y => y.id === Number(sel.value)); if (!x) return;
    const h = regionHub(x.id, x.name); if (!HUBS.some(y => y.k === h.k)) HUBS.unshift(h);
    S.hub = h.k; S.regName = x.name; saveS(); fillHubs(); syncControls(); sel.value = '';
    $('#stPick').innerHTML = `Market: <b>every station of ${esc(x.name)}</b>`;
    if (A && A.rows.length && !A.snap) appraise(); else if ((S.tab === 'buyrep' || S.tab === 'maxbuy') && $('#tabBody')) renderTab(); };
}
async function addDocked(){
  const d = await dockedHubs(); if (!d.length) return;
  for (const h of d.reverse()) if (!HUBS.some(x => x.k === h.k)) HUBS.unshift(h);
  fillHubs();
  if (!HUBS.some(h => h.k === S.hub && !h.disabled)) S.hub = 'jita';
  $('#hub').value = S.hub;
  const ok = d.filter(h => !h.disabled); if (ok.length) toast(`Your station added to the markets: ${ok.map(h => h.short).join(', ')}`);
}

/* ---------- The character the appraisal is for: its skills and implants set the reprocessing yields, the sales tax and the broker fee ---------- */
const SK = { rep:3385, eff:3389, scrap:12196, acc:16622, broker:3446 };
const ORE_SKILL = { Veldspar:60377, Scordite:60377, Pyroxeres:60377, Plagioclase:60377, Mordunium:60377,
  Omber:60378, Kernite:60378, Jaspet:60378, Hemorphite:60378, Hedbergite:60378, Ytirium:60378,
  Gneiss:60379, 'Dark Ochre':60379, Crokite:60379, Eifyrium:60379, Spodumain:60380, Bistot:60380, Arkonor:60380, Ducinium:60380,
  Talassonite:60381, Rakovene:60381, Bezdnacine:60381, Mercoxit:12189, Ice:18025,
  'Ubiquitous Moon Asteroids':46152, 'Common Moon Asteroids':46153, 'Uncommon Moon Asteroids':46154, 'Rare Moon Asteroids':46155, 'Exceptional Moon Asteroids':46156 };
const IMPLANT_BONUS = { 27175:1, 27169:2, 27174:4 };   // Zainou 'Beancounter' Reprocessing RX-801 / 802 / 804
const NEED = ['esi-skills.read_skills.v1', 'esi-clones.read_implants.v1'];
let CH = null;   // { id, name, sk:{ skill id: level }, imp:% }
S.base = S.base || 50; S.baseTax = S.baseTax || 7.5;
if (!S.yieldsV2){ if (S.yieldOre === 90.6) S.yieldOre = 50; if (S.yieldScrap === 55) S.yieldScrap = 50; S.yieldsV2 = 1; saveS(); }   // the old default (90.6 %) made most things look profitable
const lvl = id => (CH && CH.sk[id]) || 0;
function yieldFor(id){
  if (!CH) return isOreCat(id) ? S.yieldOre : S.yieldScrap;
  const it = id > 0 ? T.byId.get(id) : null;
  if (!it || !isOreCat(id)) return S.base * (1 + 0.02 * lvl(SK.scrap));                     // modules, ships, anything else: scrapmetal
  const spec = ORE_SKILL[grpOf(it)];
  return S.base * (1 + 0.03 * lvl(SK.rep)) * (1 + 0.02 * lvl(SK.eff)) * (1 + 0.02 * (spec ? lvl(spec) : 0)) * (1 + (CH.imp || 0) / 100);
}
const yieldOreDefault = () => S.base * (1 + 0.03 * lvl(SK.rep)) * (1 + 0.02 * lvl(SK.eff)) * (1 + (CH && CH.imp || 0) / 100);
const chTax = () => +(S.baseTax * (1 - 0.11 * lvl(SK.acc))).toFixed(2), chBroker = () => +Math.max(0, 3 - 0.3 * lvl(SK.broker)).toFixed(2);
function chYieldTxt(){
  return `<b>${esc(CH.name)}</b>: Reprocessing ${lvl(SK.rep)}, Reprocessing Efficiency ${lvl(SK.eff)}, Scrapmetal Processing ${lvl(SK.scrap)}${CH.imp ? `, implant +${CH.imp} %` : ''}; the ore processing skill of each ore is applied too.
    <br>Base yield of the place you reprocess at <input id="yBase" type="number" step="0.5" min="0" max="100" value="${S.base}" style="width:70px"> % <span class="dim">(NPC station 50; a structure with rigs more)</span>
    <br>Ore without its own skill: <b>${yieldOreDefault().toFixed(1)} %</b> · other items (scrapmetal): <b>${yieldFor(-1).toFixed(1)} %</b>`;
}
function chars(){ const out = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) out.push(t); } } }catch(e){} return out.sort((a, b) => String(a.charName).localeCompare(String(b.charName))); }
const scopesOf = t => { const s = jwt((t && t.access_token) || '').scp || []; return Array.isArray(s) ? s : [s]; };
// skills and implants come from the Fitting page's login (its EVE application has that permission); the map's login gives the dock
const FIT_CLIENT = '5a46c9a772c0466888cd6785d4fe7244';
const fitChars = () => store.get('fit.chars', []);
async function freshFit(t){
  if (Date.now() < (t.exp || 0) - 60000) return t;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:FIT_CLIENT }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token);
    const n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 };
    store.set('fit.chars', fitChars().map(x => x.charId === t.charId ? n : x)); return n; }catch(e){ return null; }
}
// connexion d'un perso pour ses compétences, par la page Fitting (son appli EVE a la permission), retour ici (16/12/2026)
const fitLogin = () => { const u = new URL(location.href); u.searchParams.delete('fitlogin'); location.href = '/fitting/?login=' + encodeURIComponent(u.pathname + u.search); };
document.addEventListener('click', e => { if (e.target.closest('[data-fitlogin]')) fitLogin(); });
{ const q = new URLSearchParams(location.search), r = q.get('fitlogin');
  if (r === 'ok'){ const id = String(store.get('fit.skillsel', '') || '').replace(/^c:/, ''); if (id){ S.char = id; saveS(); } }   // le perso choisi chez EVE devient celui de la page
  if (r){ q.delete('fitlogin'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    setTimeout(() => { const st = document.getElementById('charSt'); if (r !== 'ok' && st) st.insertAdjacentHTML('afterbegin', '<span class="bad">EVE login cancelled or refused.</span> '); }, 1500); } }
async function loadChar(id){
  const st = $('#charSt'); CH = null;
  if (!id){ st.textContent = 'Manual yields and taxes (Appraisal page, Reprocess & compress tab).'; $('#dockSt').textContent = ''; afterChar(); return; }
  const mapT = chars().find(t => String(t.charId) === String(id)), fitT = fitChars().find(t => String(t.charId) === String(id)), name = (mapT || fitT || {}).charName || '';
  if (!fitT){ st.innerHTML = `<span class="bad">${esc(name)}'s skills are not readable yet.</span> <button type="button" class="primary small" data-fitlogin>Log this character in</button><br><span class="dim">EVE asks you to choose the character and to allow reading its skills and implants; you come back here.</span>`; afterChar(); if (mapT) useDock(mapT); return; }
  st.textContent = 'Reading skills…';
  try{
    let sk = null, imp = 0;
    const t = await freshFit(fitT);
    if (t){ const h = { headers:{ Authorization:'Bearer ' + t.access_token } };
      const r = await fetch(`${ESI}/characters/${t.charId}/skills/`, h); if (r.ok) sk = Object.fromEntries(((await r.json()).skills || []).map(x => [x.skill_id, x.active_skill_level]));
      try{ const im = await (await fetch(`${ESI}/characters/${t.charId}/implants/`, h)).json(); for (const x of im || []) imp = Math.max(imp, IMPLANT_BONUS[x] || 0); }catch(e){} }
    if (!sk){ const cd = store.get('fit.chardata', {})[id]; if (cd && cd.skills){ sk = cd.skills; for (const x of cd.implants || []) imp = Math.max(imp, IMPLANT_BONUS[x] || 0); } }   // what Fitting read last time
    if (!sk){ st.innerHTML = `<span class="bad">${esc(name)}: EVE session expired.</span> <button type="button" class="primary small" data-fitlogin>Log in again</button>`; afterChar(); return; }
    CH = { id:Number(id), name, sk, imp };
    st.innerHTML = `Skills applied: ore yield up to <b>${yieldOreDefault().toFixed(1)} %</b>, scrapmetal <b>${yieldFor(-1).toFixed(1)} %</b>, sales tax <b>${chTax()} %</b> (Accounting ${lvl(SK.acc)}), broker fee <b>${chBroker()} %</b> (Broker Relations ${lvl(SK.broker)}, without standings).`;
    BR.broker = MX.broker = chBroker(); setTax(chTax());   // la taxe du perso devient celle des trois outils de marché
    if (mapT) useDock(mapT); else $('#dockSt').innerHTML = `<span class="warn">⚠ Where ${esc(name)} is docked is unknown: log ${esc(name)} in on the <a href="../" target="_blank" rel="noopener">map</a> too, or type the station's system below.</span>`;
  }catch(e){ st.innerHTML = '<span class="bad">Could not read the skills.</span>'; }
  afterChar();
}
function afterChar(){ RP.key = ''; if (A && A.rows.length) render(A); else if ((S.tab === 'buyrep' || S.tab === 'maxbuy') && $('#tabBody')) renderTab(); }
// log in again with the skills and implants added to what the character already allows (the map keeps working)
async function charLogin(t, extra){
  const cid = await clientIdOf(); if (!cid){ toast('No EVE application set for the site', true); return; }
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'a3' + b64(crypto.getRandomValues(new Uint8Array(12)));                       // "a3": the site root sends the answer back to v3/appraisal/
  sessionStorage.setItem('appr.pkce', JSON.stringify({ verifier, state })); sessionStorage.setItem('appr.back', PAGE);
  const scope = [...new Set([...scopesOf(t), ...NEED, 'esi-location.read_location.v1', ...(extra || [])])].join(' ');
  const root = location.origin + location.pathname.replace(/v[23]\/(?:appraisal|buy-to-reprocess|max-buy)\/(index\.html)?$/, '');
  // opened inside the map (v3): CCP's login page cannot show in a frame, so the whole tab goes there, then comes back to the map
  const inMap = window.top !== window; if (inMap) sessionStorage.setItem('appr.inmap', '1'); else sessionStorage.removeItem('appr.inmap');
  (inMap ? window.top.location : location).href = `${SSO}/authorize/?` + new URLSearchParams({ response_type:'code', redirect_uri:root, client_id:cid, scope, code_challenge:challenge, code_challenge_method:'S256', state });
}
async function charCallback(){
  const q = new URLSearchParams(location.search); if (!q.has('code')) return null;
  history.replaceState(null, '', location.pathname);
  const saved = JSON.parse(sessionStorage.getItem('appr.pkce') || 'null'); if (!saved || saved.state !== q.get('state')) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'authorization_code', code:q.get('code'), client_id:await clientIdOf(), code_verifier:saved.verifier }) });
    if (!r.ok) throw new Error(); const j = await r.json(), c = jwt(j.access_token), id = Number(String(c.sub || '').split(':').pop());
    store.set('whmap.tok.' + id, { access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000, charId:id, charName:c.name || '' });
    if (sessionStorage.getItem('appr.inmap')){ sessionStorage.removeItem('appr.inmap'); sessionStorage.removeItem('appr.back'); S.char = String(id); saveS(); location.replace('../?open=appraisal'); return null; }   // back to the map, appraisal open
    const back = sessionStorage.getItem('appr.back'); sessionStorage.removeItem('appr.back'); if (back && back !== PAGE && PAGE_URL[back]){ S.char = String(id); saveS(); location.replace(PAGE_URL[back]); return null; }   // the login came from another page of the tool
    return id; }
  catch(e){ toast('EVE refused the login', true); return null; }
}
function setupChar(back){
  const seen = new Set(), cs = [...chars(), ...fitChars()].filter(t => t && t.charId && !seen.has(t.charId) && seen.add(t.charId)).sort((a, b) => String(a.charName).localeCompare(String(b.charName)));
  const sel = $('#char');
  sel.innerHTML = '<option value="">None: my own yields and taxes</option>' + cs.map(t => `<option value="${t.charId}">${esc(t.charName)}</option>`).join('');
  const want = back || S.char || ''; sel.value = cs.some(t => String(t.charId) === String(want)) ? String(want) : '';
  sel.onchange = () => { S.char = sel.value; saveS(); loadChar(sel.value); routeFor(rtChar()); };
  if (!cs.length) $('#charSt').innerHTML = '<button type="button" class="primary small" data-fitlogin>Log a character in</button> <span class="dim">to use its skills (yields, taxes).</span>';
  loadChar(sel.value);
}

/* ---------- Parsing: one pass, any EVE copy format ---------- */
function qty(s){
  s = String(s).trim().replace(/[   ]/g, ' ');
  if (/^\d+$/.test(s)) return Number(s);
  if (/^\d{1,3}([ .,']\d{3})+$/.test(s)) return Number(s.replace(/[ .,']/g, ''));
  return null;
}
function look(name){
  if (!name) return null;
  let n = name.trim().replace(/\s+/g, ' ').replace(/\*$/, '').trim();
  let id = T.idx.get(n.toLowerCase());
  if (id) return id;
  n = n.replace(/\s*\((?:copy|original|fitted|cargo|drone bay|dropped|destroyed|in container)[^)]*\)\s*$/i, '');
  return T.idx.get(n.toLowerCase()) || null;
}
function parse(text){
  const out = [], bad = [];
  const add = (id, q, src) => out.push({ id, q:Math.max(1, q || 1), src });
  for (const raw of text.split(/\r?\n/)){
    const line = raw.replace(/[  ]/g, ' ').trim();
    if (!line) continue;
    if (/^\[(empty|vide|leer)[^\]]*\]$/i.test(line)) continue;                     // EFT empty slots
    let m = line.match(/^\[([^,\]]+),[^\]]*\]$/);                                    // EFT header: [Ship, Fit name]
    if (m){ const id = look(m[1]); if (id) add(id, 1, line); else bad.push(line); continue; }
    if (/destroyed|détruit|zerstört/i.test(line) && /qty|quantité|anzahl/i.test(line)) continue;   // killmail: destroyed items are gone
    if (line.includes('\t')){                                                         // inventory, contract, assets, d-scan…
      const cells = line.split('\t').map(s => s.trim());
      let id = null, at = -1;
      for (let i = 0; i < cells.length; i++){ id = look(cells[i]); if (id){ at = i; break; } }
      if (!id){ bad.push(line); continue; }
      let q = null; for (let i = at + 1; i < cells.length && q == null; i++) q = qty(cells[i]);
      if (q == null && at > 0) q = qty(cells[0]);
      add(id, q == null ? 1 : q, line); continue;
    }
    let id = look(line); if (id){ add(id, 1, line); continue; }
    if ((m = line.match(/^(.+?),\s*(?:qty|quantité|anzahl):\s*([\d .,']+)/i))){ id = look(m[1]); if (id){ add(id, qty(m[2]), line); continue; } }   // killmail
    if ((m = line.match(/^(.+?)\s*\(\s*([\d .,']+)\s*(?:units?|unités?|einheiten|шт\.?)?\s*\)$/i))){ id = look(m[1]); if (id && qty(m[2]) != null){ add(id, qty(m[2]), line); continue; } }   // reprocessing window: Name (1486 Units)
    if ((m = line.match(/^(.+?)\s+[x×]\s?([\d .,']+)$/i))){ id = look(m[1]); if (id){ add(id, qty(m[2]), line); continue; } }      // Name x5
    if ((m = line.match(/^([\d .,']+?)\s*[x×]?\s+(.+)$/i))){ id = look(m[2]); if (id && qty(m[1]) != null){ add(id, qty(m[1]), line); continue; } }   // 5 Name, 5x Name (cargo scan)
    if ((m = line.match(/^(.+?)\s+([\d .,']+)$/))){ id = look(m[1]); if (id && qty(m[2]) != null){ add(id, qty(m[2]), line); continue; } }     // multibuy: Name 5
    if ((m = line.match(/^([^,]+),\s*(.+)$/))){ id = look(m[1]); if (id){ add(id, 1, line); continue; } }                          // EFT module, charge
    bad.push(line);
  }
  return { items:out, bad };
}

/* ---------- Market: station order book from ESI ---------- */
const books = new Map();   // hub:type -> { t, buy:[[p,v]] desc, sell:[[p,v]] asc }
// where the orders are taken from: the station, its whole system, or its whole region (S.scope); a structure is always itself
const scopeOf = hub => hub.structure || hub.only ? 'station' : hub.whole ? 'region' : (S.scope || 'station');
const jumpsN = () => Math.max(1, Math.min(15, Math.round(Number(S.jumps) || 5)));
const hk = hub => hub.k + '@' + scopeOf(hub) + (scopeOf(hub) === 'jumps' ? jumpsN() : '');
// stargate graph (appraisal/data/gates.json: system -> [region, neighbours…]); systems within n jumps of the hub, and their regions
let GATES = null;
async function nearOf(hub){
  const n = jumpsN(), sys = await systemOf(hub), key = sys + ':' + n;
  if (hub.near && hub.near.key === key) return hub.near;
  if (!GATES) GATES = await (await fetch('../../appraisal/data/gates.json')).json();
  const dist = new Map([[sys, 0]]), seen = { has:x => dist.has(x) }; let ring = [sys];
  for (let d = 0; d < n && ring.length; d++){ const next = [];
    for (const s of ring) for (const t of (GATES[s] || []).slice(1)) if (!dist.has(t)){ dist.set(t, d + 1); next.push(t); }
    ring = next; }
  const regions = new Set([hub.region]); for (const s of dist.keys()) if (GATES[s]) regions.add(GATES[s][0]);
  return hub.near = { key, systems:seen, dist, regions:[...regions] };
}
async function systemOf(hub){
  if (hub.system) return hub.system;
  try{ const x = await (await fetch(`${ESI}/universe/stations/${hub.station}/`)).json(); hub.system = x.system_id; }catch(e){}
  return hub.system;
}
async function ensureGates(){ if (!GATES) GATES = await (await fetch('../../appraisal/data/gates.json')).json(); return GATES; }
const distCache = new Map();
function distFrom(sy){   // stargate jumps from a system to every other (k-space)
  if (distCache.has(sy)) return distCache.get(sy);
  const dist = new Map([[sy, 0]]); let ring = [sy];
  for (let d = 0; ring.length && d < 60; d++){ const next = []; for (const s of ring) for (const t of (GATES && GATES[s] || []).slice(1)) if (!dist.has(t)){ dist.set(t, d + 1); next.push(t); } ring = next; }
  distCache.set(sy, dist); return dist;
}
// mineral order books of a whole region, with each buy order's location and range (to know which stations it can buy from)
const minBooks = new Map();
async function minBook(region, id){
  const key = region + ':' + id, c = minBooks.get(key); if (c && Date.now() - c.t < 5 * 60000) return c;
  const orders = []; let page = 1, pages = 1;
  do{ const r = await fetch(`${ESI}/markets/${region}/orders/?datasource=tranquility&order_type=all&type_id=${id}&page=${page}`);
    if (!r.ok){ if (r.status === 404) break; throw new Error('ESI ' + r.status); }
    pages = Number(r.headers.get('x-pages')) || 1; orders.push(...await r.json()); } while (++page <= pages);
  const mb = { t:Date.now(), buys:orders.filter(o => o.is_buy_order).sort((a, b) => b.price - a.price), sellAt:new Map(), reach:new Map() };
  for (const o of orders) if (!o.is_buy_order){ const p = mb.sellAt.get(o.location_id); if (!p || o.price < p) mb.sellAt.set(o.location_id, o.price); }
  minBooks.set(key, mb); return mb;
}
// historique des 30 derniers jours d'un minerai (ou de tout ce qui sort du recyclage) dans une région : prix moyen, volume par jour (16/12/2026)
const minHists = new Map();
async function minHist(region, id){
  const key = region + ':' + id, c = minHists.get(key); if (c && Date.now() - c.t < 6 * 3600e3) return c;
  let avg = 0, vol = 0;
  try{ const r = await fetch(`${ESI}/markets/${region}/history/?datasource=tranquility&type_id=${id}`);
    if (r.ok){ const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), h = (await r.json()).filter(d => d.date >= since); /* ESI ne donne que les jours avec des ventes */ const v = h.reduce((m, x) => m + x.volume, 0); vol = v / 30; avg = v ? h.reduce((m, x) => m + x.average * x.volume, 0) / v : 0; } }catch(e){}
  const o = { t:Date.now(), avg, vol }; minHists.set(key, o); return o;
}
function reachOf(mb, id, loc, sy){   // buy levels [[price, volume]] that can buy at station loc (system sy)
  if (mb.reach.has(loc)) return mb.reach.get(loc);
  const dist = distFrom(sy), lv = [];
  for (const o of mb.buys){ const r = o.range;
    const ok = o.location_id === loc || r === 'region' || (r === 'solarsystem' && o.system_id === sy) || (/^\d+$/.test(r) && (dist.get(o.system_id) ?? 99) <= Number(r));
    if (ok ) lv.push([o.price, o.volume_remain]); }
  mb.reach.set(loc, lv); return lv;
}
async function getBook(hub, id){
  const key = hk(hub) + ':' + id, c = books.get(key);
  if (c && Date.now() - c.t < 5 * 60000) return c;
  if (hub.structure){ const by = await structBook(hub), b0 = by.get(Number(id)) || { buy:[], sell:[] }; const b = { t:Date.now(), buy:b0.buy, sell:b0.sell }; books.set(key, b); return b; }
  const orders = [], sc = scopeOf(hub), near = sc === 'jumps' ? await nearOf(hub) : null;
  for (const reg of near ? near.regions : [hub.region]){
    let page = 1, pages = 1;
    do{
      const r = await fetch(`${ESI}/markets/${reg}/orders/?datasource=tranquility&order_type=all&type_id=${id}&page=${page}`);
      if (!r.ok){ if (r.status === 404) break; throw new Error('ESI ' + r.status); }
      pages = Number(r.headers.get('x-pages')) || 1;
      orders.push(...await r.json());
    } while (++page <= pages);
  }
  const sys = sc === 'system' ? await systemOf(hub) : null;
  const at = sc === 'region' ? orders : sc === 'jumps' ? orders.filter(o => near.systems.has(o.system_id)) : sc === 'system' ? orders.filter(o => o.system_id === sys) : orders.filter(o => o.location_id === hub.station);
  const b = { t:Date.now(),
    buy:at.filter(o => o.is_buy_order).map(o => [o.price, o.volume_remain]).sort((x, y) => y[0] - x[0]),
    sell:at.filter(o => !o.is_buy_order).map(o => [o.price, o.volume_remain]).sort((x, y) => x[0] - y[0]), sellBy:new Map() };
  b.locSys = new Map(); for (const o of at) if (!o.is_buy_order) b.locSys.set(o.location_id, o.system_id);
  for (const o of at) if (!o.is_buy_order){ let l = b.sellBy.get(o.location_id); if (!l) b.sellBy.set(o.location_id, l = []); l.push([o.price, o.volume_remain]); }
  for (const l of b.sellBy.values()) l.sort((x, y) => x[0] - y[0]);
  books.set(key, b);
  return b;
}
async function pool(items, n, fn, onStep){
  let i = 0, done = 0; const errs = [];
  await Promise.all(Array.from({ length:Math.min(n, items.length) }, async () => {
    while (i < items.length){ const k = i++; try{ await fn(items[k]); }catch(e){ errs.push(e); } onStep(++done, items.length); }
  }));
  return errs;
}
/* Walk the book: what q units really fetch (into buy orders) or cost (from sell orders) */
function walk(levels, q){
  let left = q, tot = 0;
  for (const [p, v] of levels){ const take = Math.min(left, v); tot += take * p; left -= take; if (!left) break; }
  return { filled:q - left, total:tot };
}
function value(book, q, depth){
  const top = { buy:book.buy.length ? book.buy[0][0] : 0, sell:book.sell.length ? book.sell[0][0] : 0 };
  if (!depth) return { buyU:top.buy, sellU:top.sell, buyFill:q, sellFill:q, topBuy:top.buy, topSell:top.sell };
  const b = walk(book.buy, q), s = walk(book.sell, q);
  // unfilled units: valued at the last price reached is optimistic; Janice-like tools ignore depth. We count unfilled sell-side as 0 and buy-side at the last sell price.
  const lastSell = book.sell.length ? book.sell[book.sell.length - 1][0] : 0;
  return { buyU:b.total / q, sellU:(s.total + (q - s.filled) * lastSell) / q, buyFill:b.filled, sellFill:s.filled, topBuy:top.buy, topSell:top.sell };
}

/* ---------- Appraisal state ---------- */
let A = null;   // { t, hub, depth, rows:[{id,q,buyU,sellU,buyFill,sellFill,off}], bad:[], snap }
let sortBy = { k:'total', dir:-1 };
const basisU = r => S.basis === 'buy' ? r.buyU : S.basis === 'sell' ? r.sellU : (r.buyU + r.sellU) / 2;
function totals(){
  const on = A.rows.filter(r => !r.off);
  const sum = f => on.reduce((m, r) => m + f(r), 0);
  return { buy:sum(r => r.buyU * r.q), sell:sum(r => r.sellU * r.q), split:sum(r => (r.buyU + r.sellU) / 2 * r.q),
           vol:sum(r => (T.byId.get(r.id)?.vol || 0) * r.q), n:on.length, units:sum(r => r.q) };
}

async function appraise(){
  if (!T){ toast('Items are still loading…'); return; }
  const text = $('#paste').value;
  const { items, bad } = parse(text);
  if (!items.length){ toast(bad.length ? 'No item recognised in this text' : 'Paste a list of items first', true); if (bad.length) render({ t:Date.now(), hub:S.hub, depth:S.depth, rows:[], bad }); return; }
  let rows = items;
  if (S.merge){ const m = new Map(); for (const r of items) m.set(r.id, (m.get(r.id) || 0) + r.q); rows = [...m].map(([id, q]) => ({ id, q })); }
  const hub = HUBS.find(h => h.k === S.hub) || HUBS[0];
  const ids = [...new Set(rows.map(r => r.id))];
  const bar = $('#progress'); bar.hidden = false; bar.firstElementChild.style.width = '0';
  $('#go').disabled = true;
  const errs = await pool(ids, 16, id => getBook(hub, id), (d, n) => bar.firstElementChild.style.width = (d / n * 100) + '%');
  $('#go').disabled = false; setTimeout(() => bar.hidden = true, 400);
  if (errs.length) toast(`${errs.length} price${errs.length > 1 ? 's' : ''} could not be loaded (EVE servers). Try again.`, true);
  const out = rows.map(r => { const b = books.get(hk(hub) + ':' + r.id) || { buy:[], sell:[] }; return { id:r.id, q:r.q, ...value(b, r.q, S.depth) }; });
  A = { t:Date.now(), hub:hub.k, depth:S.depth, rows:out, bad, text };
  render(A); saveHist();
}

/* ---------- Share link: the whole appraisal, prices included, packed in the address ---------- */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pack(a){
  const o = { v:1, t:a.t, h:a.hub, d:a.depth ? 1 : 0, b:S.basis, p:S.pct, r:a.rows.filter(r => !r.off).map(r => [r.id, r.q, +r.buyU.toFixed(2), +r.sellU.toFixed(2)]) };
  const cs = new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return b64u(await new Response(cs).arrayBuffer());
}
async function unpack(s){
  const ds = new Blob([unb64u(s)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(ds).text());
}
async function shareLink(){
  const code = await pack(A);
  return location.origin + location.pathname + '#a=' + code;
}

/* ---------- History (this browser) ---------- */
async function saveHist(){
  if (!A || !A.rows.length) return;
  const tt = totals(), top = A.rows.slice().sort((x, y) => y.buyU * y.q - x.buyU * x.q)[0];
  const h = store.get('appr.hist', []);
  h.unshift({ t:A.t, hub:A.hub, n:A.rows.length, buy:tt.buy, sell:tt.sell, title:T.byId.get(top.id).name + (A.rows.length > 1 ? ` +${A.rows.length - 1}` : ''), code:await pack(A) });
  store.set('appr.hist', h.slice(0, 25)); renderHist();
}
function renderHist(){
  const h = store.get('appr.hist', []);
  if (!$('#hist')) return;
  $('#hist').hidden = !h.length;
  $('#histList').innerHTML = h.map((x, i) => `<li data-i="${i}"><span class="t">${esc(x.title)}<small>${new Date(x.t).toLocaleString([], { dateStyle:'short', timeStyle:'short' })} · ${esc((HUBS.find(k => k.k === x.hub) || {}).short || x.hub)}</small></span><span class="num">${short(x.buy)}</span></li>`).join('');
  $('#histList').querySelectorAll('li').forEach(li => li.onclick = () => openCode(h[Number(li.dataset.i)].code, true));
}

/* ---------- Offer: one % for all, or a buyback program with a rate per category ---------- */
const catOfId = id => catOf(T.byId.get(id));
function rateOf(cat){ const r = S.bb.rates || {}; return r[cat] != null ? r[cat] : (r._default != null ? r._default : S.pct); }
function offerOf(a){
  const on = a.rows.filter(r => !r.off);
  if (S.mode === 'bb') return on.reduce((m, r) => m + basisU(r) * r.q * rateOf(catOfId(r.id)) / 100, 0);
  return on.reduce((m, r) => m + basisU(r) * r.q, 0) * S.pct / 100;
}
function parseIsk(s){
  s = String(s || '').trim().toLowerCase().replace(/isk/g, '').replace(/\s/g, '');
  if (!s) return null;
  const m = s.match(/^([\d.,]+)\s*(k|m|mil|b|bil|t)?$/); if (!m) return null;
  let n = m[1];
  if (m[2]) n = n.replace(',', '.'); else n = n.replace(/[.,](?=\d{3}(\D|$))/g, '');
  const v = parseFloat(n); if (!isFinite(v)) return null;
  return v * ({ k:1e3, m:1e6, mil:1e6, b:1e9, bil:1e9, t:1e12 }[m[2]] || 1);
}

/* ---------- Fetch helpers with the progress bar ---------- */
async function loadBooks(hub, ids, label){
  const bar = $('#progress'); bar.hidden = false; bar.firstElementChild.style.width = '0';
  const pb = $('#progBanner'); if (label){ pb.hidden = false; pb.textContent = label; }
  const errs = await pool(ids, 16, id => getBook(hub, id), (d, n) => bar.firstElementChild.style.width = (d / n * 100) + '%');
  setTimeout(() => { bar.hidden = true; pb.hidden = true; }, 400);
  if (errs.length) toast(`${errs.length} price${errs.length > 1 ? 's' : ''} could not be loaded (EVE servers). Try again.`, true);
}
const bookOf = (hub, id) => books.get(hk(hub) + ':' + id) || { buy:[], sell:[] };

/* ---------- Price history (30 days, region of the hub), loaded on demand ---------- */
const histCache = new Map();
async function getHistory(hub, id){
  const key = hub.region + ':' + id; if (histCache.has(key)) return histCache.get(key);
  const r = await fetch(`${ESI}/markets/${hub.region}/history/?datasource=tranquility&type_id=${id}`);
  const j = r.ok ? await r.json() : [];
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), last = j.filter(d => d.date >= since); histCache.set(key, last); return last;   // les 30 derniers jours, pas les 30 dernières lignes
}
function histSvg(h){
  const W = 260, H = 64; if (!h.length) return '';
  const ps = h.map(d => d.average), vs = h.map(d => d.volume);
  const lo = Math.min(...ps), hi = Math.max(...ps), vmax = Math.max(...vs) || 1, n = h.length;
  const X = i => 4 + i * (W - 8) / Math.max(1, n - 1), Y = p => 6 + (H - 22) * (1 - (hi === lo ? .5 : (p - lo) / (hi - lo)));
  const bars = vs.map((v, i) => `<rect x="${(X(i) - 3).toFixed(1)}" y="${(H - 2 - v / vmax * 14).toFixed(1)}" width="5" height="${(v / vmax * 14).toFixed(1)}" fill="#2a3a5c"/>`).join('');
  const line = ps.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p).toFixed(1)}`).join('');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average price over 30 days">${bars}<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="1.6"/></svg>`;
}

/* ---------- Render ---------- */
let openRows = new Set();          // item rows with their price history open
function render(a){
  const o = $('#out');
  if (!a.rows.length){
    o.innerHTML = `<div class="empty"><h3>Nothing recognised</h3><p>None of these lines matched an item that can be sold on the market.</p></div>` + badBox(a.bad);
    return;
  }
  const hub = HUBS.find(h => h.k === a.hub) || HUBS[0];
  const tt = totals();
  const base = S.basis === 'buy' ? tt.buy : S.basis === 'sell' ? tt.sell : tt.split;
  const offer = offerOf(a);
  const thin = a.depth ? a.rows.filter(r => !r.off && r.buyFill < r.q).length : 0;
  const none = a.rows.filter(r => !r.off && !r.buyU && !r.sellU).length;
  const cats = {}; for (const r of a.rows) if (!r.off){ const c = catOfId(r.id); cats[c] = (cats[c] || 0) + basisU(r) * r.q; }
  const catList = Object.entries(cats).sort((x, y) => y[1] - x[1]);
  const lbl = S.mode === 'bb' ? `${esc(S.bb.name || 'Buyback')} · rates by category on ${hub.short} ${S.basis}` : `${S.pct}% of ${hub.short} ${S.basis}`;
  const ask = parseIsk($('#ask').value);
  let verdict = '';
  if (ask){
    const pb = ask / tt.buy * 100, ps = ask / tt.sell * 100;
    const cls = ask <= tt.buy ? 'good' : ask <= tt.split ? 'fair' : 'bad';
    const word = ask <= tt.buy ? 'Below buy value: you could resell at once' : ask <= tt.split ? 'Between buy and split: fair' : ask <= tt.sell ? 'Above split: only worth it if you sell with orders' : 'Above sell value: overpriced';
    verdict = `<div class="verdict ${cls}"><div class="big num">${pb.toFixed(0)}%</div><div><b>${word}</b><div class="dim" style="font-size:12.5px">Asking ${fmt(ask)} ISK = ${pb.toFixed(1)}% of ${hub.short} buy (${short(tt.buy)}) · ${ps.toFixed(1)}% of sell (${short(tt.sell)}) · difference with buy: ${ask - tt.buy >= 0 ? '+' : ''}${short(ask - tt.buy)}</div></div></div>`;
  }
  o.innerHTML = (a.snap ? `<div class="snap"><span>Shared appraisal · prices of <b>${new Date(a.t).toLocaleString([], { dateStyle:'medium', timeStyle:'short' })}</b></span><button class="small" id="refresh">Refresh prices now</button></div>` : '')
  + (a.note ? `<div class="snap">${a.note}</div>` : '')
  + `<div class="offer">
      <div><div class="lbl">${lbl}</div>
        <div class="val num" title="${fmt(offer)} ISK">${fmt(offer)}<small>ISK</small></div>
        <div class="sub">${a.depth ? 'Order-book depth: each line valued for its full quantity' : 'Best order price for each line'} · ${hub.name} · ${new Date(a.t).toLocaleTimeString([], { timeStyle:'short' })}</div></div>
      <div class="acts"><button class="primary" id="cpVal">Copy value</button><button id="cpLink">Copy share link</button></div>
    </div>
    <div class="tiles">
      <div class="tile buy"><div class="k">Buy</div><div class="v num" title="${fmt(tt.buy)} ISK">${short(tt.buy)}</div></div>
      <div class="tile split"><div class="k">Split</div><div class="v num" title="${fmt(tt.split)} ISK">${short(tt.split)}</div></div>
      <div class="tile sell"><div class="k">Sell</div><div class="v num" title="${fmt(tt.sell)} ISK">${short(tt.sell)}</div></div>
      <div class="tile"><div class="k">Volume</div><div class="v num">${fmtM3(tt.vol)} <span class="dim" style="font-size:.9rem">m³</span></div></div>
      <div class="tile"><div class="k">Items</div><div class="v num">${fmt(tt.n)} <span class="dim" style="font-size:.9rem">· ${short(tt.units)} u</span></div></div>
    </div>
    ${verdict}
    <div class="cats" style="margin-top:10px">${catList.map(([c, v]) => `<span>${esc(c)}${S.mode === 'bb' ? ` <span class="dim">${rateOf(c)}%</span>` : ''}<b>${short(v)}</b></span>`).join('')}</div>
    ${thin ? `<div class="warnbox">⚠ ${thin} line${thin > 1 ? 's' : ''} cannot be fully sold into ${hub.short} buy orders: the buy value only counts what the orders can absorb.</div>` : ''}
    ${none ? `<div class="warnbox">⚠ ${none} item${none > 1 ? 's have' : ' has'} no order at ${hub.short} at all.</div>` : ''}
    ${badBox(a.bad)}
    <div class="tabs" role="tablist">${[['items', 'Items'], ['hubs', 'Compare hubs'], ['reproc', 'Reprocess & compress'], ['freight', 'Freight']].map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${n}</button>`).join('')}</div>
    <div id="tabBody"></div>`;
  const cp = async (txt, msg) => { try{ await navigator.clipboard.writeText(txt); toast(msg); }catch(e){ toast('Copy refused by the browser', true); } };
  $('#cpVal').onclick = () => cp(String(Math.round(offer)), `Copied: ${fmt(offer)} ISK`);
  $('#cpLink').onclick = async () => cp(await shareLink(), 'Share link copied');
  if ($('#refresh')) $('#refresh').onclick = () => { $('#paste').value = a.rows.map(r => `${T.byId.get(r.id).name}\t${r.q}`).join('\n'); S.hub = a.hub; $('#hub').value = a.hub; history.replaceState(null, '', location.pathname); appraise(); };
  o.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; saveS(); o.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b))); renderTab(); });
  renderTab();
}
// Buy to reprocess and Max buy prices use the whole width of the screen
function syncGo(){ document.body.classList.toggle('wide', PAGE !== 'appraise'); }
function renderTab(){
  const box = $('#tabBody'); syncGo(); if (!box) return;
  if (S.tab === 'buyrep'){ tabBuyRep(box); return; }
  if (S.tab === 'maxbuy'){ tabMaxBuy(box); return; }
  if (!A) return;
  ({ items:tabItems, hubs:tabHubs, reproc:tabReproc, freight:tabFreight }[S.tab] || tabItems)(box);
  if (S.tab === 'items') reprocValues();
}

/* --- Reprocess value of each line, shown in the item list when it pays more than selling as is --- */
let RP = { key:'', by:new Map(), busy:false };
async function reprocValues(){
  if (!A || !A.rows.length) return;
  const hub = HUBS.find(h => h.k === A.hub) || HUBS[0], key = A.t + ':' + hk(hub) + ':' + S.basis + ':' + S.yieldOre + ':' + S.yieldScrap + ':' + (CH ? CH.id + ':' + S.base : '');
  if (RP.key === key || RP.busy) return; RP.busy = true;
  try{
    await loadMats();
    const on = A.rows.filter(r => MATS[r.id]); const need = new Set(); for (const r of on) for (const [m] of MATS[r.id]) need.add(m);
    const missing = [...need].filter(id => !books.has(hk(hub) + ':' + id)); if (missing.length) await loadBooks(hub, missing, 'Loading mineral prices…');
    const unit = id => { const v = value(bookOf(hub, id), 1, false); return S.basis === 'buy' ? v.buyU : S.basis === 'sell' ? v.sellU : (v.buyU + v.sellU) / 2; };
    const by = new Map();
    for (const r of on){ const it = T.byId.get(r.id), y = yieldFor(r.id) / 100, por = it.por || 1, b = Math.floor(r.q / por);
      let mv = 0; for (const [m, qn] of MATS[r.id]) mv += Math.floor(b * qn * y) * unit(m);
      const v = (r.q - b * por) * basisU(r) + mv * (1 - (BR.rtax || 0) / 100);   // the station keeps its reprocessing tax
      by.set(r.id, { rep:v, raw:basisU(r) * r.q }); }
    RP = { key, by, busy:false };
    if (S.tab === 'items' && $('#tabBody')) tabItems($('#tabBody'));
  }catch(e){ RP.busy = false; }
}
const reprocBadge = r => { const x = RP.by.get(r.id); if (!x || !(x.rep > x.raw * 1.005)) return '';
  const pct = x.raw > 0 ? Math.round((x.rep / x.raw - 1) * 100) : null;
  return `<span class="flag rp" title="Reprocessed (your yield ${yieldFor(r.id).toFixed(1)} %): ${fmt(x.rep)} ISK instead of ${fmt(x.raw)}">♻ reprocess${pct != null ? ' +' + pct + ' %' : ''}</span>`; };

/* --- Items --- */
function tabItems(box){
  const a = A, tt = totals(), base = S.basis === 'buy' ? tt.buy : S.basis === 'sell' ? tt.sell : tt.split;
  const hub = HUBS.find(h => h.k === a.hub) || HUBS[0];
  const rows = a.rows.slice().sort((x, y) => {
    const it = r => T.byId.get(r.id);
    const k = sortBy.k, f = k === 'name' ? r => it(r).name : k === 'q' ? r => r.q : k === 'vol' ? r => it(r).vol * r.q : k === 'buy' ? r => r.buyU : k === 'sell' ? r => r.sellU : r => basisU(r) * r.q;
    const va = f(x), vb = f(y); return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * sortBy.dir;
  });
  const sortAttr = k => sortBy.k === k ? ` aria-sort="${sortBy.dir > 0 ? 'ascending' : 'descending'}"` : '';
  box.innerHTML = `<div class="meta" style="margin-top:0"><span>Click an item's name for its 30-day price history. Untick a line to leave it out.</span><span class="grow"></span><button class="small" id="cpList">Copy list</button><button class="small" id="csv">Export CSV</button></div>
    <table>
      <thead><tr><th style="width:28px"></th><th data-k="name"${sortAttr('name')}>Item</th><th class="r" data-k="q"${sortAttr('q')}>Qty</th><th class="r" data-k="vol"${sortAttr('vol')}>m³</th>
        <th class="r" data-k="buy"${sortAttr('buy')}>Buy / u</th><th class="r" data-k="sell"${sortAttr('sell')}>Sell / u</th><th class="r" data-k="total"${sortAttr('total')}>Total (${S.basis})</th></tr></thead>
      <tbody>${rows.map(r => { const it = T.byId.get(r.id), tot = basisU(r) * r.q;
        const share = base > 0 && !r.off ? Math.max(0.5, tot / base * 100) : 0;
        const h = histCache.get(hub.region + ':' + r.id);
        const avgVol = h && h.length ? h.reduce((m, d) => m + d.volume, 0) / 30 : null;   /* par jour sur 30 jours, jours sans vente compris */
        const flag = avgVol != null && r.q > avgVol ? `<span class="flag" title="More than the average daily volume traded in the region">thin market</span>` : '';
        return `<tr class="${r.off ? 'off' : ''}" data-id="${r.id}">
          <td><input type="checkbox" aria-label="Count ${esc(it.name)}" ${r.off ? '' : 'checked'}></td>
          <td><div class="it"><img loading="lazy" alt="" src="https://images.evetech.net/types/${r.id}/icon?size=32"><span class="n" role="button" tabindex="0" data-hist="${r.id}">${esc(it.name)}${flag}${reprocBadge(r)}<small>${esc(grpOf(it))}</small></span></div></td>
          <td class="r num">${fmt(r.q)}</td>
          <td class="r num">${fmtM3(it.vol * r.q)}</td>
          <td class="r num">${r.buyU ? fmtU(r.buyU) : '—'}${a.depth && r.buyFill < r.q ? `<span class="thin">${r.buyFill ? fmt(r.buyFill) + ' sellable' : 'no buy order'}</span>` : ''}${a.depth && r.topBuy && r.buyFill === r.q && r.topBuy - r.buyU > r.topBuy * 0.001 ? `<span class="thin" title="Best buy order">top ${fmtU(r.topBuy)}</span>` : ''}</td>
          <td class="r num">${r.sellU ? fmtU(r.sellU) : '—'}${a.depth && r.sellFill < r.q && r.sellU ? `<span class="thin">${fmt(r.sellFill)} on sale</span>` : ''}</td>
          <td class="r num"><b>${fmt(tot)}</b><div class="share"><i style="width:${share.toFixed(1)}%"></i></div></td></tr>`
          + (openRows.has(r.id) ? `<tr class="detail"><td></td><td colspan="6">${h ? (h.length ? `<div class="hist">${histSvg(h)}<div>Last 30 days in ${esc(regionLabel(hub))}<br>Average price <b>${fmtU(h.reduce((m, d) => m + d.average, 0) / h.length)}</b> · low <b>${fmtU(Math.min(...h.map(d => d.lowest)))}</b> · high <b>${fmtU(Math.max(...h.map(d => d.highest)))}</b><br>Traded per day <b>${fmt(avgVol)}</b> units · your quantity = <b>${avgVol ? (r.q / avgVol < 1 ? (r.q / avgVol).toFixed(2) : (r.q / avgVol).toFixed(1)) : '∞'}</b> days of trading</div></div>` : '<span class="dim">No trade history for this item in this region.</span>') : '<span class="dim">Loading history…</span>'}</td></tr>` : ''); }).join('')}</tbody>
    </table>`;
  const cp = async (txt, msg) => { try{ await navigator.clipboard.writeText(txt); toast(msg); }catch(e){ toast('Copy refused by the browser', true); } };
  $('#cpList').onclick = () => cp(a.rows.filter(r => !r.off).map(r => `${T.byId.get(r.id).name}\t${r.q}`).join('\n'), 'Item list copied');
  $('#csv').onclick = () => {
    const lines = [['Item', 'Category', 'Quantity', 'Volume m3', 'Buy per unit', 'Sell per unit', 'Buy total', 'Sell total'].join(',')]
      .concat(a.rows.filter(r => !r.off).map(r => { const it = T.byId.get(r.id); return [`"${it.name.replace(/"/g, '""')}"`, `"${catOf(it)}"`, r.q, (it.vol * r.q).toFixed(2), r.buyU.toFixed(2), r.sellU.toFixed(2), (r.buyU * r.q).toFixed(2), (r.sellU * r.q).toFixed(2)].join(','); }));
    const u = URL.createObjectURL(new Blob([lines.join('\n')], { type:'text/csv' }));
    const l = document.createElement('a'); l.href = u; l.download = `appraisal-${hub.k}-${new Date(a.t).toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  box.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k; sortBy = { k, dir:sortBy.k === k ? -sortBy.dir : (k === 'name' ? 1 : -1) }; tabItems(box); });
  box.querySelectorAll('tbody input[type=checkbox]').forEach(cb => cb.onchange = () => { const id = Number(cb.closest('tr').dataset.id); A.rows.filter(r => r.id === id).forEach(r => r.off = !cb.checked); render(A); });
  box.querySelectorAll('[data-hist]').forEach(el => { const go = async () => {
    const id = Number(el.dataset.hist);
    if (openRows.has(id)){ openRows.delete(id); tabItems(box); return; }
    openRows.add(id); tabItems(box);
    try{ await getHistory(hub, id); }catch(e){ histCache.set(hub.region + ':' + id, []); }
    if ($('#tabBody') === box) tabItems(box);
  }; el.onclick = go; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); go(); } }; });
}
const REGION_NAMES = { 10000002:'The Forge', 10000043:'Domain', 10000032:'Sinq Laison', 10000030:'Heimatar', 10000042:'Metropolis' };
const regionLabel = hub => REGION_NAMES[hub.region] || 'the region';

/* --- Compare hubs --- */
let hubCmp = null;   // { key, res:[{hub, buy, split, sell, noBuy}] }
function tabHubs(box){
  const key = A.t + ':' + A.rows.filter(r => !r.off).map(r => r.id + 'x' + r.q).join(',') + ':' + (A.depth ? 1 : 0);
  if (!hubCmp || hubCmp.key !== key){
    box.innerHTML = `<div class="panel"><h3>Where to sell</h3><p class="dim" style="margin:0 0 10px">Values the same list in the five trade hubs, with the same settings (${A.depth ? 'order-book depth' : 'best order'}).</p><button class="primary" id="runHubs">Compare the 5 hubs</button></div>`;
    $('#runHubs').onclick = async () => {
      const on = A.rows.filter(r => !r.off), ids = [...new Set(on.map(r => r.id))];
      for (const hub of HUBS) await loadBooks(hub, ids, `Loading ${hub.short} prices…`);
      hubCmp = { key, res:HUBS.map(hub => { let buy = 0, sell = 0, noBuy = 0;
        for (const r of on){ const v = value(bookOf(hub, r.id), r.q, A.depth); buy += v.buyU * r.q; sell += v.sellU * r.q; if (!v.buyU) noBuy++; }
        return { hub, buy, sell, split:(buy + sell) / 2, noBuy }; }) };
      tabHubs(box);
    };
    return;
  }
  const res = hubCmp.res, bestB = Math.max(...res.map(x => x.buy)), bestS = Math.max(...res.map(x => x.sell)), bestP = Math.max(...res.map(x => x.split));
  box.innerHTML = `<table><thead><tr><th>Hub</th><th class="r">Buy</th><th class="r">Split</th><th class="r">Sell</th><th class="r">Lines with no buyer</th><th></th></tr></thead><tbody>
    ${res.map(x => `<tr><td><b>${esc(x.hub.short)}</b> <span class="dim" style="font-size:12px">${esc(x.hub.name)}</span></td>
      <td class="r num ${x.buy === bestB ? 'best' : ''}">${fmt(x.buy)}</td><td class="r num ${x.split === bestP ? 'best' : ''}">${fmt(x.split)}</td><td class="r num ${x.sell === bestS ? 'best' : ''}">${fmt(x.sell)}</td>
      <td class="r num">${x.noBuy || '—'}</td><td class="r">${x.hub.k === A.hub ? '<span class="dim">current</span>' : `<button class="small" data-use="${x.hub.k}">Use</button>`}</td></tr>`).join('')}
  </tbody></table><p class="hint">Buy = sell everything now to buy orders. Sell = list everything at the lowest sell price. Green: best hub for each.</p>`;
  box.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { S.hub = b.dataset.use; saveS(); syncControls(); appraise(); });
}

/* --- Reprocess & compress --- */
let MATS = null;
async function loadMats(){ if (MATS) return MATS; const r = await fetch('../../appraisal/data/materials.json'); MATS = r.ok ? await r.json() : {}; return MATS; }
const isOreCat = id => catOfId(id) === 'Asteroid';
async function tabReproc(box){
  box.innerHTML = '<div class="panel dim">Loading reprocessing data…</div>';
  await loadMats();
  const hub = HUBS.find(h => h.k === A.hub) || HUBS[0];
  const on = A.rows.filter(r => !r.off && MATS[r.id]);
  if (!on.length){ box.innerHTML = '<div class="panel dim">Nothing in this list can be reprocessed.</div>'; return; }
  const need = new Set();
  for (const r of on){ for (const [m] of MATS[r.id]) need.add(m); const z = T.z[r.id]; if (z) need.add(Number(z)); }
  const missing = [...need].filter(id => !books.has(hk(hub) + ':' + id));
  if (missing.length) await loadBooks(hub, missing, 'Loading mineral and compressed prices…');
  const unit = id => { const v = value(bookOf(hub, id), 1, false); return S.basis === 'buy' ? v.buyU : S.basis === 'sell' ? v.sellU : (v.buyU + v.sellU) / 2; };
  const lines = on.map(r => {
    const it = T.byId.get(r.id), ore = isOreCat(r.id), y = yieldFor(r.id) / 100;
    const batches = Math.floor(r.q / (it.por || 1)), left = r.q - batches * (it.por || 1);
    const raw = basisU(r) * r.q;
    let rep = left * basisU(r); const out = [];
    for (const [m, qn] of MATS[r.id]){ const got = Math.floor(batches * qn * y); out.push([m, got]); rep += got * unit(m) * (1 - (BR.rtax || 0) / 100); }   // minus the reprocessing tax
    const z = T.z[r.id], comp = z && T.byId.has(Number(z)) ? r.q * unit(Number(z)) : null;
    const best = Math.max(raw, rep, comp || 0);
    return { r, it, ore, raw, rep, comp, best, out, z };
  }).sort((a, b) => b.best - a.best);
  const sum = f => lines.reduce((m, l) => m + f(l), 0);
  const rawT = sum(l => l.raw), bestT = sum(l => l.best);
  box.innerHTML = `<div class="panel">
    <div class="formrow">
      ${CH ? `<div style="font-size:12.5px">${chYieldTxt()}</div>` : `<label>Ore, ice &amp; moon yield (%) <input id="yOre" type="number" step="0.1" min="0" max="100" value="${S.yieldOre}"></label>
      <label>Scrapmetal yield, other items (%) <input id="yScrap" type="number" step="0.1" min="0" max="100" value="${S.yieldScrap}"></label>`}
      <span class="dim" style="font-size:12px;max-width:380px">Your own yield after skills, implant, structure and rigs. Prices: ${esc(hub.short)} ${S.basis}.</span>
    </div>
    <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Sell as is</th><th class="r">Compressed</th><th class="r">Reprocessed</th><th>Gives</th></tr></thead><tbody>
    ${lines.map(l => `<tr><td><div class="it"><img loading="lazy" alt="" src="https://images.evetech.net/types/${l.r.id}/icon?size=32"><span>${esc(l.it.name)}<small>${l.ore ? 'ore yield' : 'scrapmetal yield'}</small></span></div></td>
      <td class="r num">${fmt(l.r.q)}</td>
      <td class="r num ${l.best === l.raw ? 'best' : ''}">${fmt(l.raw)}</td>
      <td class="r num ${l.comp != null && l.best === l.comp ? 'best' : ''}">${l.comp != null ? fmt(l.comp) + `<span class="thin" style="color:var(--dim)">${fmtM3(T.byId.get(Number(l.z)).vol * l.r.q)} m³</span>` : '—'}</td>
      <td class="r num ${l.best === l.rep ? 'best' : ''}">${fmt(l.rep)}</td>
      <td style="font-size:12px;color:var(--dim)">${l.out.filter(([, g]) => g).slice(0, 6).map(([m, g]) => `${fmt(g)} ${esc(T.byId.get(m)?.name || m)}`).join(', ')}</td></tr>`).join('')}
    </tbody><tfoot><tr><td><b>Total</b></td><td></td><td class="r num"><b>${fmt(rawT)}</b></td><td></td><td></td><td><b class="best">Best of each line: ${fmt(bestT)}</b> <span class="dim">(${bestT >= rawT ? '+' : ''}${short(bestT - rawT)})</span></td></tr></tfoot></table>
    <p class="hint">Compression keeps the same reprocessing output and divides the volume (ore by 100, ice by 10). Leftover units below one batch are counted as is.</p></div>`;
  const upd = () => { S.yieldOre = Number($('#yOre').value) || 0; S.yieldScrap = Number($('#yScrap').value) || 0; saveS(); clearTimeout(upd._t); upd._t = setTimeout(() => tabReproc(box), 350); };
  if ($('#yOre')){ $('#yOre').oninput = upd; $('#yScrap').oninput = upd; }
  if ($('#yBase')) $('#yBase').oninput = () => { S.base = Number($('#yBase').value) || 50; saveS(); clearTimeout(upd._b); upd._b = setTimeout(() => { RP.key = ''; tabReproc(box); }, 350); };
}

/* --- Buy to reprocess: items on sale below what their minerals bring, after taxes --- */
// Bulk prices (Fuzzwork aggregates: lowest sell and highest buy of each item at a station or in a region), 200 items a call
/* Market groups (the in-game market tree): appraisal/data/mgroups.json, id -> [parent, name] */
let MG = null; const mgOpen = new Set(store.get('appr.mgopen', []));
// meta groups (SDE): 1 Tech I, 2 Tech II, 53/54 structure Tech II/I; faction, officer, deadspace, storyline, abyssal… are the others
let META = null; const T12 = new Set([1, 2, 53, 54]);
async function loadMeta(){ if (!META){ try{ META = await (await fetch('../../appraisal/data/meta.json')).json(); }catch(e){ META = {}; } } return META; }
const t12ok = id => !S.t12 || !META || !META[id] || T12.has(META[id]);
const t12Btn = () => `<button type="button" class="small" data-t12 aria-pressed="${!!S.t12}" title="Show only Tech I and Tech II items (no faction, officer, deadspace, storyline, abyssal…)">${S.t12 ? '☑' : '☐'} Tech I &amp; II only</button>`;
function wireFold(root){ root.querySelectorAll('[data-treefold]').forEach(b => b.onclick = () => { S.treeOff = !S.treeOff; saveS();
  root.querySelectorAll('.mkwrap').forEach(w => w.classList.toggle('notree', !!S.treeOff)); b.textContent = S.treeOff ? '▸ Show the market tree' : '◂ Hide the market tree'; b.setAttribute('aria-pressed', String(!S.treeOff)); }); }
function wireT12(root, redo){ root.querySelectorAll('[data-t12]').forEach(b => b.onclick = async () => { S.t12 = !S.t12; saveS(); await loadMeta(); redo(); }); }
async function loadMG(){ if (!MG){ try{ MG = await (await fetch('../../appraisal/data/mgroups.json')).json(); }catch(e){ MG = {}; } } return MG; }
const mgPath = mg => { const out = []; let g = mg, n = 0; while (g && MG[g] && n++ < 12){ out.unshift(g); g = MG[g][0]; } return out; };   // root first
const inMG = (it, sel) => !sel || (it.mg && mgPath(it.mg).includes(Number(sel)));
// the tree of the groups that hold some of these items, with counts; onPick(id or 0 = everything)
function mgTree(el, ids, sel, onPick){
  const cnt = new Map(), kids = new Map();
  for (const id of ids){ const it = T.byId.get(id); if (!it || !it.mg) continue;
    const p = mgPath(it.mg); for (let i = 0; i < p.length; i++){ cnt.set(p[i], (cnt.get(p[i]) || 0) + 1); const par = i ? p[i - 1] : 0; if (!kids.has(par)) kids.set(par, new Set()); kids.get(par).add(p[i]); } }
  for (const g of mgPath(Number(sel) || 0)) mgOpen.add(g);
  const name = g => MG[g] ? MG[g][1] : String(g);
  const node = (g, d) => { const ch = [...(kids.get(g) || [])].sort((a, b) => name(a).localeCompare(name(b))), open = mgOpen.has(g);
    return `<div class="n${Number(sel) === g ? ' on' : ''}" data-mg="${g}" style="padding-left:${6 + d * 12}px" role="treeitem" aria-expanded="${ch.length ? open : ''}"><span class="tw" data-mgt="${g}">${ch.length ? (open ? '▾' : '▸') : ''}</span><span class="lb">${esc(name(g))}</span><span class="c">${fmt(cnt.get(g) || 0)}</span></div>${open ? ch.map(c => node(c, d + 1)).join('') : ''}`; };
  const roots = [...(kids.get(0) || [])].sort((a, b) => name(a).localeCompare(name(b)));
  el.innerHTML = `<div class="n${!Number(sel) ? ' on' : ''}" data-mg="0"><span class="tw"></span><span class="lb">All items</span><span class="c">${fmt(ids.length)}</span></div>` + roots.map(g => node(g, 0)).join('');
  el.onclick = e => { const t = e.target.closest('[data-mgt]'), n = e.target.closest('[data-mg]'); if (!n) return;
    const g = Number(n.dataset.mg);
    if (t && t.textContent){ if (mgOpen.has(g)) mgOpen.delete(g); else mgOpen.add(g); store.set('appr.mgopen', [...mgOpen]); mgTree(el, ids, sel, onPick); return; }
    if (g && !mgOpen.has(g) && kids.has(g)){ mgOpen.add(g); store.set('appr.mgopen', [...mgOpen]); }
    onPick(g); };
}
async function bulkPrices(hub, ids, onStep){
  if (hub.structure){ const by = await structBook(hub), out = {};
    for (const id of ids){ const b = by.get(Number(id)); if (b) out[id] = { sell:b.sell.length ? b.sell[0][0] : 0, sellMin:b.sell.length ? b.sell[0][0] : 0, sellVol:b.sell.reduce((m, x) => m + x[1], 0), buy:b.buy.length ? b.buy[0][0] : 0 }; }
    if (onStep) onStep(ids.length, ids.length); return out; }
  // within n jumps: Fuzzwork knows only stations, systems and regions, so the shortlist uses the regions crossed (best price of each); the lots themselves use the real orders within range
  const sc = scopeOf(hub), out = {}, wheres = sc === 'jumps' ? (await nearOf(hub)).regions.map(g => `region=${g}`) : [sc === 'region' || !hub.station ? `region=${hub.region}` : sc === 'system' ? `system=${await systemOf(hub)}` : `station=${hub.station}`];
  let step = 0; const steps = wheres.length * Math.ceil(ids.length / 200);
  for (const where of wheres) for (let i = 0; i < ids.length; i += 200){
    const r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?${where}&types=${ids.slice(i, i + 200).join(',')}`);
    if (!r.ok) throw new Error('Fuzzwork ' + r.status);
    const j = await r.json(); for (const k in j){ const x = { sell:Number(j[k].sell.percentile) || Number(j[k].sell.min) || 0, sellMin:Number(j[k].sell.orderCount) ? Number(j[k].sell.min) || 0 : 0, sellVol:Number(j[k].sell.volume) || 0, buy:Number(j[k].buy.percentile) || Number(j[k].buy.max) || 0 };   // percentile: the price of the first 5 % of the volume, not one odd order
      const o = out[k]; if (!o) out[k] = x; else { if (x.sell && (!o.sell || x.sell < o.sell)) o.sell = x.sell; if (x.sellMin && (!o.sellMin || x.sellMin < o.sellMin)) o.sellMin = x.sellMin; o.sellVol += x.sellVol; if (x.buy > o.buy) o.buy = x.buy; } }
    if (onStep) onStep(Math.round(++step / steps * ids.length), ids.length);
  }
  return out;
}
// every reprocessable item priced in bulk; the ones that look profitable, best first
async function bulkPreselect(hub, cand, say){
  try{
    const mins = [...new Set(cand.flatMap(id => MATS[id].map(m => m[0])))];
    say('Mineral prices…'); const mp = await bulkPrices(hub, mins);
    // minerals can also be hauled to Jita 4-4, Amarr VIII or Dodixie IX: the best of the four counts
    for (const far of [{ k:'xj', only:true, station:60003760, region:10000002 }, { k:'xa', only:true, station:60008494, region:10000043 }, { k:'xd', only:true, station:60011866, region:10000032 }]){
      try{ const fp = await bulkPrices(far, mins); for (const m in fp){ const o = mp[m]; if (!o) mp[m] = fp[m]; else { if (fp[m].buy > o.buy) o.buy = fp[m].buy; if (fp[m].sell > o.sell) o.sell = fp[m].sell; } } }catch(e){} }
    const ip = await bulkPrices(hub, cand, (d, n) => say(`Whole market: ${d} / ${n} items priced`));
    const keepRate = 1 - BR.tax / 100 - (BR.sellTo === 'sell' ? BR.broker / 100 : 0);
    const rows = [];
    // the cheapest sell order, not the first 5 % of the volume: a good buy is precisely one small lot listed far below the rest,
    // which the 5 % price hides; the real order book (next step) then tells how many units are worth buying
    for (const id of cand){ const p = ip[id], ask = p && (p.sellMin || p.sell); if (!ask) continue;
      const it = T.byId.get(id), por = it.por || 1, y = yieldFor(id) / 100;
      let per = 0; for (const [m, qn] of MATS[id]){ const mm = mp[m] || {}; per += Math.floor(qn * y) * ((BR.sellTo === 'sell' ? mm.sell : mm.buy) || 0); }   // one batch (por units) gives qn of each material
      const net = per / por * (keepRate - BR.rtax / 100), profit = (net - ask) / ask * 100;
      if (profit >= BR.min) rows.push({ id, score:(net - ask) / ask }); }
    return rows.sort((a, b) => b.score - a.score).map(x => x.id);
  }catch(e){ return null; }
}
/* Max buy price: every item that can be reprocessed (modules, ships, charges, ore, salvage…), browsed like EVE's market (groups to unfold down to the items).
   What comes out of the reprocessing is sold at once to the buy orders of a trade hub (direct sale, first 5 % of the buy orders);
   the max buy price is what keeps the margin wanted on top of that:
   max price = value of what comes out in direct sale × (1 − sales tax − reprocessing tax) ÷ (1 + margin).
   The 5 trade hubs are priced; the best hub ticked sets the max price. */
const MX_HUBS = [['jita', 'Jita', 60003760, 10000002], ['amarr', 'Amarr', 60008494, 10000043], ['dodixie', 'Dodixie', 60011866, 10000032], ['rens', 'Rens', 60004588, 10000030], ['hek', 'Hek', 60005686, 10000042]];
const MX = (() => { const br = store.get('appr.buyrep', {});
  const m = Object.assign({ margin:10, mg:0, q:'', min:0, n:200, hubs:MX_HUBS.map(h => h[0]), tax:br.tax ?? 3.6, rtax:br.rtax ?? 5, sel:0 }, store.get('appr.maxbuy', {}));
  if (!Array.isArray(m.hubs) || !m.hubs.length) m.hubs = MX_HUBS.map(h => h[0]);
  return m; })();
let mxData = null;   // { key, mp:{ jita:{ type:{ sell, buy } }, … }, at }
const mxTreeOpen = new Set(store.get('appr.mxopen', []));   // market groups unfolded in the tree
async function mxPrices(say){
  const mins = [...new Set(Object.values(MATS).flatMap(l => l.map(m => m[0])))];
  const key = mins.length + ':' + Math.floor(Date.now() / 900000);
  if (mxData && mxData.key === key) return mxData;
  const mp = {};
  for (const [k, n, station, region] of MX_HUBS){ say(`Prices of what comes out, in ${n}…`); mp[k] = await bulkPrices({ k:'x' + k, only:true, station, region }, mins); }
  return mxData = { key, mp, at:Date.now() };
}
const mxKeep = () => Math.max(0, 1 - MX.tax / 100 - MX.rtax / 100);
const mxHubs = () => MX_HUBS.filter(h => MX.hubs.includes(h[0]));
const mxPx = (k, m) => (mxData.mp[k][m] || {}).buy || 0;   // direct sale: the buy orders of the hub
// one unit: what comes out (batches of `por` units are reprocessed, each output rounded down per batch), its value in each hub, the max price
function mxCalc(id){
  const it = T.byId.get(id), por = it.por || 1, y = yieldFor(id) / 100, keep = mxKeep(), out = [], gross = {}, max = {};
  for (const [m, qn] of MATS[id]){ const q = Math.floor(qn * y); if (q > 0) out.push([m, q / por]); }
  for (const [k] of MX_HUBS){ let g = 0; for (const [m, q] of out) g += q * mxPx(k, m); gross[k] = g; max[k] = g * keep / (1 + MX.margin / 100); }
  let best = 0, at = ''; for (const [k, n] of mxHubs()) if (max[k] > best){ best = max[k]; at = n; }
  return { it, por, y, out, gross, max, best, at };
}
const mxIds = () => Object.keys(MATS).map(Number).filter(id => { const it = T.byId.get(id); return it && it.mg && t12ok(id); });
// the items of the group chosen (and the name filter), best first: used by the region explorer
function mxRows(){
  const q = MX.q.toLowerCase(), out = [];
  for (const id of mxIds()){ const it = T.byId.get(id);
    if (!inMG(it, MX.mg) || (q && !it.name.toLowerCase().includes(q))) continue;
    const c = mxCalc(id); if (!(c.best > 0) || c.best < MX.min) continue;
    out.push({ id, it, max:c.max, best:c.best, at:c.at, y:c.y }); }
  return out.sort((a, b) => b.best - a.best);
}
// the right-hand panel: one item, its max buy price, and how it is found
function mxDetail(id){
  const it = T.byId.get(id); if (!it || !MATS[id]) return '<p class="dim">Choose an item in the tree.</p>';
  const c = mxCalc(id), hubs = mxHubs(), keep = mxKeep();
  const qty = q => q >= 100 ? fmt(Math.round(q)) : (+q.toFixed(q < 1 ? 3 : 2)).toLocaleString('en-US');
  const cell = (k, m, q) => { const p = mxPx(k, m); return p ? `${fmtU(q * p)}<small style="display:block;color:var(--dim)">${fmtU(p)} / u</small>` : '<span class="dim">—</span>'; };
  const path = mgPath(it.mg).map(g => MG[g] ? MG[g][1] : '').filter(Boolean).join(' › ');
  return `<div class="mxHead"><img alt="" src="https://images.evetech.net/types/${id}/icon?size=64"><div><h4>${esc(it.name)}${cpBtn(it.name)}</h4><div class="dim" style="font-size:12px">${esc(path)}</div></div></div>
    ${c.best > 0 ? `<div class="mxBig"><span>Max buy price</span><b>${fmtU(c.best)} ISK</b><small><span>per unit · minerals sold at once in</span> ${c.at} · <span>margin</span> ${MX.margin} %</small></div>
    <div class="mxHubs">${hubs.map(h => `<div${c.max[h[0]] === c.best ? ' class="on"' : ''}><span>${h[1]}</span><b>${fmtU(c.max[h[0]])}</b></div>`).join('')}</div>`
    : '<p class="bad">Nothing of value comes out of it at these yields.</p>'}
    <p class="dim" style="margin:10px 0 4px;font-size:12px"><span>One unit reprocessed at</span> <b>${(c.y * 100).toFixed(1)} %</b>${c.por > 1 ? ` <span>(reprocessed by batches of</span> ${c.por}<span>)</span>` : ''}<span>, what comes out sold at once to the buy orders:</span></p>
    <div style="overflow-x:auto"><table class="mxdt"><thead><tr><th>What comes out</th><th class="r">Quantity</th>${hubs.map(h => `<th class="r">${h[1]}</th>`).join('')}</tr></thead><tbody>
    ${c.out.map(([m, q]) => `<tr><td>${esc((T.byId.get(m) || {}).name || 'type ' + m)}</td><td class="r num">${qty(q)}</td>${hubs.map(h => `<td class="r num">${cell(h[0], m, q)}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td>Direct sale value</td><td></td>${hubs.map(h => `<td class="r num">${fmtU(c.gross[h[0]])}</td>`).join('')}</tr>
    <tr><td><span>After taxes</span> <small class="dim">(${MX.tax} % <span>sales tax</span> + ${MX.rtax} % <span>reprocessing tax</span>)</small></td><td class="r num dim">× ${keep.toFixed(3)}</td>${hubs.map(h => `<td class="r num">${fmtU(c.gross[h[0]] * keep)}</td>`).join('')}</tr>
    <tr class="sum"><td><span>Max buy price</span> <small class="dim">(<span>margin</span> ${MX.margin} %)</small></td><td class="r num dim">÷ ${(1 + MX.margin / 100).toFixed(2)}</td>${hubs.map(h => `<td class="r num"${c.max[h[0]] === c.best && c.best > 0 ? ' style="color:var(--ok)"' : ''}><b>${fmtU(c.max[h[0]])}</b></td>`).join('')}</tr>
    </tbody></table></div>
    <p class="dim" style="font-size:12px;margin:8px 0 0"><span>Bought at</span> ${fmtU(c.best)} ISK<span>, reprocessed and sold in</span> ${c.at || '—'}<span>: you get back</span> ${fmtU(c.best * (1 + MX.margin / 100))} ISK<span>, a gain of</span> ${fmtU(c.best * MX.margin / 100)} ISK <span>per unit.</span></p>`;
}
function tabMaxBuy(box){
  if (!MATS || !MG || !META){ box.innerHTML = '<div class="panel dim">Loading reprocessing data…</div>'; Promise.all([loadMats(), loadMG(), loadMeta()]).then(() => tabMaxBuy(box)); return; }
  const hub = HUBS.find(h => h.k === S.hub && !h.disabled) || HUBS.find(h => !h.disabled);
  const num = (id, v, step, title = '') => `<input id="${id}" type="number" step="${step}" min="0" value="${v}"${title ? ` title="${title}"` : ''}>`;
  box.innerHTML = `<div class="panel"><h3>Max buy prices</h3>
    <p class="dim" style="margin:0 0 8px">Every item that can be reprocessed, sorted like EVE's market. Its value is what comes out of the reprocessing sold at once to the buy orders of a trade hub (direct sale), after taxes; the max buy price is the most you can pay per unit and still keep the margin you ask for.</p>
    <div class="formrow">
      <label><b style="color:var(--accent)">Margin wanted (%)</b> ${num('mxM', MX.margin, 1)}</label>
      <label>Sales tax (%) ${num('mxTax', MX.tax, 0.1, 'Shared by Market margins, Max buy price and Buy to reprocess. Choosing your character sets it from its Accounting skill.')}</label>
      <label title="Taken by the station or structure on the value of what comes out (NPC station without standings: about 5 %)">Reprocessing tax (%) ${num('mxRtax', MX.rtax, 0.1)}</label>
      ${CH ? `<label title="NPC station 50; a structure with rigs more">Base yield of the station (%) ${num('mxBase', S.base, 0.5)}</label>`
        : `<label>Yield: ore (%) ${num('mxYo', S.yieldOre, 0.1)}</label><label>Yield: other items (%) ${num('mxYs', S.yieldScrap, 0.1)}</label>`}
    </div>
    <p class="dim" style="margin:-4px 0 8px;font-size:12px">${CH ? `<span>Yields of</span> <b>${esc(CH.name)}</b><span>: other items (modules, ships…)</span> <b>${yieldFor(-1).toFixed(1)} %</b><span>, ore up to</span> <b>${yieldOreDefault().toFixed(1)} %</b>`
      : `<span>No character chosen: your own yields. Choose your character at the top left so its skills set them.</span>`}</p>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 6px"><span class="dim" style="font-size:12px">Sold in</span>
      ${MX_HUBS.map(h => `<button type="button" class="small" data-mxh="${h[0]}" aria-pressed="${MX.hubs.includes(h[0])}">${MX.hubs.includes(h[0]) ? '☑' : '☐'} ${h[1]}</button>`).join('')}
      <span class="dim" style="font-size:12px">the best one ticked sets the max price</span> ${t12Btn()}</div>
    <div class="go"><span class="dim" id="mxSt"></span></div>
    ${isSiteOwner() ? `<div class="mxx" title="Every sell order of the region at or below its max buy price (group chosen in the tree and search included): where, how many, what volume">
      <b>🔎 Explore a region</b>
      <select id="mxReg" aria-label="Region to explore"><option value="">Choose a region…</option></select>
      <label title="Keep only the orders at least this much under the max price">Room at least <input id="mxRoom" type="number" min="0" step="1" value="${MX.room || 0}" style="width:64px"> %</label>
      <button type="button" class="primary small" id="mxExp">Find the sellers</button>
      ${mxeRun && mxeRun.res ? '<button type="button" class="small" id="mxShow">Show the results</button>' : ''}
      <span class="dim" id="mxExpSt"></span>
    </div>` : ''}
    <div class="mxw">
      <div class="mxL"><input id="mxQ" type="search" value="${esc(MX.q)}" placeholder="Search an item…" aria-label="Search an item" autocomplete="off">
        <div class="mxtree" id="mxTree" role="tree" aria-label="Market groups"><p class="dim" style="padding:8px">Loading the prices…</p></div></div>
      <div class="mxR" id="mxDet"><p class="dim">Choose an item in the tree.</p></div>
    </div></div>`;
  wireT12(box, () => tabMaxBuy(box));
  const st = m => { const e = $('#mxSt'); if (e) e.textContent = m; };
  const name = g => MG[g] ? MG[g][1] : String(g);
  const price = id => { const c = mxCalc(id); return c.best > 0 ? `<b>${fmtU(c.best)}</b>` : '<span class="dim">—</span>'; };
  const itemRow = (id, d) => { const it = T.byId.get(id);
    return `<div class="i${MX.sel === id ? ' on' : ''}" data-mxi="${id}" style="padding-left:${8 + d * 14}px" role="treeitem"><img loading="lazy" alt="" src="https://images.evetech.net/types/${id}/icon?size=32"><span class="lb">${esc(it.name)}</span><span class="p">${price(id)}</span></div>`; };
  const drawTree = () => {
    const el = $('#mxTree'); if (!el || !mxData) return;
    const ids = mxIds(), q = MX.q.trim().toLowerCase();
    if (q){   // search: a flat list of the items found, like the market's search tab
      const hits = ids.filter(id => T.byId.get(id).name.toLowerCase().includes(q)).sort((a, b) => T.byId.get(a).name.localeCompare(T.byId.get(b).name));
      el.innerHTML = hits.length ? `<div class="dim" style="padding:4px 8px;font-size:11.5px">${fmt(hits.length)} <span>items found</span>${hits.length > 300 ? ' · 300 <span>shown</span>' : ''}</div>` + hits.slice(0, 300).map(id => itemRow(id, 0)).join('') : '<p class="dim" style="padding:8px">No item matches.</p>';
      return; }
    const cnt = new Map(), kids = new Map(), items = new Map();
    for (const id of ids){ const it = T.byId.get(id), p = mgPath(it.mg);
      for (let i = 0; i < p.length; i++){ cnt.set(p[i], (cnt.get(p[i]) || 0) + 1); const par = i ? p[i - 1] : 0; if (!kids.has(par)) kids.set(par, new Set()); kids.get(par).add(p[i]); }
      if (!items.has(it.mg)) items.set(it.mg, []); items.get(it.mg).push(id); }
    const node = (g, d) => { const ch = [...(kids.get(g) || [])].sort((a, b) => name(a).localeCompare(name(b))), its = (items.get(g) || []).sort((a, b) => T.byId.get(a).name.localeCompare(T.byId.get(b).name)), open = mxTreeOpen.has(g);
      return `<div class="n${MX.mg === g ? ' on' : ''}" data-mxg="${g}" style="padding-left:${6 + d * 14}px" role="treeitem" aria-expanded="${open}"><span class="tw">${open ? '▾' : '▸'}</span><span class="lb">${esc(name(g))}</span><span class="c">${fmt(cnt.get(g) || 0)}</span></div>`
        + (open ? ch.map(c => node(c, d + 1)).join('') + its.map(id => itemRow(id, d + 1)).join('') : ''); };
    el.innerHTML = [...(kids.get(0) || [])].sort((a, b) => name(a).localeCompare(name(b))).map(g => node(g, 0)).join('');
  };
  const drawDet = () => { const e = $('#mxDet'); if (e && mxData) e.innerHTML = MX.sel ? mxDetail(MX.sel) : '<p class="dim">Choose an item in the tree.</p>'; };
  const draw = () => { drawTree(); drawDet(); };
  $('#mxTree').onclick = e => {
    const i = e.target.closest('[data-mxi]'); if (i){ MX.sel = Number(i.dataset.mxi); store.set('appr.maxbuy', MX);
      $('#mxTree').querySelectorAll('.i.on').forEach(x => x.classList.remove('on')); i.classList.add('on'); drawDet(); return; }
    const n = e.target.closest('[data-mxg]'); if (!n) return; const g = Number(n.dataset.mxg);
    if (mxTreeOpen.has(g)) mxTreeOpen.delete(g); else mxTreeOpen.add(g);
    MX.mg = g; store.set('appr.mxopen', [...mxTreeOpen]); store.set('appr.maxbuy', MX); drawTree(); };
  const val = (id, d) => { const e = $('#' + id); return e ? Math.max(0, Number(e.value) || 0) : d; };
  const keep = () => {
    MX.margin = val('mxM', MX.margin); setTax(val('mxTax', MX.tax), val('mxRtax', MX.rtax));
    if ($('#mxBase')) S.base = val('mxBase', S.base) || 50;
    if ($('#mxYo')){ S.yieldOre = val('mxYo', S.yieldOre); S.yieldScrap = val('mxYs', S.yieldScrap); }
    saveS(); store.set('appr.maxbuy', MX); };
  const go = async () => { keep();
    try{ await mxPrices(st); const upd = new Date(mxData.at), hm = d => d.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
      st(`Prices of ${hm(upd)}, updated every 15 min`); draw(); }
    catch(e){ st('Prices unavailable (' + e.message + '), try again.'); } };
  box.querySelectorAll('.formrow input').forEach(i => i.onchange = go);
  box.querySelectorAll('[data-mxh]').forEach(b => b.onclick = () => { const k = b.dataset.mxh;
    if (MX.hubs.includes(k) && MX.hubs.length === 1) return toast('Tick at least one hub.', true);
    MX.hubs = MX.hubs.includes(k) ? MX.hubs.filter(x => x !== k) : MX_HUBS.map(h => h[0]).filter(x => x === k || MX.hubs.includes(x));
    store.set('appr.maxbuy', MX); const on = MX.hubs.includes(k); b.setAttribute('aria-pressed', on); b.textContent = (on ? '☑ ' : '☐ ') + MX_HUBS.find(h => h[0] === k)[1];
    if (mxData) draw(); });
  $('#mxQ').oninput = () => { clearTimeout(tabMaxBuy.t); tabMaxBuy.t = setTimeout(() => { MX.q = $('#mxQ').value; store.set('appr.maxbuy', MX); drawTree(); }, 250); };
  // explore a region: the region of the market chosen on the Buy to reprocess page by default
  const fillReg = () => { const r = $('#mxReg'); if (!r) return; r.innerHTML = '<option value="">Choose a region…</option>' + (REGIONS || []).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    r.value = String(MX.reg || hub.region || 10000002); };
  if ($('#mxReg')){
    if (REGIONS) fillReg(); else loadRegions().then(fillReg);
    $('#mxReg').onchange = () => { MX.reg = Number($('#mxReg').value) || 0; store.set('appr.maxbuy', MX); };
    $('#mxRoom').onchange = async () => { MX.room = Math.max(0, Number($('#mxRoom').value) || 0); store.set('appr.maxbuy', MX);
      if (mxeRun && mxeRun.res){ mxeRun.res.places = await mxePlaces(mxeRun.res, mxeRun.res.rows); mxeShow(); } };
    $('#mxExp').onclick = () => mxeGo(st);
    const sh = $('#mxShow'); if (sh) sh.onclick = mxeShow; }
  clearInterval(tabMaxBuy.timer);   // fresh prices every 15 minutes while this view is open
  tabMaxBuy.timer = setInterval(() => { if (S.tab !== 'maxbuy' || !$('#mxTree')){ clearInterval(tabMaxBuy.timer); return; } mxData = null; go(); }, 900000);
  go();
}
/* Max buy prices → explore a region: every sell order of the region at or below the max buy price, grouped by place (or by item),
   with quantities, volumes, cost and expected profit, in a floating window */
const MXE_MAX = 400;
// the region explorer is for the site owner only: one of his characters logged in on this browser (same check as gate.js / site-nav.js)
const SITE_OWNERS = ['cloporte', 'Sava Yesh', 'Calimeroombrageux', 'le bourdon'];
function isSiteOwner(){
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = JSON.parse(localStorage.getItem(k) || 'null'); if (t && SITE_OWNERS.includes(t.charName)) return true; } } }catch(e){}
  try{ if (JSON.parse(localStorage.getItem('fit.chars') || '[]').some(t => SITE_OWNERS.includes(t.charName))) return true; }catch(e){}
  return false;
}   // items whose order book is read (the most promising first)
let mxeRun = null;
async function mxExplore(reg, rows, say, run){
  const maxBy = new Map(rows.map(r => [r.id, r])), ids = rows.map(r => r.id), cand = [];
  // 1. shortlist: the lowest sell price of the region (Fuzzwork) at or below the max price
  for (let i = 0; i < ids.length; i += 200){
    if (run !== mxeRun) return null;
    say(`Region prices: ${Math.min(i + 200, ids.length)} / ${ids.length} items`);
    const r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?region=${reg}&types=${ids.slice(i, i + 200).join(',')}`);
    if (!r.ok) throw new Error('Fuzzwork ' + r.status);
    const j = await r.json();
    for (const k in j){ const mn = Number(j[k].sell.min) || 0, x = maxBy.get(Number(k)); if (mn > 0 && x && mn <= x.best) cand.push({ id:x.id, room:(x.best - mn) / mn }); }
  }
  cand.sort((a, b) => b.room - a.room);
  const pick = cand.slice(0, MXE_MAX), orders = [];
  // 2. the real sell orders of each item in the region, kept when at or below its max price
  await pool(pick, 10, async c => {
    if (run !== mxeRun) return; const x = maxBy.get(c.id);
    for (let page = 1, pages = 1; page <= pages; page++){
      const res = await fetch(`${ESI}/markets/${reg}/orders/?order_type=sell&type_id=${c.id}&page=${page}`); if (!res.ok) throw new Error('ESI ' + res.status);
      pages = Number(res.headers.get('x-pages')) || 1;
      for (const o of await res.json()) if (o.price <= x.best) orders.push({ id:c.id, loc:o.location_id, sys:o.system_id, price:o.price, qty:o.volume_remain });
    }
  }, (d, n) => { if (run === mxeRun) say(`Order books: ${d} / ${n} items · ${orders.length} orders at or below the max price`); });
  return { orders, shortlisted:cand.length, checked:pick.length };
}
async function mxePlaces(found, rows){
  const maxBy = new Map(rows.map(r => [r.id, r])), places = new Map(), keepM = 1 + MX.margin / 100;
  for (const o of found.orders){
    if ((maxBy.get(o.id).best - o.price) / o.price * 100 < (MX.room || 0)) continue;
    const P = places.get(o.loc) || places.set(o.loc, { loc:o.loc, sys:o.sys, items:new Map() }).get(o.loc);
    const it = P.items.get(o.id) || P.items.set(o.id, { id:o.id, qty:0, cost:0, low:Infinity, orders:0 }).get(o.id);
    it.qty += o.qty; it.cost += o.qty * o.price; it.low = Math.min(it.low, o.price); it.orders++;
  }
  // names: NPC stations by ESI; player structures cannot be named without access, their system is shown
  const npc = [...places.keys()].filter(l => l < 1e12), names = {};
  for (let i = 0; i < npc.length; i += 900){
    try{ const r = await fetch(`${ESI}/universe/names/`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(npc.slice(i, i + 900)) });
      if (r.ok) for (const x of await r.json()) names[x.id] = x.name; }catch(e){} }
  await sysInfo(); await ensureGates();
  const fromO = rtHere ? distFrom(rtHere) : null;
  const out = [];
  for (const P of places.values()){
    const items = [...P.items.values()].map(x => { const r = maxBy.get(x.id), avg = x.cost / x.qty, vol = x.qty * ((T.byId.get(x.id) || {}).vol || 0);
      return { ...x, it:r.it, max:r.best, avg, room:(r.best - avg) / avg * 100, vol, profit:x.qty * r.best * keepM - x.cost, at:r.at }; });
    const struct = P.loc >= 1e12;
    out.push({ loc:P.loc, sys:P.sys, struct, name:names[P.loc] || (struct ? `Player structure · ${sysNm(P.sys)}` : 'station ' + P.loc),
      sec:secOf(P.sys), jumps:fromO ? fromO.get(P.sys) : undefined, items:items.sort((a, b) => b.profit - a.profit),
      qty:items.reduce((m, x) => m + x.qty, 0), vol:items.reduce((m, x) => m + x.vol, 0), cost:items.reduce((m, x) => m + x.cost, 0), profit:items.reduce((m, x) => m + x.profit, 0) });
  }
  return out;
}
function mxeShow(){
  const d = $('#mxDeals'), R = mxeRun && mxeRun.res; if (!d || !R || !isSiteOwner()) return;
  const S0 = { profit:(a, b) => b.profit - a.profit, vol:(a, b) => b.vol - a.vol, jumps:(a, b) => (a.jumps ?? 1e9) - (b.jumps ?? 1e9) || b.profit - a.profit, room:(a, b) => b.room - a.room || b.profit - a.profit };
  const sorter = S0[MX.esort] || S0.profit, view = MX.view === 'item' ? 'item' : 'place';
  const places = R.places.filter(p => !MX.noStruct || !p.struct).sort(sorter);
  const all = places.flatMap(p => p.items.map(x => ({ ...x, p })));
  const tot = all.reduce((o, x) => ({ qty:o.qty + x.qty, vol:o.vol + x.vol, cost:o.cost + x.cost, profit:o.profit + x.profit }), { qty:0, vol:0, cost:0, profit:0 });
  const jtxt = p => p.jumps === undefined ? '' : p.jumps ? ` · ${p.jumps} jump${p.jumps > 1 ? 's' : ''}` : ' · here';
  const plc = p => `${p.struct ? '🏗' : '🏢'} <b>${esc(p.name)}</b> <span style="color:${secColor(p.sec)}">${secTxt(p.sec)}</span><span class="dim">${jtxt(p)}</span>`;
  const room = x => `<span style="color:var(--ok)">+${x.room.toFixed(1)} %</span>`;
  const body = !places.length ? '<p class="dim">No sell order of this region is at or below the max price with these settings.</p>'
    : view === 'place' ? places.slice(0, 60).map((p, i) => `<div class="spot"><div>${plc(p)}</div>
        <div class="dim" style="font-size:12.5px">${p.items.length} item${p.items.length > 1 ? 's' : ''} · ${fmt(p.qty)} units · 📦 <b style="color:var(--text)">${fmtM3(p.vol)} m³</b> · cost ${fmt(p.cost)} ISK · profit <span class="g">${fmt(p.profit)} ISK</span></div>
        <table class="mxet"><thead><tr><th>Item</th><th class="r">Units</th><th class="r">Avg price</th><th class="r">Max price</th><th class="r">Room</th><th class="r">Volume</th><th class="r">Profit</th></tr></thead><tbody>
        ${p.items.map(x => `<tr><td>${esc(x.it.name)}${cpBtn(x.it.name)}</td><td class="r num">${fmt(x.qty)}</td><td class="r num">${fmtU(x.avg)}</td><td class="r num">${fmtU(x.max)}</td><td class="r num">${room(x)}</td><td class="r num">${fmtM3(x.vol)} m³</td><td class="r num g">${fmt(x.profit)}</td></tr>`).join('')}</tbody></table>
        <div class="row">${wpBtns(p.struct ? p.sys : p.loc, p.name)}<button type="button" class="small" data-xmb="${i}" title="Item names and units, to paste in EVE's multibuy">Copy multibuy</button></div></div>`).join('')
      + (places.length > 60 ? `<p class="dim">${places.length - 60} more places, smaller.</p>` : '')
    : `<table class="mxet"><thead><tr><th>Item</th><th>Place</th><th class="r">Units</th><th class="r">Avg price</th><th class="r">Max price</th><th class="r">Room</th><th class="r">Volume</th><th class="r">Profit</th></tr></thead><tbody>
        ${all.sort((a, b) => MX.esort === 'vol' ? b.vol - a.vol : MX.esort === 'room' ? b.room - a.room : MX.esort === 'jumps' ? ((a.p.jumps ?? 1e9) - (b.p.jumps ?? 1e9)) || b.profit - a.profit : b.profit - a.profit).slice(0, 400).map(x => `<tr><td>${esc(x.it.name)}${cpBtn(x.it.name)}</td><td style="font-size:12px">${plc(x.p)}</td><td class="r num">${fmt(x.qty)}</td><td class="r num">${fmtU(x.avg)}</td><td class="r num">${fmtU(x.max)}</td><td class="r num">${room(x)}</td><td class="r num">${fmtM3(x.vol)} m³</td><td class="r num g">${fmt(x.profit)}</td></tr>`).join('')}</tbody></table>`;
  d.innerHTML = `<button type="button" class="small x" aria-label="Close">✕</button><h3 title="Drag to move">Sellers at or below the max price · ${esc(R.regName)}</h3>
    <div class="dim" style="font-size:12.5px">${places.length} place${places.length > 1 ? 's' : ''} · ${new Set(all.map(x => x.id)).size} items · ${fmt(tot.qty)} units · 📦 <b style="color:var(--text)">${fmtM3(tot.vol)} m³</b> · cost <b style="color:var(--text)">${fmt(tot.cost)} ISK</b> · profit <span class="g">${fmt(tot.profit)} ISK</span></div>
    <div class="dim" style="font-size:11.5px;margin:2px 0 6px">${R.checked} item${R.checked > 1 ? 's' : ''} read in ${esc(R.regName)}${R.shortlisted > R.checked ? ` (the ${R.checked} with the most room, out of ${R.shortlisted})` : ''} · margin ${MX.margin} % already counted in the max price · profit = units × max price × ${(1 + MX.margin / 100).toFixed(2)} − cost</div>
    <div class="row" style="margin-bottom:6px">
      <span class="seg" role="group" aria-label="Group by"><button type="button" data-xv="place" aria-pressed="${view === 'place'}">By place</button><button type="button" data-xv="item" aria-pressed="${view === 'item'}">By item</button></span>
      <label class="dim" style="font-size:12px">Sort <select id="mxeSort"><option value="profit">Profit</option><option value="vol">Volume</option><option value="room">Room</option><option value="jumps">Jumps from you</option></select></label>
      <label class="dim" style="font-size:12px;display:inline-flex;gap:4px;align-items:center" title="Player structures can be closed to you: leave them out"><input type="checkbox" id="mxeNoSt"${MX.noStruct ? ' checked' : ''}> NPC stations only</label>
      <button type="button" class="small" id="mxeCsv">Copy CSV</button>
    </div>${body}`;
  $('#mxeSort').value = MX.esort || 'profit';
  d.querySelector('.x').onclick = () => d.close();
  d.querySelectorAll('[data-xv]').forEach(b => b.onclick = () => { MX.view = b.dataset.xv; store.set('appr.maxbuy', MX); mxeShow(); });
  $('#mxeSort').onchange = e => { MX.esort = e.target.value; store.set('appr.maxbuy', MX); mxeShow(); };
  $('#mxeNoSt').onchange = e => { MX.noStruct = e.target.checked; store.set('appr.maxbuy', MX); mxeShow(); };
  d.querySelectorAll('[data-xmb]').forEach(b => b.onclick = async () => { const p = places[b.dataset.xmb];
    try{ await navigator.clipboard.writeText(p.items.map(x => `${x.it.name} ${x.qty}`).join('\n')); toast('Copied: paste it in the multibuy window'); }catch(e){ toast('Copy refused by the browser', true); } });
  $('#mxeCsv').onclick = async () => { const L = [['Item', 'Place', 'System', 'Security', 'Jumps', 'Units', 'Avg price', 'Max price', 'Room %', 'Volume m3', 'Cost', 'Profit'].join(',')]
      .concat(all.map(x => [`"${x.it.name.replace(/"/g, '""')}"`, `"${x.p.name.replace(/"/g, '""')}"`, `"${sysNm(x.p.sys)}"`, secTxt(x.p.sec), x.p.jumps ?? '', x.qty, x.avg.toFixed(2), x.max.toFixed(2), x.room.toFixed(1), x.vol.toFixed(2), Math.round(x.cost), Math.round(x.profit)].join(',')));
    try{ await navigator.clipboard.writeText(L.join('\n')); toast(`${all.length} lines copied`); }catch(e){ toast('Copy refused by the browser', true); } };
  wireWp(d);
  if (!d.open) d.show();
  dragBy(d, d.querySelector('h3'), 'appr.mxDealsPos');
}
async function mxeGo(st){
  if (!isSiteOwner()) return;
  const sel = $('#mxReg'), reg = Number(sel && sel.value); if (!reg) return toast('Choose a region', true);
  MX.reg = reg; MX.room = Math.max(0, Number($('#mxRoom').value) || 0); store.set('appr.maxbuy', MX);
  const run = mxeRun = { reg }, say = m => { if (run === mxeRun){ const e = $('#mxExpSt'); if (e) e.textContent = m; } }, btn = $('#mxExp');
  if (btn) btn.disabled = true;
  try{
    await mxPrices(st); const rows = mxRows();
    if (!rows.length){ say('No item matches the filters above.'); return; }
    const found = await mxExplore(reg, rows, say, run); if (!found || run !== mxeRun) return;
    say('Station names…');
    const regName = (REGIONS || []).find(x => x.id === reg)?.name || REGION_NAMES[reg] || 'region ' + reg;
    run.res = { ...found, regName, rows, places:await mxePlaces(found, rows) };
    if (run !== mxeRun) return;
    say(`${run.res.places.length} place${run.res.places.length === 1 ? '' : 's'} found`); mxeShow();
  }catch(e){ say('Could not read the market (' + e.message + '), try again.'); }
  finally{ if (btn && run === mxeRun) btn.disabled = false; }
}
// the 5 trade hubs, where the minerals of Buy to reprocess are compared
const BR_HUBS = [{ k:'jita', name:'Jita', full:'Jita IV - Moon 4', loc:60003760, sys:30000142, reg:10000002 }, { k:'amarr', name:'Amarr', full:'Amarr VIII (Oris)', loc:60008494, sys:30002187, reg:10000043 },
  { k:'dodixie', name:'Dodixie', full:'Dodixie IX - Moon 20', loc:60011866, sys:30002659, reg:10000032 }, { k:'rens', name:'Rens', full:'Rens VI - Moon 8', loc:60004588, sys:30002510, reg:10000030 },
  { k:'hek', name:'Hek', full:'Hek VIII - Moon 12', loc:60005686, sys:30002053, reg:10000042 }];
const BR = Object.assign({ cat:'*', mg:0, min:5, tax:3.37, broker:1.5, rtax:5, sellTo:'buy', max:120, q:'' }, store.get('appr.buyrep', {}));
/* Une seule taxe de vente et une seule taxe de recyclage pour les outils de marché du site (Market margins de la carte, Max buy price, Buy to reprocess),
   16/12/2026 : localStorage at.salesTax / at.reprocTax. Le perso choisi (compétence Accounting) fixe la taxe de vente. */
const TAX_K = 'at.salesTax', RTAX_K = 'at.reprocTax';
function syncTax(){ const t = store.get(TAX_K, null), r = store.get(RTAX_K, null); if (t != null && isFinite(t)) BR.tax = MX.tax = +t; if (r != null && isFinite(r)) BR.rtax = MX.rtax = +r; }
function setTax(t, r){ if (t != null && isFinite(t)) store.set(TAX_K, Math.max(0, +t)); if (r != null && isFinite(r)) store.set(RTAX_K, Math.max(0, +r)); syncTax(); store.set('appr.buyrep', BR); store.set('appr.maxbuy', MX); }
if (store.get(TAX_K, null) == null) store.set(TAX_K, BR.tax); if (store.get(RTAX_K, null) == null) store.set(RTAX_K, BR.rtax);   // première fois : les réglages de cette page
syncTax();
addEventListener('storage', e => { if (e.key !== TAX_K && e.key !== RTAX_K) return; syncTax();
  for (const [id, v] of [['brTax', BR.tax], ['mxTax', MX.tax], ['brRtax', BR.rtax], ['mxRtax', MX.rtax]]){ const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v; } });   // changée dans un autre onglet (la carte, l'autre outil)
let brRun = null;
function tabBuyRep(box){
  if (!MG || !META){ Promise.all([loadMG(), loadMeta()]).then(() => tabBuyRep(box)); return; }
  const hub = HUBS.find(h => h.k === S.hub && !h.disabled) || HUBS.find(h => !h.disabled);
  const cats = MATS ? [...new Set(Object.keys(MATS).map(id => T.byId.get(Number(id))).filter(Boolean).map(catOf))].sort() : [];
  if (!MATS){ box.innerHTML = '<div class="panel dim">Loading reprocessing data…</div>'; loadMats().then(() => tabBuyRep(box)); return; }
  box.innerHTML = `<div class="panel"><h3>Buy to reprocess</h3>
    ${CH ? '' : `<div class="warnbox" style="margin:0 0 8px">⚠ No character chosen: the yields are your own figures (Appraisal page, Reprocess & compress tab: ore ${S.yieldOre} %, other items ${S.yieldScrap} %). Choose your character at the top left so its skills set them.</div>`}
    <p class="dim" style="margin:0 0 8px">Items on sale ${hub.whole ? `in every station of <b>${esc(hub.short)}</b>` : `in ${esc(hub.short || hub.name)}`}${hub.whole ? '' : scopeOf(hub) === 'system' ? ' and its system' : scopeOf(hub) === 'region' ? ' and its whole region' : scopeOf(hub) === 'jumps' ? ` and every station within ${jumpsN()} jump${jumpsN() > 1 ? 's' : ''}` : ''} whose reprocessed minerals sell for more, taxes included. Uses ${CH ? `the skills of <b>${esc(CH.name)}</b>` : 'your yields (Appraisal page, Reprocess & compress tab)'}: ore ${(CH ? yieldOreDefault() : S.yieldOre).toFixed(1)} %, other items ${(CH ? yieldFor(-1) : S.yieldScrap).toFixed(1)} %.</p>
    <div class="formrow">
      <label>Name contains <input id="brQ" value="${esc(BR.q)}" placeholder="optional"></label>
      <label>Minimum profit (%) <input id="brMin" type="number" step="0.5" value="${BR.min}"></label>
      <label>Sales tax (%) <input id="brTax" type="number" step="0.1" value="${BR.tax}" title="Shared by Market margins, Max buy price and Buy to reprocess. Choosing your character sets it from its Accounting skill."></label>
      <label>Minerals sold <select id="brTo"><option value="buy"${BR.sellTo === 'buy' ? ' selected' : ''}>at once, to buy orders</option><option value="sell"${BR.sellTo === 'sell' ? ' selected' : ''}>with sell orders (+ broker fee)</option></select></label>
      <label>Broker fee (%) <input id="brBroker" type="number" step="0.1" value="${BR.broker}"></label>
      <label title="Taken by the station or structure on the value of what comes out (NPC station without standings: about 5 %)">Reprocessing tax (%) <input id="brRtax" type="number" step="0.1" value="${BR.rtax}"></label>
      <label title="Kinds of item: how many are checked one by one on the order book. Whole market: how many of the best are checked again on the order book">Items checked at most <input id="brMax" type="number" step="10" min="10" max="600" value="${BR.max}"></label>
    </div>
    <div class="go"><button class="primary" id="brGo">Search</button> <span class="dim" id="brSt"></span></div>
    <div style="margin:6px 0 2px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">${t12Btn()} ${autoBtn()}</div>
    <button type="button" class="small treebtn" data-treefold aria-pressed="${!S.treeOff}">${S.treeOff ? '▸ Show the market tree' : '◂ Hide the market tree'}</button>
    <div class="mkwrap${S.treeOff ? ' notree' : ''}"><nav class="mktree" id="brTree" role="tree" aria-label="Market groups"></nav><div id="brRes">${brRun && brRun.html ? brRun.html : ''}</div></div></div>`;
  const allIds = Object.keys(MATS).map(Number).filter(id => { const it = T.byId.get(id); return it && it.mg && t12ok(id); });
  wireT12(box, () => tabBuyRep(box)); wireFold(box);
  const tree = () => mgTree($('#brTree'), allIds, BR.mg, g => { BR.mg = g; store.set('appr.buyrep', BR); tree(); });
  tree();
  const keep = () => { BR.q = $('#brQ').value.trim(); BR.min = Number($('#brMin').value) || 0; BR.broker = Number($('#brBroker').value) || 0; BR.sellTo = $('#brTo').value; BR.max = Math.max(10, Math.min(600, Number($('#brMax').value) || 120)); setTax(Number($('#brTax').value) || 0, Number($('#brRtax').value) || 0); };
  box.querySelectorAll('input,select').forEach(i => i.onchange = keep);
  if (brRun) wireSpots(brRun);
  wireAuto(box);
  $('#brGo').onclick = async () => {
    keep(); const run = brRun = { html:'' }; if ($('#spots').open) $('#spots').close();
    const q = BR.q.toLowerCase();
    let cand = Object.keys(MATS).map(Number).filter(id => { const it = T.byId.get(id); return it && it.mg && t12ok(id) && inMG(it, BR.mg) && (!q || it.name.toLowerCase().includes(q)); });
    if (cand.length > BR.max){                                     // many items: a first pass on bulk prices, then the order book for the best
      $('#brSt').textContent = `${cand.length} items…`;
      const pre = await bulkPreselect(hub, cand, msg => { if (run === brRun) $('#brSt').textContent = msg; });
      if (run !== brRun) return;
      if (!pre){ $('#brRes').innerHTML = '<p class="bad">The bulk price service (Fuzzwork) did not answer: choose a smaller group of the market instead.</p>'; $('#brSt').textContent = ''; return; }
      cand = pre.slice(0, BR.max);
      if (!cand.length){ $('#brRes').innerHTML = `<p class="dim">No item of this group pays ${BR.min} % or more right now in ${esc(hub.short || hub.name)}.</p>`; $('#brSt').textContent = ''; return; }
    } else cand = cand.slice(0, BR.max);
    if (!cand.length){ $('#brRes').innerHTML = '<p class="dim">Nothing of this kind to check.</p>'; return; }
    const mins = [...new Set(cand.flatMap(id => MATS[id].map(m => m[0])))];
    $('#brSt').textContent = 'Loading the items…';
    await ensureGates();
    await loadBooks(hub, cand.filter(id => !books.has(hk(hub) + ':' + id)), 'Loading the items…');
    if (run !== brRun) return;
    // where the minerals are sold: on site (the station where the lot is bought and reprocessed), or hauled to one of the 5 trade hubs
    const DEST = [{ k:'site', name:'On site' }, ...BR_HUBS];
    const sites = new Map();   // loc -> system, from the sell orders
    for (const id of cand){ const bk = bookOf(hub, id); if (bk.locSys) for (const [l, sy] of bk.locSys) sites.set(l, sy); }
    if (hub.station && !sites.has(hub.station)) sites.set(hub.station, await systemOf(hub));
    const regs = new Set(BR_HUBS.map(h => h.reg)); for (const sy of sites.values()) if (GATES[sy]) regs.add(GATES[sy][0]);
    $('#brSt').textContent = 'Mineral prices…';
    await pool([...regs].flatMap(g => mins.map(m => [g, m])), 16, ([g, m]) => minBook(g, m), (d, n) => { if (run === brRun) $('#brSt').textContent = `Mineral prices: ${d} / ${n}`; });
    if (run !== brRun) return;
    if (BR.sellTo === 'sell'){ $('#brSt').textContent = 'Price history…';
      await pool([...regs].flatMap(g => mins.map(m => [g, m])), 16, ([g, m]) => minHist(g, m), (d, n) => { if (run === brRun) $('#brSt').textContent = `Price history: ${d} / ${n}`; });
      if (run !== brRun) return; }
    const keepRate = 1 - BR.tax / 100 - (BR.sellTo === 'sell' ? BR.broker / 100 : 0);
    // minerals sold for real at a station: the buy orders whose range reaches it, walked for the whole quantity (or the lowest sell there when you list them)
    // Avec des ordres de vente (16/12/2026) : on ne compte pas plus que ce que la région achète en 2 jours (historique ESI, 30 jours : on ne prend pas tout le marché),
    // au prix le plus bas affiché dans la station mais jamais plus de 125 % du prix moyen payé (une vieille annonce trop chère n'est pas un prix) ;
    // le reste part aux ordres d'achat qui atteignent la station. Avant, tout était compté au prix affiché, même 10 000 unités d'un produit qui se vend 13 fois par jour.
    const SELL_DAYS = 2;
    const sellParts = (m, q, loc, sy) => { const out = { val:0, parts:[] }; if (!q || !sy || !GATES[sy]) return out; const g = GATES[sy][0], mb = minBooks.get(g + ':' + m); if (!mb) return out;
      let left = q;
      if (BR.sellTo === 'sell'){ const h = minHists.get(g + ':' + m) || { avg:0, vol:0 }, lo = mb.sellAt.get(loc);
        const p = lo ? (h.avg ? Math.min(lo, h.avg * 1.25) : lo) : h.avg, k = Math.min(left, Math.floor(h.vol * SELL_DAYS));
        if (k > 0 && p > 0){ out.val += k * p; out.parts.push({ k:'sell', n:k, p, lo, avg:h.avg, vol:h.vol }); left -= k; }
        else out.parts.push({ k:'thin', vol:h.vol }); }
      if (left > 0){ const w = walk(reachOf(mb, m, loc, sy), left); if (w.filled){ out.val += w.total; out.parts.push({ k:'buy', n:w.filled, p:w.total / w.filled }); } if (w.filled < left) out.parts.push({ k:'none', n:left - w.filled }); }
      return out; };
    const sellAt = (m, q, loc, sy) => sellParts(m, q, loc, sy).val;
    const volOf = id => (T.byId.get(id) || {}).vol || 0;
    const found = [];
    await pool(cand, 8, async id => {
      if (run !== brRun) return;
      const b = bookOf(hub, id); if (!b.sell.length) return;
      const it = T.byId.get(id), por = it.por || 1, y = yieldFor(id) / 100;
      // the lot is bought in ONE station: each station of the area is tried, the best one is kept
      const groups = b.sellBy && b.sellBy.size ? [...b.sellBy.entries()] : [[hub.station || hub.structure, b.sell]];
      let best = null; const alts = [];
      for (const [loc, levels] of groups){
        const sy = (b.locSys && b.locSys.get(loc)) || sites.get(loc);
        const dests = DEST.map(d => d.k === 'site' ? { loc, sy } : { loc:d.loc, sy:d.sys });
        let units = 0, cost = 0, top = null;
        for (const [p, v] of levels){
          const steps = Math.min(v, Math.max(por, Math.ceil(v / 4)));
          for (let got = 0; got < v; got += steps){
            const take = Math.min(steps, v - got); units += take; cost += take * p;
            const batches = Math.floor(units / por); if (!batches) continue;
            const used = batches * por, paid = cost * used / units;
            let mvol = 0; const outQ = MATS[id].map(([m, qn]) => { const q = batches * Math.floor(qn * y); mvol += q * volOf(m); return [m, q]; });
            const per = dests.map(d => { let gross = 0; for (const [m, q] of outQ) gross += sellAt(m, q, d.loc, d.sy);
              const net = gross * (keepRate - BR.rtax / 100); return { gross, net, gain:net - paid, profit:(net - paid) / paid * 100 }; });
            const bestD = per.reduce((x, z) => z.gain > x.gain ? z : x);
            if (bestD.profit >= BR.min && (!top || bestD.gain > top.gain)) top = { units:used, paid, gain:bestD.gain, profit:bestD.profit, per, mvol, ivol:used * volOf(id), loc, outQ, y, por };
            if (bestD.profit < BR.min && top) break;
          }
          if (top && (top.gain / top.units + top.paid / top.units - p) / p * 100 < BR.min) break;
          if (units > 2e6) break;
        }
        if (top){ alts.push(top); if (!best || top.gain > best.gain) best = top; }
      }
      if (best) found.push({ id, it, price:best.paid / best.units, profit:best.profit, units:best.units, gain:best.gain, per:best.per, mvol:best.mvol, ivol:best.ivol, loc:best.loc, outQ:best.outQ, paid:best.paid, y:best.y, por:best.por, alts });
    }, (d, n) => { if (run === brRun) $('#brSt').textContent = `${d} / ${n} checked · ${found.length} found`; });
    if (run !== brRun) return;
    found.sort((a, b) => b.gain - a.gain);
    // jumps from where the search starts (the chosen station; for a whole region, the position of the character if known) to each station shown
    const origin = hub.whole ? rtHere : await systemOf(hub), fromO = origin ? distFrom(origin) : null;
    const jumpTxt = sy => { const d = fromO ? fromO.get(sy) : undefined; return d === undefined ? '' : d ? ` (${d} jump${d > 1 ? 's' : ''})` : ' (same system)'; };
    const locName = {}, locSys = {}; await Promise.all([...new Set(found.flatMap(f => [f.loc, ...(f.alts || []).map(a => a.loc)]))].map(async l => { if (!l) return; try{ const r = await fetch(`${ESI}/universe/stations/${l}/`); if (r.ok){ const x = await r.json(); locSys[l] = x.system_id; locName[l] = x.name + jumpTxt(x.system_id); } else locName[l] = 'a structure'; }catch(e){ locName[l] = 'station ' + l; } }));
    const jumpsTo = (sy, to) => { const d = sy && to ? distFrom(sy).get(to) : undefined; return d === undefined ? '' : `${d} j`; };
    const rate = keepRate - BR.rtax / 100, DIRECT = BR.sellTo !== 'sell';
    const valAt = (outQ, loc, sy) => { let g = 0; for (const [m, q] of outQ) g += sellAt(m, q, loc, sy); return g; };
    // all the minerals of the list together: only to choose the stations worth checking
    const tot = new Map(); for (const f of found) for (const [m, q] of f.outQ || []) if (q) tot.set(m, (tot.get(m) || 0) + q);
    const allQ = [...tot.entries()];
    // the best NPC station to sell the minerals at once (buy orders of the regions read: the area, the 5 hubs): a quick score on the
    // orders placed there or covering the whole region, then the real order books (with the range of each order) for the best ones
    let CANDS = [];
    if (DIRECT && found.length){
      $('#brSt').textContent = 'Where to sell the minerals…';
      const at = new Map();   // loc -> { sy, lv: Map(mineral -> levels) }
      for (const g of regs) for (const m of mins){ const mb = minBooks.get(g + ':' + m); if (!mb) continue;
        for (const o of mb.buys){ if (o.location_id < 60000000 || o.location_id >= 64000000) continue;
          let s = at.get(o.location_id); if (!s) at.set(o.location_id, s = { sy:o.system_id, lv:new Map() });
          let l = s.lv.get(m); if (!l) s.lv.set(m, l = []); l.push([o.price, o.volume_remain]); } }
      const regLv = new Map();   // region:mineral -> region-wide orders
      for (const g of regs) for (const m of mins){ const mb = minBooks.get(g + ':' + m); if (mb) regLv.set(g + ':' + m, mb.buys.filter(o => o.range === 'region').map(o => [o.price, o.volume_remain])); }
      const quick = (s, q) => { let v = 0; const g = GATES[s.sy] && GATES[s.sy][0]; for (const [m, n] of q){ const lv = [...(s.lv.get(m) || []), ...(regLv.get(g + ':' + m) || [])].sort((a, b) => b[0] - a[0]); v += walk(lv, n).total; } return v; };
      const score = [...at.entries()].filter(([, s]) => GATES[s.sy]).map(([l, s]) => [l, s.sy, quick(s, allQ)]).sort((a, b) => b[2] - a[2]);
      const pick = new Map(score.slice(0, 40).map(([l, sy]) => [l, sy]));
      for (const m of mins){ const byP = [...at.entries()].filter(([, s]) => s.lv.has(m) && GATES[s.sy]).map(([l, s]) => [l, s.sy, Math.max(...s.lv.get(m).map(x => x[0]))]).sort((a, b) => b[2] - a[2]); for (const [l, sy] of byP.slice(0, 3)) pick.set(l, sy); }
      CANDS = [...pick.entries()];
    }
    const bestOf = outQ => { let b = null; for (const [loc, sy] of CANDS){ const v = valAt(outQ, loc, sy); if (!b || v > b.gross) b = { loc, sy, gross:v }; } return b; };
    for (const f of found){ const b = DIRECT && f.outQ ? bestOf(f.outQ) : null; if (b){ b.net = b.gross * rate; b.gain = b.net - f.paid; b.profit = b.gain / f.paid * 100; } f.bestAt = b; }
    // names of the stations and systems shown
    const NM = {}, names = async list => { const ids = [...new Set(list.filter(x => x && !NM[x]))];
      for (let i = 0; i < ids.length; i += 900) try{ const r = await fetch(`${ESI}/universe/names/`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(ids.slice(i, i + 900)) }); if (r.ok) for (const x of await r.json()) NM[x.id] = x.name; }catch(e){} };
    // items bought in the same system: one line (unfolded on demand), its minerals added up and sold together
    const GRP = []; { const by = new Map();
      for (const f of found){ const sy = locSys[f.loc]; if (!sy){ GRP.push({ items:[f] }); continue; } let g = by.get(sy); if (!g){ by.set(sy, g = { sy, items:[] }); GRP.push(g); } g.items.push(f); }
      for (const g of GRP){ g.gain = g.items.reduce((m, f) => m + f.gain, 0); if (g.items.length < 2) continue;
        g.paid = g.items.reduce((m, f) => m + f.paid, 0); g.mvol = g.items.reduce((m, f) => m + f.mvol, 0); g.ivol = g.items.reduce((m, f) => m + f.ivol, 0);
        const t = new Map(); for (const f of g.items) for (const [m, q] of f.outQ || []) if (q) t.set(m, (t.get(m) || 0) + q); const Q = [...t.entries()];
        const pr = gain => ({ gain, profit:gain / g.paid * 100 });
        g.per = [pr(g.items.reduce((m, f) => m + f.per[0].gain, 0)), ...BR_HUBS.map(h => pr(valAt(Q, h.loc, h.sys) * rate - g.paid))];
        const b = DIRECT ? bestOf(Q) : null; if (b){ b.net = b.gross * rate; b.gain = b.net - g.paid; b.profit = b.gain / g.paid * 100; } g.bestAt = b; g.loc = g.items[0].loc; }
      GRP.sort((a, b) => b.gain - a.gain); }
    await names([...found.flatMap(f => f.bestAt ? [f.bestAt.loc, f.bestAt.sy] : []), ...GRP.flatMap(g => g.bestAt ? [g.bestAt.loc, g.bestAt.sy] : []), ...GRP.filter(g => g.items.length > 1).map(g => g.sy), origin]);
    const hubAt = loc => BR_HUBS.find(h => h.loc === loc);
    // green for gains, red for losses; among the ways, the bigger the gain (or the loss) the stronger the colour
    const SHADE = [[1, .16], [.85, .11], [.72, .08], [.62, .06], [.55, .04], [.5, .03]];
    const cell = (f, i) => { const x = f.per[i], pos = x.gain >= 0;
      const same = f.per.filter(z => (z.gain >= 0) === pos).sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain)), [op, bg] = SHADE[Math.min(SHADE.length - 1, Math.max(0, same.indexOf(x)))];
      const rgb = pos ? '95,214,138' : '239,90,90';
      const j = i ? jumpsTo(locSys[f.loc], DEST[i].sys) : '';
      return `<td class="r num hc" title="${fmt(x.gain)} ISK${j ? ' · ' + j : ''}" style="color:rgba(${rgb},${op});background:rgba(${rgb},${bg})${same[0] === x ? ';font-weight:700' : ''}">${pos ? '' : '−'}${short(Math.abs(x.gain))}<small style="display:block;color:rgba(${rgb},${op * .85})">${x.profit >= 0 ? '+' : ''}${x.profit.toFixed(1)} %</small>${j ? `<small style="display:block;color:rgba(${rgb},${op * .7})">${j}</small>` : ''}</td>`; };
    const bestCell = f => { const b = f.bestAt; if (!b) return '<td class="r dim">—</td>';
      const pos = b.gain >= 0, rgb = pos ? '95,214,138' : '239,90,90', h = hubAt(b.loc), nm = NM[b.loc] || 'station ' + b.loc;
      return `<td class="r num bc" style="color:rgb(${rgb});background:rgba(${rgb},.12);font-weight:700;border-left:2px solid rgba(${rgb},.5)" title="${esc(nm)} · ${fmt(b.gain)} ISK">${pos ? '' : '−'}${short(Math.abs(b.gain))}<small style="display:block;font-weight:500">${b.profit >= 0 ? '+' : ''}${b.profit.toFixed(1)} %</small><small style="display:block;font-weight:500"><span>${esc(h ? h.name : NM[b.sy] || '?')}</span>${jumpsTo(locSys[f.loc], b.sy) ? ` · <span>${jumpsTo(locSys[f.loc], b.sy)}</span>` : ''} <button type="button" class="small" data-wpset="${b.loc}" data-wpl="${esc(nm)}" title="Set destination in EVE: ${esc(nm)}" style="padding:0 5px">⤳</button></small></td>`; };
    // the box "where to sell the minerals": only the lines the user ticks (nothing ticked = nothing computed)
    const jO = sy => { const d = fromO && sy ? fromO.get(sy) : undefined; return d === undefined ? '—' : String(d); };
    const sumRow = (paid, label, sy, gross, net, best, extra) => { const g = net - paid, pos = g >= 0, rgb = pos ? '95,214,138' : '239,90,90';
      return `<tr${best ? ' style="background:rgba(95,214,138,.08)"' : ''}><td>${label}${extra || ''}</td>${fromO ? `<td class="r num">${sy === null ? '—' : jO(sy)}</td>` : ''}<td class="r num">${fmt(gross)}</td><td class="r num">${fmt(net)}</td><td class="r num" style="color:rgb(${rgb})${best ? ';font-weight:700' : ''}">${pos ? '' : '−'}${fmt(Math.abs(g))}</td><td class="r num" style="color:rgb(${rgb})">${paid ? ((pos ? '+' : '') + (g / paid * 100).toFixed(1) + ' %') : '—'}</td></tr>`; };
    run.sel = new Set();
    run.sum = async () => { const box = document.getElementById('brSum'); if (!box) return; const tok = run.sumTok = {};
      const pick = found.filter(f => run.sel.has(f.id));
      if (!pick.length){ box.innerHTML = `<div class="panel" style="margin:0 0 10px;padding:10px"><h3 style="margin:0 0 4px">Where to sell the minerals</h3><p class="dim" style="margin:0;font-size:12.5px">Tick the lines you will buy (box at the start of each line): the minerals of these lines are added up and the best place to sell them is compared with the 5 hubs.</p></div>`; return; }
      const tot = new Map(); let paid = 0, vol = 0, site = 0;
      for (const f of pick){ paid += f.paid; vol += f.mvol; site += f.per[0].net; for (const [m, q] of f.outQ || []) if (q) tot.set(m, (tot.get(m) || 0) + q); }
      const totQ = [...tot.entries()];
      const best = DIRECT ? bestOf(totQ) : null, hubsV = BR_HUBS.map(h => ({ h, gross:valAt(totQ, h.loc, h.sys) }));
      if (best && !NM[best.loc]) await names([best.loc, best.sy]);
      if (tok !== run.sumTok) return;
      const rows = [], maxHub = Math.max(...hubsV.map(x => x.gross));
      if (best){ const nm = NM[best.loc] || 'station ' + best.loc; rows.push(sumRow(paid, `🏆 <b>Best place</b>: <b>${esc(nm)}</b>`, best.sy, best.gross, best.gross * rate, true, `<span style="display:block;margin-top:3px">${wpBtns(best.loc, nm)}</span>`)); }
      rows.push(sumRow(paid, '<span>On site</span> <small class="dim">(each item where it is bought)</small>', null, rate ? site / rate : 0, site, false));
      for (const x of hubsV) rows.push(sumRow(paid, `<span>${esc(x.h.name)}</span>${!best && x.gross === maxHub && x.gross ? ' 🏆' : ''}`, x.h.sys, x.gross, x.gross * rate, !best && x.gross === maxHub && x.gross > 0));
      const mlist = totQ.sort((a, b) => b[1] - a[1]).map(([m, q]) => `<span style="white-space:nowrap">${esc((T.byId.get(m) || {}).name || m)} <b class="num">${fmt(q)}</b></span>`).join(' · ');
      box.innerHTML = `<div class="panel" style="margin:0 0 10px;padding:10px"><h3 style="margin:0 0 4px">Where to sell the minerals</h3>
        <p class="dim" style="margin:0 0 6px;font-size:12.5px"><span>${pick.length} line${pick.length > 1 ? 's' : ''} ticked: ${fmtM3(vol)} m³ of minerals for ${fmt(paid)} ISK paid.</span> <span>${DIRECT ? 'Sold at once into the buy orders of one place (the whole quantity walks down the order book), compared with the same sale in each trade hub.' : 'Listed with sell orders at the lowest sell price of each hub.'}</span>${fromO ? ` <span>Jumps from ${esc(NM[origin] || sysNm(origin))}.</span>` : ''}</p>
        <table class="brSum"><thead><tr><th>Sold at</th>${fromO ? '<th class="r">Jumps</th>' : ''}<th class="r">Minerals bring</th><th class="r">After taxes</th><th class="r">Gain</th><th class="r">Margin</th></tr></thead><tbody>${rows.join('')}</tbody></table>
        <details style="margin-top:6px;font-size:12.5px"><summary class="dim" style="cursor:pointer">Minerals obtained</summary><p style="margin:4px 0 0;line-height:1.7">${mlist}</p></details></div>`;
      wireWp(box); };
    run.open = run.open || new Set();
    // détail du calcul d'un objet (16/12/2026) : achat → recyclage → vente du minerai → taxes → gain, au meilleur endroit
    const calc = f => { if (!f.outQ) return '';
      const w = f.bestAt && f.bestAt.gain > Math.max(...f.per.map(x => x.gain)) ? { nm:NM[f.bestAt.loc] || 'station ' + f.bestAt.loc, x:f.bestAt, loc:f.bestAt.loc, sy:f.bestAt.sy }
        : (() => { const i = f.per.indexOf(f.per.reduce((a, z) => z.gain > a.gain ? z : a)); return { nm:i ? DEST[i].full || DEST[i].name : (locName[f.loc] || 'On site'), x:f.per[i], loc:i ? DEST[i].loc : f.loc, sy:i ? DEST[i].sys : sites.get(f.loc) }; })();
      const how = f.outQ.filter(([, q]) => q).sort((a, b) => b[1] - a[1]).map(([m, q]) => { const r = sellParts(m, q, w.loc, w.sy), nm = esc((T.byId.get(m) || {}).name || m);
        return `<li>${fmt(q)} ${nm} → <b>${fmt(r.val)} ISK</b><br><span class="dim">${r.parts.map(x => x.k === 'sell' ? `${fmt(x.n)} <span>sold with sell orders at</span> ${fmtU(x.p)}${x.lo && x.p < x.lo ? ` <span>(cheapest listing</span> ${fmtU(x.lo)}<span>, above the usual price)</span>` : ''} · <span>the region buys about</span> ${fmt(Math.round(x.vol))} <span>a day: at most 2 days of it are counted</span>`
          : x.k === 'buy' ? `${fmt(x.n)} <span>to buy orders at</span> ${fmtU(x.p)}` : x.k === 'thin' ? `<span>hardly traded in this region: nothing counted with sell orders</span>` : `<b class="bad">${fmt(x.n)} <span>unsold: no buyer</span></b>`).join(' · ')}</span></li>`; }).join('');
      const gross = w.x.gross, stax = gross * (BR.tax + (BR.sellTo === 'sell' ? BR.broker : 0)) / 100, rtax = gross * BR.rtax / 100;
      const mats = f.outQ.filter(([, q]) => q).sort((a, b) => b[1] - a[1]).map(([m, q]) => `${fmt(q)} ${esc((T.byId.get(m) || {}).name || m)}`).join(', ');
      const nb = Math.round(f.units / (f.por || 1));
      return `<details class="brCalc"><summary>How this gain is found</summary><ol>
        <li><b>Buy</b> ${fmt(f.units)} × ${fmtU(f.price)} ISK = <b>${fmt(f.paid)} ISK</b> <span class="dim">(cheapest sell orders first)</span></li>
        <li><b>Reprocess</b> ${fmt(nb)} <span>${nb > 1 ? 'batches of' : 'batch of'}</span> ${fmt(f.por || 1)} <span>at</span> ${((f.y || 0) * 100).toFixed(1)} % <span>yield</span>: ${mats || '—'}</li>
        <li><b>Sell the minerals</b> <span>${BR.sellTo === 'sell' ? 'with sell orders' : 'at once, to buy orders'}</span> <span>at</span> <b>${esc(w.nm)}</b>: <b>${fmt(gross)} ISK</b><ul class="brHow">${how}</ul></li>
        <li><b>Taxes</b> <span>sales</span> ${BR.tax} %${BR.sellTo === 'sell' ? ` + <span>broker</span> ${BR.broker} %` : ''}: −${fmt(stax)} · <span>reprocessing</span> ${BR.rtax} %: −${fmt(rtax)} ISK</li>
        <li><b>Gain</b> ${fmt(gross)} − ${fmt(stax + rtax)} − ${fmt(f.paid)} = <b style="color:${w.x.gain >= 0 ? 'var(--ok)' : 'var(--bad)'}">${fmt(w.x.gain)} ISK</b> (${w.x.profit.toFixed(1)} %)</li></ol></details>`; };
    const itemRow = (f, gi) => `<tr data-id="${f.id}"${gi != null ? ` class="brSub${f === GRP[gi].items[GRP[gi].items.length - 1] ? ' last' : ''}" data-grp="${gi}"${run.open.has(gi) ? '' : ' hidden'}` : ''} data-loc="${f.loc || ''}" data-sys="${locSys[f.loc] || ''}"><td style="padding-right:0"><input type="checkbox" data-pick="${f.id}" title="Count this line in Where to sell the minerals" aria-label="Count ${esc(f.it.name)} in Where to sell the minerals"></td><td><div class="it"><img loading="lazy" alt="" src="https://images.evetech.net/types/${f.id}/icon?size=32"><span>${esc(f.it.name)}${cpBtn(f.it.name)}<small>${esc(grpOf(f.it))}${gi == null && scopeOf(hub) !== 'station' && locName[f.loc] ? ` · buy in <b>${esc(locName[f.loc])}</b>` : ''}</small>${gi != null ? `<span class="brBuy">🛒 <span>Buy</span> <b class="num">${fmt(f.units)}</b> × <span class="num">${fmtU(f.price)}</span> ISK <span>at</span> <b>${esc(locName[f.loc] || 'station')}</b></span>` : ''}${(gi != null || scopeOf(hub) !== 'station') && f.loc ? `<span style="display:block;margin-top:3px">${wpBtns(f.loc, locName[f.loc] || 'station')}</span>` : ''}${calc(f)}</span></div></td>
        <td class="r num">${fmt(f.units)}</td><td class="r num">${fmtU(f.price)}</td>
        <td class="r num" title="Items: ${fmtM3(f.ivol)} m³ · minerals: ${fmtM3(f.mvol)} m³">${fmtM3(f.mvol)} m³<small style="display:block;color:var(--dim)">items ${fmtM3(f.ivol)} m³</small></td>
        ${DIRECT ? bestCell(f) : ''}${DEST.map((d, i) => cell(f, i)).join('')}</tr>`;
    // a system with several items: the arrow opens a window with what to buy there (station by station) and where to sell the minerals
    run.grp = GRP;
    run.sysHtml = gi => { const g = GRP[gi], bySt = new Map(); for (const f of g.items){ let l = bySt.get(f.loc); if (!l) bySt.set(f.loc, l = []); l.push(f); }
      const gainOf = f => f.bestAt && f.bestAt.gain > f.gain ? f.bestAt.gain : f.gain;
      const whereOf = f => f.bestAt && f.bestAt.gain > f.gain ? { nm:(hubAt(f.bestAt.loc) || {}).name || NM[f.bestAt.sy] || '', full:NM[f.bestAt.loc] || '', loc:f.bestAt.loc } : (() => { const i = f.per.indexOf(f.per.reduce((x, z) => z.gain > x.gain ? z : x)); return i ? { nm:DEST[i].name, full:DEST[i].full, loc:DEST[i].loc } : { nm:'On site', full:'', loc:null }; })();
      const gc = v => `<b class="num" style="color:${v >= 0 ? 'var(--ok)' : 'var(--bad)'}">${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))} ISK</b>`;
      const st = [...bySt.entries()].map(([loc, fs]) => { const nm = locName[loc] || 'station ' + loc, cost = fs.reduce((m, f) => m + f.paid, 0), mv = fs.reduce((m, f) => m + f.mvol, 0), iv = fs.reduce((m, f) => m + f.ivol, 0), gn = fs.reduce((m, f) => m + gainOf(f), 0);
        return `<div class="brSt"><div class="brStHead">🛒 <span>Buy at</span> <b>${esc(nm)}</b></div>
          <div class="brStSum"><span>${fs.length} item${fs.length > 1 ? 's' : ''} to buy</span> · <span>cost</span> <b class="num">${fmt(cost)} ISK</b> · <span>items</span> <b class="num">${fmtM3(iv)} m³</b> · <span>minerals</span> <b class="num">${fmtM3(mv)} m³</b> · <span>gain</span> ${gc(gn)}</div>
          <div class="brStBtns">${wpBtns(loc, nm)} <button type="button" class="small" data-mbtxt="${esc(fs.map(f => `${f.it.name} ${f.units}`).join('\n'))}" title="Item names and units, to paste in EVE's multibuy">Copy multibuy</button></div>
          <table class="brDetT"><thead><tr><th>Item to buy</th><th class="r">Units</th><th class="r">Average price</th><th class="r">Cost</th><th class="r">Minerals</th><th title="Best place to sell what comes out of this item, the item alone">Sell the minerals at</th><th class="r" title="Gain of this item alone, sold at its best place">Gain</th></tr></thead><tbody>
          ${fs.map(f => { const w = whereOf(f); return `<tr><td><div class="it"><img loading="lazy" alt="" src="https://images.evetech.net/types/${f.id}/icon?size=32"><span>${esc(f.it.name)}${cpBtn(f.it.name)}<small>${esc(grpOf(f.it))}</small>${calc(f)}</span></div></td>
              <td class="r num"><b>${fmt(f.units)}</b></td><td class="r num">${fmtU(f.price)}</td><td class="r num">${fmt(f.paid)}</td><td class="r num">${fmtM3(f.mvol)} m³</td>
              <td title="${esc(w.full || '')}"><span>${esc(w.nm)}</span>${w.loc ? ` <button type="button" class="small" data-wpset="${w.loc}" data-wpl="${esc(w.full || w.nm)}" title="Set destination in EVE: ${esc(w.full || w.nm)}" style="padding:0 5px">⤳</button>` : ''}</td><td class="r">${gc(gainOf(f))}</td></tr>`; }).join('')}</tbody></table></div>`; }).join('');
      // the minerals of the whole system, sold together
      const rows = [];
      const sr = (label, x, sy, loc, full, best) => `<tr${best ? ' style="background:rgba(95,214,138,.1)"' : ''}><td>${label}${loc ? ` <button type="button" class="small" data-wpset="${loc}" data-wpl="${esc(full)}" title="Set destination in EVE: ${esc(full)}" style="padding:0 5px">⤳</button>` : ''}</td><td class="r num">${sy ? jumpsTo(g.sy, sy) || '—' : '—'}</td><td class="r">${gc(x.gain)}</td><td class="r num" style="color:${x.gain >= 0 ? 'var(--ok)' : 'var(--bad)'}">${x.profit >= 0 ? '+' : ''}${x.profit.toFixed(1)} %</td></tr>`;
      const bestH = g.per.slice(1).reduce((x, z) => z.gain > x.gain ? z : x);
      if (g.bestAt){ const nm = NM[g.bestAt.loc] || 'station ' + g.bestAt.loc; rows.push(sr(`🏆 <b>${esc(nm)}</b>`, g.bestAt, g.bestAt.sy, g.bestAt.loc, nm, g.bestAt.gain >= bestH.gain)); }
      rows.push(sr('<span>On site</span> <small class="dim">(each item where it is bought)</small>', g.per[0], null, null, '', false));
      BR_HUBS.forEach((h, i) => rows.push(sr(`<span>${esc(h.name)}</span>`, g.per[i + 1], h.sys, h.loc, h.full, (!g.bestAt || g.bestAt.gain < bestH.gain) && g.per[i + 1] === bestH)));
      return `<h3 title="Drag to move">🌐 ${esc(NM[g.sy] || sysNm(g.sy))}${jumpTxt(g.sy) ? `<span class="dim" style="text-transform:none">${esc(jumpTxt(g.sy))}</span>` : ''}</h3>
        <div class="brStSum"><span>${g.items.length} items to buy in this system</span> · <span>cost</span> <b class="num">${fmt(g.paid)} ISK</b> · <span>minerals</span> <b class="num">${fmtM3(g.mvol)} m³</b></div>
        ${(() => { const opts = [...(g.bestAt ? [{ nm:NM[g.bestAt.loc] || 'station ' + g.bestAt.loc, sy:g.bestAt.sy, x:g.bestAt }] : []), { nm:'On site', sy:null, x:g.per[0] }, ...BR_HUBS.map((h, i) => ({ nm:h.name, sy:h.sys, x:g.per[i + 1] }))];
          const b = opts.reduce((a, z) => z.x.gain > a.x.gain ? z : a);
          return b.x.gain > 0 ? `<div class="brPlan">✔ <b>Best plan</b>: <span>buy all these items for</span> <b class="num">${fmt(g.paid)} ISK</b>, <span>reprocess them, then sell everything that comes out at</span> <b>${esc(b.nm)}</b>${b.sy ? ` (${jumpsTo(g.sy, b.sy) || '0 j'})` : ''}: <span>gain</span> <b class="num" style="color:var(--ok)">+${fmt(b.x.gain)} ISK</b> (${b.x.profit.toFixed(1)} %). <span class="dim">Each line below also gives the best place for that item alone; open “How this gain is found” to see what each output sells for.</span></div>`
            : `<div class="brPlan bad">✖ <span>Selling all of it in one place loses money everywhere: buy only the items whose own line is green.</span></div>`; })()}
        ${st}
        <div class="brSt"><div class="brStHead">💰 <span>Sell all the minerals of this system together</span></div><div class="dim brNote">What comes out of all these items, added up and sold in one place. Red: you get back less than you paid for the items.</div>
          <table class="brDetT"><thead><tr><th>Sold at</th><th class="r" title="Jumps from this system">Jumps</th><th class="r">Gain</th><th class="r">Margin</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`; };
    const grpRow = (g, gi) => { const nm = NM[g.sy] || sysNm(g.sy), open = false;
      const nSt = new Set(g.items.map(f => f.loc)).size;
      return `<tr class="brGrp${open ? ' open' : ''}" data-gid="${gi}" data-sys="${g.sy}"><td style="padding-right:0"><input type="checkbox" data-pickgrp="${gi}" title="Count every item of this system in Where to sell the minerals" aria-label="Count every item of ${esc(nm)}"></td>
        <td><button type="button" class="small" data-grpfold="${gi}" title="What to buy in this system and where to sell the minerals" style="padding:1px 6px">▸</button> 🌐 <b>${esc(nm)}</b>${jumpTxt(g.sy) ? `<span class="dim">${esc(jumpTxt(g.sy))}</span>` : ''}<small style="display:block;color:var(--dim)"><span>${g.items.length} items in this system</span>${nSt > 1 ? ` · <span>${nSt} stations</span>` : ''}</small></td>
        <td class="r num">—</td><td class="r num" title="Paid for every item of the system">${fmt(g.paid)}<small style="display:block;color:var(--dim)">paid</small></td>
        <td class="r num">${fmtM3(g.mvol)} m³<small style="display:block;color:var(--dim)">items ${fmtM3(g.ivol)} m³</small></td>
        ${DIRECT ? bestCell(g) : ''}${DEST.map((d, i) => cell(g, i)).join('')}</tr>`; };
    run.html = found.length ? '<div id="brSum"></div>' + `<div class="brTW"><table class="brT"><thead><tr><th style="width:1px;padding-right:0"><input type="checkbox" data-pickall title="Tick or untick every line" aria-label="Tick or untick every line"></th><th>Item</th><th class="r">Units to buy</th><th class="r">Average price</th><th class="r" title="Items as bought / minerals after reprocessing">Volume</th>${DIRECT ? '<th class="r" title="The NPC station whose buy orders pay the most for these minerals, sold at once (regions read: the area and the 5 hubs)">Best place</th>' : ''}<th class="r" title="Reprocessed where you buy, minerals sold to the buy orders that reach that station">Gain on site</th>${BR_HUBS.map(h => `<th class="r" title="Reprocessed where you buy, minerals hauled to ${esc(h.full)}">→ ${esc(h.name)}</th>`).join('')}</tr></thead><tbody>
      ${GRP.map((g, gi) => g.items.length < 2 ? itemRow(g.items[0], null) : grpRow(g, gi)).join('')}</tbody></table></div>
      <p class="hint">Tick the lines you will buy: the box at the top adds up their minerals and tells where to sell them. Items bought in the same system share one line: ▸ opens a window with what to buy there, station by station, and where to sell the minerals; the minerals of that line are sold together. Computed on the whole lot, from the order books: the units you buy walk up the sell orders of one station (the best of the area) and are reprocessed there. Their minerals are sold ${DIRECT ? '<b>at the best place</b> (the NPC station whose buy orders pay the most, in the regions read), ' : ''}<b>on site</b> (buy orders whose range reaches that station), or hauled to one of the 5 hubs, <b>Jita</b>, <b>Amarr</b>, <b>Dodixie</b>, <b>Rens</b> or <b>Hek</b> (jumps shown under each gain; hauling cost not counted). ${BR.sellTo === 'sell' ? 'Minerals listed at the lowest sell price of the station. ' : ''}Volume: the minerals to haul (and the items as bought, in small). Taken off: ${BR.tax} % sales tax${BR.sellTo === 'sell' ? `, ${BR.broker} % broker fee` : ''} and ${BR.rtax} % reprocessing tax. Yield: ${CH ? esc(CH.name) + "'s skills" : 'your figures in the Reprocess & compress tab of the Appraisal page'}. Try a small lot first.</p>`
      : `<p class="dim">No item of this kind pays ${BR.min} % or more right now in ${esc(hub.short || hub.name)}.</p>`;
    run.locName = locName;
    run.spots = [];   // the "Several good buys in one place" window is no longer shown: a system's line unfolds what to buy there
    $('#brRes').innerHTML = run.html; $('#brSt').textContent = `${cand.length} checked · ${found.length} found`;
    wireSpots(run);
  };
}
// several profitable items in one station (or one system): one trip buys them all
async function spotsOf(found, locName, locSys, jumpTxt){
  const byLoc = new Map(), bySys = new Map();
  for (const f0 of found) for (const a of f0.alts || [f0]){ if (!a.loc) continue;
    const f = { it:f0.it, id:f0.id, units:a.units, gain:a.gain, mvol:a.mvol || 0, ivol:a.ivol || 0, loc:a.loc, best:a.loc === f0.loc };
    (byLoc.get(f.loc) || byLoc.set(f.loc, []).get(f.loc)).push(f);
    const sy = locSys[f.loc]; if (sy){ const l = bySys.get(sy) || bySys.set(sy, new Map()).get(sy), o = l.get(f.id); if (!o || f.gain > o.gain) l.set(f.id, f); } }
  const out = [];
  for (const [l, fs] of byLoc) if (fs.length > 1) out.push({ kind:'station', key:l, name:locName[l] || 'station ' + l, items:fs });
  for (const [sy, m] of bySys){ const fs = [...m.values()], locs = new Set(fs.map(f => f.loc)); if (fs.length > 1 && locs.size > 1){
    let nm = 'system ' + sy; try{ const r = await fetch(`${ESI}/universe/systems/${sy}/`); if (r.ok) nm = (await r.json()).name; }catch(e){}
    out.push({ kind:'system', key:sy, name:nm + (jumpTxt ? jumpTxt(sy) : ''), items:fs, stations:locs.size }); } }
  for (const o of out){ o.gain = o.items.reduce((m, f) => m + f.gain, 0); o.mvol = o.items.reduce((m, f) => m + f.mvol, 0); o.ivol = o.items.reduce((m, f) => m + f.ivol, 0); }
  return out.sort((a, b) => b.gain - a.gain);
}
// any floating window: dragged by its title, place kept (and kept on screen)
function dragBy(win, handle, key){
  const place = () => { const p = store.get(key, null); if (!p) return;
    const W = win.offsetWidth || 300, x = Math.max(0, Math.min(innerWidth - W, p.x)), y = Math.max(sbH(), Math.min(innerHeight - 50, p.y));
    win.style.left = x + 'px'; win.style.top = y + 'px'; win.style.right = 'auto'; win.style.bottom = 'auto'; };
  place();
  let d = null; handle.style.cursor = 'move'; handle.style.touchAction = 'none'; handle.style.userSelect = 'none';
  handle.onpointerdown = e => { if (e.button || e.target.closest('button,input,select')) return; const b = win.getBoundingClientRect(); d = { x:e.clientX - b.left, y:e.clientY - b.top }; handle.setPointerCapture(e.pointerId); };
  handle.onpointermove = e => { if (!d) return; store.set(key, { x:e.clientX - d.x, y:e.clientY - d.y }); place(); };
  handle.onpointerup = () => { d = null; };
  if (!win.dataset.dragResize){ win.dataset.dragResize = 1; addEventListener('resize', place); }
}
// a small button that copies an item name (to paste in the market search of the game)
const cpBtn = name => `<button type="button" class="cpy" data-copy="${esc(name)}" title="Copy the name" aria-label="Copy ${esc(name)}">⧉</button>`;
document.addEventListener('click', async e => { const b = e.target.closest('[data-copy]'); if (!b) return; e.stopPropagation();
  try{ await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '✓'; setTimeout(() => b.textContent = '⧉', 1200); }catch(err){ toast('Copy refused by the browser', true); } }, true);
function showSpots(run){
  const d = $('#spots'); if (!run.spots || !run.spots.length){ d.close(); return; }
  d.innerHTML = `<button type="button" class="small x" aria-label="Close">✕</button><h3 title="Drag to move">Several good buys in one place</h3>
    ${run.spots.map((o, i) => `<div class="spot"><div>${o.kind === 'station' ? '🏢' : '🌐'} <b>${esc(o.name)}</b>${o.kind === 'system' ? ` <span class="dim">· whole system, ${o.stations} stations</span>` : ''}</div>
      <div class="dim" style="font-size:12.5px">${o.items.length} items · gain <span class="g">${fmt(o.gain)} ISK</span></div>
      <div class="dim" style="font-size:12.5px" title="Total volume of the minerals once everything is reprocessed, and of the items as bought">📦 after reprocess <b style="color:var(--text)">${fmtM3(o.mvol)} m³</b> · items as bought ${fmtM3(o.ivol)} m³</div>
      <ul>${o.items.slice(0, 8).map(f => `<li>${esc(f.it.name)}${cpBtn(f.it.name)} × ${fmt(f.units)} <span class="g">+${fmt(f.gain)}</span> <span title="Minerals after reprocess">· ${fmtM3(f.mvol)} m³</span>${f.best ? '' : ' <span title="This item pays more in another station of the list">(better elsewhere)</span>'}${o.kind === 'system' ? ` <span>(${esc((run.locName || {})[f.loc] || '')})</span>` : ''}</li>`).join('')}${o.items.length > 8 ? `<li>and ${o.items.length - 8} more (Show in the list)</li>` : ''}</ul>
      <div class="row">${wpBtns(o.key, o.name)}<button type="button" class="small" data-hi="${i}">Show in the list</button><button type="button" class="small" data-mb="${i}" title="Item names and units, to paste in EVE's multibuy">Copy multibuy</button></div></div>`).join('')}`;
  d.querySelector('.x').onclick = () => { d.close(); document.querySelectorAll('tr.spotHi').forEach(t => t.classList.remove('spotHi')); };
  d.querySelectorAll('[data-hi]').forEach(b => b.onclick = () => { const o = run.spots[b.dataset.hi], at = o.kind === 'station' ? 'loc' : 'sys';
    const ids = new Set(o.items.map(f => String(f.id))), rows = [...document.querySelectorAll('#brRes tr[data-loc]')]; rows.forEach(t => t.classList.toggle('spotHi', ids.has(t.dataset.id)));
    rows.filter(t => t.classList.contains('spotHi') && t.hidden).forEach(t => { const gi = t.dataset.grp, btn = document.querySelector(`#brRes [data-grpfold="${gi}"]`); if (btn && t.hidden) btn.click(); });
    const first = rows.find(t => t.classList.contains('spotHi')); if (first) first.scrollIntoView({ block:'center', behavior:'smooth' }); });
  d.querySelectorAll('[data-mb]').forEach(b => b.onclick = async () => { const o = run.spots[b.dataset.mb];
    try{ await navigator.clipboard.writeText(o.items.map(f => `${f.it.name} ${f.units}`).join('\n')); toast('Copied: paste it in the multibuy window'); }catch(e){ toast('Copy refused by the browser', true); } });
  wireWp(d);
  if (!d.open) d.show();
  dragBy(d, d.querySelector('h3'), 'appr.spotsPos');
}
function wireSpots(run){ const b = document.querySelector('#brRes [data-spots]'); if (b) b.onclick = () => showSpots(run); const res = $('#brRes'); if (res) wireWp(res); wirePick(run); }
// Buy to reprocess: the lines ticked are the ones counted in "Where to sell the minerals"
function wirePick(run){
  const res = $('#brRes'); if (!res || !run.sum) return;
  const boxes = [...res.querySelectorAll('[data-pick]')], all = res.querySelector('[data-pickall]');
  const grps = [...res.querySelectorAll('[data-pickgrp]')];
  const state = (box, list) => { const n = list.filter(b => b.checked).length; box.checked = n === list.length && n > 0; box.indeterminate = n > 0 && n < list.length; };
  const gIds = gi => (run.grp && run.grp[gi] ? run.grp[gi].items : []).map(f => f.id);
  const sync = () => { const ids = [...boxes.map(b => Number(b.dataset.pick)), ...grps.flatMap(g => gIds(g.dataset.pickgrp))];
    if (all){ const n = ids.filter(id => run.sel.has(id)).length; all.checked = n === ids.length && n > 0; all.indeterminate = n > 0 && n < ids.length; }
    grps.forEach(g => { const l = gIds(g.dataset.pickgrp), n = l.filter(id => run.sel.has(id)).length; g.checked = n === l.length && n > 0; g.indeterminate = n > 0 && n < l.length; }); };
  const setBox = (b, on) => { b.checked = on; const id = Number(b.dataset.pick); if (on) run.sel.add(id); else run.sel.delete(id); };
  grps.forEach(g => g.onchange = () => { for (const id of gIds(g.dataset.pickgrp)){ if (g.checked) run.sel.add(id); else run.sel.delete(id); } sync(); run.sum(); });
  res.querySelectorAll('[data-grpfold]').forEach(btn => btn.onclick = () => showSys(run, Number(btn.dataset.grpfold)));
  boxes.forEach(b => { b.checked = run.sel.has(Number(b.dataset.pick)); b.onchange = () => { const id = Number(b.dataset.pick); if (b.checked) run.sel.add(id); else run.sel.delete(id); sync(); run.sum(); }; });
  if (all) all.onchange = () => { boxes.forEach(b => setBox(b, all.checked)); grps.forEach(g => gIds(g.dataset.pickgrp).forEach(id => all.checked ? run.sel.add(id) : run.sel.delete(id))); sync(); run.sum(); };
  sync(); run.sum();
}
// Buy to reprocess: the window of one system (what to buy there, where to sell the minerals)
function showSys(run, gi){
  let d = document.getElementById('brSysW');
  if (!d){ d = document.createElement('dialog'); d.id = 'brSysW'; d.setAttribute('aria-label', 'What to buy in this system'); document.body.appendChild(d); }
  d.innerHTML = `<button type="button" class="small x" aria-label="Close">✕</button>` + run.sysHtml(gi);
  d.querySelector('.x').onclick = () => d.close();
  d.querySelectorAll('[data-mbtxt]').forEach(b => b.onclick = async () => { try{ await navigator.clipboard.writeText(b.dataset.mbtxt); toast('Copied: paste it in the multibuy window'); }catch(e){ toast('Copy refused by the browser', true); } });
  wireWp(d);
  if (!d.open) d.show();
  d.scrollTop = 0;
  dragBy(d, d.querySelector('h3'), 'appr.brSysPos');
}

/* --- Freight --- */
function tabFreight(box){
  const tt = totals(), f = S.freight, offer = offerOf(A);
  const collBase = f.collOn === 'buy' ? tt.buy : tt.sell;
  const cost = Math.max(f.min || 0, tt.vol * (f.rate || 0) + collBase * (f.coll || 0) / 100);
  box.innerHTML = `<div class="panel">
    <div class="formrow">
      <label>Rate (ISK per m³) <input id="fRate" type="number" min="0" step="50" value="${f.rate}"></label>
      <label>Collateral fee (%) <input id="fColl" type="number" min="0" step="0.1" value="${f.coll}"></label>
      <label>Collateral based on <select id="fOn"><option value="sell"${f.collOn !== 'buy' ? ' selected' : ''}>Sell value</option><option value="buy"${f.collOn === 'buy' ? ' selected' : ''}>Buy value</option></select></label>
      <label>Minimum fee (ISK) <input id="fMin" placeholder="e.g. 5m" value="${f.min ? short(f.min).replace(' ', '') : ''}"></label>
      <label>Max volume per contract (m³) <input id="fMax" type="number" min="0" step="1000" value="${f.max || ''}" placeholder="e.g. 340000"></label>
    </div>
    <div class="tiles" style="grid-template-columns:repeat(4,1fr);margin-top:0">
      <div class="tile"><div class="k">Volume</div><div class="v num">${fmtM3(tt.vol)} m³</div></div>
      <div class="tile"><div class="k">Collateral</div><div class="v num">${short(collBase)}</div></div>
      <div class="tile sell"><div class="k">Freight cost</div><div class="v num" title="${fmt(cost)} ISK">${short(cost)}</div></div>
      <div class="tile buy"><div class="k">Offer after freight</div><div class="v num" title="${fmt(offer - cost)} ISK">${short(offer - cost)}</div></div>
    </div>
    <p class="hint">Freight = max(minimum, volume × rate + collateral × fee). Freight is ${tt.sell ? (cost / tt.sell * 100).toFixed(1) : '—'}% of the sell value${f.max ? ` · ${Math.ceil(tt.vol / f.max)} contract${Math.ceil(tt.vol / f.max) > 1 ? 's' : ''} needed at ${fmt(f.max)} m³ each` : ''}. Volumes are packaged volumes.</p>
    <div class="go" style="margin-top:6px"><button class="small" id="cpFreight">Copy freight details</button></div></div>`;
  const upd = () => { f.rate = Number($('#fRate').value) || 0; f.coll = Number($('#fColl').value) || 0; f.collOn = $('#fOn').value; f.min = parseIsk($('#fMin').value) || 0; f.max = Number($('#fMax').value) || 0; saveS(); clearTimeout(upd._t); upd._t = setTimeout(() => { const ae = document.activeElement && document.activeElement.id; tabFreight(box); if (ae && $('#' + ae)){ const el = $('#' + ae); el.focus(); } }, 600); };
  ['#fRate', '#fColl', '#fMin', '#fMax'].forEach(s => $(s).oninput = upd); $('#fOn').onchange = upd;
  $('#cpFreight').onclick = async () => { try{ await navigator.clipboard.writeText(`Volume: ${fmtM3(tt.vol)} m3\nCollateral: ${fmt(collBase)} ISK\nReward: ${fmt(cost)} ISK`); toast('Freight details copied'); }catch(e){ toast('Copy refused by the browser', true); } };
}

function badBox(bad){
  if (!bad || !bad.length) return '';
  return `<details class="warnbox"><summary>${bad.length} line${bad.length > 1 ? 's' : ''} not recognised</summary><ul>${bad.slice(0, 60).map(b => `<li>${esc(b)}</li>`).join('')}${bad.length > 60 ? `<li>… ${bad.length - 60} more</li>` : ''}</ul></details>`;
}
async function openCode(code, fromHist){
  try{
    const o = await unpack(code);
    A = { t:o.t, hub:o.h, depth:!!o.d, rows:o.r.map(([id, q, b, s]) => ({ id, q, buyU:b, sellU:s, buyFill:q, sellFill:q, topBuy:b, topSell:s })).filter(r => T.byId.has(r.id)), bad:[], snap:true };
    if (o.b) S.basis = o.b; if (o.p) S.pct = o.p; syncControls();
    $('#paste').value = A.rows.map(r => `${T.byId.get(r.id).name}\t${r.q}`).join('\n');
    render(A);
    if (fromHist) window.scrollTo({ top:0, behavior:'smooth' });
  }catch(e){ toast('This appraisal link is damaged', true); }
}

/* ---------- Incoming links from the other tools ---------- */
// #t=<text>   : a list or an EFT fit (fitting tool's "Appraise" button)
// #km=id/hash : a killmail (mapper's kill list): dropped loot by default
// #bb=<code>  : a corp buyback program
async function openKillmail(id, hash, all){
  try{
    const r = await fetch(`${ESI}/killmails/${id}/${hash}/?datasource=tranquility`); if (!r.ok) throw 0;
    const km = await r.json(), lines = [];
    const walkItems = (list) => { for (const it of list || []){ const q = (it.quantity_dropped || 0) + (all ? it.quantity_destroyed || 0 : 0); const n = T.byId.get(it.item_type_id); if (q && n) lines.push(`${n.name}\t${q}`); if (it.items) walkItems(it.items); } };
    walkItems(km.victim.items);
    const ship = T.byId.get(km.victim.ship_type_id);
    if (all && ship) lines.unshift(`${ship.name}\t1`);
    $('#paste').value = lines.join('\n');
    await appraise();
    if (A) { A.note = `Killmail <a href="https://zkillboard.com/kill/${id}/" target="_blank" rel="noopener">#${id}</a>${ship ? ` · ${esc(ship.name)}` : ''} · ${all ? 'everything lost (hull, dropped and destroyed)' : 'dropped loot only'} · <button class="small" id="kmToggle">${all ? 'Show dropped loot only' : 'Show the total loss'}</button>`; render(A);
      $('#kmToggle').onclick = () => openKillmail(id, hash, !all); }
  }catch(e){ toast('Could not load this killmail', true); }
}
function bbPack(){ return b64u(new TextEncoder().encode(JSON.stringify({ n:S.bb.name, r:S.bb.rates, b:S.basis, h:S.hub }))); }
function bbOpen(code){
  try{ const o = JSON.parse(new TextDecoder().decode(unb64u(code))); S.bb = { name:o.n || '', rates:o.r || {} }; if (o.b) S.basis = o.b; if (o.h) S.hub = o.h; S.mode = 'bb'; saveS(); syncControls();
    const pb = $('#progBanner'); pb.hidden = false; pb.textContent = `Buyback program loaded: ${S.bb.name || 'unnamed'}. Paste your items and appraise.`; }
  catch(e){ toast('This buyback link is damaged', true); }
}

/* ---------- Controls ---------- */
function renderBB(){
  if (!$('#bbBox')) return;
  $('#bbBox').hidden = S.mode !== 'bb';
  if (S.mode !== 'bb') return;
  $('#bbName').value = S.bb.name || '';
  const rates = S.bb.rates || (S.bb.rates = {});
  if (rates._default == null) rates._default = S.pct;
  const present = A ? [...new Set(A.rows.map(r => catOfId(r.id)))] : [];
  const cats = [...new Set([...Object.keys(rates).filter(k => k !== '_default'), ...present])].sort();
  $('#bbRates').innerHTML = `<tr><td>All other categories</td><td style="text-align:right"><input data-cat="_default" type="number" min="0" max="200" value="${rates._default}"> %</td></tr>`
    + cats.map(c => `<tr><td>${esc(c)}${present.includes(c) ? '' : ' <span class="dim" style="font-size:11px">(not in this list)</span>'}</td><td style="text-align:right"><input data-cat="${esc(c)}" type="number" min="0" max="200" placeholder="${rates._default}" value="${rates[c] ?? ''}"> %</td></tr>`).join('');
  $('#bbRates').querySelectorAll('input').forEach(i => i.oninput = () => { const v = i.value === '' ? null : Number(i.value); if (v == null) delete rates[i.dataset.cat]; else rates[i.dataset.cat] = v; saveS(); if (A && A.rows.length) render(A); });
}
function syncControls(){
  $('#hub').value = S.hub; if ($('#pct')){ $('#pct').value = S.pct; $('#depth').checked = S.depth; $('#merge').checked = S.merge; }
  document.querySelectorAll('[data-basis]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.basis === S.basis)));
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
  { const h = HUBS.find(x => x.k === S.hub), whole = !!(h && h.whole);
    document.querySelectorAll('[data-scope]').forEach(b => { b.setAttribute('aria-pressed', String(whole ? b.dataset.scope === 'region' : b.dataset.scope === (S.scope || 'station'))); b.disabled = whole && b.dataset.scope !== 'region'; b.title = whole ? 'A whole region is chosen as the market: pick a station to use these' : (b.dataset.scope === 'jumps' ? 'Every station within this many stargate jumps, across regions' : ''); });
    const ji = $('#jumpsN'); if (ji) ji.disabled = whole; }
  renderBB();
}
function setup(){
  { const m = /^rg(\d+)$/.exec(S.hub || ''); if (m && S.regName && !HUBS.some(h => h.k === S.hub)) HUBS.unshift(regionHub(Number(m[1]), S.regName)); }
  fillHubs();
  syncControls();
  const on = (sel, ev, fn) => { const e = $(sel); if (e) e[ev] = fn; };
  const redo = () => { if (A && A.rows.length && !A.snap) appraise(); else if (PAGE !== 'appraise' && $('#tabBody')) renderTab(); };
  on('#go', 'onclick', () => appraise());
  on('#stForm', 'onsubmit', e => { e.preventDefault(); pickStation(); });
  { const ji = $('#jumpsN'); ji.value = jumpsN(); ji.onclick = e => e.stopPropagation();
    ji.onchange = () => { S.jumps = ji.value; S.jumps = jumpsN(); ji.value = S.jumps; S.scope = 'jumps'; saveS(); syncControls(); RP.key = ''; redo(); }; }
  document.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { S.scope = b.dataset.scope; saveS(); syncControls(); RP.key = ''; redo(); });
  on('#repOnly', 'onclick', async () => { S.repOnly = !S.repOnly; saveS(); await checkHubsRep(); redo(); });
  on('#clear', 'onclick', () => { $('#paste').value = ''; $('#paste').focus(); });
  if ($('#paste')) $('#paste').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); appraise(); } });
  on('#hub', 'onchange', e => { S.hub = e.target.value; saveS(); syncControls(); redo(); });
  on('#pct', 'oninput', e => { const v = Number(e.target.value); if (v > 0 && v <= 200){ S.pct = v; saveS(); if (A && A.rows.length) render(A); } });
  on('#depth', 'onchange', e => { S.depth = e.target.checked; saveS(); if (A && !A.snap) appraise(); });
  on('#merge', 'onchange', e => { S.merge = e.target.checked; saveS(); if (A && !A.snap) appraise(); });
  on('#ask', 'oninput', () => { if (A && A.rows.length) render(A); });
  document.querySelectorAll('[data-basis]').forEach(b => b.onclick = () => { S.basis = b.dataset.basis; saveS(); syncControls(); if (A && A.rows.length) render(A); });
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { S.mode = b.dataset.mode; saveS(); syncControls(); if (A && A.rows.length) render(A); });
  on('#bbName', 'oninput', e => { S.bb.name = e.target.value; saveS(); if (A && A.rows.length) render(A); });
  on('#bbAdd', 'onclick', () => { const c = prompt('Category name, as shown under the totals (e.g. Asteroid, Ship, Module, Planetary Commodities):'); if (c){ S.bb.rates[c.trim()] = S.bb.rates._default; saveS(); renderBB(); } });
  on('#bbShare', 'onclick', async () => { try{ await navigator.clipboard.writeText(location.origin + location.pathname + '#bb=' + bbPack()); toast('Buyback program link copied: send it to your members'); }catch(e){ toast('Copy refused by the browser', true); } });
}

(async function init(){
  setup(); renderHist();
  try{ await loadTypes(); }catch(e){ $('#sdeVer').textContent = 'item list unavailable'; toast(e.message, true); return; }
  renderBB();
  setupChar(await charCallback());
  checkHubsRep();
  loadRegions();
  routeFor(rtChar());
  if (PAGE !== 'appraise'){   // the market tools need no list: they open straight on their own form
    $('#out').innerHTML = '<div id="tabBody"></div>'; renderTab();
    if (PAGE === 'buyrep' && store.get('appr.autoRun', 0) > Date.now() - 60000){ store.set('appr.autoRun', 0); setTimeout(() => { const g = $('#brGo'); if (g) g.click(); }, 400); }   // an "Analyse market" asked from another page
    return;
  }
  const hs = location.hash;
  let m;
  if ((m = hs.match(/^#a=([\w-]+)/))) openCode(m[1]);
  else if ((m = hs.match(/^#bb=([\w-]+)/))) bbOpen(m[1]);
  else if ((m = hs.match(/^#km=(\d+)\/([0-9a-f]+)/i))) openKillmail(m[1], m[2], false);
  else if ((m = hs.match(/^#t=(.+)$/))){ try{ $('#paste').value = decodeURIComponent(m[1]); history.replaceState(null, '', location.pathname); appraise(); }catch(e){} }
})();
})();
