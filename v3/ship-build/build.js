/* Anoikis Traveler v3 · Ship production (Orca, freighters, Bowhead)
   Blueprints: data/bp.json (CCP static data through EVE Ref, tools/ship-build/make_data.py).
   For every manufactured part: buy it ready-made or build it, whichever costs less at the chosen market.
   Minerals: bought as they are, or as ore / compressed ore to reprocess when that gives them for less.
   Then the most each purchase may cost to keep the margin wanted on the sale of the ship. */
(() => {
'use strict';
const ESI = 'https://esi.evetech.net/latest';
const SSO = 'https://login.eveonline.com/v2/oauth';
const HUBS = [
  { k:'jita', name:'Jita IV - Moon 4', short:'Jita', region:10000002, station:60003760, sys:30000142 },
  { k:'amarr', name:'Amarr VIII (Oris)', short:'Amarr', region:10000043, station:60008494, sys:30002187 },
  { k:'dodixie', name:'Dodixie IX - Moon 20', short:'Dodixie', region:10000032, station:60011866, sys:30002659 },
  { k:'rens', name:'Rens VI - Moon 8', short:'Rens', region:10000030, station:60004588, sys:30002510 },
  { k:'hek', name:'Hek VIII - Moon 12', short:'Hek', region:10000042, station:60005686, sys:30002053 },
];
const MINERALS = [34, 35, 36, 37, 38, 39, 40];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmtU = n => n == null || !isFinite(n) ? '–' : n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
function short(n){ if (n == null || !isFinite(n)) return '–'; const a = Math.abs(n); return a >= 1e12 ? (n / 1e12).toFixed(2) + ' t' : a >= 1e9 ? (n / 1e9).toFixed(2) + ' b' : a >= 1e6 ? (n / 1e6).toFixed(2) + ' m' : a >= 1e3 ? (n / 1e3).toFixed(1) + ' k' : fmt(n); }
const fmtM3 = v => v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits:2 });
function parseIsk(s){
  s = String(s || '').trim().toLowerCase().replace(/,/g, '').replace(/\s+/g, ''); if (!s) return 0;
  const m = s.match(/^([\d.]+)([kmbt]?)(?:isk)?$/); if (!m) return 0;
  return Number(m[1]) * ({ '':1, k:1e3, m:1e6, b:1e9, t:1e12 }[m[2]]);
}

/* ---------- settings ---------- */
const S = Object.assign({ ship:28606, runs:1, meS:10, meC:10, fac:'npc', rig:'0', sec:'hs', sys:'', ftax:0.25,
  hub:'jita', buy:'sell', sell:'buy', own:'', margin:10, tax:7.5, broker:3, ore:true, oreY:50, base:50, rtax:5, char:'', force:{} }, store.get('ship.build', {}));
const save = () => store.set('ship.build', S);

/* ---------- static data ---------- */
let T = null, G = null, BP = null, SHIPS = [], MATS = null, ORES = [], SYS = null;
async function loadData(){
  const [ty, bp, mats] = await Promise.all([
    fetch('../../appraisal/data/types.json').then(r => r.json()),
    fetch('data/bp.json?v=1').then(r => r.json()),
    fetch('../../appraisal/data/materials.json').then(r => r.json())]);
  T = new Map(); for (const [id, en, , , vol, grp, , por] of ty.t) T.set(id, { id, name:en, vol, grp, por:por || 1 });
  G = ty.g; BP = bp.bp; SHIPS = bp.ships; MATS = mats;
  // ore and compressed ore that reprocess into minerals only (the old "Batch Compressed" ore left out)
  ORES = [...T.values()].filter(it => G[it.grp] && G[it.grp][1] === 25 && !/^Batch /.test(it.name) && MATS[it.id] && MATS[it.id].every(([m]) => MINERALS.includes(m))).map(it => it.id);
  $('#sdeVer').textContent = `${SHIPS.length} ships · ${Object.keys(BP).length} blueprints · SDE ${ty.build || ''}`;
}
const nm = id => (T.get(Number(id)) || {}).name || ('type ' + id);
const volOf = id => (T.get(Number(id)) || {}).vol || 0;
const grpName = id => { const it = T.get(Number(id)); return it && G[it.grp] ? G[it.grp][0] : ''; };
async function sysData(){ if (!SYS){ try{ SYS = await (await fetch('../../appraisal/data/sys.json')).json(); }catch(e){ SYS = {}; } } return SYS; }
async function sysIdOf(name){
  const s = await sysData(), k = String(name || '').trim().toLowerCase(); if (!k) return null;
  for (const id in s) if (String(s[id][0]).toLowerCase() === k) return Number(id);
  return null;
}

/* ---------- character: skills from the Fitting page's login (yields, sales tax, broker fee) ---------- */
const SK = { rep:3385, eff:3389, acc:16622, broker:3446 };
const ORE_SKILL = { Veldspar:60377, Scordite:60377, Pyroxeres:60377, Plagioclase:60377, Mordunium:60377,
  Omber:60378, Kernite:60378, Jaspet:60378, Hemorphite:60378, Hedbergite:60378, Ytirium:60378,
  Gneiss:60379, 'Dark Ochre':60379, Crokite:60379, Eifyrium:60379, Spodumain:60380, Bistot:60380, Arkonor:60380, Ducinium:60380,
  Talassonite:60381, Rakovene:60381, Bezdnacine:60381, Mercoxit:12189 };
const IMPLANT_BONUS = { 27175:1, 27169:2, 27174:4 };
const FIT_CLIENT = '5a46c9a772c0466888cd6785d4fe7244';
const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
const fitChars = () => store.get('fit.chars', []);
function mapChars(){ const out = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) out.push(t); } } }catch(e){} return out; }
async function freshFit(t){
  if (Date.now() < (t.exp || 0) - 60000) return t;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:FIT_CLIENT }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token);
    const n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 };
    store.set('fit.chars', fitChars().map(x => x.charId === t.charId ? n : x)); return n; }catch(e){ return null; }
}
let CH = null;   // { id, name, sk, imp }
const lvl = id => (CH && CH.sk[id]) || 0;
function oreYield(id){   // % of the minerals you get from this ore
  if (!CH) return Number(S.oreY) || 0;
  const g = grpName(id).replace(/^Compressed /, ''), spec = ORE_SKILL[g];
  return (Number(S.base) || 0) * (1 + 0.03 * lvl(SK.rep)) * (1 + 0.02 * lvl(SK.eff)) * (1 + 0.02 * (spec ? lvl(spec) : 0)) * (1 + (CH.imp || 0) / 100);
}
async function loadChar(id){
  const st = $('#charSt'); CH = null;
  if (!id){ st.textContent = 'No character: type your own ore yield and taxes.'; showYield(); return; }
  const fitT = fitChars().find(t => String(t.charId) === String(id)), mapT = mapChars().find(t => String(t.charId) === String(id)), name = (fitT || mapT || {}).charName || '';
  if (!fitT){ st.innerHTML = `<span class="sb-ko">Skills not readable yet: ${esc(name)}</span> <span>Log this character in once on the Fitting page (character menu → log in), then choose it again here.</span> <a href="../../fitting/" target="_blank" rel="noopener">Fitting</a>`; showYield(); return; }
  st.textContent = 'Reading skills…';
  let sk = null, imp = 0;
  try{ const t = await freshFit(fitT);
    if (t){ const h = { headers:{ Authorization:'Bearer ' + t.access_token } };
      const r = await fetch(`${ESI}/characters/${t.charId}/skills/`, h); if (r.ok) sk = Object.fromEntries(((await r.json()).skills || []).map(x => [x.skill_id, x.active_skill_level]));
      try{ const im = await (await fetch(`${ESI}/characters/${t.charId}/implants/`, h)).json(); for (const x of im || []) imp = Math.max(imp, IMPLANT_BONUS[x] || 0); }catch(e){} }
  }catch(e){}
  if (!sk){ const cd = store.get('fit.chardata', {})[id]; if (cd && cd.skills){ sk = cd.skills; for (const x of cd.implants || []) imp = Math.max(imp, IMPLANT_BONUS[x] || 0); } }
  if (!sk){ st.innerHTML = `<span class="sb-ko">EVE session expired: ${esc(name)}</span> <span>Log in again on the Fitting page.</span> <a href="../../fitting/" target="_blank" rel="noopener">Fitting</a>`; showYield(); return; }
  CH = { id:Number(id), name, sk, imp };
  S.tax = +(7.5 * (1 - 0.11 * lvl(SK.acc))).toFixed(2); S.broker = +Math.max(0, 3 - 0.3 * lvl(SK.broker)).toFixed(2); save();
  $('#tax').value = S.tax; $('#broker').value = S.broker;
  st.innerHTML = `<span>Skills applied: Reprocessing ${lvl(SK.rep)}, Reprocessing Efficiency ${lvl(SK.eff)}, and the ore processing skill of each ore.</span>${CH.imp ? ` <span>Implant: +${CH.imp} %.</span>` : ''} <span>Sales tax ${S.tax} % (Accounting ${lvl(SK.acc)}), broker fee ${S.broker} % (Broker Relations ${lvl(SK.broker)}).</span>`;
  showYield();
}
function showYield(){ $('#yieldL').hidden = !!CH; $('#baseL').hidden = !CH; }
function setupChars(){
  const seen = new Set(), cs = [...fitChars(), ...mapChars()].filter(t => t && t.charId && !seen.has(t.charId) && seen.add(t.charId)).sort((a, b) => String(a.charName).localeCompare(String(b.charName)));
  const sel = $('#char');
  sel.innerHTML = '<option value="">None: my own yield and taxes</option>' + cs.map(t => `<option value="${t.charId}">${esc(t.charName)}</option>`).join('');
  sel.value = cs.some(t => String(t.charId) === String(S.char)) ? String(S.char) : '';
  sel.onchange = () => { S.char = sel.value; save(); loadChar(sel.value); };
  loadChar(sel.value);
}

/* ---------- order books of the chosen hub (ESI) ---------- */
const books = new Map();   // hub:type -> { t, sell:[[p,v]] asc at the station, buy:[[p,v]] desc that reach the station }
const hubOf = () => HUBS.find(h => h.k === S.hub) || HUBS[0];
async function getBook(id){
  const hub = hubOf(), key = hub.k + ':' + id, c = books.get(key);
  if (c && Date.now() - c.t < 5 * 60000) return c;
  const orders = []; let page = 1, pages = 1;
  do{ let r = null;
    for (let a = 0; a < 3 && !(r && (r.ok || r.status === 404)); a++){ try{ r = await fetch(`${ESI}/markets/${hub.region}/orders/?datasource=tranquility&order_type=all&type_id=${id}&page=${page}`); }catch(e){ r = null; } if (!r || !(r.ok || r.status === 404)) await new Promise(f => setTimeout(f, 700 * (a + 1))); }
    if (!r) throw new Error('ESI did not answer');
    if (!r.ok){ if (r.status === 404) break; throw new Error('ESI ' + r.status); }
    pages = Number(r.headers.get('x-pages')) || 1; orders.push(...await r.json());
  } while (++page <= pages);
  const b = { t:Date.now(),
    sell:orders.filter(o => !o.is_buy_order && o.location_id === hub.station).map(o => [o.price, o.volume_remain]).sort((x, y) => x[0] - y[0]),
    // buy orders that can buy at the hub: placed there, in its system (range not "station"), or with region range
    buy:orders.filter(o => o.is_buy_order && (o.location_id === hub.station || o.range === 'region' || (o.system_id === hub.sys && o.range !== 'station'))).map(o => [o.price, o.volume_remain]).sort((x, y) => y[0] - x[0]) };
  books.set(key, b); return b;
}
const bookOf = id => books.get(hubOf().k + ':' + id) || { sell:[], buy:[] };
async function pool(items, n, fn, onStep){
  let i = 0, done = 0; const errs = [];
  await Promise.all(Array.from({ length:Math.min(n, items.length) }, async () => {
    while (i < items.length){ const k = i++; try{ await fn(items[k]); }catch(e){ errs.push(e); } if (onStep) onStep(++done, items.length); }
  }));
  return errs;
}
function walk(levels, q){ let left = q, tot = 0, last = 0; for (const [p, v] of levels){ const take = Math.min(left, v); tot += take * p; last = p; left -= take; if (!left) break; } return { filled:q - left, total:tot, last }; }
/* what q units cost: walking up the sell orders, or with your own buy order (best buy order + 0.01, broker fee added) */
function priceBuy(id, q){
  const b = bookOf(id);
  if (S.buy === 'buyord'){ const top = b.buy.length ? b.buy[0][0] + 0.01 : b.sell.length ? b.sell[0][0] : null; if (top == null) return null;
    const u = top * (1 + (Number(S.broker) || 0) / 100); return { unit:u, total:u * q, short:0 }; }
  if (!b.sell.length) return null;
  const w = walk(b.sell, q), miss = q - w.filled;   // units the station does not have: counted at the last price, flagged
  return { unit:(w.total + miss * w.last) / q, total:w.total + miss * w.last, short:miss };
}

/* ---------- blueprints: quantities with ME, structure and rig ---------- */
const SEC_MULT = { hs:1, ls:1.9, ns:2.1 };
const multOf = me => (1 - (Number(me) || 0) / 100) * (S.fac === 'ec' ? 0.99 : 1) * (1 - (Number(S.rig) || 0) * SEC_MULT[S.sec] / 100);
const needQ = (base, runs, mult) => Math.max(runs, Math.ceil(Math.round(base * runs * mult * 100) / 100));
let IDX = null, ADJ = null;   // manufacturing cost index of the build system, adjusted prices (job fees)
function jobFee(id, runs){
  if (IDX == null || !ADJ) return 0;
  const eiv = BP[id].m.reduce((s, [m, base]) => s + base * runs * (ADJ.get(m) || 0), 0);
  return eiv * (IDX + (Number(S.ftax) || 0) / 100 + 0.04);
}
let LEAF = null;   // fixed unit prices of what is bought (second pass)
function unitOf(id, q){ if (LEAF && LEAF.has(id)) return LEAF.get(id); const p = priceBuy(id, q); return p ? p.unit : null; }
function node(id, q, depth){
  const b = BP[id], buyU = depth ? unitOf(id, q) : null, buy = buyU == null ? null : buyU * q;
  if (!b) return { id, q, depth, mode:'buy', unit:buyU, buy, cost:buy || 0, missing:buyU == null };
  const runs = Math.ceil(q / b.n), mult = multOf(depth ? S.meC : S.meS);
  const kids = b.m.map(([m, base]) => node(m, needQ(base, runs, mult), depth + 1));
  const fee = jobFee(id, runs), build = kids.reduce((s, k) => s + k.cost, 0) + fee, f = S.force[id];
  const auto = buy == null || build < buy ? 'build' : 'buy';
  const mode = !depth ? 'build' : f === 'buy' && buy != null ? 'buy' : f === 'build' ? 'build' : auto;
  return { id, q, runs, depth, kids, fee, build, buy, unit:buyU, auto, mode, cost:mode === 'build' ? build : buy, missing:mode === 'build' ? kids.some(k => k.missing) : false };
}
function collect(n, acc, fees){
  if (n.mode === 'buy'){ acc.set(n.id, (acc.get(n.id) || 0) + n.q); return; }
  fees.v += n.fee || 0; for (const k of n.kids) collect(k, acc, fees);
}

/* ---------- minerals: ore or compressed ore to reprocess, when it gives the minerals you need for less ---------- */
let FZ = new Map();   // ore -> lowest sell at the hub (Fuzzwork), to choose which ore books to read
async function fuzz(ids){
  const hub = hubOf(), out = new Map();
  for (let i = 0; i < ids.length; i += 150){ const ch = ids.slice(i, i + 150); let r = null;
    for (let a = 0; a < 3 && !(r && r.ok); a++){ try{ r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?station=${hub.station}&types=${ch.join(',')}`); }catch(e){ r = null; } if (!r || !r.ok) await new Promise(f => setTimeout(f, 800 * (a + 1))); }
    if (!r || !r.ok) throw new Error('The market data service (Fuzzwork) did not answer');
    const j = await r.json(); for (const k in j){ const x = j[k]; out.set(Number(k), { s:Number(x.sell.orderCount) ? Number(x.sell.min) : 0, b:Number(x.buy.orderCount) ? Number(x.buy.max) : 0 }); } }
  return out;
}
const oreOut = id => { const it = T.get(id), y = oreYield(id) / 100; return MATS[id].map(([m, q]) => [m, q * y / it.por]); };   // minerals per unit of ore
// small leftovers of cheap orders are left out (each ore bought for at least 1 % of the ore bill, 1 m ISK at least): a shorter list to buy
function orePlan(need, mU, cands){
  const p = orePlan1(need, mU, cands), min = Math.max(1e6, p.cost * 0.01), keep = cands.filter(id => p.buys.some(x => x.id === id && x.cost >= min));
  return keep.length < p.buys.length ? orePlan1(need, mU, keep) : p;
}
function orePlan1(need, mU, cands){
  const rem = new Map(need), rt = (Number(S.rtax) || 0) / 100, buys = new Map();
  const st = cands.map(id => { const b = bookOf(id), it = T.get(id);
    const lv = S.buy === 'buyord' ? (b.buy.length || b.sell.length ? [[(b.buy.length ? b.buy[0][0] + 0.01 : b.sell[0][0]) * (1 + (Number(S.broker) || 0) / 100), Infinity]] : []) : b.sell.map(x => x.slice());
    const out = oreOut(id), all = out.reduce((s, [m, q]) => s + q * (mU.get(m) || 0), 0);
    return { id, por:it.por, lv, i:0, out, tax:all * rt }; });
  for (let n = 0; n < 20000; n++){
    let best = null, br = 1.0005;
    for (const o of st){ const l = o.lv[o.i]; if (!l) continue;
      const val = o.out.reduce((s, [m, q]) => s + Math.min(rem.get(m) || 0, q) * (mU.get(m) || 0), 0), r = val / (l[0] + o.tax);
      if (r > br){ br = r; best = o; } }
    if (!best) break;
    const l = best.lv[best.i];
    let k = Infinity; for (const [m, q] of best.out){ const left = rem.get(m) || 0; if (q > 0 && left > 0) k = Math.min(k, left / q); }   // units until one mineral it gives is covered
    const units = Math.max(1, Math.min(l[1], Math.ceil(k)));
    l[1] -= units; if (l[1] <= 0) best.i++;
    const x = buys.get(best.id) || { id:best.id, units:0, cost:0, last:0 }; x.units += units; x.cost += units * l[0]; x.last = l[0]; buys.set(best.id, x);
    for (const [m, q] of best.out) rem.set(m, (rem.get(m) || 0) - units * q);
  }
  // whole portions only (100 units for ore): the extra units at the last price
  let cost = 0, tax = 0; const got = new Map();
  for (const x of buys.values()){ const o = st.find(s => s.id === x.id), extra = Math.ceil(x.units / o.por) * o.por - x.units;
    x.units += extra; x.cost += extra * x.last; x.unit = x.cost / x.units; x.tax = x.units * o.tax; cost += x.cost; tax += x.tax;
    for (const [m, q] of o.out) got.set(m, (got.get(m) || 0) + Math.floor(x.units * q)); }
  const left = new Map(); for (const [m, q] of need) left.set(m, Math.max(0, q - (got.get(m) || 0)));
  return { buys:[...buys.values()].sort((a, b) => b.cost - a.cost), got, left, cost, tax };
}

/* ---------- the calculation ---------- */
let R = null, busy = false;
function prog(i, n){ const p = $('#progress'); p.hidden = !n; if (n) p.firstElementChild.style.width = Math.round(100 * i / n) + '%'; }
function allTypes(id, set){ set.add(id); if (BP[id]) for (const [m] of BP[id].m) allTypes(m, set); return set; }
async function run(){
  if (busy) return; busy = true; $('#go').disabled = true; const stat = $('#stat');
  try{
    const ship = Number(S.ship), runs = Math.max(1, Math.round(Number(S.runs) || 1));
    // job fees: cost index of the build system and CCP's adjusted prices
    IDX = null; ADJ = null;
    if (S.sys){ stat.textContent = 'Reading the cost index of ' + S.sys + '…';
      const sid = await sysIdOf(S.sys);
      if (!sid) toast('Unknown system: ' + S.sys + ' (job fees not counted)', true);
      else{ const [ind, pr] = await Promise.all([fetch(`${ESI}/industry/systems/`).then(r => r.json()), fetch(`${ESI}/markets/prices/`).then(r => r.json())]);
        const s = ind.find(x => x.solar_system_id === sid), ci = s && (s.cost_indices || []).find(c => c.activity === 'manufacturing');
        IDX = ci ? ci.cost_index : 0; ADJ = new Map(pr.map(p => [p.type_id, p.adjusted_price || 0])); } }
    // order books of every part of the ship, and of the minerals
    const ids = [...allTypes(ship, new Set()), ...MINERALS].filter((v, i, a) => a.indexOf(v) === i);
    stat.textContent = `Reading the order books of ${hubOf().short} (${ids.length} items)…`;
    const errs = await pool(ids, 8, getBook, prog);
    if (errs.length) toast(`${errs.length} order books could not be read`, true);
    // first pass: build or buy with the prices at the quantities of each part
    LEAF = null; let root = node(ship, runs, 0); let acc = new Map(), fees = { v:0 }; collect(root, acc, fees);
    // ore candidates: from Fuzzwork, the ores whose minerals are worth more than their price; their books from ESI
    let cands = [];
    const mNeed = () => new Map(MINERALS.filter(m => acc.get(m)).map(m => [m, acc.get(m)]));
    const mUnit = need => new Map([...need].map(([m, q]) => [m, (priceBuy(m, q) || {}).unit || 0]));
    if (S.ore && mNeed().size){
      stat.textContent = 'Looking at ore and compressed ore…';
      FZ = await fuzz(ORES); const need = mNeed(), mu = mUnit(need), rt = (Number(S.rtax) || 0) / 100;
      const score = id => { const f = FZ.get(id); const p = f && (S.buy === 'buyord' ? f.b || f.s : f.s); if (!p) return 0;
        const out = oreOut(id), v = out.reduce((s, [m, q]) => s + (need.has(m) ? q * (mu.get(m) || 0) : 0), 0), all = out.reduce((s, [m, q]) => s + q * (mu.get(m) || 0), 0);
        return v / (p * (S.buy === 'buyord' ? 1 + (Number(S.broker) || 0) / 100 : 1) + all * rt); };
      cands = ORES.map(id => [id, score(id)]).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 24).map(x => x[0]);
      if (cands.length){ stat.textContent = `Reading the order books of ${cands.length} ores…`; await pool(cands, 8, getBook, prog); }
    }
    // unit prices for the whole quantities, minerals at the cost of the best mix of ore and minerals
    const fixLeaf = () => { LEAF = new Map();
      for (const [id, q] of acc) if (!MINERALS.includes(id)){ const p = priceBuy(id, q); if (p) LEAF.set(id, p.unit); }
      const need = mNeed(); if (!need.size) return null;
      const mu = mUnit(need), plan = cands.length ? orePlan(need, mu, cands) : null;
      const mkt = [...need].reduce((s, [m, q]) => s + q * (mu.get(m) || 0), 0);
      const real = plan ? plan.cost + plan.tax + [...plan.left].reduce((s, [m, q]) => s + (q ? (priceBuy(m, q) || { total:0 }).total : 0), 0) : mkt;
      const k = mkt ? Math.min(1, real / mkt) : 1; for (const [m] of need) LEAF.set(m, (mu.get(m) || 0) * k);
      return plan; };
    fixLeaf();
    // second pass: decisions with these prices, then the final list
    root = node(ship, runs, 0); acc = new Map(); fees = { v:0 }; collect(root, acc, fees);
    const need = mNeed(), plan = S.ore && cands.length && need.size ? orePlan(need, mUnit(need), cands) : null;
    const lines = [];
    for (const [id, q] of acc){
      if (MINERALS.includes(id)){ const left = plan ? plan.left.get(id) : q; if (!left) continue; const p = priceBuy(id, left);
        lines.push({ id, q:left, unit:p ? p.unit : null, total:p ? p.total : 0, short:p ? p.short : left, kind:'min' }); continue; }
      const p = priceBuy(id, q); lines.push({ id, q, unit:p ? p.unit : null, total:p ? p.total : 0, short:p ? p.short : q, kind:BP[id] ? 'comp' : 'mat' });
    }
    if (plan) for (const x of plan.buys) lines.push({ id:x.id, q:x.units, unit:x.unit, total:x.cost, short:0, kind:'ore', tax:x.tax });
    // the sale of the ship
    const tax = (Number(S.tax) || 0) / 100, brk = (Number(S.broker) || 0) / 100, sb = bookOf(ship);
    let gross = 0, saleNote = '', saleShort = 0;
    if (S.sell === 'buy'){ const w = walk(sb.buy, runs); gross = w.total; saleShort = runs - w.filled; saleNote = `Ship sold to the buy orders, ${S.tax} % sales tax.`; }
    else if (S.sell === 'sell'){ gross = sb.sell.length ? (sb.sell[0][0] - 0.01) * runs : 0; saleNote = `Ship sold with a sell order at ${sb.sell.length ? fmtU(sb.sell[0][0] - 0.01) : '–'} ISK, ${S.tax} % sales tax and ${S.broker} % broker fee.`; }
    else { gross = parseIsk(S.own) * runs; saleNote = `Ship sold at your price, ${S.tax} % sales tax and ${S.broker} % broker fee.`; }
    const net = gross * (1 - tax - (S.sell === 'buy' ? 0 : brk));
    R = { ship, runs, root, lines, plan, need, fees:fees.v, gross, net, saleNote, saleShort, hub:hubOf(), idx:IDX, cands:cands.length, mkt:{ sell:sb.sell.length ? sb.sell[0][0] : 0, buy:sb.buy.length ? sb.buy[0][0] : 0 } };
    stat.textContent = ''; render();
  }catch(e){ console.error(e); stat.textContent = ''; toast('Could not compute: ' + (e.message || e), true); }
  finally{ busy = false; $('#go').disabled = false; prog(0, 0); }
}

/* ---------- display ---------- */
function render(){
  if (!R) return;
  const r = R, mat = r.lines.reduce((s, l) => s + l.total + (l.tax || 0), 0), cost = mat + r.fees, profit = r.net - cost;
  const budget = r.net * (1 - (Number(S.margin) || 0) / 100), extra = budget - cost, k = mat > 0 ? (budget - r.fees) / mat : 0;
  const vol = r.lines.reduce((s, l) => s + l.q * volOf(l.id), 0), shortN = r.lines.filter(l => l.short > 0 || l.unit == null).length;
  const pct = r.net ? profit / r.net * 100 : 0;
  const tile = (cls, kk, v, sub) => `<div class="tile ${cls}"><div class="k">${kk}</div><div class="v">${v}</div>${sub ? `<div class="dim" style="font-size:11.5px">${sub}</div>` : ''}</div>`;
  const sp = t => `<span>${t}</span>`, yTxt = CH ? sp(`Yields of ${esc(CH.name)}, reprocessing tax ${S.rtax} %.`) : sp(`Ore yield ${S.oreY} %, reprocessing tax ${S.rtax} %.`);
  let h = `<div class="sb-tiles">
    ${tile('', 'Sale, net', short(r.net), `${r.runs} × ${esc(nm(r.ship))} in ${esc(r.hub.short)}`)}
    ${tile('', 'Total cost', short(cost), r.fees ? `job fees ${short(r.fees)} (index ${(r.idx * 100).toFixed(2)} %)` : 'job fees not counted')}
    ${tile(profit >= 0 ? 'good' : 'bad', 'Profit', short(profit), r.net ? `${pct.toFixed(1)} % of the sale` : '')}
    ${tile('acc', 'Most you can spend', short(budget), `for a ${S.margin} % margin`)}
    ${tile('', 'Cargo to haul', fmtM3(vol) + ' m³', `${r.lines.length} items`)}
  </div>
  <p class="sb-note">${sp(r.saleNote)} ${r.saleShort ? `<span class="sb-ko">Only ${r.runs - r.saleShort} of ${r.runs} sold to buy orders: the rest counts 0.</span> ` : ''}${sp(`In ${esc(r.hub.short)} now: lowest sell order ${fmtU(r.mkt.sell)} ISK, highest buy order ${fmtU(r.mkt.buy)} ISK.`)}
    ${!r.net ? '<br><span class="sb-ko">No sale price: choose another way to sell the ship, or type your price.</span>' : ''}
    ${extra >= 0 ? `<span class="sb-ok">Within your margin, with ${short(extra)} to spare.</span>` : `<span class="sb-ko">Over budget by ${short(-extra)} for a ${S.margin} % margin.</span>`}</p>`;
  // build or buy
  const comp = new Map();
  (function walkN(n){ if (n.depth && n.kids){ const c = comp.get(n.id) || { id:n.id, depth:n.depth, q:0, buy:0, build:0, canBuy:true, auto:n.auto, mode:n.mode }; c.q += n.q; c.buy += n.buy || 0; c.build += n.build; if (n.buy == null) c.canBuy = false; comp.set(n.id, c); }
    if (n.kids && n.mode === 'build') n.kids.forEach(walkN); })(r.root);
  const shipNode = r.root;
  h += `<div class="sb-sec"><span>Build or buy</span><span class="grow"></span></div>
    <p class="sb-note">${sp(`Each part made from a blueprint: its price ready-made in ${esc(r.hub.short)}, or what its materials cost (ME ${S.meC} %, structure, rig and job fees).`)} ${sp('Auto takes the cheaper; “Buy if under” is the most a ready-made part may cost before building it is better.')}
    ${sp(`The ship's blueprint (ME ${S.meS} %) needs ${shipNode.kids.length} kinds of parts.`)}${shipNode.fee ? ' ' + sp(`Job fee of the ship: ${short(shipNode.fee)}.`) : ''}</p>
    <div class="sb-tw"><table class="sb-t"><thead><tr><th>Part</th><th class="n">Units</th><th class="n">Ready-made</th><th class="n">Built</th><th class="n">Buy if under</th><th>Choice</th></tr></thead><tbody>`;
  for (const c of [...comp.values()].sort((a, b) => a.depth - b.depth || b.build - a.build)){
    const unitB = c.build / c.q, win = c.mode === 'build' ? 'build' : 'buy';
    h += `<tr><td class="${c.depth > 1 ? 'ind' : ''}"><span data-noi18n>${esc(nm(c.id))}</span> <span class="tag ${win}">${win === 'build' ? 'build it' : 'buy it'}</span></td><td class="n">${fmt(c.q)}</td>
      <td class="n ${win === 'buy' ? 'win' : 'lose'}">${c.canBuy ? short(c.buy) + `<br><small class="dim">${fmtU(c.buy / c.q)} / u</small>` : '<span class="dim">not on sale</span>'}</td>
      <td class="n ${win === 'build' ? 'win' : 'lose'}">${short(c.build)}<br><small class="dim">${fmtU(unitB)} / u</small></td>
      <td class="n max">${fmtU(unitB)}</td>
      <td><select data-force="${c.id}" aria-label="Build or buy this part"><option value="">${c.auto === 'build' ? 'Auto (build)' : 'Auto (buy)'}</option><option value="build"${S.force[c.id] === 'build' ? ' selected' : ''}>Build</option><option value="buy"${S.force[c.id] === 'buy' ? ' selected' : ''}${c.canBuy ? '' : ' disabled'}>Buy</option></select></td></tr>`;
  }
  h += '</tbody></table></div>';
  // shopping list with the most to pay
  const KIND = [['ore', 'Ore to reprocess'], ['min', 'Minerals'], ['mat', 'Other materials'], ['comp', 'Ready-made parts']];
  h += `<div class="sb-sec"><span>Shopping list and most you can pay</span><span class="grow"></span><button type="button" class="small" id="copyMb">Copy multibuy</button></div>
    <p class="sb-note">${S.buy === 'buyord' ? sp(`Prices with your own buy orders (best buy order + 0.01 ISK, ${S.broker} % broker fee).`) : sp('Prices walking up the sell orders of the station.')}
    <br><b>Max (all)</b>${sp(`: the most per unit if every price changes by the same share (${k > 0 ? (k * 100 - 100).toFixed(1) : '–'} %) and you still keep a ${S.margin} % margin.`)}
    <br><b>Max (alone)</b>${sp(': the most per unit for this item if everything else is bought at today\'s price.')}</p>
    <div class="sb-tw"><table class="sb-t"><thead><tr><th>Item</th><th class="n">Units</th><th class="n">Price / u</th><th class="n">Cost</th><th class="n">m³</th><th class="n">Max (all)</th><th class="n">Max (alone)</th></tr></thead><tbody>`;
  for (const [kind, label] of KIND){
    const ls = r.lines.filter(l => l.kind === kind).sort((a, b) => b.total - a.total); if (!ls.length) continue;
    const sub = ls.reduce((s, l) => s + l.total + (l.tax || 0), 0);
    h += `<tr class="tot"><td colspan="3">${label}</td><td class="n">${short(sub)}</td><td class="n">${fmtM3(ls.reduce((s, l) => s + l.q * volOf(l.id), 0))}</td><td colspan="2"></td></tr>`;
    for (const l of ls){
      const bad = l.unit == null ? ' <span class="tag short">not on sale</span>' : l.short > 0 ? ` <span class="tag short">${fmt(l.short)} missing</span>` : '';
      h += `<tr><td><span data-noi18n>${esc(nm(l.id))}</span>${bad}${l.tax ? `<br><small class="dim">reprocessing tax ${short(l.tax)}</small>` : ''}</td><td class="n">${fmt(l.q)}</td><td class="n">${fmtU(l.unit)}</td><td class="n">${short(l.total)}</td><td class="n">${fmtM3(l.q * volOf(l.id))}</td>
        <td class="n max">${l.unit != null && k > 0 ? fmtU(l.unit * k) : '–'}</td><td class="n max">${l.unit != null ? fmtU(Math.max(0, l.unit + extra / l.q)) : '–'}</td></tr>`;
    }
  }
  h += `<tr class="tot"><td colspan="3">Total of the purchases</td><td class="n">${short(mat)}</td><td class="n">${fmtM3(vol)}</td><td colspan="2"></td></tr></tbody></table></div>`;
  if (shortN) h += `<p class="sb-note sb-ko">${sp(`${shortN} items are missing or short in ${esc(r.hub.short)}: the missing units are counted at the last price seen.`)}</p>`;
  // ore detail
  if (r.plan && r.plan.buys.length){
    h += `<div class="sb-sec"><span>Minerals: from ore or bought</span></div><p class="sb-note">${sp('Ore is bought only while the minerals you still need from it cost less than the minerals themselves.')} ${yTxt} ${sp(`${r.cands} ores were worth a look.`)}</p>
      <div class="sb-tw"><table class="sb-t"><thead><tr><th>Mineral</th><th class="n">Needed</th><th class="n">From ore</th><th class="n">To buy</th><th class="n">Left over</th></tr></thead><tbody>`;
    for (const [m, q] of r.need){ const g = r.plan.got.get(m) || 0;
      h += `<tr><td data-noi18n>${esc(nm(m))}</td><td class="n">${fmt(q)}</td><td class="n">${fmt(g)}</td><td class="n">${fmt(r.plan.left.get(m) || 0)}</td><td class="n">${g > q ? fmt(g - q) : ''}</td></tr>`; }
    h += '</tbody></table></div>';
  } else if (S.ore && r.need.size) h += `<p class="sb-note">${sp(`No ore in ${esc(r.hub.short)} gives the minerals for less than the minerals themselves right now.`)} ${yTxt}</p>`;
  h += `<p class="sb-note">${sp('Materials do not depend on skills in EVE: only the blueprint\'s ME, the structure and its rig.')} ${sp('Reactions (Reinforced Carbon Fiber, fullerides…) and planetary products are bought.')}
    ${sp('Job fees: estimated item value × (cost index of the build system + facility tax + 4 % SCC surcharge), for the ship and every part you build; the job cost bonus of a structure is not counted.')} ${sp('Prices are read from EVE now and change all the time.')}</p>`;
  const out = $('#out'); out.innerHTML = h;
  out.querySelectorAll('[data-force]').forEach(s => s.onchange = () => { const id = s.dataset.force; if (s.value) S.force[id] = s.value; else delete S.force[id]; save(); run(); });
  $('#copyMb').onclick = () => { const txt = r.lines.filter(l => l.q > 0).map(l => `${nm(l.id)} ${l.q}`).join('\n');
    navigator.clipboard.writeText(txt).then(() => toast('Copied: paste it in the multibuy window'), () => toast('Could not copy', true)); };
}

/* ---------- form ---------- */
function bind(){
  $('#ship').innerHTML = SHIPS.map(id => `<option value="${id}">${esc(nm(id))}</option>`).join('');
  $('#hub').innerHTML = HUBS.map(h => `<option value="${h.k}">${esc(h.name)}</option>`).join('');
  const num = ['runs', 'meS', 'meC', 'ftax', 'margin', 'tax', 'broker', 'oreY', 'base', 'rtax'], txt = ['ship', 'hub', 'fac', 'rig', 'sec', 'sys', 'own'];
  for (const k of [...num, ...txt]){ const el = $('#' + k); el.value = S[k]; el.addEventListener('change', () => { S[k] = num.includes(k) ? Number(el.value) : el.value; if (k === 'ship') S.force = {}; save(); }); }
  $('#ore').checked = !!S.ore; $('#ore').onchange = () => { S.ore = $('#ore').checked; save(); };
  const seg = (attr, key, after) => { const bs = document.querySelectorAll(`[data-${attr}]`); const paint = () => bs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === S[key])));
    bs.forEach(b => b.onclick = () => { S[key] = b.dataset[attr]; save(); paint(); if (after) after(); }); paint(); };
  const ownVis = () => { $('#ownL').hidden = S.sell !== 'own'; };
  seg('buy', 'buy'); seg('sell', 'sell', ownVis); ownVis();
  $('#sys').addEventListener('focus', async () => { const dl = $('#sysList'); if (dl.childElementCount) return; const s = await sysData();
    dl.innerHTML = Object.values(s).filter(v => !/^J\d{6}$/.test(v[0])).map(v => `<option value="${esc(v[0])}">`).join(''); }, { once:true });
  $('#go').onclick = run;
  const q = new URLSearchParams(location.search), sh = Number(q.get('ship')); if (SHIPS.includes(sh)){ S.ship = sh; $('#ship').value = sh; }
}
(async () => {
  try{ await loadData(); }catch(e){ $('#out').innerHTML = '<div class="empty"><h3>Ship production</h3><p>The item data could not be loaded.</p></div>'; return; }
  bind(); setupChars();
})();
})();
