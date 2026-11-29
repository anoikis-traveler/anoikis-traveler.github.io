(() => {
'use strict';
/* Public item-exchange contracts of a region, opened one by one (ESI), valued with Fuzzwork prices of a hub station. */
const ESI = 'https://esi.evetech.net/latest';
const HUBS = [
  { name:'Jita IV - Moon 4', short:'Jita', region:10000002, station:60003760 },
  { name:'Amarr VIII (Oris)', short:'Amarr', region:10000043, station:60008494 },
  { name:'Dodixie IX - Moon 20', short:'Dodixie', region:10000032, station:60011866 },
  { name:'Rens VI - Moon 8', short:'Rens', region:10000030, station:60004588 },
  { name:'Hek VIII - Moon 12', short:'Hek', region:10000042, station:60005686 },
];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
const isk = n => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e9 ? (a / 1e9).toFixed(2) + ' B' : a >= 1e6 ? (a / 1e6).toFixed(2) + ' M' : a >= 1e3 ? (a / 1e3).toFixed(1) + ' k' : a.toFixed(0)); };
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }
const S = Object.assign({ reg:0, order:'new', sec:'all', struct:false, where:'all', mkt:60003760, pMin:1, pMax:2000, maxN:1500, tax:3.6, minG:10, minI:5 }, store.get('contracts.s2', {}));
let REGS = [];   // every region that has contracts: k-space and Pochven
let NAMES = new Map();   // type id -> name
const itemsCache = new Map();   // contract id -> items (they never change)

/* The result is kept in the browser (IndexedDB): leaving the page, or reloading it, loses nothing. The items of a contract never change, so they are kept too. */
const idb = { db:null,
  open(){ return this.db || (this.db = new Promise((ok, no) => { const q = indexedDB.open('trade-contracts', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); })); },
  async get(k){ try{ const d = await this.open(); return await new Promise(ok => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); }); }catch(e){ return undefined; } },
  async set(k, v){ try{ const d = await this.open(); await new Promise(ok => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = ok; }); }catch(e){} } };
const jr = async (r, d) => { try{ const t = await r.text(); return t ? JSON.parse(t) : d; }catch(e){ return d; } };   // an empty or cut answer is not an error: nothing there
async function esiGet(url){
  let r = null;
  for (let a = 0; a < 3; a++){ try{ r = await fetch(url); }catch(e){ r = null; } if (r && (r.ok || r.status === 404 || r.status === 403)) break; await new Promise(z => setTimeout(z, 700 * (a + 1))); }
  return r;
}
async function loadRegions(){
  if (REGS.length) return;
  try{ const r = await fetch(ESI + '/universe/regions/'); const ids = (await jr(r, [])).filter(i => i < 11000000); if (!ids.length) throw new Error('no regions');
    const n = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(ids) });
    const nm = new Map((n.ok ? await jr(n, []) : []).map(x => [x.id, x.name])); REGS = ids.map(id => ({ id, name:nm.get(id) || 'Region ' + id })).sort((a, b) => a.name.localeCompare(b.name));
  }catch(e){ REGS = HUBS.map(h => ({ id:h.region, name:h.short + ' region' })); }
}
async function allContracts(region, say){
  const out = []; let page = 1, pages = 1;
  do{ const r = await esiGet(`${ESI}/contracts/public/${region}/?page=${page}`); if (!r || !r.ok) { if (page === 1) throw new Error('ESI did not give the contracts (' + (r ? r.status : 'network') + ')'); break; }
    pages = Number(r.headers.get('x-pages')) || 1; out.push(...await jr(r, [])); say(`Reading the contract list… page ${page} / ${pages}`); } while (++page <= pages);
  return out;
}
async function contractItems(id){
  if (itemsCache.has(id)) return itemsCache.get(id);
  const r = await esiGet(`${ESI}/contracts/public/items/${id}/`); if (!r || !r.ok) return null;
  let items = await jr(r, []); const pages = Number(r.headers.get('x-pages')) || 1;
  for (let p = 2; p <= pages; p++){ const q = await esiGet(`${ESI}/contracts/public/items/${id}/?page=${p}`); if (q && q.ok) items = items.concat(await jr(q, [])); }
  itemsCache.set(id, items); return items;
}
async function prices(station, ids, say){
  const out = {}, list = [...ids]; let done = 0;
  for (let i = 0; i < list.length; i += 200){
    const r = await esiFuzz(station, list.slice(i, i + 200)); Object.assign(out, r); say(`Prices… ${Math.min(list.length, i + 200)} / ${list.length}`); }
  return out;
}
async function esiFuzz(station, ids){
  let r = null; for (let a = 0; a < 3; a++){ try{ r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?station=${station}&types=${ids.join(',')}`); }catch(e){ r = null; } if (r && r.ok) break; await new Promise(z => setTimeout(z, 700 * (a + 1))); }
  if (!r || !r.ok) throw new Error('Fuzzwork did not answer');
  const j = await jr(r, {}), o = {};
  for (const k in j){ const x = j[k], bo = Number(x.buy.orderCount) || 0, so = Number(x.sell.orderCount) || 0;
    o[k] = { buy: bo ? (Number(x.buy.percentile) || Number(x.buy.max) || 0) : 0, sell: so ? (Number(x.sell.percentile) || Number(x.sell.min) || 0) : 0 }; }
  return o;
}
async function names(ids){
  const need = [...new Set(ids)].filter(i => !NAMES.has(i)); for (let i = 0; i < need.length; i += 900){
    try{ const r = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(need.slice(i, i + 900)) }); if (r.ok) for (const x of await jr(r, [])) NAMES.set(x.id, x.name); }catch(e){} }
}
const nm = id => NAMES.get(id) || ('#' + id);
const shortSt = n => String(n || '').replace(/ - .*$/, '');

const STN = new Map();   // station id -> system id
let SECS = null;         // system id -> [name, security]
async function ensureSecs(){ if (!SECS){ try{ SECS = await (await fetch('../../appraisal/data/sys.json')).json(); }catch(e){ SECS = {}; } } }
const ST_SCOPE = 'esi-universe.read_structures.v1', SCACHE = store.get('whmap.structs', {}), SNAME = store.get('cts.sname', {});
async function structTokens(){ const out = []; for (const t of mapChars()){ const f = await freshTok(t); if (!f) continue; const sc = jwt(f.access_token).scp || []; if ((Array.isArray(sc) ? sc : [sc]).includes(ST_SCOPE)) out.push(f); } return out; }
async function resolveStructs(ids){   // player structures: ESI only tells the name and system to a pilot allowed to dock there
  const need = [...new Set(ids)].filter(i => i >= 1e9 && !STN.has(i)), ask = [];
  for (const i of need){ if (SCACHE[i] > 0 && SNAME[i]){ STN.set(i, SCACHE[i]); NAMES.set(i, SNAME[i]); } else ask.push(i); }
  if (!ask.length) return; const toks = await structTokens(); let n = 0;
  const w = async () => { while (n < ask.length){ const id = ask[n++]; let ok = false;
    for (const t of toks){ try{ const r = await fetch(`${ESI}/universe/structures/${id}/`, { headers:{ Authorization:'Bearer ' + t.access_token } }); if (r.ok){ const j = await jr(r, {}); if (j.solar_system_id){ STN.set(id, j.solar_system_id); NAMES.set(id, j.name || ('Structure ' + id)); SCACHE[id] = j.solar_system_id; SNAME[id] = j.name; ok = true; break; } } }catch(e){} }
    if (!ok) STN.set(id, 0); } };
  await Promise.all(Array.from({ length:6 }, w)); store.set('whmap.structs', SCACHE); store.set('cts.sname', SNAME);
}
async function stationSystems(ids, say){
  const need = [...new Set(ids)].filter(i => i < 1e9 && !STN.has(i)); let n = 0, d = 0;
  const w = async () => { while (n < need.length){ const id = need[n++]; try{ const r = await fetch(`${ESI}/universe/stations/${id}/`); STN.set(id, r.ok ? ((await jr(r, {})).system_id || 0) : 0); }catch(e){ STN.set(id, 0); } if (say && ++d % 20 === 0) say(`Where are the stations… ${d} / ${need.length}`); } };
  await Promise.all(Array.from({ length:10 }, w)); await resolveStructs(ids); idb.set('stn', [...STN.entries()].filter(([k, v]) => v || k < 1e9));
}
async function locate(ids){
  const need = [...new Set(ids)].filter(i => i < 1e9 && !STN.has(i)); let n = 0;
  const w = async () => { while (n < need.length){ const id = need[n++]; try{ const r = await fetch(`${ESI}/universe/stations/${id}/`); STN.set(id, r.ok ? ((await jr(r, {})).system_id || 0) : 0); }catch(e){ STN.set(id, 0); } } };
  await Promise.all(Array.from({ length:6 }, w)); await resolveStructs(ids);
  await names([...STN.values()].filter(Boolean));
  await ensureSecs();
}
const sysOf = c => STN.get(c.start_location_id) || 0;
const secTxt = sy => { const x = SECS && SECS[sy]; return x ? ` <span style="color:${x[1] >= 0.45 ? '#5fd68a' : x[1] > 0 ? '#f2c94b' : '#ef5a5a'}">${x[1].toFixed(1)}</span>` : ''; };
function exWhy(){ const e = META.ex; if (!e) return '';
  const p = []; if (e.other) p.push(`${fmt(e.other)} are not item exchanges (auctions, couriers)`); if (e.price) p.push(`${fmt(e.price)} are outside the price range`); if (e.where) p.push(`${fmt(e.where)} are not in the hub station`); if (e.sec) p.push(`${fmt(e.sec)} are not in a high-sec station`); if (e.struct) p.push(`${fmt(e.struct)} are in player structures (tick the box to include them)`);
  const cut = e.pool - META.candidates;
  return `<p class="dim" style="font-size:12.5px;margin:0 0 10px">Of the ${fmt(e.total)} contracts read: ${p.join(', ')}. ${fmt(e.pool)} match${cut > 0 ? `, and ${fmt(cut)} were not opened because of the limit “Contracts to open” (raise it, or change the order)` : ': all of them were opened'}.</p>`; }
/* ---- my position and the jumps to each contract (gates; high-sec only when there is such a path, else all gates with a star) */
const SSO = 'https://login.eveonline.com/v2/oauth', SCOPE_LOC = 'esi-location.read_location.v1';
let GATES = null, POS = 0, DH = null, DA = null;
const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
function mapChars(){ const out = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) out.push(t); } } }catch(e){} return out.sort((a, b) => String(a.charName).localeCompare(String(b.charName))); }
async function freshTok(t){
  if (Date.now() < t.exp - 60000) return t;
  let cid = ''; try{ const r = await fetch('../../site.json', { cache:'no-store' }); if (r.ok) cid = (await jr(r, {})).clientId || ''; }catch(e){}
  if (!cid) cid = (store.get('whmap.cfg', {}) || {}).clientId; if (!cid || !t.refresh_token) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:cid }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token); const n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 }; store.set('whmap.tok.' + t.charId, n); return n; }catch(e){ return null; }
}
async function myPosition(charId){
  const t0 = store.get('whmap.tok.' + charId, null); if (!t0) throw new Error('Choose a character logged in on the map');
  const t = await freshTok(t0); if (!t) throw new Error('This login has expired: log in again on the map');
  const sc = jwt(t.access_token).scp || []; if (!(Array.isArray(sc) ? sc : [sc]).includes(SCOPE_LOC)) throw new Error('This login has no location access: allow it on the Asset route page, or type your system');
  const r = await fetch(`${ESI}/characters/${t.charId}/location/`, { headers:{ Authorization:'Bearer ' + t.access_token } }); if (!r.ok) throw new Error('ESI ' + r.status);
  return (await jr(r, {})).solar_system_id;
}
async function ensureGraph(){ if (!GATES){ try{ GATES = await (await fetch('../../appraisal/data/gates.json')).json(); }catch(e){ GATES = {}; } } await ensureSecs(); }
function bfs(from, hsOnly){ const d = new Map([[from, 0]]); let ring = [from];
  for (let i = 0; ring.length && i < 120; i++){ const nx = []; for (const sy of ring) for (const t of (GATES[sy] || []).slice(1)) if (!d.has(t) && (!hsOnly || (SECS[t] && SECS[t][1] >= 0.45))){ d.set(t, i + 1); nx.push(t); } ring = nx; } return d; }
async function setPos(sy){ POS = Number(sy) || 0; S.pos = POS; store.set('contracts.s2', S); DH = DA = null; if (POS){ await ensureGraph(); DH = bfs(POS, true); DA = bfs(POS, false); }
  $('#posSt').textContent = POS && SECS && SECS[POS] ? `Jumps counted from ${SECS[POS][0]}` : ''; if (RES.length) render(); }
function jumpsCell(c){ const sy = sysOf(c); if (!POS) return '<span class="dim" title="Set your position on the left">?</span>'; if (!sy) return '<span class="dim">—</span>';
  const h = DH && DH.get(sy), a = DA && DA.get(sy); if (h != null) return `<b>${h}</b>`; if (a != null) return `<span title="No high-sec-only path: ${a} jumps through low or null-sec">${a}*</span>`; return '<span class="dim" title="No gate route">—</span>'; }
let RES = [], PICK = -1, SHOW = 20, META = {}, saved = null;
async function go(){
  await loadRegions();
  for (const k of ['reg', 'mkt']) S[k] = Number($('#' + k).value); S.where = $('#where').value; S.struct = $('#struct').checked; S.order = $('#order').value; S.sec = $('#sec').value;
  for (const k of ['pMin', 'pMax', 'maxN', 'tax', 'minG', 'minI']) S[k] = Number($('#' + k).value) || 0; store.set('contracts.s2', S);
  const st = $('#st'), pb = $('#pb'), bar = pb.firstElementChild, say = m => st.textContent = m; $('#go').disabled = true; pb.hidden = false; bar.style.width = '0';
  try{
    const hubReg = HUBS.find(h => h.region === S.reg), hubSt = hubReg ? hubReg.station : 0;
    say('Reading the contract list…');
    let all = [];
    if (S.reg){ all = (await allContracts(S.reg, say)).map(c => ({ ...c, region:S.reg })); }
    else { const rs = REGS.slice(); let k = 0, nxt = 0, fail = 0;   // everywhere: every region, four at a time
      const w = async () => { while (nxt < rs.length){ const g = rs[nxt++]; try{ const l = await allContracts(g.id, () => {}); for (const c of l) c.region = g.id; all.push(...l); }catch(e){ fail++; } bar.style.width = Math.round(++k / rs.length * 30) + '%'; say(`Reading the contract lists… region ${k} / ${rs.length}`); } };
      await Promise.all(Array.from({ length:4 }, w)); if (!all.length) throw new Error('ESI did not give any contract list'); }
    const ex = { total:all.length, other:0, price:0, where:0, struct:0, sec:0 };
    const pool = all.filter(c => {
      if (c.type !== 'item_exchange'){ ex.other++; return false; }
      if (c.price < S.pMin * 1e6 || (S.pMax && c.price > S.pMax * 1e6)){ ex.price++; return false; }
      if (S.where !== 'all' && c.start_location_id !== hubSt){ ex.where++; return false; }
      if (!S.struct && c.start_location_id >= 1e9){ ex.struct++; return false; }
      return true; });
    if (S.sec === 'hs'){ await ensureSecs(); say('Keeping the high-sec stations…'); await stationSystems(pool.map(c => c.start_location_id), say);
      for (let i = pool.length - 1; i >= 0; i--){ const sy = STN.get(pool[i].start_location_id), x = sy && SECS[sy]; if (!(x && x[1] >= 0.45)){ pool.splice(i, 1); ex.sec++; } } }
    const order = { new:(a, b) => new Date(b.date_issued) - new Date(a.date_issued), high:(a, b) => b.price - a.price, low:(a, b) => a.price - b.price }[S.order] || (() => 0);
    const cand = pool.sort(order).slice(0, S.maxN); ex.pool = pool.length;
    META = { total:all.length, candidates:cand.length, ex };
    if (!cand.length){ RES = []; render(); st.textContent = ''; return; }
    let done = 0; const opened = []; let next = 0;
    const worker = async () => { while (next < cand.length){ const c = cand[next++]; let it = null; try{ it = await contractItems(c.contract_id); }catch(e){} if (it && it.length) opened.push({ c, it }); bar.style.width = Math.round((S.reg ? 0 : 30) + ++done / cand.length * (S.reg ? 100 : 70)) + '%'; say(`Opening the contracts… ${done} / ${cand.length}`); if (done % 200 === 0) idb.set('items', [...itemsCache.entries()]); } };
    await Promise.all(Array.from({ length:10 }, worker));
    idb.set('items', [...itemsCache.entries()].filter(([k]) => cand.some(c => c.contract_id === k)));
    const ids = new Set(); for (const o of opened) for (const x of o.it) if (x.is_included !== false) ids.add(x.type_id);
    await names([...ids]);
    for (const o of opened) for (const x of o.it) if (x.is_blueprint_copy) ids.delete(x.type_id);
    for (const id of [...ids]) if (/\bBlueprint$/i.test(NAMES.get(id) || '')) ids.delete(id);
    const px = await prices(S.mkt, ids, say);
    const tax = S.tax / 100; RES = [];
    for (const { c, it } of opened){
      let sellNow = 0, listed = 0, unpriced = 0, bp = 0, lines = [], n = 0;
      for (const x of it){ if (x.is_included === false) continue; n += x.quantity;
        const isBp = x.is_blueprint_copy || /\bBlueprint$/i.test(NAMES.get(x.type_id) || '');   // blueprints are left out of the value (a copy is not worth the market price of the original)
        if (isBp){ bp += x.quantity; lines.push({ id:x.type_id, q:x.quantity, buy:0, sell:0, bpc:!!x.is_blueprint_copy, bp:true }); continue; }
        const p = px[x.type_id], b = p ? p.buy : 0, s = p ? p.sell : 0;
        if (!b && !s){ unpriced += x.quantity; lines.push({ id:x.type_id, q:x.quantity, buy:0, sell:0 }); continue; }
        sellNow += x.quantity * b * (1 - tax); listed += x.quantity * (s || b) * (1 - tax); lines.push({ id:x.type_id, q:x.quantity, buy:b, sell:s }); }
      const gain = sellNow - c.price, gainL = listed - c.price;
      RES.push({ c, lines, sellNow, listed, gain, gainL, pct:c.price ? gain / c.price * 100 : 0, unpriced, bp, n });
    }
    await names(RES.filter(r => r.c.start_location_id < 1e9).map(r => r.c.start_location_id)); await names(RES.map(r => r.c.region));
    RES = RES.filter(r => r.gain >= S.minI * 1e6 && r.pct >= S.minG).sort((a, b) => b.gain - a.gain);
    await names(RES.flatMap(r => [r.c.issuer_id, r.c.issuer_corporation_id]).filter(Boolean));
    say('Locating the stations…'); await locate(RES.map(r => r.c.start_location_id));
    PICK = RES.length ? 0 : -1; SHOW = 20; saved = null; render(); st.textContent = RES.length + ' contract' + (RES.length === 1 ? '' : 's');
    idb.set('result', { t:Date.now(), S:{ ...S }, RES, META, names:[...NAMES.entries()], stn:[...STN.entries()] });
  }catch(e){ st.textContent = ''; toast(e.message, true); }
  $('#go').disabled = false; pb.hidden = true;
}

const vol = v => v == null ? '—' : v >= 1e6 ? (v / 1e6).toFixed(2) + ' M' : v >= 1e4 ? fmt(v) : v.toLocaleString('en-US', { maximumFractionDigits:1 });
const arr = k => SORT.k === k ? (SORT.d < 0 ? ' ▼' : ' ▲') : '';
let SORT = { k:'gain', d:-1 };
const jv = c => { const sy = sysOf(c); if (!POS || !sy) return 1e9; const h = DH && DH.get(sy), a = DA && DA.get(sy); return h != null ? h : a != null ? a + 0.5 : 1e9; };
const SK = { title:r => (r.c.title || '').toLowerCase(), issuer:r => nm(r.c.issuer_id).toLowerCase(), system:r => nm(sysOf(r.c)).toLowerCase(), station:r => nm(r.c.start_location_id).toLowerCase(), region:r => nm(r.c.region).toLowerCase(),
  jumps:r => jv(r.c), price:r => r.c.price, volume:r => r.c.volume || 0, worth:r => r.sellNow, gain:r => r.gain, pct:r => r.pct, unpriced:r => r.unpriced, bp:r => r.bp };
function sortRes(){ const keep = PICK >= 0 && RES[PICK] ? RES[PICK].c.contract_id : null, f = SK[SORT.k] || SK.gain;
  RES.sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * SORT.d || b.gain - a.gain; });
  if (keep != null) PICK = RES.findIndex(r => r.c.contract_id === keep); }
function structNote(){ const u = RES.filter(r => r.c.start_location_id >= 1e9 && !sysOf(r.c)).length; if (!u) return '';
  return `<div class="how" style="border-left-color:var(--warn,#f2a93b)"><b>${u} contract${u > 1 ? 's' : ''} in player structures with an unknown place.</b> ESI only gives the name and system of a structure to a pilot who can dock there, and it needs the permission <i>read structures</i>. Log in a pilot with it on the <a href="../asset-route/">Asset route</a> page (the permission is asked there); the structures this pilot can use will then be named and counted in the jumps.</div>`; }
function render(){
  const out = $('#out');
  if (!RES.length){ out.innerHTML = `<div class="empty"><h3>No contract cheaper than its content</h3><p>${META.candidates ? `${META.candidates} contract${META.candidates > 1 ? 's' : ''} opened (among ${fmt(META.total || 0)} in the region): none gains the minimum you set. Lower the minimum gain, or widen the price range and the number of contracts to open.` : `Nothing in the region matches this price range${S.where === 'hub' ? ' in the hub station' : ''}. Widen the range, or choose “Anywhere in the region”.`}</p></div>`; return; }
  sortRes(); const best = RES.reduce((m, r) => r.gain > m.gain ? r : m, RES[0]);
  out.innerHTML = '<div id="zone">' + (saved ? `<div class="how" style="border-left-color:var(--ok)">Results kept from <b>${new Date(saved).toLocaleString()}</b>: they stay here when you change page. Prices and contracts move, so press <b>Read the contracts</b> again to refresh.</div>` : '') + `<div class="how"><b>How to read it.</b> <b>Price</b> is what the contract asks. <b>Worth</b> is what its items would bring <u>if you sell them at once</u> to the buy orders of ${esc((HUBS.find(h => h.station === S.mkt) || {}).short || 'the hub')}, after the tax. <b>Gain</b> = worth − price. Click a contract to see its items. Blueprints are left out of the value; check the items in game.</div>
    <div class="kpis"><div><small>Best gain</small><b class="good">${isk(best.gain)} ISK</b></div><div><small>Contracts found</small><b>${RES.length}</b></div><div><small>Opened</small><b>${fmt(META.candidates)} / ${fmt(META.total || 0)}</b></div></div>
    ${exWhy()}${structNote()}</div>
    <div class="tw"><table class="compact"><thead><tr><th class="srt" data-k="title" title="Click to sort">Contract${arr('title')}</th><th class="srt" data-k="issuer" title="The character who made the contract · Click to sort">Issuer${arr('issuer')}</th><th class="srt" data-k="system" title="Click to sort">System${arr('system')}</th><th class="srt" data-k="station" title="Click to sort">Station${arr('station')}</th><th class="srt" data-k="region" title="Click to sort">Region${arr('region')}</th><th class="srt r" data-k="jumps" title="Gate jumps from your position (high-sec only when possible; * = goes through low or null-sec) · Click to sort">Jumps${arr('jumps')}</th><th class="srt r" data-k="price" title="What the contract asks · Click to sort">Price (ISK)${arr('price')}</th><th class="srt r" data-k="volume" title="Volume of the contract items, in m³ (what your ship has to carry) · Click to sort">Volume (m³)${arr('volume')}</th><th class="srt r" data-k="worth" title="Value if sold at once to the buy orders, after tax · Click to sort">Worth (ISK)${arr('worth')}</th><th class="srt r" data-k="gain" title="Click to sort">Gain (ISK)${arr('gain')}</th><th class="srt r" data-k="pct" title="Click to sort">Gain %${arr('pct')}</th><th class="srt r" data-k="unpriced" title="Items with no market price (blueprints are always left out) · Click to sort">Unpriced${arr('unpriced')}</th><th class="srt r" data-k="bp" title="Blueprints in the contract: left out of the value · Click to sort">Blueprints${arr('bp')}</th></tr></thead><tbody>
    ${RES.slice(0, SHOW).map((r, i) => `<tr class="ct${i === PICK ? ' on' : ''}" data-i="${i}"><td class="nm" title="${esc(r.c.title || '')}"><b>${esc(r.c.title || (r.lines.length + ' item' + (r.lines.length > 1 ? 's' : '')))}</b></td><td class="nm" title="${esc(nm(r.c.issuer_corporation_id))}">${esc(nm(r.c.issuer_id))}${r.c.for_corporation ? ' <span class="dim" title="Contract made for the corporation">(corp)</span>' : ''}</td><td>${sysOf(r.c) ? `<b>${esc(nm(sysOf(r.c)))}</b>${secTxt(sysOf(r.c))}` : '<span class="dim">?</span>'}</td><td class="nm" title="${esc(nm(r.c.start_location_id))}">${r.c.start_location_id < 1e9 || NAMES.has(r.c.start_location_id) ? esc(nm(r.c.start_location_id)) : '<span class="dim" title="Player structure ' + r.c.start_location_id + ': ESI only names a structure to a pilot allowed to dock there">Inaccessible</span>'}</td><td class="dim">${esc(nm(r.c.region))}</td><td class="r num">${jumpsCell(r.c)}</td><td class="r num">${isk(r.c.price)}</td><td class="r num">${vol(r.c.volume)}</td><td class="r num">${isk(r.sellNow)}</td><td class="r num good"><b>${isk(r.gain)}</b></td><td class="r num">${r.pct.toFixed(0)} %</td><td class="r num ${r.unpriced ? 'bad' : 'dim'}">${r.unpriced ? fmt(r.unpriced) : '—'}</td><td class="r num dim">${r.bp ? fmt(r.bp) : '—'}</td></tr>`).join('')}
    </tbody></table></div>${RES.length > SHOW ? `<p><button type="button" class="small" id="more">Show ${Math.min(20, RES.length - SHOW)} more</button></p>` : ''}<div id="detail"></div>`;
  { const z = $('#zone'); if (z){ const set = () => out.style.setProperty('--zh', z.offsetHeight + 'px'); set(); if (window.ResizeObserver){ if (render._ro) render._ro.disconnect(); render._ro = new ResizeObserver(set); render._ro.observe(z); } } }
  out.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k; if (SORT.k === k) SORT.d = -SORT.d; else { SORT.k = k; SORT.d = ['title', 'issuer', 'system', 'station', 'region', 'jumps'].includes(k) ? 1 : -1; } render(); });
  out.querySelectorAll('[data-i]').forEach(tr => tr.onclick = () => { PICK = Number(tr.dataset.i); render(); document.getElementById('detail').scrollIntoView({ behavior:'smooth', block:'nearest' }); });
  const m = $('#more'); if (m) m.onclick = () => { SHOW += 20; render(); };
  if (PICK >= 0 && RES[PICK]) detail(RES[PICK]);
}
function detail(r){
  const d = $('#detail'), lines = r.lines.slice().sort((a, b) => b.q * b.buy - a.q * a.buy);
  d.innerHTML = `<h3 class="sub">Contract ${r.c.contract_id}${r.c.title ? ' · ' + esc(r.c.title) : ''}</h3>
    <ol class="steps2" style="margin:6px 0 12px;padding-left:20px;line-height:1.6"><li>Issued by <b>${esc(nm(r.c.issuer_id))}</b> <span class="dim">(${esc(nm(r.c.issuer_corporation_id))})</span>. ${POS && sysOf(r.c) ? `<span class="dim">(${jumpsCell(r.c)} jumps from you)</span> ` : ''}Go to <b>${r.c.start_location_id < 1e9 || NAMES.has(r.c.start_location_id) ? esc(nm(r.c.start_location_id)) : 'an inaccessible player structure (' + r.c.start_location_id + ')'}</b>${sysOf(r.c) ? ' in the system <b>' + esc(nm(sysOf(r.c))) + '</b>' + secTxt(sysOf(r.c)) : ''}, region ${esc(nm(r.c.region))} and open the public contracts (Contracts → Public → search by the issuer or the price).</li><li>It asks <b>${fmt(r.c.price)} ISK</b> and weighs <b>${vol(r.c.volume)} m³</b>; its items are worth about <b>${fmt(r.sellNow)} ISK</b> sold at once, or <b>${fmt(r.listed)} ISK</b> if you list them (both after tax).</li><li>Expected gain: <b class="good">${isk(r.gain)} ISK</b> sold at once, <b>${isk(r.gainL)} ISK</b> listed.</li></ol>
    <p style="margin:0 0 8px"><button type="button" class="small" id="cpItems">Copy the items (name, quantity)</button> <button type="button" class="small" id="cpItems2" title="Item name and quantity separated by a tab: pastes into a spreadsheet">Copy as a table</button></p>
    <div class="tw"><table class="compact"><thead><tr><th>Item</th><th class="r">Qty</th><th class="r" title="Price at the buy orders">Buy order</th><th class="r" title="Price at the sell orders">Sell order</th><th class="r">Worth (ISK)</th></tr></thead><tbody>
    ${lines.slice(0, 40).map(x => `<tr><td class="nm"><img class="ico" src="https://images.evetech.net/types/${x.id}/icon?size=32" width="20" height="20" alt="" loading="lazy"><b>${esc(NAMES.get(x.id) || '#' + x.id)}</b>${x.bpc ? ' <span class="dim">(blueprint copy)</span>' : ''}</td><td class="r num">${fmt(x.q)}</td><td class="r num">${x.bp ? '<span class="dim">left out</span>' : x.buy ? isk(x.buy) : '<span class="bad">no price</span>'}</td><td class="r num">${x.sell ? isk(x.sell) : '—'}</td><td class="r num"><b>${isk(x.q * x.buy)}</b></td></tr>`).join('')}
    </tbody></table></div>${lines.length > 40 ? `<p class="dim" style="font-size:12px">${lines.length - 40} more lines (small values).</p>` : ''}`;
  const nameOf = x => NAMES.get(x.id) || ('#' + x.id), real = lines.filter(x => !x.bp);
  $('#cpItems').onclick = () => navigator.clipboard.writeText(real.map(x => `${nameOf(x)} ${x.q}`).join('\n')).then(() => toast(real.length + ' lines copied'), () => toast('Copy not allowed', true));
  $('#cpItems2').onclick = () => navigator.clipboard.writeText(real.map(x => `${nameOf(x)}\t${x.q}`).join('\n')).then(() => toast(real.length + ' lines copied (name, quantity)'), () => toast('Copy not allowed', true));
}

(function setup(){
  $('#reg').innerHTML = '<option value="0">Everywhere (all regions)</option>' + HUBS.map(h => `<option value="${h.region}">${h.short} region</option>`).join('');
  loadRegions().then(() => { $('#reg').innerHTML = '<option value="0">Everywhere (all regions)</option>' + REGS.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join(''); $('#reg').value = S.reg; });
  $('#struct').checked = !!S.struct; $('#order').value = S.order || 'new'; $('#sec').value = S.sec || 'all';
  $('#mkt').innerHTML = HUBS.map(h => `<option value="${h.station}">${h.name}</option>`).join('');
  $('#reg').value = S.reg; $('#where').value = S.where; $('#mkt').value = S.mkt;
  for (const k of ['pMin', 'pMax', 'maxN', 'tax', 'minG', 'minI']) $('#' + k).value = S[k];
  $('#go').onclick = go;
  const cs = mapChars(); $('#posChar').innerHTML = cs.map(t => `<option value="${t.charId}">${esc(t.charName)}</option>`).join(''); $('#posMe').disabled = !cs.length;
  ensureSecs().then(() => { $('#sysList').innerHTML = Object.entries(SECS).filter(([, v]) => v[1] != null).map(([, v]) => `<option value="${esc(v[0])}">`).join(''); if (S.pos){ $('#posIn').value = (SECS[S.pos] || [''])[0]; setPos(S.pos); } });
  $('#posIn').onchange = () => { const k = Object.keys(SECS || {}).find(id => SECS[id][0].toLowerCase() === $('#posIn').value.trim().toLowerCase()); if (k) setPos(k); else if (!$('#posIn').value.trim()) setPos(0); else toast('System not found: ' + $('#posIn').value, true); };
  $('#posMe').onclick = async () => { try{ $('#posSt').textContent = 'Reading your position…'; const sy = await myPosition($('#posChar').value); await ensureSecs(); $('#posIn').value = (SECS[sy] || ['' + sy])[0]; await setPos(sy); }catch(e){ $('#posSt').textContent = ''; toast(e.message, true); } };
  (async () => { const [it, res, stn] = await Promise.all([idb.get('items'), idb.get('result'), idb.get('stn')]); if (Array.isArray(stn)) for (const [k, v] of stn) STN.set(k, v);
    if (Array.isArray(it)) for (const [k, v] of it) if (!itemsCache.has(k)) itemsCache.set(k, v);
    if (res && Array.isArray(res.RES)){ for (const [k, v] of res.names || []) NAMES.set(k, v); for (const [k, v] of res.stn || []) STN.set(k, v);
      if (!SECS){ try{ SECS = await (await fetch('../../appraisal/data/sys.json')).json(); }catch(e){ SECS = {}; } }
      RES = res.RES; META = res.META || {}; saved = res.t; PICK = RES.length ? 0 : -1; render(); $('#st').textContent = RES.length + ' contract' + (RES.length === 1 ? '' : 's') + ' (kept)'; } })();
})();
})();
