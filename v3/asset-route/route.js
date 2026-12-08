(() => {
'use strict';
/* Asset route: every NPC station where the character has assets, a shortest tour through them,
   high-sec only by default (paths and stations), each system with its estimated value and a box to leave it out, or with low-sec, or with low-sec and null-sec (CFG.sec), region by region or all at once. */
const ESI = 'https://esi.evetech.net/latest', SSO = 'https://login.eveonline.com/v2/oauth';
const SCOPE_ASSETS = 'esi-assets.read_assets.v1', SCOPE_LOC = 'esi-location.read_location.v1', SCOPE_WP = 'esi-ui.write_waypoint.v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
const fmt = n => Math.round(n).toLocaleString('en-US');
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }
const CFG = Object.assign({ char:'', mode:'region', ret:false, start:'', skip:[], skipSys:[], full:true, sec:'hs' }, store.get('route.cfg', {}));   // skip: the regions the user unticked
const saveCfg = () => store.set('route.cfg', CFG);

/* ---------- Login (same EVE application as the rest of the site; the Appraisal page receives the answer and sends us back) ---------- */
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
function chars(){ const out = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) out.push(t); } } }catch(e){} return out.sort((a, b) => String(a.charName).localeCompare(String(b.charName))); }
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
async function esiAuth(t, path){ const r = await fetch(ESI + path, { headers:{ Authorization:'Bearer ' + t.access_token } }); if (!r.ok) throw new Error('ESI ' + r.status); return r; }

/* ---------- Map data: systems (name, security) and the stargate graph (region, neighbours) ---------- */
let SYS = null, GATES = null;
async function loadMap(){ if (SYS) return; [SYS, GATES] = await Promise.all(['sys', 'gates'].map(async f => (await fetch(`../../appraisal/data/${f}.json`)).json())); }
const secOf = sy => SYS[sy] ? SYS[sy][1] : null, nameOf = sy => SYS[sy] ? SYS[sy][0] : 'system ' + sy;
const isHS = sy => { const v = secOf(sy); return v != null && v >= 0.45; };                 // 0.45 and up shows as 0.5 in game
const secColor = v => v == null ? 'var(--dim)' : v >= 0.45 ? (v >= 0.75 ? '#5fb8f2' : '#5fd68a') : v > 0 ? '#f2a74b' : '#ef5a5a';
const secTxt = v => v == null ? '' : (v > 0 && v < 0.05 ? 0.1 : Math.round(v * 10) / 10).toFixed(1);
// the systems the route may use: high-sec only, + low-sec, or + low-sec and null-sec (never wormhole space)
const allowed = sy => { const v = secOf(sy); if (v == null || sy >= 31000000) return false; return CFG.sec === 'ns' ? true : CFG.sec === 'ls' ? v > 0 : v >= 0.45; };
const SEC_TXT = { hs:'high-sec paths only', ls:'high-sec and low-sec paths', ns:'high-sec, low-sec and null-sec paths' };
const hsNeighbours = sy => ((GATES[sy] || []).slice(1)).filter(allowed);
const regionOf = sy => (GATES[sy] || [])[0];

// breadth-first search over the allowed systems only; cached per source (cleared when the setting changes)
const bfsCache = new Map();
function bfs(src){
  if (bfsCache.has(src)) return bfsCache.get(src);
  const dist = new Map([[src, 0]]), par = new Map(); let ring = [src];
  while (ring.length){ const next = []; for (const s of ring) for (const t of hsNeighbours(s)) if (!dist.has(t)){ dist.set(t, dist.get(s) + 1); par.set(t, s); next.push(t); } ring = next; }
  const o = { dist, par }; bfsCache.set(src, o); return o;
}
const D = (a, b) => { const d = bfs(a).dist.get(b); return d === undefined ? Infinity : d; };
function pathBetween(a, b){ const { par } = bfs(a), out = [b]; let c = b; while (c !== a){ c = par.get(c); if (c === undefined) return [a, b]; out.unshift(c); } return out; }   // systems from a to b, both included

/* ---------- Shortest tour ---------- */
// nodes: systems to visit; start: where we are; ret: come back to the start. Exact up to 14 nodes (dynamic programming), else nearest neighbour + 2-opt.
function tour(nodes, start, ret){
  const n = nodes.length; if (n <= 1) return nodes.slice();
  if (n <= 14){
    const N = 1 << n, dp = new Float64Array(N * n).fill(Infinity), from = new Int8Array(N * n).fill(-1);
    for (let i = 0; i < n; i++) dp[(1 << i) * n + i] = D(start, nodes[i]);
    for (let m = 1; m < N; m++) for (let i = 0; i < n; i++){ const c = dp[m * n + i]; if (c === Infinity || !(m & (1 << i))) continue;
      for (let j = 0; j < n; j++){ if (m & (1 << j)) continue; const m2 = m | (1 << j), v = c + D(nodes[i], nodes[j]); if (v < dp[m2 * n + j]){ dp[m2 * n + j] = v; from[m2 * n + j] = i; } } }
    let best = Infinity, bi = 0; for (let i = 0; i < n; i++){ const v = dp[(N - 1) * n + i] + (ret ? D(nodes[i], start) : 0); if (v < best){ best = v; bi = i; } }
    const order = []; let m = N - 1, i = bi; while (i >= 0){ order.unshift(nodes[i]); const p = from[m * n + i]; m &= ~(1 << i); i = p; }
    return order;
  }
  const left = new Set(nodes), order = []; let cur = start;
  while (left.size){ let b = null, bd = Infinity; for (const x of left){ const d = D(cur, x); if (d < bd){ bd = d; b = x; } } order.push(b); left.delete(b); cur = b; }
  const len = o => { let t = D(start, o[0]); for (let i = 1; i < o.length; i++) t += D(o[i - 1], o[i]); return t + (ret ? D(o[o.length - 1], start) : 0); };
  let improved = true, guard = 0;
  while (improved && guard++ < 50){ improved = false;
    for (let i = 0; i < order.length - 1; i++) for (let j = i + 1; j < order.length; j++){
      const cand = order.slice(0, i).concat(order.slice(i, j + 1).reverse(), order.slice(j + 1));
      if (len(cand) < len(order) - 1e-9){ order.splice(0, order.length, ...cand); improved = true; } } }
  return order;
}

/* ---------- Item volumes and categories (CCP static data shared with the Appraisal: [id, en, fr, de, packaged volume, group, …]) ---------- */
let TYPES = null;   // id -> [volume, isShip]
async function loadTypes(){
  if (TYPES) return TYPES; TYPES = new Map();
  try{ const d = await (await fetch('../../appraisal/data/types.json')).json(), shipCat = Object.keys(d.c).find(k => d.c[k] === 'Ship');
    for (const [id, , , , vol, grp] of d.t){ const g = d.g[grp]; TYPES.set(id, [Number(vol) || 0, !!g && String(g[1]) === String(shipCat)]); } }catch(e){}
  return TYPES;
}
// EVE's estimated value: the average price of each item (ESI /markets/prices, the same as the game's asset window); blueprint copies count 0
let PRICES = null;
async function loadPrices(){
  if (PRICES) return PRICES; PRICES = new Map();
  try{ for (const x of await (await fetch(`${ESI}/markets/prices/`)).json()) PRICES.set(x.type_id, Number(x.average_price || x.adjusted_price) || 0); }catch(e){}
  return PRICES;
}
const isk = v => v >= 1e12 ? (v / 1e12).toFixed(2) + ' T' : v >= 1e9 ? (v / 1e9).toFixed(2) + ' B' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : v >= 1e3 ? (v / 1e3).toFixed(0) + ' k' : fmt(v);
const m3 = v => v >= 100 ? fmt(v) : v.toLocaleString('en-US', { maximumFractionDigits:1 });

/* ---------- Assets -> stations ---------- */
async function loadStations(t, say){
  say('Reading the assets…');
  const first = await esiAuth(t, `/characters/${t.charId}/assets/?page=1`), pages = Number(first.headers.get('x-pages')) || 1, all = await first.json();
  for (let p = 2; p <= pages; p++){ say(`Reading the assets… page ${p} / ${pages}`); all.push(...await (await esiAuth(t, `/characters/${t.charId}/assets/?page=${p}`)).json()); }
  const byId = new Map(all.map(a => [a.item_id, a]));
  const root = a => { let c = a, n = 0; while (c.location_type === 'item' && byId.has(c.location_id) && n++ < 30) c = byId.get(c.location_id); return c; };
  const types = await loadTypes(); say('Item prices…'); const prices = await loadPrices();
  const perStation = new Map(), load = new Map(); let inSpace = 0, structures = 0, safety = 0;   // load: station -> { vol (m³, ships left out), ships, unk (lines of unknown volume) }
  for (const a of all){ const r = root(a);
    if (a.location_flag === 'AssetSafety' || r.location_flag === 'AssetSafety'){ safety++; continue; }          // asset safety wraps are collected elsewhere
    if (r.location_type === 'station'){ perStation.set(r.location_id, (perStation.get(r.location_id) || 0) + 1);
      const L = load.get(r.location_id) || load.set(r.location_id, { vol:0, ships:0, unk:0, isk:0 }).get(r.location_id), ty = types.get(a.type_id);
      if (!a.is_blueprint_copy) L.isk += (prices.get(a.type_id) || 0) * (a.quantity || 1);   // estimated value: everything, ships and fittings included
      if (ty && ty[1]) L.ships += a.quantity || 1;                       // a ship (assembled or packaged): counted, its volume left out; its cargo and drones still count
      else if (a.location_type === 'item' && /Slot/.test(a.location_flag || '')){}   // modules and rigs fitted on a ship travel with it: left out too
      else if (ty) L.vol += ty[0] * (a.quantity || 1); else L.unk++; }
    else if (r.location_type === 'solar_system') inSpace++; else structures++; }
  const ids = [...perStation.keys()], info = new Map(); let done = 0;
  await Promise.all(Array.from({ length:8 }, async () => { while (ids.length){ const id = ids.pop();
    try{ const r = await fetch(`${ESI}/universe/stations/${id}/`); if (r.ok){ const x = await r.json(); info.set(id, { name:x.name, sys:x.system_id }); } }catch(e){}
    say(`Stations: ${++done} / ${perStation.size}`); } }));
  return { total:all.length, perStation, load, info, inSpace, structures, safety };
}

/* ---------- Plan ---------- */
async function regionNames(ids){ const out = {}; await Promise.all([...ids].filter(Boolean).map(async g => { try{ const r = await fetch(`${ESI}/universe/regions/${g}/`); out[g] = r.ok ? (await r.json()).name : 'Region ' + g; }catch(e){ out[g] = 'Region ' + g; } })); return out; }
function plan(data, start, mode, ret, skip, skipSys = new Set()){
  // one stop per system, with its stations
  const stops = new Map(), off = new Map(), ignored = { notHS:0, unknown:0, unreachable:0, notHSStations:[] };   // off: systems the user unticked
  for (const [stId, cnt] of data.perStation){ const i = data.info.get(stId); if (!i){ ignored.unknown++; continue; }
    if (!allowed(i.sys)){ ignored.notHS++; ignored.notHSStations.push(`${i.name} (${secTxt(secOf(i.sys))})`); continue; }
    if (D(start, i.sys) === Infinity){ ignored.unreachable++; continue; }
    if (skip.has(regionOf(i.sys))) continue;                                                  // a region the user left out
    const into = skipSys.has(i.sys) ? off : stops;
    const s = into.get(i.sys) || { sys:i.sys, stations:[] }; const ld = (data.load && data.load.get(stId)) || { vol:0, ships:0, unk:0, isk:0 }; s.stations.push({ id:stId, name:i.name, items:cnt, vol:ld.vol, ships:ld.ships, unk:ld.unk, isk:ld.isk || 0 }); into.set(i.sys, s); }
  const groups = new Map();       // region -> systems
  for (const sy of stops.keys()){ const g = mode === 'region' ? regionOf(sy) : 0; (groups.get(g) || groups.set(g, []).get(g)).push(sy); }
  const legs = []; let cur = start, remaining = new Set(groups.keys());
  while (remaining.size){                              // next region: the one whose nearest station is closest to where we stand
    let bg = null, bd = Infinity; for (const g of remaining){ const d = Math.min(...groups.get(g).map(s => D(cur, s))); if (d < bd){ bd = d; bg = g; } }
    remaining.delete(bg);
    const origin = cur, order = tour(groups.get(bg), cur, false), seq = [];
    for (const sy of order){ const p = pathBetween(cur, sy); seq.push({ stop:stops.get(sy), jumps:p.length - 1, path:p }); cur = sy; }
    legs.push({ region:bg, origin, seq, jumps:seq.reduce((m, x) => m + x.jumps, 0) });
  }
  let back = null; if (ret && cur !== start){ const p = pathBetween(cur, start); back = { jumps:p.length - 1, path:p }; }
  const total = legs.reduce((m, l) => m + l.jumps, 0) + (back ? back.jumps : 0);
  return { legs, back, total, off:[...off.values()], stops:stops.size, stations:[...stops.values()].reduce((m, s) => m + s.stations.length, 0), ignored };
}

/* ---------- Waypoints in the EVE client (esi-ui.write_waypoint.v1) ---------- */
// EVE plans each leg with the player's own autopilot setting, which may cross low-sec: so, by default, every system of our high-sec path is sent as a waypoint
function wpList(seqs, back){
  const L = [];
  for (const x of seqs){
    if (CFG.full) for (const sy of x.path.slice(1, -1)) L.push({ id:sy, label:nameOf(sy) });     // the systems between the previous stop and this one
    for (const st of x.stop.stations) L.push({ id:st.id, label:st.name }); }
  if (back){ if (CFG.full) for (const sy of back.path.slice(1)) L.push({ id:sy, label:nameOf(sy) }); else { const e = back.path[back.path.length - 1]; L.push({ id:e, label:nameOf(e) }); } }
  return L;
}
async function sendWaypoints(list, clearFirst){
  const t = await tokOf(CFG.char); if (!t){ toast('Choose a character logged in on the map', true); return; }
  if (!scopesOf(t).includes(SCOPE_WP)){ toast('Allow "Set destination" first: EVE login', true); login(t); return; }
  if (!list.length) return;
  try{
    for (let i = 0; i < list.length; i++){
      if (list.length > 3) toast(`Sending to EVE… ${i + 1} / ${list.length}`);
      const q = new URLSearchParams({ destination_id:list[i].id, add_to_beginning:'false', clear_other_waypoints:String(clearFirst && i === 0) });
      const r = await fetch(`${ESI}/ui/autopilot/waypoint/?${q}`, { method:'POST', headers:{ Authorization:'Bearer ' + t.access_token } });
      if (!r.ok) throw new Error('EVE refused the waypoint (' + r.status + ')'); }
    toast(list.length > 1 ? `${list.length} waypoints sent to EVE` : `Destination set: ${list[0].label}`); window.atVoice && atVoice('sent', t.charName);
  }catch(e){ toast(e.message, true); window.atVoice && atVoice('fail', t.charName); }
}

/* ---------- Screen ---------- */
function showPlan(P, names, start, data){
  const out = $('#out');
  const loadTxt = x => `${m3(x.vol || 0)} m³${x.unk ? '+' : ''}${x.ships ? ` · ${fmt(x.ships)} ship${x.ships > 1 ? 's' : ''}` : ''}`;
  const sysLoad = st => st.stations.reduce((o, x) => ({ vol:o.vol + (x.vol || 0), ships:o.ships + (x.ships || 0), unk:o.unk + (x.unk || 0), isk:o.isk + (x.isk || 0) }), { vol:0, ships:0, unk:0, isk:0 });
  const valTxt = v => `<b class="sysval" style="color:var(--ok)" title="Estimated value of the assets (EVE average prices, everything included, blueprint copies at 0)">≈ ${isk(v)} ISK</b>`;
  const stationsTxt = s => s.stations.map(x => `${esc(x.name)} <span class="dim">· ${fmt(x.items)} item${x.items > 1 ? 's' : ''} · <span title="Volume of the assets, ships left out (packaged volumes)">${loadTxt(x)}</span> · ≈ ${isk(x.isk || 0)} ISK</span>`).join('<br>');
  const pathTxt = p => p.map(sy => `<span style="color:${secColor(secOf(sy))}" title="${secTxt(secOf(sy))}">${esc(nameOf(sy))}</span>`).join(' → ');
  let n = 0;
  const cards = P.legs.map(l => `<section class="card" style="margin-top:12px">
      <h2>${l.region ? esc(names[l.region] || 'Region ' + l.region) : 'All regions'} <span class="dim" style="text-transform:none;letter-spacing:0">· ${l.seq.length} stop${l.seq.length > 1 ? 's' : ''} · ${fmt(l.jumps)} jump${l.jumps > 1 ? 's' : ''}</span>${P.legs.length > 1 ? ` <button type="button" class="small" data-wpleg="${P.legs.indexOf(l)}" title="Clears your waypoints and sends this region, from ${esc(nameOf(l.origin))}" style="float:right">⤳ Send this region</button>` : ''}</h2>
      <table><thead><tr><th style="width:52px" title="Untick a system to leave it out of the route">#</th><th>System</th><th>Station(s) to visit</th><th class="r">Jumps</th></tr></thead><tbody>
      ${l.seq.map(x => `<tr><td class="num dim"><label style="display:flex;gap:5px;align-items:center;cursor:pointer" title="Untick to leave this system out of the route"><input type="checkbox" checked data-skipsys="${x.stop.sys}" aria-label="Go to ${esc(nameOf(x.stop.sys))}">${++n}</label></td><td><b style="color:${secColor(secOf(x.stop.sys))}">${secTxt(secOf(x.stop.sys))}</b> <b>${esc(nameOf(x.stop.sys))}</b><small class="sysload" style="display:block;color:var(--accent)" title="Volume of the assets in this system, ships left out (packaged volumes), and number of ships">${loadTxt(sysLoad(x.stop))}</small><small style="display:block">${valTxt(sysLoad(x.stop).isk)}</small>${P.legs.length > 0 && !l.region ? `<small class="dim" style="display:block">${esc(names[regionOf(x.stop.sys)] || '')}</small>` : ''}
        <details style="margin-top:3px"><summary class="dim" style="cursor:pointer;font-size:12px">path</summary><div class="dim" style="font-size:12px;line-height:1.5">${pathTxt(x.path)}</div></details></td>
        <td>${stationsTxt(x.stop)}</td><td class="r num">${x.jumps}<div><button type="button" class="small" data-wpstop="${x.stop.stations[0].id}" data-wpl="${esc(x.stop.stations[0].name)}" title="Set only this station as your destination in EVE">⤳ Set dest.</button></div></td></tr>`).join('')}
      </tbody></table></section>`).join('');
  const bad = P.ignored;
  const lowSys = new Set(), nullSys = new Set();
  for (const p of P.legs.flatMap(l => l.seq.map(x => x.path)).concat(P.back ? [P.back.path] : [])) for (const sy of p){ const v = secOf(sy); if (v != null && v < 0.45) (v > 0 ? lowSys : nullSys).add(sy); }
  const allLoad = P.legs.flatMap(l => l.seq.map(x => sysLoad(x.stop))).reduce((o, x) => ({ vol:o.vol + x.vol, ships:o.ships + x.ships, unk:o.unk + x.unk, isk:o.isk + x.isk }), { vol:0, ships:0, unk:0, isk:0 });
  const offLoad = P.off.map(sysLoad).reduce((o, x) => ({ vol:o.vol + x.vol, isk:o.isk + x.isk }), { vol:0, isk:0 });
  const offCard = P.off.length ? `<section class="card" style="margin-top:12px"><h2>Left out by you <span class="dim" style="text-transform:none;letter-spacing:0">· ${P.off.length} system${P.off.length > 1 ? 's' : ''} · ≈ ${isk(offLoad.isk)} ISK · ${m3(offLoad.vol)} m³</span> <button type="button" class="small" id="offAll">Put them all back</button></h2>
      <table><tbody>${P.off.sort((a, b) => sysLoad(b).isk - sysLoad(a).isk).map(st => `<tr><td style="width:52px"><label style="display:flex;gap:5px;align-items:center;cursor:pointer" title="Tick to put this system back in the route"><input type="checkbox" data-skipsys="${st.sys}" aria-label="Go to ${esc(nameOf(st.sys))}"></label></td>
        <td><b style="color:${secColor(secOf(st.sys))}">${secTxt(secOf(st.sys))}</b> <b>${esc(nameOf(st.sys))}</b><small class="dim" style="display:block">${esc(names[regionOf(st.sys)] || '')}</small></td>
        <td>${valTxt(sysLoad(st).isk)}<small class="dim" style="display:block">${loadTxt(sysLoad(st))}</small></td><td>${stationsTxt(st)}</td></tr>`).join('')}</tbody></table></section>` : '';
  const risky = lowSys.size || nullSys.size ? { ls:lowSys.size, ns:nullSys.size } : null;
  out.innerHTML = `<div class="tiles">
      <div class="tile"><div class="k">Total jumps</div><div class="v num">${fmt(P.total)}</div></div>
      <div class="tile"><div class="k">Stops</div><div class="v num">${fmt(P.stops)}</div></div>
      <div class="tile"><div class="k">Stations</div><div class="v num">${fmt(P.stations)}</div></div>
      <div class="tile" title="Volume of the assets on the route, ships and their fitted modules left out (packaged volumes)"><div class="k">Volume, ships left out</div><div class="v num">${loadTxt(allLoad).split(' · ')[0]}</div></div>
      <div class="tile"><div class="k">Ships</div><div class="v num">${fmt(allLoad.ships)}</div></div>
      <div class="tile" title="Estimated value of the assets on the route (EVE average prices)${P.off.length ? `; ${isk(offLoad.isk)} ISK more in the systems you left out` : ''}"><div class="k">Estimated value</div><div class="v num">${isk(allLoad.isk)}</div></div>
      <div class="tile"><div class="k">${CFG.mode === 'region' ? 'Regions' : 'Mode'}</div><div class="v num">${CFG.mode === 'region' ? P.legs.length : 'all'}</div></div>
    </div>
    <div class="meta" style="margin-top:10px"><span>Start: <b>${esc(nameOf(start))}</b> <span style="color:${secColor(secOf(start))}">${secTxt(secOf(start))}</span> · ${data.total.toLocaleString('en-US')} assets read · ${SEC_TXT[CFG.sec] || SEC_TXT.hs}${CFG.ret ? ' · back to the start included' : ''}</span><span class="grow"></span><label class="dim" style="display:inline-flex;gap:5px;align-items:center;font-size:12px;cursor:pointer" title="EVE plans each leg with your own autopilot setting, which can take another way. Sending every system of this path as a waypoint keeps you on it."><input type="checkbox" id="wpFull"${CFG.full ? ' checked' : ''}> every system as a waypoint (stay on this route)</label><button class="small" id="cpRoute">Copy the route</button><button class="small primary" id="wpAll" title="Clears your waypoints in EVE and sends the whole route">⤳ Send the route to EVE</button></div>
    ${risky ? `<div class="warnbox" style="margin-top:12px"><b>⚠ This route leaves high-sec:</b> ${risky.ls ? `${risky.ls} low-sec system${risky.ls > 1 ? 's' : ''}` : ''}${risky.ls && risky.ns ? ' and ' : ''}${risky.ns ? `${risky.ns} null-sec system${risky.ns > 1 ? 's' : ''}` : ''} on the way (shown in orange and red in the paths).</div>` : ''}
    ${cards}
    ${offCard}
    ${P.back ? `<section class="card" style="margin-top:12px"><h2>Back to the start <span class="dim" style="text-transform:none;letter-spacing:0">· ${P.back.jumps} jump${P.back.jumps > 1 ? 's' : ''}</span></h2><div class="dim" style="font-size:12.5px;line-height:1.5">${pathTxt(P.back.path)}</div></section>` : ''}
    ${(bad.notHS || bad.unreachable || bad.unknown || data.structures || data.inSpace || data.safety) ? `<div class="warnbox" style="margin-top:12px"><b>Left out:</b>
      ${bad.notHS ? `<div>${bad.notHS} station${bad.notHS > 1 ? 's' : ''} ${CFG.sec === 'ns' ? 'in wormhole space' : CFG.sec === 'ls' ? 'outside high-sec and low-sec (null-sec, wormhole)' : 'outside high-sec (low-sec, null-sec, wormhole)'}: ${esc(bad.notHSStations.slice(0, 12).join(', '))}${bad.notHSStations.length > 12 ? '…' : ''}</div>` : ''}
      ${bad.unreachable ? `<div>${bad.unreachable} station${bad.unreachable > 1 ? 's' : ''} not reachable from the start without leaving the systems allowed</div>` : ''}
      ${bad.unknown ? `<div>${bad.unknown} station${bad.unknown > 1 ? 's' : ''} whose system could not be read (EVE servers), try again</div>` : ''}
      ${data.structures ? `<div>${data.structures} asset line${data.structures > 1 ? 's' : ''} in player structures (their system is not public)</div>` : ''}
      ${data.inSpace ? `<div>${data.inSpace} asset line${data.inSpace > 1 ? 's' : ''} in space</div>` : ''}
      ${data.safety ? `<div>${data.safety} asset line${data.safety > 1 ? 's' : ''} in asset safety</div>` : ''}</div>` : ''}`;
  $('#wpFull').onchange = e => { CFG.full = e.target.checked; saveCfg(); };
  out.querySelectorAll('[data-skipsys]').forEach(c => c.onchange = () => { const sy = Number(c.dataset.skipsys), set = new Set(CFG.skipSys || []);
    if (c.checked) set.delete(sy); else set.add(sy); CFG.skipSys = [...set]; saveCfg(); replan(); });
  const oa = $('#offAll'); if (oa) oa.onclick = () => { CFG.skipSys = []; saveCfg(); replan(); };
  $('#wpAll').onclick = () => sendWaypoints(wpList(P.legs.flatMap(l => l.seq), P.back), true);
  out.querySelectorAll('[data-wpleg]').forEach(b => b.onclick = () => sendWaypoints(wpList(P.legs[Number(b.dataset.wpleg)].seq, null), true));
  out.querySelectorAll('[data-wpstop]').forEach(b => b.onclick = () => sendWaypoints([{ id:Number(b.dataset.wpstop), label:b.dataset.wpl }], true));
  $('#cpRoute').onclick = async () => { const L = []; let k = 0;
    for (const l of P.legs){ L.push(`== ${l.region ? names[l.region] || l.region : 'All regions'} (${l.jumps} jumps)`); for (const x of l.seq) L.push(`${++k}. ${nameOf(x.stop.sys)} ${secTxt(secOf(x.stop.sys))} (${x.jumps} j): ` + x.stop.stations.map(s => `${s.name} [${s.items} items, ${m3(s.vol || 0)} m³${s.ships ? `, ${s.ships} ship${s.ships > 1 ? 's' : ''}` : ''}, ~${isk(s.isk || 0)} ISK]`).join(' / ')); }
    if (P.back) L.push(`== Back to ${nameOf(start)} (${P.back.jumps} jumps)`); L.push(`Total: ${P.total} jumps`);
    try{ await navigator.clipboard.writeText(L.join('\n')); toast('Route copied'); }catch(e){ toast('Copy refused by the browser', true); } };
}

/* ---------- Regions to visit: the user picks them ---------- */
let STATE = null;   // { data, start, names, regions:[{id, name, stations, items}] }
function regionList(data, start){
  const by = new Map();
  for (const [stId, cnt] of data.perStation){ const i = data.info.get(stId); if (!i || !allowed(i.sys) || D(start, i.sys) === Infinity) continue;
    const g = regionOf(i.sys), r = by.get(g) || by.set(g, { id:g, stations:0, items:0 }).get(g); r.stations++; r.items += cnt; }
  return [...by.values()];
}
function drawRegions(){
  const box = $('#regBox'); if (!STATE){ box.hidden = true; return; }
  const skip = new Set(CFG.skip), rs = STATE.regions.slice().sort((a, b) => (STATE.names[a.id] || '').localeCompare(STATE.names[b.id] || ''));
  box.hidden = false;
  box.innerHTML = `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px"><b style="font-size:12px;color:var(--dim)">REGIONS TO VISIT</b><span class="grow" style="flex:1"></span><button type="button" class="small" id="regAll">All</button><button type="button" class="small" id="regNone">None</button></div>
    ${rs.map(r => `<label class="chk" style="display:flex;gap:6px;align-items:center;padding:2px 0"><input type="checkbox" data-reg="${r.id}"${skip.has(r.id) ? '' : ' checked'}><span style="flex:1">${esc(STATE.names[r.id] || 'Region ' + r.id)}</span><span class="dim num" style="font-size:12px">${r.stations} station${r.stations > 1 ? 's' : ''} · ${fmt(r.items)} items</span></label>`).join('')}`;
  const set = fn => { CFG.skip = fn(); saveCfg(); drawRegions(); replan(); };
  box.querySelectorAll('[data-reg]').forEach(c => c.onchange = () => set(() => [...box.querySelectorAll('[data-reg]')].filter(x => !x.checked).map(x => Number(x.dataset.reg))));
  $('#regAll').onclick = () => set(() => []);
  $('#regNone').onclick = () => set(() => STATE.regions.map(r => r.id));
}
// the assets are read once; changing the regions, the mode or the return only recomputes
function replan(){
  if (!STATE) return;
  CFG.mode = document.querySelector('[data-mode][aria-pressed=true]').dataset.mode; CFG.ret = $('#ret').checked; saveCfg();
  const { data, start, names } = STATE, P = plan(data, start, CFG.mode, CFG.ret, new Set(CFG.skip), new Set(CFG.skipSys || []));
  for (const st of P.off){ const g = regionOf(st.sys); if (!(g in names)) names[g] = 'Region ' + g; }
  if (!P.legs.length && P.off.length){ P.legs = []; showPlan(P, names, start, data); return; }
  if (!P.legs.length){ $('#out').innerHTML = '<div class="empty"><h3>No region selected</h3><p>Tick at least one region on the left.</p></div>'; return; }
  for (const l of P.legs) for (const x of l.seq){ const g = regionOf(x.stop.sys); if (!(g in names)) names[g] = 'Region ' + g; }
  showPlan(P, names, start, data);
}

/* ---------- Controls ---------- */
const say = m => { $('#st').textContent = m; };
function fillChars(){
  const cs = chars(), sel = $('#char');
  sel.innerHTML = cs.map(t => `<option value="${t.charId}">${esc(t.charName)}</option>`).join('');
  if (cs.length){ if (!cs.some(t => String(t.charId) === String(CFG.char))) CFG.char = String(cs[0].charId); sel.value = CFG.char; }
  scopeSt();
}
// the login button is always there: it asks EVE for the assets (and location) access, for the character chosen above or for any character
function scopeSt(){
  const t = store.get('whmap.tok.' + CFG.char, null), ok = t && scopesOf(t).includes(SCOPE_ASSETS), box = $('#charSt'), b = $('#allow');
  box.innerHTML = !chars().length ? 'No character logged in on this browser yet.' : ok ? '<span style="color:var(--ok)">✓ Assets access granted</span>' : '<span class="bad">Assets access not granted yet.</span>';
  b.textContent = ok ? 'Log in again with EVE' : 'Allow the assets access (EVE login)';
  b.classList.toggle('primary', !ok); b.onclick = () => login(t);
}
async function startOf(t){
  const typed = $('#startIn').value.trim();
  if (typed){ await loadMap(); const k = Object.keys(SYS).find(id => SYS[id][0].toLowerCase() === typed.toLowerCase()); if (!k) throw new Error(`System "${typed}" not found`); return Number(k); }
  if (!scopesOf(t).includes(SCOPE_LOC)) throw new Error('Type your starting system (this login has no location access)');
  const r = await esiAuth(t, `/characters/${t.charId}/location/`); return (await r.json()).solar_system_id;
}
async function run(){
  const t = await tokOf(CFG.char); if (!t){ toast('Choose a character logged in on the map', true); return; }
  if (!scopesOf(t).includes(SCOPE_ASSETS)){ toast('Allow the access to the assets first', true); return; }
  CFG.start = $('#startIn').value.trim(); CFG.mode = document.querySelector('[data-mode][aria-pressed=true]').dataset.mode; CFG.ret = $('#ret').checked; saveCfg(); bfsCache.clear();
  $('#go').disabled = true;
  try{
    await loadMap(); say('Where are you…');
    const start = await startOf(t);
    if (!allowed(start)) throw new Error(CFG.sec === 'hs' ? `The start (${nameOf(start)}, ${secTxt(secOf(start))}) is not in high-sec: type a high-sec starting system, or allow low-sec / null-sec` : `The start (${nameOf(start)}, ${secTxt(secOf(start))}) is not in the systems allowed: allow null-sec, or type another starting system`);
    const data = await loadStations(t, say);
    say('Computing the route…'); await new Promise(r => setTimeout(r, 30));
    const regions = regionList(data, start), names = await regionNames(regions.map(r => r.id));
    CFG.skip = CFG.skip.filter(g => regions.some(r => r.id === g)); saveCfg();   // regions that no longer hold assets are forgotten
    STATE = { data, start, names, regions }; drawRegions(); replan(); say('');
  }catch(e){ say(''); toast(e.message || 'Something went wrong', true); }
  $('#go').disabled = false;
}
function fillSysList(){ if (SYS) $('#sysList').innerHTML = Object.keys(SYS).filter(id => allowed(Number(id))).map(id => `<option value="${esc(SYS[id][0])}">`).join(''); }
// changing the systems allowed: the assets already read are kept, the regions and the route are recomputed
async function setSec(v){
  CFG.sec = v; saveCfg(); bfsCache.clear(); fillSysList();
  if (!STATE) return;
  const { data, start } = STATE;
  if (!allowed(start)){ STATE = null; drawRegions(); $('#out').innerHTML = `<div class="empty"><h3>Start outside the systems allowed</h3><p>${esc(nameOf(start))} (${secTxt(secOf(start))}) is not allowed with this setting: type another starting system, or allow more.</p></div>`; return; }
  const regions = regionList(data, start), miss = regions.map(r => r.id).filter(g => !(g in STATE.names));
  if (miss.length) Object.assign(STATE.names, await regionNames(miss));
  STATE.regions = regions; drawRegions(); replan();
}
function setup(){
  fillChars();
  $('#char').onchange = e => { CFG.char = e.target.value; saveCfg(); scopeSt(); };
  $('#startIn').value = CFG.start || '';
  document.querySelectorAll('[data-mode]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.mode === CFG.mode));
    b.onclick = () => document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('#ret').checked = !!CFG.ret;
  $('#go').onclick = run;
  document.querySelectorAll('[data-mode]').forEach(b => { const f = b.onclick; b.onclick = () => { f(); replan(); }; });
  // niveaux cumulés : + Null comprend le low-sec et le high-sec, donc tous les niveaux inclus sont allumés
  { const LV = ['hs', 'ls', 'ns'], bs = [...document.querySelectorAll('[data-sec]')];
    const show = v => bs.forEach(b => b.setAttribute('aria-pressed', String(LV.indexOf(b.dataset.sec) <= LV.indexOf(v))));
    show(CFG.sec || 'hs'); bs.forEach(b => b.onclick = () => { show(b.dataset.sec); setSec(b.dataset.sec); }); }
  $('#ret').onchange = replan;
  loadMap().then(fillSysList);
}
setup();
})();
