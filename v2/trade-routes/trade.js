(() => {
'use strict';
/* Trade routes between the five hubs, by direct sale: buy at the sell orders of A, sell into the buy orders of B.
   Prices and volumes: Fuzzwork market aggregates (one station each). Distances: high-sec gates only. */
const HUBS = [
  { k:'jita', short:'Jita', station:60003760, sys:30000142 },
  { k:'amarr', short:'Amarr', station:60008494, sys:30002187 },
  { k:'dodixie', short:'Dodixie', station:60011866, sys:30002659 },
  { k:'rens', short:'Rens', station:60004588, sys:30002510 },
  { k:'hek', short:'Hek', station:60005686, sys:30002053 },
];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
const isk = n => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e9 ? (a / 1e9).toFixed(2) + ' B' : a >= 1e6 ? (a / 1e6).toFixed(2) + ' M' : a >= 1e3 ? (a / 1e3).toFixed(1) + ' k' : a.toFixed(0)); };
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }

let TYPES = null, GATES = null, SYS = null, CATS = {}, GROUPS = {};
async function loadStatic(){
  if (TYPES) return;
  const [t, g, s] = await Promise.all(['types', 'gates', 'sys'].map(f => fetch(`../../appraisal/data/${f}.json`).then(r => { if (!r.ok) throw new Error('Data file ' + f); return r.json(); })));
  TYPES = t.t; GROUPS = t.g; CATS = t.c; GATES = g; SYS = s;
}
// high-sec jumps between two systems (gates through low/null excluded)
const hs = id => SYS[id] && SYS[id][1] >= 0.45;
function hsDist(a){
  const d = new Map([[a, 0]]); let ring = [a];
  for (let i = 0; ring.length && i < 80; i++){ const nx = []; for (const s of ring) for (const t of (GATES[s] || []).slice(1)) if (!d.has(t) && hs(t)){ d.set(t, i + 1); nx.push(t); } ring = nx; }
  return d;
}

// ---- settings
const S = Object.assign({ hubs:['jita', 'amarr', 'dodixie', 'rens', 'hek'], tax:3.6, minM:15, maxM:300, minU:100000, cargo:60000, budget:2000, share:25, minQ:3, nameQ:'', cats:null }, store.get('trade.s', {}));
const saveS = () => store.set('trade.s', S);
function readForm(){
  S.hubs = [...document.querySelectorAll('#hubs input:checked')].map(i => i.value);
  for (const k of ['tax', 'minM', 'maxM', 'minU', 'cargo', 'budget', 'share', 'minQ']) S[k] = Number($('#' + k).value) || 0;
  S.nameQ = $('#nameQ').value.trim(); S.cats = [...document.querySelectorAll('#cats input:checked')].map(i => Number(i.value)); saveS();
}

// ---- market data
const market = {};   // hub k -> { type id -> { sell, sellVol, buy, buyVol } }
async function fetchHub(h, ids, onStep){
  const out = {}; const chunks = []; for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
  let next = 0;
  const worker = async () => { while (next < chunks.length){ const c = chunks[next++];
    let r = null; for (let a = 0; a < 3 && !(r && r.ok); a++){ try{ r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?station=${h.station}&types=${c.join(',')}`); }catch(e){ r = null; } if (!r || !r.ok) await new Promise(z => setTimeout(z, 800 * (a + 1))); }
    if (!r || !r.ok) throw new Error('Fuzzwork did not answer for ' + h.short);
    const j = await r.json();
    for (const k in j){ const x = j[k], so = Number(x.sell.orderCount) || 0, bo = Number(x.buy.orderCount) || 0;
      out[k] = { sell: so ? (Number(x.sell.percentile) || Number(x.sell.min) || 0) : 0, sellVol:Number(x.sell.volume) || 0, buy: bo ? (Number(x.buy.percentile) || Number(x.buy.max) || 0) : 0, buyVol:Number(x.buy.volume) || 0 }; }
    onStep(); } };
  await Promise.all(Array.from({ length:4 }, worker));
  return out;
}

// ---- analysis
function analyse(){
  const tax = S.tax / 100, nameQ = S.nameQ.toLowerCase(), cats = new Set(S.cats), routes = [];
  const info = new Map(TYPES.map(r => [r[0], r]));
  for (const A of HUBS) for (const B of HUBS){ if (A === B || !S.hubs.includes(A.k) || !S.hubs.includes(B.k)) continue;
    const ma = market[A.k], mb = market[B.k]; if (!ma || !mb) continue;
    const items = [];
    for (const id in ma){ const a = ma[id], b = mb[id]; if (!b || !a.sell || !b.buy) continue;
      const row = info.get(Number(id)); if (!row) continue;
      if (nameQ && !row[1].toLowerCase().includes(nameQ)) continue;
      const net = b.buy * (1 - tax), unit = net - a.sell, m = unit / a.sell * 100;
      if (unit < S.minU || m < S.minM || (S.maxM && m > S.maxM)) continue;
      let q = Math.floor(Math.min(a.sellVol, b.buyVol) * S.share / 100); if (q < S.minQ) continue;
      const vol = row[4] || 0.01; items.push({ id:Number(id), name:row[1], buyA:a.sell, sellB:b.buy, net, unit, m, q, vol, perM3:unit / vol, availA:a.sellVol, availB:b.buyVol }); }
    // fill the cargo and the budget: best profit per m3 first
    let cargo = S.cargo || Infinity, cash = (S.budget || 0) * 1e6 || Infinity, profit = 0, spent = 0, used = 0; const load = [];
    for (const it of items.sort((x, y) => y.perM3 - x.perM3)){ if (cargo <= 0 || cash <= 0) break;
      const n = Math.floor(Math.min(it.q, cargo / it.vol, cash / it.buyA)); if (n < 1) continue;
      load.push({ ...it, n }); cargo -= n * it.vol; cash -= n * it.buyA; profit += n * it.unit; spent += n * it.buyA; used += n * it.vol; }
    if (!items.length) continue;
    const d = hsDist(A.sys).get(B.sys);
    routes.push({ A, B, items:items.sort((x, y) => y.unit * y.q - x.unit * x.q), load, profit, spent, used, jumps:d == null ? null : d });
  }
  return routes.sort((a, b) => b.profit - a.profit);
}

let ROUTES = [], PICK = -1;
function render(){
  const out = $('#out');
  if (!ROUTES.length){ out.innerHTML = '<div class="empty"><h3>No route with these limits</h3><p>Lower the minimum margin or the minimum profit per unit, or raise the share of the volume.</p></div>'; return; }
  out.innerHTML = `<div class="dim" style="font-size:12.5px;margin-bottom:8px">Each line: one trip with the cargo and budget you set. Data read at ${new Date(Date.now()).toLocaleTimeString()}.</div>
    <div class="tw"><table><thead><tr><th>Route</th><th class="r">Jumps (high-sec)</th><th class="r">Items</th><th class="r">Cargo used</th><th class="r">Invested</th><th class="r">Profit per trip</th><th class="r" title="Profit per trip divided by invested ISK">Return</th><th class="r">Profit / jump</th></tr></thead><tbody>
    ${ROUTES.map((r, i) => `<tr class="rt${i === PICK ? ' on' : ''}" data-r="${i}"><td><b>${esc(r.A.short)} → ${esc(r.B.short)}</b></td><td class="r num">${r.jumps == null ? '<span class="dim" title="No high-sec-only path">—</span>' : r.jumps}</td><td class="r num">${r.items.length}</td><td class="r num">${fmt(r.used)} m³</td><td class="r num">${isk(r.spent)}</td><td class="r num good"><b>${isk(r.profit)}</b></td><td class="r num">${r.spent ? (r.profit / r.spent * 100).toFixed(1) : 0} %</td><td class="r num">${r.jumps ? isk(r.profit / r.jumps) : '—'}</td></tr>`).join('')}
    </tbody></table></div><div id="detail"></div>`;
  out.querySelectorAll('[data-r]').forEach(tr => tr.onclick = () => { PICK = Number(tr.dataset.r); render(); document.getElementById('detail').scrollIntoView({ behavior:'smooth', block:'nearest' }); });
  if (PICK >= 0) detail(ROUTES[PICK]);
}
function detail(r){
  const d = $('#detail');
  const multibuy = r.load.map(x => `${x.name} ${x.n}`).join('\n');
  d.innerHTML = `<h3 class="sub">${esc(r.A.short)} → ${esc(r.B.short)}: the load</h3>
    <div class="cats"><span>Profit<b>${isk(r.profit)}</b></span><span>Invested<b>${isk(r.spent)}</b></span><span>Cargo<b>${fmt(r.used)} / ${S.cargo ? fmt(S.cargo) : '∞'} m³</b></span><span>Lines<b>${r.load.length}</b></span></div>
    <div style="margin-bottom:8px"><button type="button" class="small" id="cpAll">Copy the shopping list (name, quantity)</button></div>
    <div class="tw"><table><thead><tr><th>Item</th><th class="r">Quantity</th><th class="r">Buy at ${esc(r.A.short)}</th><th class="r">Sell at ${esc(r.B.short)}</th><th class="r" title="After the sales tax">Margin</th><th class="r">Profit / unit</th><th class="r">m³ / unit</th><th class="r">Profit</th><th class="r" title="Total of the orders on each side">In the market (buy / sell)</th></tr></thead><tbody>
    ${r.load.sort((a, b) => b.n * b.unit - a.n * a.unit).map(x => `<tr><td><b>${esc(x.name)}</b> <button type="button" class="small ghost" data-cp="${esc(x.name)}" title="Copy the name">⧉</button></td><td class="r num">${fmt(x.n)}</td><td class="r num">${isk(x.buyA)}</td><td class="r num">${isk(x.sellB)}</td><td class="r num good">${x.m.toFixed(1)} %</td><td class="r num">${isk(x.unit)}</td><td class="r num">${x.vol >= 100 ? fmt(x.vol) : x.vol}</td><td class="r num"><b>${isk(x.n * x.unit)}</b></td><td class="r num dim">${fmt(x.availA)} / ${fmt(x.availB)}</td></tr>`).join('')}
    </tbody></table></div>
    ${r.items.length > r.load.length ? `<p class="dim" style="font-size:12.5px">${r.items.length - r.load.length} more item${r.items.length - r.load.length > 1 ? 's' : ''} pay but do not fit in the cargo or the budget.</p>` : ''}`;
  $('#cpAll').onclick = () => navigator.clipboard.writeText(multibuy).then(() => toast('Shopping list copied'), () => toast('Copy not allowed', true));
  d.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.cp).then(() => toast('Copied: ' + b.dataset.cp)));
}

// ---- go
async function go(){
  readForm();
  if (S.hubs.length < 2) return toast('Tick at least two hubs', true);
  const st = $('#st'), pb = $('#pb'), bar = pb.firstElementChild; $('#go').disabled = true; pb.hidden = false; bar.style.width = '0';
  try{
    await loadStatic();
    const cats = new Set(S.cats);
    const ids = TYPES.filter(r => r[6] > 0 && GROUPS[r[5]] && cats.has(GROUPS[r[5]][1])).map(r => r[0]);
    const hubs = HUBS.filter(h => S.hubs.includes(h.k)); let done = 0; const total = hubs.length * Math.ceil(ids.length / 200);
    st.textContent = `Reading ${ids.length} items in ${hubs.length} hubs…`;
    for (const h of hubs){ market[h.k] = null; }
    await Promise.all(hubs.map(async h => { market[h.k] = await fetchHub(h, ids, () => { done++; bar.style.width = Math.round(done / total * 100) + '%'; st.textContent = `Reading the markets… ${done} / ${total}`; }); }));
    ROUTES = analyse(); PICK = ROUTES.length ? 0 : -1; render(); st.textContent = ROUTES.length + ' route' + (ROUTES.length === 1 ? '' : 's');
  }catch(e){ st.textContent = ''; toast(e.message, true); }
  $('#go').disabled = false; pb.hidden = true;
}

// ---- setup
(async function setup(){
  $('#hubs').innerHTML = HUBS.map(h => `<label><input type="checkbox" value="${h.k}"${S.hubs.includes(h.k) ? ' checked' : ''}>${h.short}</label>`).join('');
  for (const k of ['tax', 'minM', 'maxM', 'minU', 'cargo', 'budget', 'share', 'minQ']) $('#' + k).value = S[k];
  $('#nameQ').value = S.nameQ;
  try{ await loadStatic(); }catch(e){ toast(e.message, true); return; }
  const have = {}; for (const r of TYPES) if (r[6] > 0 && GROUPS[r[5]]) have[GROUPS[r[5]][1]] = (have[GROUPS[r[5]][1]] || 0) + 1;
  const skip = new Set([9, 91, 16, 2118]);   // blueprints, skins, skills, sequence binders: not worth carrying by default
  if (!S.cats) S.cats = Object.keys(have).map(Number).filter(c => !skip.has(c));
  $('#cats').innerHTML = Object.keys(have).map(Number).sort((a, b) => String(CATS[a]).localeCompare(String(CATS[b]))).map(c => `<label><input type="checkbox" value="${c}"${S.cats.includes(c) ? ' checked' : ''}>${esc(CATS[c] || c)}</label>`).join('');
  $('#go').onclick = go;
})();
})();
