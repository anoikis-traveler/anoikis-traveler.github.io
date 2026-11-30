(() => {
'use strict';
/* Trade routes between the five hubs, by direct sale: buy at the sell orders of A, sell into the buy orders of B.
   Prices and volumes: Fuzzwork market aggregates (one station each). Distances: high-sec gates only. */
const ESI = 'https://esi.evetech.net/latest';
const HUBS = [
  { k:'jita', short:'Jita', station:60003760, sys:30000142 },
  { k:'amarr', short:'Amarr', station:60008494, sys:30002187 },
  { k:'dodixie', short:'Dodixie', station:60011866, sys:30002659 },
  { k:'rens', short:'Rens', station:60004588, sys:30002510 },
  { k:'hek', short:'Hek', station:60005686, sys:30002053 },
];
const HUB_REGIONS = [10000002, 10000043, 10000032, 10000030, 10000042];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
const isk = n => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e9 ? (a / 1e9).toFixed(2) + ' B' : a >= 1e6 ? (a / 1e6).toFixed(2) + ' M' : a >= 1e3 ? (a / 1e3).toFixed(1) + ' k' : a.toFixed(0)); };
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }

let TYPES = null, GATES = null, SYS = null, CATS = {}, GROUPS = {}, REGIONS = [];   // REGIONS: regions with at least one high-sec system
async function loadStatic(){
  if (TYPES) return;
  const [t, g, s] = await Promise.all(['types', 'gates', 'sys'].map(f => fetch(`../../appraisal/data/${f}.json`).then(r => { if (!r.ok) throw new Error('Data file ' + f); return r.json(); })));
  TYPES = t.t; GROUPS = t.g; CATS = t.c; GATES = g; SYS = s;
  const rs = new Set(); for (const id in g) if (s[id] && s[id][1] >= 0.45) rs.add(g[id][0]);
  REGIONS = [...rs].map(id => ({ id, name:'Region ' + id }));
  try{ const r = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(REGIONS.map(x => x.id)) });
    if (r.ok) for (const x of await r.json()){ const o = REGIONS.find(q => q.id === x.id); if (o) o.name = x.name; } }catch(e){}
  REGIONS.sort((a, b) => a.name.localeCompare(b.name));
}
// high-sec jumps between two systems (gates through low/null excluded)
const hs = id => SYS[id] && SYS[id][1] >= 0.45;
function hsDist(a){
  const d = new Map([[a, 0]]); let ring = [a];
  for (let i = 0; ring.length && i < 80; i++){ const nx = []; for (const s of ring) for (const t of (GATES[s] || []).slice(1)) if (!d.has(t) && hs(t)){ d.set(t, i + 1); nx.push(t); } ring = nx; }
  return d;
}

// ---- settings
const S = Object.assign({ scope:'regions', regs:null, hubs:['jita', 'amarr', 'dodixie', 'rens', 'hek'], tax:3.6, minM:15, maxM:300, minU:100000, cargo:60000, budget:2000, share:25, minQ:3, nameQ:'', cats:null }, store.get('trade.s', {}));
const saveS = () => store.set('trade.s', S);
function readForm(){
  S.scope = $('#scope').value;
  if (S.scope === 'hubs') S.hubs = [...document.querySelectorAll('#hubs input:checked')].map(i => i.value);
  else S.regs = [...document.querySelectorAll('#hubs input:checked')].map(i => Number(i.value));
  for (const k of ['tax', 'minM', 'maxM', 'minU', 'cargo', 'budget', 'share', 'minQ']) S[k] = Number($('#' + k).value) || 0;
  S.nameQ = $('#nameQ').value.trim(); S.cats = [...document.querySelectorAll('#cats input:checked')].map(i => Number(i.value)); saveS();
}

// ---- market data
const market = {};   // hub k -> { type id -> { sell, sellVol, buy, buyVol } }
async function fetchMkt(h, ids, onStep){
  const out = {}; const chunks = []; for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
  let next = 0;
  const worker = async () => { while (next < chunks.length){ const c = chunks[next++];
    let r = null; for (let a = 0; a < 3 && !(r && r.ok); a++){ try{ r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?${h.station ? 'station=' + h.station : 'region=' + h.region}&types=${c.join(',')}`); }catch(e){ r = null; } if (!r || !r.ok) await new Promise(z => setTimeout(z, 800 * (a + 1))); }
    if (!r || !r.ok) throw new Error('Fuzzwork did not answer for ' + h.short);
    const j = await r.json();
    for (const k in j){ const x = j[k], so = Number(x.sell.orderCount) || 0, bo = Number(x.buy.orderCount) || 0;
      out[k] = { sell: so ? (Number(x.sell.percentile) || Number(x.sell.min) || 0) : 0, sellVol:Number(x.sell.volume) || 0, buy: bo ? (Number(x.buy.percentile) || Number(x.buy.max) || 0) : 0, buyVol:Number(x.buy.volume) || 0,
        sellMin: so ? Number(x.sell.min) || 0 : 0, buyMax: bo ? Number(x.buy.max) || 0 : 0 }; }   // best order of each side: used to pick more items to check in the real books
    onStep(); } };
  await Promise.all(Array.from({ length:4 }, worker));
  return out;
}

// ---- analysis
function marketsNow(){
  if (S.scope === 'hubs') return HUBS.filter(h => S.hubs.includes(h.k)).map(h => ({ ...h, key:h.k }));
  return REGIONS.filter(r => (S.regs || []).includes(r.id)).map(r => ({ key:'r' + r.id, short:r.name, region:r.id }));
}
function analyse(){
  const tax = S.tax / 100, nameQ = S.nameQ.toLowerCase(), routes = [], mk = marketsNow();
  const info = new Map(TYPES.map(r => [r[0], r]));
  const dcache = new Map(); const dist = sy => { if (!dcache.has(sy)) dcache.set(sy, hsDist(sy)); return dcache.get(sy); };
  for (const A of mk) for (const B of mk){ if (A === B) continue;
    const ma = market[A.key], mb = market[B.key]; if (!ma || !mb) continue;
    const items = [], cands = [];
    for (const id in ma){ const a = ma[id], b = mb[id]; if (!b) continue;
      const row = info.get(Number(id)); if (!row) continue;
      if (nameQ && !row[1].toLowerCase().includes(nameQ)) continue;
      // region-wide figures mix low-sec, null-sec and structures: the best single orders also give items worth checking in the real books
      if (S.scope === 'regions' && a.sellMin && b.buyMax){ const u = b.buyMax * (1 - tax) - a.sellMin; if (u >= S.minU && u / a.sellMin * 100 >= S.minM) cands.push({ id:Number(id), name:row[1], vol:row[4] || 0.01, opt:u }); }
      if (!a.sell || !b.buy) continue;
      const net = b.buy * (1 - tax), unit = net - a.sell, m = unit / a.sell * 100;
      if (unit < S.minU || m < S.minM || (S.maxM && m > S.maxM)) continue;
      let q = Math.floor(Math.min(a.sellVol, b.buyVol) * S.share / 100); if (q < S.minQ) continue;
      const vol = row[4] || 0.01; items.push({ id:Number(id), name:row[1], buyA:a.sell, sellB:b.buy, net, unit, m, q, vol, perM3:unit / vol, availA:a.sellVol, availB:b.buyVol }); }
    if (!items.length) continue;
    const route = { A, B, items, cands:cands.sort((x, y) => y.opt - x.opt), refined:false, jumps: A.sys && B.sys ? (dist(A.sys).get(B.sys) ?? null) : null };
    fillLoad(route); routes.push(route);
  }
  return routes.sort((a, b) => b.profit - a.profit);
}
// fill the cargo and the budget: best profit per m3 first
function fillLoad(r){
  let cargo = S.cargo || Infinity, cash = (S.budget || 0) * 1e6 || Infinity, profit = 0, spent = 0, used = 0; const load = [];
  for (const it of r.items.slice().sort((x, y) => y.perM3 - x.perM3)){ if (cargo <= 0 || cash <= 0) break;
    const n = Math.floor(Math.min(it.q, cargo / it.vol, cash / it.buyA)); if (n < 1) continue;
    load.push({ ...it, n }); cargo -= n * it.vol; cash -= n * it.buyA; profit += n * it.unit; spent += n * it.buyA; used += n * it.vol; }
  r.items.sort((x, y) => y.unit * y.q - x.unit * x.q); Object.assign(r, { load, profit, spent, used });
}

// ---- exact orders (regions): where exactly to buy and sell, from the real order books of the NPC stations in high-sec
const books = new Map();   // "region:type:side" -> promise of the orders (shared by every route that needs them)
const sleep = ms => new Promise(z => setTimeout(z, ms));
function ordersOf(region, id, type){
  const key = region + ':' + id + ':' + type;
  if (!books.has(key)) books.set(key, (async () => {
    const out = []; let page = 1, pages = 1;
    do{ let r = null;
      for (let a = 0; a < 4 && !(r && (r.ok || r.status === 404)); a++){
        try{ r = await fetch(`${ESI}/markets/${region}/orders/?order_type=${type}&type_id=${id}&page=${page}`); }catch(e){ r = null; }
        if (r && (r.status === 420 || r.status === 429)) await sleep(1000 * (Number(r.headers.get('retry-after')) || 5));   // rate limited: wait as asked
        else if (!r || !(r.ok || r.status === 404)) await sleep(600 * (a + 1)); }
      if (!r || r.status === 404) break; if (!r.ok) throw new Error('ESI ' + r.status);
      pages = Number(r.headers.get('x-pages')) || 1; out.push(...await r.json()); } while (++page <= pages);
    return out.filter(o => o.location_id < 1e9 && SYS[o.system_id] && SYS[o.system_id][1] >= 0.45);   // NPC stations in high-sec
  })().catch(e => { books.delete(key); throw e; }));
  return books.get(key);
}
/* Match the cheapest sell orders of one station with the highest buy orders of another, unit by unit, and stop as soon as
   the next unit no longer meets the limits (min gain, min margin, max margin). Returns the steps, best first. */
function match(bookA, bookB, tax){
  const sa = bookA.map(o => ({ p:o.price, v:o.volume_remain })), sb = bookB.map(o => ({ p:o.price, v:o.volume_remain, mv:o.min_volume || 1 }));
  const steps = []; let i = 0, j = 0;
  while (i < sa.length && j < sb.length){
    const s = sa[i], b = sb[j], unit = b.p * (1 - tax) - s.p, m = unit / s.p * 100;
    if (S.maxM && m > S.maxM){ j++; continue; }   // a buy order this far above the rest is almost always bait: skip it
    if (unit < S.minU || m < S.minM) break;
    const n = Math.min(s.v, b.v);
    if (b.mv > n){ j++; continue; }   // its minimum volume is more than this sell order gives: left out, to stay on the safe side
    steps.push({ n, buy:s.p, sell:b.p, unit });
    s.v -= n; b.v -= n; if (!s.v) i++; if (!b.v) j++;
  }
  return steps;
}
// the first n units of the steps: cost, revenue before tax, gain after tax
function takeN(steps, n){ let q = 0, cost = 0, rev = 0, gain = 0; for (const st of steps){ const k = Math.min(st.n, n - q); if (k <= 0) break; q += k; cost += k * st.buy; rev += k * st.sell; gain += k * st.unit; } return { q, cost, rev, gain }; }
async function refine(route, say){
  const tax = S.tax / 100, seen = new Set(), list = [];
  for (const it of route.items) if (!seen.has(it.id)){ seen.add(it.id); list.push(it); }        // region-wide best gains first,
  for (const it of route.cands || []) if (!seen.has(it.id)){ seen.add(it.id); list.push(it); }   // then the best single orders
  const LIM = Math.min(list.length, 200), res = []; let next = 0, done = 0, fails = 0;
  const worker = async () => { while (next < LIM && res.length < 40){ const it = list[next++];
    try{ const [sells, buys] = await Promise.all([ordersOf(route.A.region, it.id, 'sell'), ordersOf(route.B.region, it.id, 'buy')]);
      const byLoc = (os, asc) => { const m = new Map(); for (const o of os){ if (!m.has(o.location_id)) m.set(o.location_id, []); m.get(o.location_id).push(o); } for (const b of m.values()) b.sort((x, y) => asc ? x.price - y.price : y.price - x.price); return m; };
      const A = byLoc(sells, true), B = byLoc(buys, false); let best = null;
      for (const [la, bookA] of A) for (const [lb, bookB] of B){
        if (bookB[0].price * (1 - tax) - bookA[0].price < S.minU) continue;
        const steps = match(bookA, bookB, tax); if (!steps.length) continue;
        const t = takeN(steps, Infinity);
        if (!best || t.gain > best.t.gain) best = { steps, t, la, lb, sa:bookA[0].system_id, sb:bookB[0].system_id }; }
      if (best && best.t.q >= S.minQ){ const { t } = best, unit = t.gain / t.q;
        res.push({ ...it, q:t.q, buyA:t.cost / t.q, sellB:t.rev / t.q, net:t.rev / t.q * (1 - tax), unit, m:unit / (t.cost / t.q) * 100, perM3:unit / it.vol, steps:best.steps, la:best.la, lb:best.lb, sysA:best.sa, sysB:best.sb, exact:true }); }
    }catch(e){ fails++; }
    say(++done, LIM); } };
  await Promise.all(Array.from({ length:6 }, worker));
  await nameStations(res.flatMap(x => [x.la, x.lb]));
  const dcache = new Map(); const dist = sy => { if (!dcache.has(sy)) dcache.set(sy, hsDist(sy)); return dcache.get(sy); };
  for (const x of res) x.jumps = dist(x.sysA).get(x.sysB) ?? null;
  // fill the cargo and the budget again, with the real prices: the best units of each item come first
  let cargo = S.cargo || Infinity, cash = (S.budget || 0) * 1e6 || Infinity; const exact = [];
  for (const x of res.filter(x => x.jumps != null).sort((a, b) => b.perM3 - a.perM3)){ if (cargo <= 0 || cash <= 0) break;
    let n = Math.floor(Math.min(x.q, cargo / x.vol)); while (n > 0 && takeN(x.steps, n).cost > cash) n = Math.floor(n * 0.9);   // what the money left can buy
    if (n < 1) continue; const t = takeN(x.steps, n), unit = t.gain / n;
    exact.push({ ...x, n, buyA:t.cost / n, sellB:t.rev / n, net:t.rev / n * (1 - tax), unit, m:unit / (t.cost / n) * 100 }); cargo -= n * x.vol; cash -= t.cost; }
  route.exact = exact.sort((a, b) => b.n * b.unit - a.n * a.unit); route.refined = true; route.fails = fails; route.tried = Math.min(LIM, next);
  route.exactProfit = exact.reduce((m, x) => m + x.n * x.unit, 0); route.exactSpent = exact.reduce((m, x) => m + x.n * x.buyA, 0);
}
const stNames = new Map();
async function nameStations(ids){
  const need = [...new Set(ids)].filter(i => !stNames.has(i)); if (!need.length) return;
  try{ const r = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(need.slice(0, 900)) }); if (r.ok) for (const x of await r.json()) stNames.set(x.id, x.name); }catch(e){}
}
const effProfit = r => r.refined ? r.exactProfit : r.profit;
// checked routes with a real deal first, then the ones not checked yet (region-wide guess), then the checked empty ones (hidden)
const grp = r => S.scope !== 'regions' ? 0 : r.refined ? (r.exact.length ? 0 : 2) : 1;
const byRank = (a, b) => grp(a) - grp(b) || effProfit(b) - effProfit(a);

let ROUTES = [], PICK = -1;
const mname = m => esc(m.short);
let SHOW_R = 12, SHOW_L = 15;
const short = n => String(n || '').replace(/ - .*$/, '').replace(/\s+(Moon|Planet)\s.*$/, ' ').trim() || n;   // "Jita IV - Moon 4 - Caldari Navy Assembly Plant" -> "Jita IV"
function render(){
  const out = $('#out');
  if (!ROUTES.length){ out.innerHTML = '<div class="empty"><h3>No route with these limits</h3><p>Lower the minimum margin or the minimum profit per unit, or raise the share of the volume.</p></div>'; return; }
  const dead = r => r.refined && !r.exact.length;   // checked in the real books: nothing left. Hidden
  const live = ROUTES.filter(r => !dead(r)), nDead = ROUTES.length - live.length;
  if (!live.length && !CHECKING){ out.innerHTML = `<div class="empty"><h3>No route with these limits</h3><p>${nDead} route${nDead > 1 ? 's' : ''} looked good on the region-wide prices, but none stays above your limits at the real orders of the high-sec NPC stations. Lower the minimum margin or the minimum profit per unit.</p></div><div id="detail"></div>`; if (PICK >= 0) detail(ROUTES[PICK]); return; }
  const reg = S.scope === 'regions', best = ROUTES[0], rows = live.slice(0, SHOW_R);
  out.innerHTML = `<div class="how"><b>How it works.</b> You <u>buy</u> items in one market, carry them to another, and <u>sell them straight</u> to the people who already want them (their buy orders): no waiting. The <b>gain</b> is what is left after the sales tax, for one full cargo. Each line below is a <b>route</b>: the best one is on top. <b>Click a line</b> to see what to buy.</div>
    <p class="dim" style="font-size:12px;margin:0 0 6px">Prices read at ${new Date().toLocaleTimeString()}. ${reg ? 'Lines with ✓ are checked in the real orders of the high-sec NPC stations; lines with ? are a region-wide guess: click one to check it (a few seconds).' : ''}</p>
    <div class="tw"><table class="compact"><thead><tr><th title="Buy in the first market, sell in the second">Route (buy in → sell in)</th><th class="r" title="Money gained for one full cargo, after tax">Gain per trip (ISK)</th><th class="r" title="Gain divided by the money you put in">Return on money</th><th class="r" title="Money to spend buying the cargo">Money to put in (ISK)</th>${reg ? '' : '<th class="r" title="Gate jumps in high-sec">Jumps</th>'}</tr></thead><tbody>
    ${rows.map(r => { const i = ROUTES.indexOf(r), p = r.refined ? r.exactProfit : r.profit; return `<tr class="rt${i === PICK ? ' on' : ''}" data-r="${i}"><td><b>${mname(r.A)} → ${mname(r.B)}</b>${r.refined ? ' <span class="good" title="Exact stations found">✓</span>' : r.busy ? ' <span class="dim" title="Looking at the real orders">…</span>' : reg ? ' <span class="dim" title="Region-wide guess: click to check it in the real orders">?</span>' : ''}</td><td class="r num good"><b>${isk(p)}</b></td><td class="r num">${(r.refined ? r.exactSpent : r.spent) ? (p / ((r.refined ? r.exactSpent : r.spent) || 1) * 100).toFixed(1) : 0} %</td><td class="r num">${isk(r.refined ? r.exactSpent : r.spent)}</td>${reg ? '' : `<td class="r num">${r.jumps == null ? '—' : r.jumps}</td>`}</tr>`; }).join('')}
    </tbody></table></div>${nDead ? `<p class="dim" style="font-size:12px">${nDead} route${nDead > 1 ? 's' : ''} hidden: nothing real at the high-sec NPC stations.</p>` : ''}${live.length > SHOW_R ? `<p><button type="button" class="small" id="moreR">Show ${Math.min(12, live.length - SHOW_R)} more routes</button></p>` : ''}<div id="detail"></div>`;
  out.querySelectorAll('[data-r]').forEach(tr => tr.onclick = () => pick(Number(tr.dataset.r)));
  const mr = $('#moreR'); if (mr) mr.onclick = () => { SHOW_R += 12; render(); };
  if (PICK >= 0) detail(ROUTES[PICK]);
}
async function pick(i){
  const r = ROUTES[i]; if (!r) return; PICK = i; SHOW_L = 15; render();
  document.getElementById('detail').scrollIntoView({ behavior:'smooth', block:'nearest' });
  if (S.scope === 'regions' && !r.refined && !r.busy){
    r.busy = true; const say = (n, t) => { const e = $('#refSt'); if (e) e.textContent = `Looking at the real orders… ${n} / ${t}`; };
    const d = $('#detail'); if (d) d.insertAdjacentHTML('afterbegin', '<p class="dim" id="refSt">Looking at the real orders…</p>');
    try{ await refine(r, say); }catch(e){ toast(e.message, true); }
    r.busy = false;
    const cur = ROUTES[PICK]; ROUTES.sort(byRank); PICK = ROUTES.indexOf(cur); if (PICK >= SHOW_R && grp(cur) < 2) SHOW_R = PICK + 1;   // re-ranked with the real figures; the picked route stays picked
    render();
  } else if (S.scope === 'regions' && r.busy){ /* already looking */ }
}
function detail(r){
  const d = $('#detail'), reg = S.scope === 'regions';
  if (reg && !r.refined){ d.innerHTML = '<p class="dim" id="refSt">Looking at the real orders…</p>'; return; }
  const rows = reg ? r.exact : r.load, profit = reg ? r.exactProfit : r.profit, spent = rows.reduce((m, x) => m + x.n * x.buyA, 0), used = rows.reduce((m, x) => m + x.n * x.vol, 0);
  const multibuy = rows.map(x => `${x.name} ${x.n}`).join('\n');
  if (!rows.length){ d.innerHTML = `<h3 class="sub">${mname(r.A)} → ${mname(r.B)}</h3><div class="empty"><h3>No real deal found on this route</h3><p>The region-wide prices looked good, but at the real orders of the high-sec NPC stations nothing stays above your minimum margin and gain (the best prices were in structures, in low-sec, or on very thin orders)${r.fails ? `, and ${r.fails} lookup${r.fails > 1 ? 's' : ''} failed` : ''}. Tried ${r.tried || 0} items. It is now hidden from the list; try another route.</p></div>`; return; }
  const shown = rows.slice(0, SHOW_L);
  d.innerHTML = `<h3 class="sub">What to do: ${mname(r.A)} → ${mname(r.B)}</h3>
    <ol class="steps2"><li><b>Buy</b> the ${rows.length} items below in <b>${mname(r.A)}</b>: about <b>${isk(spent)} ISK</b>, taking <b>${fmt(used)} m³</b> of cargo.</li><li><b>Fly</b> to <b>${mname(r.B)}</b>${reg ? ' (the number of jumps is on each line)' : r.jumps != null ? ` (${r.jumps} jumps in high-sec)` : ''}.</li><li><b>Sell</b> them straight to the existing buy orders. After the tax you gain about <b class="good">${isk(profit)} ISK</b>.</li></ol>
    <div class="kpis"><div><small>Gain</small><b class="good">${isk(profit)} ISK</b></div><div><small>Money to put in</small><b>${isk(spent)} ISK</b></div><div><small>Cargo space</small><b>${fmt(used)} m³</b></div><div><small>Different items</small><b>${rows.length}</b></div><div style="flex:0 0 auto;align-self:center"><button type="button" class="small" id="cpAll">Copy the shopping list</button></div></div>
    <div class="tw"><table class="compact"><thead><tr><th>Item</th><th class="r" title="How many to buy">How many</th>${reg ? '<th title="Station where to buy">Buy in</th>' : ''}<th class="r" title="Price paid for each">Buy price each</th>${reg ? '<th title="Station where to sell (and jumps from the buying station)">Sell in</th>' : ''}<th class="r" title="Price received for each, before tax">Sell price each</th><th class="r" title="Gain divided by the price paid, after the sales tax">Margin</th><th class="r" title="Total gain on this line, after tax">Gain (ISK)</th></tr></thead><tbody>
    ${shown.map(x => `<tr><td class="nm" title="${esc(x.name)}"><img class="ico" src="https://images.evetech.net/types/${x.id}/icon?size=32" width="20" height="20" alt="" loading="lazy"><b>${esc(x.name)}</b> <button type="button" class="small ghost" data-cp="${esc(x.name)}" title="Copy the name">⧉</button></td><td class="r num">${fmt(x.n)}</td>${reg ? `<td class="dim" title="${esc(stNames.get(x.la) || '')}">${esc(short(stNames.get(x.la) || x.la))}</td>` : ''}<td class="r num">${isk(x.buyA)}</td>${reg ? `<td class="dim" title="${esc(stNames.get(x.lb) || '')}">${esc(short(stNames.get(x.lb) || x.lb))}${x.jumps != null ? ` <span title="Jumps in high-sec">· ${x.jumps} j</span>` : ''}</td>` : ''}<td class="r num">${isk(x.sellB)}</td><td class="r num good">${x.m.toFixed(0)} %</td><td class="r num" title="${isk(x.unit)} per unit"><b>${isk(x.n * x.unit)}</b></td></tr>`).join('')}
    </tbody></table></div>
    ${rows.length > shown.length ? `<p><button type="button" class="small" id="moreL">Show ${Math.min(15, rows.length - shown.length)} more items (${rows.length - shown.length} left)</button></p>` : ''}
    <p class="dim" style="font-size:12px">${reg ? 'Real averages for the quantity, from the order books of the NPC stations in high-sec (structures left out).' : 'Prices are the best 5 % of the volume of each side.'} Hover a column title or a line for more details. Check the prices in game before you buy: they move.</p>`;
  $('#cpAll').onclick = () => navigator.clipboard.writeText(multibuy).then(() => toast('Shopping list copied'), () => toast('Copy not allowed', true));
  const ml = $('#moreL'); if (ml) ml.onclick = () => { SHOW_L += 15; detail(r); };
  d.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.cp).then(() => toast('Copied: ' + b.dataset.cp)));
}

// regions: the region-wide prices are only a first guess (they mix low-sec, null-sec and structures), so the best routes are
// checked in the real order books right away, until 5 of them hold a real deal; the empty ones are hidden
let CHECKING = false;
async function checkTop(st, bar){
  CHECKING = true; let ok = 0, tried = 0;
  try{
    for (let k = 0; k < 12 && ok < 5; k++){
      const r = ROUTES.find(x => !x.refined && !x.busy); if (!r) break;
      tried++; r.busy = true; render();
      st.textContent = `Checking the real orders: route ${tried}…`;
      try{ await refine(r, (n, t) => { bar.style.width = Math.round(n / t * 100) + '%'; }); }catch(e){ r.refined = true; r.exact = []; r.exactProfit = r.exactSpent = 0; }
      r.busy = false; if (r.exact.length) ok++;
      const cur = ROUTES[PICK]; ROUTES.sort(byRank); PICK = cur ? ROUTES.indexOf(cur) : -1; render();
    }
  } finally { CHECKING = false; }
  const live = ROUTES.filter(r => !(r.refined && !r.exact.length)).length;
  st.textContent = live + ' route' + (live === 1 ? '' : 's'); render();
  if (PICK < 0 && live) pick(0);   // the best checked route
}

// ---- go
async function go(){
  readForm();
  const mk = marketsNow();
  if (mk.length < 2) return toast('Tick at least two markets', true);
  const st = $('#st'), pb = $('#pb'), bar = pb.firstElementChild; $('#go').disabled = true; pb.hidden = false; bar.style.width = '0';
  try{
    await loadStatic();
    const cats = new Set(S.cats);
    const ids = TYPES.filter(r => r[6] > 0 && GROUPS[r[5]] && cats.has(GROUPS[r[5]][1])).map(r => r[0]);
    let done = 0; const total = mk.length * Math.ceil(ids.length / 200);
    st.textContent = `Reading ${ids.length} items in ${mk.length} markets…`;
    for (const m of mk){ market[m.key] = null; }
    await Promise.all(mk.map(async m => { market[m.key] = await fetchMkt(m, ids, () => { done++; bar.style.width = Math.round(done / total * 100) + '%'; st.textContent = `Reading the markets… ${done} / ${total}`; }); }));
    ROUTES = analyse(); PICK = -1; render(); st.textContent = ROUTES.length + ' route' + (ROUTES.length === 1 ? '' : 's');
    if (S.scope === 'regions') await checkTop(st, bar);
    else if (ROUTES.length) pick(0);
  }catch(e){ st.textContent = ''; toast(e.message, true); }
  $('#go').disabled = false; pb.hidden = true;
}

// ---- setup
function drawMarkets(){
  const box = $('#hubs');
  if (S.scope === 'hubs'){ box.className = 'hubs'; box.innerHTML = HUBS.map(h => `<label><input type="checkbox" value="${h.k}"${S.hubs.includes(h.k) ? ' checked' : ''}>${h.short}</label>`).join(''); $('#mkLbl').textContent = 'Hubs to compare (the station of each hub)'; return; }
  $('#mkLbl').textContent = 'Regions to compare (all their high-sec stations)';
  box.className = 'cats2'; box.style.maxHeight = '190px';
  box.innerHTML = REGIONS.map(r => `<label><input type="checkbox" value="${r.id}"${S.regs.includes(r.id) ? ' checked' : ''}>${esc(r.name)}${HUB_REGIONS.includes(r.id) ? ' <span class="dim">hub</span>' : ''}</label>`).join('');
}
(async function setup(){
  try{ await loadStatic(); }catch(e){ toast(e.message, true); return; }
  if (!S.regs) S.regs = REGIONS.map(r => r.id);
  $('#scope').value = S.scope; drawMarkets();
  $('#scope').onchange = () => { S.scope = $('#scope').value; saveS(); drawMarkets(); };
  $('#regAll').onclick = () => { document.querySelectorAll('#hubs input').forEach(i => i.checked = true); };
  $('#regNone').onclick = () => { document.querySelectorAll('#hubs input').forEach(i => i.checked = false); };
  $('#regHub').onclick = () => { document.querySelectorAll('#hubs input').forEach(i => { i.checked = S.scope === 'hubs' || HUB_REGIONS.includes(Number(i.value)); }); };
  for (const k of ['tax', 'minM', 'maxM', 'minU', 'cargo', 'budget', 'share', 'minQ']) $('#' + k).value = S[k];
  $('#nameQ').value = S.nameQ;
  const have = {}; for (const r of TYPES) if (r[6] > 0 && GROUPS[r[5]]) have[GROUPS[r[5]][1]] = (have[GROUPS[r[5]][1]] || 0) + 1;
  const skip = new Set([9, 91, 16, 2118]);   // blueprints, skins, skills, sequence binders: not worth carrying by default
  if (!S.cats) S.cats = Object.keys(have).map(Number).filter(c => !skip.has(c));
  $('#cats').innerHTML = Object.keys(have).map(Number).sort((a, b) => String(CATS[a]).localeCompare(String(CATS[b]))).map(c => `<label><input type="checkbox" value="${c}"${S.cats.includes(c) ? ' checked' : ''}>${esc(CATS[c] || c)}</label>`).join('');
  $('#go').onclick = go;
})();
})();
