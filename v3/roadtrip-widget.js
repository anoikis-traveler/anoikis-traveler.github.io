/* =====================================================================
   ANOIKIS TRAVELER · ISK ROAD TRIP (widget de la carte, section ISK du dock)
   « Tournée des popottes » : lit les marchés des régions choisies, trouve les
   affaires (acheter aux ordres de vente d'une station, revendre aux ordres
   d'achat d'une autre), puis cherche une suite de stations où, à chaque arrêt,
   on vend ce qu'on transporte et on achète pour les arrêts suivants.
   1. Agrégats Fuzzwork par région (deviner les objets intéressants) ;
   2. carnets d'ordres ESI (la vérité), stations NPC des systèmes autorisés
      (HS / LS / NS, jamais le W-space ni Pochven) ;
   3. affaires station → station (unité par unité, soute et budget) ;
   4. recherche en faisceau (beam search) des tournées : à chaque étape on ajoute
      une station ; la soute et l'argent immobilisé sont comptés tronçon par
      tronçon (un objet occupe la soute de l'arrêt d'achat à l'arrêt de vente).
   Sauts : galaxy-data.js, par les portes des systèmes autorisés.
   Clic droit sur une station : menu Set destination de la carte (AnoikisBridge.nodeMenu).
   Réglages : localStorage « anoikis.roadtrip ».
   ===================================================================== */
(function(){
  'use strict';
  const box = document.querySelector('[data-wid="roadtrip"]');
  if (!box || !window.ANOIKIS_GALAXY) return;
  const ESI = 'https://esi.evetech.net/latest';
  const B = () => window.AnoikisBridge || null;
  const $ = s => box.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const isk = n => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e9 ? (a / 1e9).toFixed(2) + ' B' : a >= 1e6 ? (a / 1e6).toFixed(2) + ' M' : a >= 1e3 ? (a / 1e3).toFixed(1) + ' k' : a.toFixed(0)); };
  const toast = (m, e) => { const b = B(); if (b) b.toast(m, e); };
  const sleep = ms => new Promise(z => setTimeout(z, ms));
  const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };

  /* ---------- Carte du k-space (galaxy-data.js) ---------- */
  const G = window.ANOIKIS_GALAXY, NAMES = G.n.split('|'), IDX = new Map(), BYNAME = new Map();
  G.id.forEach((id, i) => { IDX.set(id, i); BYNAME.set(NAMES[i].toLowerCase(), id); });
  const NB = new Map(); for (let k = 0; k < G.g.length; k += 2){ const a = G.id[G.g[k]], b = G.id[G.g[k + 1]]; (NB.get(a) || NB.set(a, []).get(a)).push(b); (NB.get(b) || NB.set(b, []).get(b)).push(a); }
  const POCHVEN = 10000070;
  const secOf = sy => IDX.has(sy) ? G.sec[IDX.get(sy)] : null, nameOf = sy => IDX.has(sy) ? NAMES[IDX.get(sy)] : 'system ' + sy;
  const regionOf = sy => IDX.has(sy) ? G.regions[G.r[IDX.get(sy)]][4] : 0;
  const secColor = v => v == null ? 'var(--dim)' : v >= 0.45 ? (v >= 0.75 ? '#5fb8f2' : '#5fd68a') : v > 0 ? '#f2a74b' : '#ef5a5a';
  const secTxt = v => v == null ? '' : (v > 0 && v < 0.05 ? 0.1 : Math.round(v * 10) / 10).toFixed(1);
  const secCls = v => v >= 0.45 ? 'hs' : v > 0 ? 'ls' : 'ns';
  const REGIONS = G.regions.filter(r => r[4] < 11000000 && r[4] !== POCHVEN).map(r => ({ id:r[4], name:r[0] })).sort((a, b) => a.name.localeCompare(b.name));
  const HUB_REGIONS = [10000002, 10000043, 10000032, 10000030, 10000042];   // The Forge, Domain, Sinq Laison, Heimatar, Metropolis

  /* ---------- Réglages ---------- */
  const CFG = Object.assign({ regs:HUB_REGIONS.slice(), sec:['hs'], minM:8, minU:20000, tax:3.37, cargo:30000, budget:500, stops:6, maxJ:40, maxLeg:12, maxM:300,
    start:'', fromMe:false, loop:false, ships:true, sort:'gpj' }, store.get('anoikis.roadtrip', {}));
  const saveCfg = () => store.set('anoikis.roadtrip', CFG);
  const allowedSec = sy => { const v = secOf(sy); if (v == null || sy >= 31000000 || regionOf(sy) === POCHVEN) return false; return CFG.sec.includes(secCls(v)); };

  /* ---------- Formulaire ---------- */
  box.querySelector('.rt').innerHTML = `
    <div class="mm-form">
      <details class="mm-regs"><summary>Regions <b id="rtRegN"></b></summary>
        <div class="mm-rbtn"><button type="button" class="small" data-rrg="hub">Trade hub regions</button><button type="button" class="small" data-rrg="all">All</button><button type="button" class="small" data-rrg="none">None</button></div>
        <div class="mm-rlist" id="rtRegList"></div>
      </details>
      <span class="mm-lbl">Security of the systems</span>
      <div class="mm-seg" role="group" aria-label="Security of the systems"><button type="button" data-rsec="hs" title="High-sec stations and gates">High-sec</button><button type="button" data-rsec="ls" title="Low-sec stations and gates">Low-sec</button><button type="button" data-rsec="ns" title="Null-sec stations and gates (wormhole space and Pochven are always left out)">Null-sec</button></div>
      <span class="mm-lbl">Start</span>
      <label class="f"><input id="rtStart" placeholder="Any system (best start)" autocomplete="off" spellcheck="false" aria-label="System where the trip starts"></label>
      <label class="mm-chk"><input type="checkbox" id="rtFromMe"> Start from where I am</label>
      <label class="mm-chk"><input type="checkbox" id="rtLoop"> Come back to the start at the end</label>
      <div class="mm-grid">
        <label class="f">Cargo (m³)<input id="rtCargo" type="number" min="0" step="1000"></label>
        <label class="f">Budget (M ISK)<input id="rtBudget" type="number" min="0" step="50"></label>
        <label class="f" title="Stations where you stop to buy or sell">Max stops<input id="rtStops" type="number" min="2" max="10" step="1"></label>
        <label class="f" title="Gate jumps of the whole trip">Max jumps (trip)<input id="rtMaxJ" type="number" min="1" step="1"></label>
        <label class="f" title="Gate jumps between two stops">Max jumps / leg<input id="rtMaxLeg" type="number" min="0" step="1"></label>
        <label class="f">Sales tax (%)<input id="rtTax" type="number" min="0" max="15" step="0.01"></label>
        <label class="f">Min margin (%)<input id="rtMinM" type="number" min="0" step="1"></label>
        <label class="f">Min gain per unit (ISK)<input id="rtMinU" type="number" min="0" step="1000"></label>
      </div>
      <details class="mm-more"><summary>More</summary>
        <label class="f" title="A margin this high is almost always bait (a stray order): left out">Max margin (%)<input id="rtMaxM" type="number" min="0" step="10"></label>
      </details>
      <label class="mm-chk" title="Ships are counted at their packaged volume"><input type="checkbox" id="rtShips"> Include ships</label>
      <div class="row"><button type="button" class="primary" id="rtGo">Plan the road trip</button><span class="dim" id="rtSay"></span></div>
      <div class="mm-bar" id="rtBar" hidden><i></i></div>
    </div>
    <div class="mm-out" id="rtOut" aria-live="polite"><div class="note">
      <p>A trading tour: the tool reads the markets of the regions you pick, finds what to buy at the sell orders of one station and sell straight into the buy orders of another, then chains the stations into one trip. At each stop you sell what you carry for that station and buy for the next ones.</p>
      <p>Your cargo and your budget are counted leg by leg: an item takes room from the stop where you buy it to the stop where you sell it, and the money comes back when you sell.</p>
      <p>Set your cargo, budget, stops and jumps, then <b>Plan the road trip</b>. NPC stations only. <b>Right-click a station</b> to set the route there.</p></div></div>`;

  function drawForm(){
    $('#rtRegList').innerHTML = REGIONS.map(r => `<label><input type="checkbox" value="${r.id}"${CFG.regs.includes(r.id) ? ' checked' : ''}>${esc(r.name)}${HUB_REGIONS.includes(r.id) ? ' <span class="dim">hub</span>' : ''}</label>`).join('');
    regCount();
    box.querySelectorAll('[data-rsec]').forEach(b => b.setAttribute('aria-pressed', String(CFG.sec.includes(b.dataset.rsec))));
    const v = { rtCargo:CFG.cargo, rtBudget:CFG.budget, rtStops:CFG.stops, rtMaxJ:CFG.maxJ, rtMaxLeg:CFG.maxLeg, rtTax:CFG.tax, rtMinM:CFG.minM, rtMinU:CFG.minU, rtMaxM:CFG.maxM, rtStart:CFG.start };
    for (const k in v) $('#' + k).value = v[k];
    $('#rtFromMe').checked = !!CFG.fromMe; $('#rtLoop').checked = !!CFG.loop; $('#rtShips').checked = CFG.ships !== false;
    $('#rtStart').disabled = !!CFG.fromMe;
  }
  function regCount(){ $('#rtRegN').textContent = box.querySelectorAll('#rtRegList input:checked').length + ' / ' + REGIONS.length; }
  function readForm(){
    CFG.regs = [...box.querySelectorAll('#rtRegList input:checked')].map(i => Number(i.value));
    const num = (id, d) => { const v = Number($(id).value); return isFinite(v) && v >= 0 ? v : d; };
    CFG.cargo = num('#rtCargo', 0); CFG.budget = num('#rtBudget', 0); CFG.stops = Math.max(2, Math.min(10, Math.floor(num('#rtStops', 6))));
    CFG.maxJ = Math.max(1, Math.floor(num('#rtMaxJ', 40))); CFG.maxLeg = Math.floor(num('#rtMaxLeg', 12)); CFG.tax = Math.min(15, num('#rtTax', 3.37));
    CFG.minM = num('#rtMinM', 8); CFG.minU = num('#rtMinU', 0); CFG.maxM = num('#rtMaxM', 300); CFG.start = $('#rtStart').value.trim();
    CFG.fromMe = $('#rtFromMe').checked; CFG.loop = $('#rtLoop').checked; CFG.ships = $('#rtShips').checked;
    $('#rtStart').disabled = CFG.fromMe;
    saveCfg();
  }
  box.addEventListener('click', e => {
    const s = e.target.closest('[data-rsec]');
    if (s){ const k = s.dataset.rsec, on = CFG.sec.includes(k); if (on && CFG.sec.length === 1) return toast('Keep at least one security level.', true);
      CFG.sec = on ? CFG.sec.filter(x => x !== k) : [...CFG.sec, k]; saveCfg(); s.setAttribute('aria-pressed', String(!on)); return; }
    const g = e.target.closest('[data-rrg]');
    if (g){ box.querySelectorAll('#rtRegList input').forEach(i => { i.checked = g.dataset.rrg === 'all' || (g.dataset.rrg === 'hub' && HUB_REGIONS.includes(Number(i.value))); }); regCount(); readForm(); }
  });
  $('#rtRegList').addEventListener('change', regCount);
  box.querySelector('.mm-form').addEventListener('change', () => readForm());

  /* ---------- Objets du marché ---------- */
  let TYPES = null;   // id -> { name, vol, ship }
  const SKIP_CATS = new Set([9, 91, 16, 2118]);   // plans, SKINs, compétences, sequence binders
  async function loadTypes(){
    if (TYPES) return;
    const r = await fetch('/appraisal/data/types.json'); if (!r.ok) throw new Error('Item data not found');
    const t = await r.json(); TYPES = new Map();
    for (const x of t.t) if (x[6] > 0 && t.g[x[5]] && !SKIP_CATS.has(t.g[x[5]][1])) TYPES.set(x[0], { name:x[1], vol:x[4] || 0.01, ship:t.g[x[5]][1] === 6 });
  }

  /* ---------- 1. Agrégats par région (Fuzzwork) : deviner ---------- */
  const AGG = new Map();
  async function regionAgg(region, ids, onStep){
    const c = AGG.get(region); if (c && Date.now() - c.t < 10 * 60e3){ onStep(Math.ceil(ids.length / 200)); return c.d; }
    const out = {}, chunks = []; for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
    let next = 0;
    const worker = async () => { while (next < chunks.length){ const ch = chunks[next++]; let r = null;
      for (let a = 0; a < 3 && !(r && r.ok); a++){ try{ r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?region=${region}&types=${ch.join(',')}`); }catch(e){ r = null; } if (!r || !r.ok) await sleep(800 * (a + 1)); }
      if (!r || !r.ok) throw new Error('The market data service (Fuzzwork) did not answer');
      const j = await r.json();
      for (const k in j){ const x = j[k], so = Number(x.sell.orderCount) || 0, bo = Number(x.buy.orderCount) || 0;
        out[k] = { sMin:so ? Number(x.sell.min) || 0 : 0, sVol:Number(x.sell.volume) || 0, s:so ? Number(x.sell.percentile) || 0 : 0,
                   bMax:bo ? Number(x.buy.max) || 0 : 0, bVol:Number(x.buy.volume) || 0, b:bo ? Number(x.buy.percentile) || 0 : 0 }; }
      onStep(1); } };
    await Promise.all(Array.from({ length:4 }, worker));
    AGG.set(region, { t:Date.now(), d:out });
    return out;
  }
  function candidates(aggs){
    const tax = CFG.tax / 100, out = [];
    for (const [id, info] of TYPES){
      if (info.ship && CFG.ships === false) continue;
      let score = 0; const sellR = new Set(), buyR = new Set();
      for (const [ra, A] of aggs){ const a = A[id]; if (!a || !a.sMin || !a.sVol) continue;
        for (const [rb, Bm] of aggs){ const b = Bm[id]; if (!b || !b.bMax || !b.bVol) continue;
          for (const [s, p] of [[a.sMin, b.bMax], [a.s, b.b]]){ if (!s || !p) continue;
            const u = p * (1 - tax) - s, m = u / s * 100;
            if (u < CFG.minU || u <= 0 || m < CFG.minM || (CFG.maxM && m > CFG.maxM)) continue;
            const n = Math.max(1, Math.min(CFG.cargo ? CFG.cargo / info.vol : Infinity, CFG.budget ? CFG.budget * 1e6 / s : Infinity, Math.min(a.sVol, b.bVol) * 0.25));
            score = Math.max(score, u * n); sellR.add(ra); buyR.add(rb); } } }
      if (score > 0) out.push({ id, ...info, score, sellR:[...sellR], buyR:[...buyR] });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  /* ---------- 2. Carnets d'ordres ESI ---------- */
  const BOOKS = new Map();
  function ordersOf(region, id, side){
    const key = region + ':' + id + ':' + side, c = BOOKS.get(key);
    if (c && Date.now() - c.t < 5 * 60e3) return c.p;
    const p = (async () => {
      const out = []; let page = 1, pages = 1;
      do{ let r = null;
        for (let a = 0; a < 4 && !(r && (r.ok || r.status === 404)); a++){
          try{ r = await fetch(`${ESI}/markets/${region}/orders/?order_type=${side}&type_id=${id}&page=${page}`); }catch(e){ r = null; }
          if (r && (r.status === 420 || r.status === 429)) await sleep(1000 * (Number(r.headers.get('retry-after')) || 5));
          else if (!r || !(r.ok || r.status === 404)) await sleep(600 * (a + 1)); }
        if (!r || r.status === 404) break; if (!r.ok) throw new Error('ESI ' + r.status);
        pages = Number(r.headers.get('x-pages')) || 1; out.push(...await r.json()); } while (++page <= pages);
      return out;
    })().catch(e => { BOOKS.delete(key); throw e; });
    BOOKS.set(key, { t:Date.now(), p });
    return p;
  }
  const isNpc = loc => loc >= 60000000 && loc < 64000000;

  /* ---------- Sauts par les portes des systèmes autorisés ---------- */
  let distCache = new Map(), distSig = '';
  function distFrom(src){
    const sig = CFG.sec.slice().sort().join(','); if (sig !== distSig){ distCache = new Map(); distSig = sig; }
    if (distCache.has(src)) return distCache.get(src);
    const d = new Map([[src, 0]]); let ring = [src];
    for (let i = 1; ring.length; i++){ const nx = []; for (const s of ring) for (const t of NB.get(s) || []) if (!d.has(t) && allowedSec(t)){ d.set(t, i); nx.push(t); } ring = nx; }
    distCache.set(src, d); return d;
  }
  const jumps = (a, b) => { if (a === b) return 0; const v = distFrom(a).get(b); return v == null ? null : v; };

  /* ---------- Rapprochement des ordres, unité par unité ---------- */
  function match(sells, buys, tax){
    const sa = sells.map(o => ({ p:o.price, v:o.volume_remain })), sb = buys.map(o => ({ p:o.price, v:o.volume_remain, mv:o.min_volume || 1 }));
    const steps = []; let i = 0, j = 0;
    while (i < sa.length && j < sb.length){
      const s = sa[i], b = sb[j], unit = b.p * (1 - tax) - s.p, m = unit / s.p * 100;
      if (CFG.maxM && m > CFG.maxM){ j++; continue; }
      if (unit < CFG.minU || unit <= 0 || m < CFG.minM) break;
      const n = Math.min(s.v, b.v);
      if (b.mv > n){ j++; continue; }
      steps.push({ n, buy:s.p, sell:b.p, unit });
      s.v -= n; b.v -= n; if (!s.v) i++; if (!b.v) j++;
    }
    return steps;
  }
  function takeN(steps, n){ let q = 0, cost = 0, rev = 0, gain = 0; for (const st of steps){ const k = Math.min(st.n, n - q); if (k <= 0) break; q += k; cost += k * st.buy; rev += k * st.sell; gain += k * st.unit; } return { q, cost, rev, gain }; }
  function fit(steps, vol, cargo, cash){
    let n = steps.reduce((m, s) => m + s.n, 0);
    if (cargo !== Infinity) n = Math.min(n, Math.floor(cargo / vol));
    if (n < 1) return null;
    let t = takeN(steps, n);
    if (t.cost > cash){ let lo = 0, hi = n; while (lo < hi){ const mid = Math.ceil((lo + hi) / 2); if (takeN(steps, mid).cost <= cash) lo = mid; else hi = mid - 1; } n = lo; if (n < 1) return null; t = takeN(steps, n); }
    return { n, ...t };
  }
  const groupBy = (orders, asc) => { const m = new Map(); for (const o of orders){ let g = m.get(o.location_id); if (!g) m.set(o.location_id, g = { loc:o.location_id, sys:o.system_id, list:[] }); g.list.push(o); }
    for (const g of m.values()) g.list.sort((x, y) => asc ? x.price - y.price : y.price - x.price);
    return [...m.values()].sort((x, y) => asc ? x.list[0].price - y.list[0].price : y.list[0].price - x.list[0].price); };

  /* ---------- Noms des stations ---------- */
  const stNames = new Map();
  async function nameStations(ids){
    const need = [...new Set(ids)].filter(i => isNpc(i) && !stNames.has(i));
    for (let k = 0; k < need.length; k += 900){
      try{ const r = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(need.slice(k, k + 900)) });
        if (r.ok) for (const x of await r.json()) stNames.set(x.id, x.name); }catch(e){}
    }
  }
  const locName = loc => stNames.get(loc) || 'Station ' + loc;
  const shortSt = n => String(n || '').replace(/ - .*$/, '').trim() || n;

  /* ---------- 4. Tournées ---------- */
  // une suite de stations : les affaires dont l'achat vient avant la vente, la soute et l'argent comptés tronçon par tronçon
  function makePlanner(deals, cargo, cash){
    const byPair = new Map(), byLa = new Map(), SYS = new Map();
    for (const d of deals){ const k = d.la + '>' + d.lb; (byPair.get(k) || byPair.set(k, []).get(k)).push(d); (byLa.get(d.la) || byLa.set(d.la, []).get(d.la)).push(d); SYS.set(d.la, d.sa); SYS.set(d.lb, d.sb); }
    function evalSeq(seq){
      const L = seq.length - 1, picks = []; if (L < 1) return { gain:0, cost:0, picks, peak:0, peakCash:0 };
      const room = Array(L).fill(cargo), money = Array(L).fill(cash), uv = Array(L).fill(0), uc = Array(L).fill(0), cand = [];
      for (let i = 0; i < L; i++) for (let j = i + 1; j <= L; j++){ if (seq[i] === seq[j]) continue; const ds = byPair.get(seq[i] + '>' + seq[j]); if (ds) for (const d of ds) cand.push([d, i, j]); }
      cand.sort((x, y) => y[0].dens - x[0].dens || y[0].gain - x[0].gain);
      const usedB = new Set(), usedS = new Set(); let gain = 0, cost = 0;
      for (const [d, i, j] of cand){
        const kb = d.id + '@' + d.la, ks = d.id + '@' + d.lb; if (usedB.has(kb) || usedS.has(ks)) continue;
        let r = Infinity, m = Infinity; for (let k = i; k < j; k++){ if (room[k] < r) r = room[k]; if (money[k] < m) m = money[k]; }
        if (r < d.vol || m <= 0) continue;
        const f = fit(d.steps, d.vol, r, m); if (!f) continue;
        for (let k = i; k < j; k++){ room[k] -= f.n * d.vol; money[k] -= f.cost; uv[k] += f.n * d.vol; uc[k] += f.cost; }
        usedB.add(kb); usedS.add(ks); gain += f.gain; cost += f.cost;
        picks.push({ d, i, j, n:f.n, cost:f.cost, rev:f.rev, gain:f.gain });
      }
      return { gain, cost, picks, peak:Math.max(0, ...uv), peakCash:Math.max(0, ...uc) };
    }
    return { byPair, byLa, SYS, evalSeq };
  }
  async function planTrips(deals, org, say){
    const cargo = CFG.cargo || Infinity, cash = (CFG.budget || 0) * 1e6 || Infinity, P = makePlanner(deals, cargo, cash), { byLa, SYS, evalSeq } = P;
    const legJ = (a, b) => jumps(SYS.get(a), SYS.get(b));
    const fromOrg = loc => org ? jumps(org, SYS.get(loc)) : 0;
    const okLeg = j => j != null && (!CFG.maxLeg || j <= CFG.maxLeg);
    // stations d'achat classées par la valeur de leurs affaires
    const laScore = new Map(); for (const [la, ds] of byLa) laScore.set(la, ds.map(d => d.gain).sort((a, b) => b - a).slice(0, 5).reduce((s, g) => s + g, 0));
    const buySt = [...laScore.keys()].sort((a, b) => laScore.get(b) - laScore.get(a));
    // fin de la tournée : retour au point de départ (le système de départ, ou la première station)
    // la boucle se ferme sur la première station (on y revend) si l'on part de n'importe où, ou d'une station du système de départ
    const closed = seq => CFG.loop && (!org || SYS.get(seq[0]) === org);
    const backJ = seq => !CFG.loop ? 0 : closed(seq) ? legJ(seq[seq.length - 1], seq[0]) : jumps(SYS.get(seq[seq.length - 1]), org);
    const evalOf = seq => evalSeq(closed(seq) ? [...seq, seq[0]] : seq);
    const pending = (seq, ev) => { const inSeq = new Set(seq), used = new Set(ev.picks.map(p => p.d.id + '@' + p.d.la)); let best = 0;
      for (const l of seq) for (const d of byLa.get(l) || []) if (!inSeq.has(d.lb) && !used.has(d.id + '@' + d.la) && d.gain > best) best = d.gain; return best; };
    const W = 30, results = new Map();
    let beam = [];
    // départ d'un système : ses stations d'abord
    const seeds = org ? [...buySt.filter(l => SYS.get(l) === org), ...buySt.filter(l => SYS.get(l) !== org)] : buySt;
    for (const la of seeds){ if (beam.length >= 40) break; const j0 = fromOrg(la); if (j0 == null || (org && !okLeg(j0)) || j0 > CFG.maxJ) continue;
      const seq = [la], ev = evalOf(seq); beam.push({ seq, j:j0, ev, score:pending(seq, ev) }); }
    if (!beam.length) return [];
    for (let depth = 2; depth <= CFG.stops; depth++){
      say(`Building the trips… stop ${depth} / ${CFG.stops}`, 0.9 + (depth - 1) / CFG.stops * 0.08); await sleep(0);
      const kids = [], seen = new Set();
      for (const st of beam){
        const last = st.seq[st.seq.length - 1], inSeq = new Set(st.seq), next = new Set();
        for (const l of st.seq) for (const d of byLa.get(l) || []) if (!inSeq.has(d.lb)) next.add(d.lb);
        let k = 0; for (const la of buySt){ if (k >= 25) break; if (!inSeq.has(la)){ next.add(la); k++; } }
        for (const n of next){
          const lj = legJ(last, n); if (!okLeg(lj)) continue;
          const seq = [...st.seq, n], j = st.j + lj; if (j + (backJ(seq) || 0) > CFG.maxJ) continue;
          const key = seq.join(','); if (seen.has(key)) continue; seen.add(key);
          const ev = evalOf(seq); kids.push({ seq, j, ev, score:ev.gain + 0.5 * pending(seq, ev) });
        }
      }
      if (!kids.length) break;
      kids.sort((a, b) => b.score - a.score);
      beam = kids.slice(0, W);
      for (const s of kids.slice(0, W * 3)) if (s.ev.gain > 0) results.set(s.seq.join(','), s);
    }
    // nettoyage : les arrêts où l'on n'achète ni ne vend rien sont retirés, puis la tournée est recomptée
    const out = new Map();
    for (const s of results.values()){
      let seq = s.seq.slice();
      for (let pass = 0; pass < 3; pass++){
        const ev = evalOf(seq), act = new Set();
        for (const p of ev.picks){ act.add(p.i); act.add(p.j === seq.length ? 0 : p.j); }
        const keep = seq.filter((_, i) => act.has(i)); if (keep.length === seq.length || keep.length < 2) break; seq = keep;
      }
      let j = fromOrg(seq[0]), ok = j != null;
      for (let i = 1; ok && i < seq.length; i++){ const lj = legJ(seq[i - 1], seq[i]); if (lj == null) ok = false; else j += lj; }
      const bj = backJ(seq); if (!ok || bj == null) continue; j += bj;
      if (j > CFG.maxJ) continue;
      const ev = evalOf(seq); if (ev.gain <= 0) continue;
      const key = seq.join(','); if (!out.has(key)) out.set(key, { seq, j, j0:fromOrg(seq[0]), back:bj, closed:closed(seq), ev, gain:ev.gain, gpj:ev.gain / Math.max(1, j) });
    }
    return [...out.values()];
  }

  /* ---------- Recherche ---------- */
  let RES = null, busy = false, OPEN = -1;
  const SYSOF = new Map();   // station -> système, d'après les affaires
  async function go(){
    if (busy) return;
    readForm();
    if (!CFG.regs.length) return toast('Tick at least one region.', true);
    let org = 0;
    if (CFG.fromMe){ const me = Number(B()?.me?.()) || 0; if (!me || !IDX.has(me) || me >= 31000000) return toast('Your position is unknown or outside known space: untick "Start from where I am" or type a system.', true); org = me; }
    else if (CFG.start){ org = BYNAME.get(CFG.start.toLowerCase()) || 0; if (!org) return toast('Unknown system: ' + CFG.start, true); }
    if (org && !allowedSec(org)) toast('The start system is outside the security levels picked: the first jumps may not be found.', true);
    const st = $('#rtSay'), bar = $('#rtBar'), fill = bar.firstElementChild, btn = $('#rtGo');
    busy = true; btn.disabled = true; bar.hidden = false; fill.style.width = '0';
    const say = (t, p) => { st.textContent = t; if (p != null) fill.style.width = Math.round(p * 100) + '%'; };
    try{
      say('Loading the item list…', 0); await loadTypes();
      const ids = [...TYPES.keys()], per = Math.ceil(ids.length / 200), total = per * CFG.regs.length; let done = 0;
      const aggs = new Map();
      if (CFG.regs.length > 12) toast('Many regions: reading them takes a while.');
      for (const r of CFG.regs) aggs.set(r, await regionAgg(r, ids, n => { done += n; say(`Reading the markets… ${Math.min(done, total)} / ${total}`, done / total * 0.4); }));
      const cands = candidates(aggs).slice(0, 200);
      if (!cands.length){ RES = { trips:[], deals:0, cands:0 }; render(); say('No deal with these limits'); return; }
      const jobs = []; for (const c of cands){ for (const r of c.sellR) jobs.push([r, c.id, 'sell']); for (const r of c.buyR) jobs.push([r, c.id, 'buy']); }
      let next = 0, got = 0, fails = 0;
      const worker = async () => { while (next < jobs.length){ const j = jobs[next++]; try{ await ordersOf(...j); }catch(e){ fails++; } got++; say(`Checking the real orders… ${got} / ${jobs.length}`, 0.4 + got / jobs.length * 0.45); } };
      await Promise.all(Array.from({ length:8 }, worker));
      // 3. affaires station → station
      say('Matching the orders…', 0.86); await sleep(0);
      const tax = CFG.tax / 100, cargo = CFG.cargo || Infinity, cash = (CFG.budget || 0) * 1e6 || Infinity, deals = [];
      for (const c of cands){
        const pick = async (regs, side) => (await Promise.all(regs.map(r => ordersOf(r, c.id, side).catch(() => [])))).flat().filter(o => allowedSec(o.system_id) && isNpc(o.location_id));
        const S = groupBy(await pick(c.sellR, 'sell'), true).slice(0, 12), Bs = groupBy(await pick(c.buyR, 'buy'), false).slice(0, 12), mine = [];
        for (const a of S) for (const b of Bs){
          if (a.loc === b.loc) continue;
          const top = b.list[0].price * (1 - tax) - a.list[0].price; if (top < CFG.minU || top <= 0 || top / a.list[0].price * 100 < CFG.minM) continue;
          const j = jumps(a.sys, b.sys); if (j == null || j > CFG.maxJ) continue;
          const steps = match(a.list, b.list, tax); if (!steps.length) continue;
          const f = fit(steps, c.vol, cargo, cash); if (!f) continue;
          mine.push({ id:c.id, name:c.name, vol:c.vol, la:a.loc, lb:b.loc, sa:a.sys, sb:b.sys, steps, gain:f.gain, dens:f.gain / (f.n * c.vol), j });
        }
        mine.sort((x, y) => y.gain - x.gain); deals.push(...mine.slice(0, 10));
      }
      SYSOF.clear(); for (const d of deals){ SYSOF.set(d.la, d.sa); SYSOF.set(d.lb, d.sb); }
      if (!deals.length){ RES = { trips:[], deals:0, cands:cands.length, fails }; render(); say('No deal with these limits'); return; }
      // 4. tournées
      const trips = await planTrips(deals, org, say);
      say('Naming the stations…', 0.99);
      await nameStations(trips.flatMap(t => t.seq));
      RES = { trips, deals:deals.length, cands:cands.length, fails, org, loop:CFG.loop, at:new Date(), cargo, cash };
      OPEN = 0; render();
      say(`${trips.length} trip${trips.length === 1 ? '' : 's'} · ${deals.length} deals`, 1);
    }catch(e){ say(''); toast(e.message || String(e), true); }
    finally{ busy = false; btn.disabled = false; bar.hidden = true; }
  }

  /* ---------- Affichage ---------- */
  const SORTS = { gpj:'ISK per jump', gain:'gain', j:'jumps' };
  const sysCell = sy => { const v = secOf(sy); return `<span class="mm-sys"><i style="color:${secColor(v)}">${secTxt(v)}</i> ${esc(nameOf(sy))}</span>`; };
  const locCell = (loc, sy) => { const n = locName(loc); return `<span class="mm-loc" data-sys="${sy}" title="${esc(n)}&#10;Right-click: set destination">${esc(shortSt(n))}<small>${sysCell(sy)}</small></span>`; };
  const itemCell = d => `<span class="mm-it"><img src="https://images.evetech.net/types/${d.id}/icon?size=32" width="20" height="20" alt="" loading="lazy">${esc(d.name)}</span>`;
  const sorted = () => RES.trips.slice().sort(CFG.sort === 'j' ? (a, b) => a.j - b.j || b.gpj - a.gpj : (a, b) => b[CFG.sort] - a[CFG.sort]).slice(0, 25);
  // une tournée : les arrêts (vendre puis acheter), et les tronçons (sauts, soute, argent engagé)
  function stops(t){
    const n = t.seq.length, loopFirst = !!t.closed;   // retour à la première station : ses ventes de fin à l'arrêt « n »
    const S = Array.from({ length:n + (loopFirst ? 1 : 0) }, (_, i) => ({ loc:t.seq[i % n], sell:[], buy:[], vol:0, cash:0 }));
    for (const p of t.ev.picks){ S[p.i].buy.push(p); S[p.j].sell.push(p); }
    let v = 0, c = 0; for (const s of S){ for (const p of s.sell){ v -= p.n * p.d.vol; c -= p.cost; } for (const p of s.buy){ v += p.n * p.d.vol; c += p.cost; } s.vol = Math.max(0, v); s.cash = Math.max(0, c); }
    return S;
  }
  function render(){
    const out = $('#rtOut'); if (!RES) return;
    if (!RES.trips.length){
      out.innerHTML = `<div class="empty">No trip with these limits${RES.cands ? ` (${RES.cands} items looked promising, ${RES.deals} deals hold in the real orders)` : ''}. Lower the minimum margin or the gain per unit, allow more jumps, add regions or security levels.</div>`;
      return;
    }
    const L = sorted(), th = (k, t, tip) => `<th class="r mm-sort${CFG.sort === k ? ' on' : ''}" data-rsort="${k}" title="${esc(tip)}">${t}${CFG.sort === k ? ' ▾' : ''}</th>`;
    const orgTxt = RES.org ? `from ${esc(nameOf(RES.org))}` : 'best start';
    let html = `<div class="mm-tabs"><span class="itr-h">${L.length} trip${L.length === 1 ? '' : 's'} · ${orgTxt}${RES.loop ? ' · back to the start' : ''}</span><span class="dim mm-at">Orders read at ${RES.at.toLocaleTimeString()} · sorted by ${SORTS[CFG.sort]}</span></div>
      <div class="mm-tw"><table class="mm-t"><thead><tr><th>Route</th><th class="r">Stops</th>${th('j', 'Jumps', 'Gate jumps of the whole trip, in the systems allowed (from the start, and back if asked)')}<th class="r" title="Most money tied up at once">Cash</th><th class="r" title="Fullest cargo along the way">Max m³</th>${th('gain', 'Gain', 'Gain of the whole trip after the sales tax')}${th('gpj', 'ISK / jump', 'Gain divided by the jumps')}</tr></thead><tbody>`;
    L.forEach((t, i) => {
      const open = OPEN === i, route = t.seq.map((l, k) => `<span class="itr-r">${k ? '→ ' : ''}${sysCell(SYSOF.get(l) || 0)}</span>`).join(' ');
      html += `<tr class="mm-row${open ? ' open' : ''}" data-ropen="${i}"><td class="itr-route">${route}${RES.loop ? ' <span class="dim">↺</span>' : ''}</td><td class="r">${t.seq.length}</td><td class="r">${t.j}</td><td class="r">${isk(t.ev.peakCash)}</td><td class="r">${fmt(t.ev.peak)}</td><td class="r good"><b>${isk(t.gain)}</b></td><td class="r good"><b>${isk(t.gpj)}</b></td></tr>`;
      if (open) html += `<tr class="mm-sub"><td colspan="7">${detail(t, i)}</td></tr>`;
    });
    html += `</tbody></table></div>`;
    out.innerHTML = html + `<p class="note">Right-click a station to set the route there. Prices move and other traders take the same orders: check them in game before you buy.${RES.fails ? ` ${RES.fails} order book${RES.fails > 1 ? 's' : ''} could not be read.` : ''}</p>`;
  }
  function detail(t, ti){
    const S = stops(t), cargo = RES.cargo;
    let h = `<ol class="itr-stops">`;
    if (RES.org && t.j0){ h += `<li class="itr-leg">Start in ${sysCell(RES.org)} · ${t.j0} jump${t.j0 === 1 ? '' : 's'} to the first stop</li>`; }
    S.forEach((s, k) => {
      const sy = SYSOF.get(s.loc) || 0;
      h += `<li class="itr-stop"><div class="itr-sh"><b class="itr-n">${k + 1}</b>${locCell(s.loc, sy)}${s.buy.length ? `<button type="button" class="small" data-rcopy="${ti}:${k}" title="Multibuy list of what to buy here">Copy the shopping list</button>` : ''}</div>`;
      if (s.sell.length) h += `<div class="itr-l"><span class="itr-k itr-sell">Sell</span><table class="mm-t mm-in"><tbody>${s.sell.map(p => `<tr><td>${itemCell(p.d)}</td><td class="r">${fmt(p.n)}</td><td class="r">${isk(p.rev / p.n)} each</td><td class="r">${isk(p.rev)}</td><td class="r good">+${isk(p.gain)}</td></tr>`).join('')}</tbody></table></div>`;
      if (s.buy.length) h += `<div class="itr-l"><span class="itr-k itr-buy">Buy</span><table class="mm-t mm-in"><tbody>${s.buy.map(p => `<tr><td>${itemCell(p.d)}</td><td class="r">${fmt(p.n)}<small>${fmt(p.n * p.d.vol)} m³</small></td><td class="r">${isk(p.cost / p.n)} each</td><td class="r">${isk(p.cost)}</td><td class="dim">sell at stop ${p.j + 1}</td></tr>`).join('')}</tbody></table></div>`;
      if (k < S.length - 1){ const lj = jumps(sy, SYSOF.get(S[k + 1].loc) || 0);
        h += `<li class="itr-leg">↓ ${lj == null ? '?' : lj} jump${lj === 1 ? '' : 's'} · cargo ${fmt(s.vol)} m³${cargo !== Infinity ? ` (${Math.round(s.vol / cargo * 100)} %)` : ''} · ${isk(s.cash)} ISK in goods</li>`; }
      h += `</li>`;
    });
    if (RES.loop && !t.closed) h += `<li class="itr-leg">↺ ${t.back} jump${t.back === 1 ? '' : 's'} back to ${sysCell(RES.org)}</li>`;
    return h + `</ol><div class="mm-tot"><span><small>Gain</small><b class="good">${isk(t.gain)}</b></span><span><small>Bought in all</small><b>${isk(t.ev.cost)}</b></span><span><small>Jumps</small><b>${t.j}</b></span><span><small>ISK / jump</small><b class="good">${isk(t.gpj)}</b></span><span><small>Margin</small><b>${t.ev.cost ? (t.gain / t.ev.cost * 100).toFixed(0) + ' %' : '-'}</b></span></div>`;
  }
  $('#rtGo').addEventListener('click', go);
  $('#rtOut').addEventListener('click', e => {
    const s = e.target.closest('[data-rsort]'); if (s){ CFG.sort = s.dataset.rsort; saveCfg(); OPEN = -1; render(); return; }
    const c = e.target.closest('[data-rcopy]');
    if (c){ const [ti, k] = c.dataset.rcopy.split(':').map(Number), t = sorted()[ti]; if (!t) return; const S = stops(t)[k];
      navigator.clipboard.writeText(S.buy.map(p => `${p.d.name} ${p.n}`).join('\n')).then(() => toast('Shopping list copied'), () => toast('Copy not allowed', true)); return; }
    if (e.target.closest('.mm-sub')) return;
    const r = e.target.closest('[data-ropen]'); if (r){ const i = Number(r.dataset.ropen); OPEN = OPEN === i ? -1 : i; render(); }
  });
  $('#rtOut').addEventListener('contextmenu', e => {
    const l = e.target.closest('[data-sys]'); if (!l) return;
    const b = B(); if (!b || !b.nodeMenu) return;
    const sy = Number(l.dataset.sys); if (!sy) return;
    e.preventDefault(); b.nodeMenu(String(sy), e.clientX, e.clientY, nameOf(sy));
  });
  drawForm();
})();
