/* =====================================================================
   ANOIKIS TRAVELER · MARKET MARGINS (widget de la carte, section ISK du dock)
   Lit les marchés région par région et cherche les objets à acheter à un
   endroit (ordres de vente) pour les revendre ailleurs (ordres d'achat),
   même dans une autre région. Gain après la taxe de vente, par saut.
   1. Agrégats Fuzzwork par région (deviner les objets intéressants) ;
   2. carnets d'ordres ESI de ces objets (la vérité), filtrés aux systèmes
      autorisés (HS / LS / NS, jamais le W-space ni Pochven) ;
   3. structures de joueurs : seulement si le perso choisi peut y accéder
      (ESI /universe/structures/{id}/ répond 200 avec son jeton) ; sinon,
      ou si on ne peut pas le savoir, elles sont écartées.
   Trajets et sauts : galaxy-data.js, par les portes des systèmes autorisés.
   Clic droit sur une station : menu Set destination de la carte (AnoikisBridge.nodeMenu).
   Réglages : localStorage « anoikis.margins ».
   ===================================================================== */
(function(){
  'use strict';
  const box = document.querySelector('[data-wid="margins"]');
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
  const G = window.ANOIKIS_GALAXY, NAMES = G.n.split('|'), IDX = new Map();
  G.id.forEach((id, i) => IDX.set(id, i));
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
  const CFG = Object.assign({ regs:HUB_REGIONS.slice(), sec:['hs'], minM:10, minU:0, tax:3.37, cargo:30000, budget:500, maxJ:0, maxM:300, nameQ:'', st:false, ships:true, stChar:'', fromMe:false, sort:'gpj', tab:'items' }, store.get('anoikis.margins', {}));
  const saveCfg = () => store.set('anoikis.margins', CFG);
  // 16/12/2026 : l'ancien minimum par défaut (50 000 ISK de gain par unité) écartait tous les objets bon marché, même avec 1 % de marge : remis à 0 une fois
  if (!CFG.v2){ if (CFG.minU === 50000) CFG.minU = 0; CFG.v2 = 1; saveCfg(); }
  // taxe de vente commune aux outils de marché du site (Max buy price, Buy to reprocess : le perso choisi y fixe celle de sa compétence Accounting)
  const TAX_K = 'at.salesTax', siteTax = () => { const t = store.get(TAX_K, null); if (t != null && isFinite(t)) CFG.tax = +t; };
  siteTax(); addEventListener('storage', e => { if (e.key === TAX_K){ siteTax(); if ($('#mmTax')) $('#mmTax').value = CFG.tax; } });
  const allowedSec = sy => { const v = secOf(sy); if (v == null || sy >= 31000000 || regionOf(sy) === POCHVEN) return false; return CFG.sec.includes(secCls(v)); };

  /* ---------- Formulaire ---------- */
  box.querySelector('.mm').innerHTML = `
    <div class="mm-form">
      <details class="mm-regs" id="mmRegs"><summary>Regions <b id="mmRegN"></b></summary>
        <div class="mm-rbtn"><button type="button" class="small" data-rg="hub">Trade hub regions</button><button type="button" class="small" data-rg="all">All</button><button type="button" class="small" data-rg="none">None</button></div>
        <div class="mm-rlist" id="mmRegList"></div>
      </details>
      <span class="mm-lbl">Security of the systems</span>
      <div class="mm-seg" role="group" aria-label="Security of the systems"><button type="button" data-sec="hs" title="High-sec stations and gates">High-sec</button><button type="button" data-sec="ls" title="Low-sec stations and gates">Low-sec</button><button type="button" data-sec="ns" title="Null-sec stations and gates (wormhole space and Pochven are always left out)">Null-sec</button></div>
      <div class="mm-grid">
        <label class="f">Min margin (%)<input id="mmMinM" type="number" min="0" step="1"></label>
        <label class="f">Min gain per unit (ISK)<input id="mmMinU" type="number" min="0" step="1000"></label>
        <label class="f">Cargo (m³)<input id="mmCargo" type="number" min="0" step="1000"></label>
        <label class="f">Budget (M ISK)<input id="mmBudget" type="number" min="0" step="50"></label>
        <label class="f" title="Shared by Market margins, Max buy price and Buy to reprocess (their pages set it from your character's Accounting skill)">Sales tax (%)<input id="mmTax" type="number" min="0" max="15" step="0.01"></label>
        <label class="f" title="0: no limit">Max jumps<input id="mmMaxJ" type="number" min="0" step="1"></label>
      </div>
      <details class="mm-more"><summary>More</summary>
        <label class="f" title="A margin this high is almost always bait (a stray order): left out">Max margin (%)<input id="mmMaxM" type="number" min="0" step="10"></label>
        <label class="f">Item name contains<input id="mmName" placeholder="(optional)" autocomplete="off" spellcheck="false"></label>
      </details>
      <label class="mm-chk" title="Ships are counted at their packaged volume"><input type="checkbox" id="mmShips"> Include ships</label>
      <label class="mm-chk"><input type="checkbox" id="mmFromMe"> Add the jumps from where I am to the purchase</label>
      <label class="mm-chk"><input type="checkbox" id="mmSt"> Include player structures I can dock at</label>
      <div class="mm-st" id="mmStBox" hidden><select id="mmStChar" aria-label="Character used to check the structures"></select><span class="dim" id="mmStSt"></span></div>
      <div class="row"><button type="button" class="primary" id="mmGo">Read the markets</button><span class="dim" id="mmSt0"></span></div>
      <div class="mm-bar" id="mmBar" hidden><i></i></div>
    </div>
    <div class="mm-out" id="mmOut" aria-live="polite"><div class="note">
      <p>Buy items at the sell orders of one station and sell them straight into buy orders, in the same region or in another one: no waiting, no broker fee, only the sales tax. The range of each buy order counts, as in game: an order with a range of some jumps or the whole region also buys at the stations it reaches, sometimes the very station where you buy.</p>
      <p>Pick the regions, the security of the systems, your minimum margin, then <b>Read the markets</b>. Every deal is checked in the real order books; the gain is for one cargo (and your budget), divided by the jumps of the trip.</p>
      <p><b>Right-click a station</b> to set the route there, with the usual route modes.</p></div></div>`;

  function drawForm(){
    $('#mmRegList').innerHTML = REGIONS.map(r => `<label><input type="checkbox" value="${r.id}"${CFG.regs.includes(r.id) ? ' checked' : ''}>${esc(r.name)}${HUB_REGIONS.includes(r.id) ? ' <span class="dim">hub</span>' : ''}</label>`).join('');
    regCount();
    box.querySelectorAll('[data-sec]').forEach(b => b.setAttribute('aria-pressed', String(CFG.sec.includes(b.dataset.sec))));
    $('#mmMinM').value = CFG.minM; $('#mmMinU').value = CFG.minU; $('#mmCargo').value = CFG.cargo; $('#mmBudget').value = CFG.budget;
    $('#mmTax').value = CFG.tax; $('#mmMaxJ').value = CFG.maxJ; $('#mmMaxM').value = CFG.maxM; $('#mmName').value = CFG.nameQ;
    $('#mmFromMe').checked = !!CFG.fromMe; $('#mmShips').checked = CFG.ships !== false; $('#mmSt').checked = !!CFG.st; drawStChars();
  }
  function regCount(){ const n = box.querySelectorAll('#mmRegList input:checked').length; $('#mmRegN').textContent = n + ' / ' + REGIONS.length; }
  function stChars(){ const b = B(); return b && b.chars ? b.chars().filter(c => c.st) : []; }
  function drawStChars(){
    const on = $('#mmSt').checked, chars = stChars(), sel = $('#mmStChar'), st = $('#mmStSt');
    $('#mmStBox').hidden = !on;
    if (!on) return;
    if (!chars.length){ sel.hidden = true; st.textContent = B()?.demo?.() ? 'Not in the demo: log in with EVE.' : 'Log in with EVE (with the structures permission) to include them; until then they are left out.'; return; }
    sel.hidden = false;
    if (!chars.some(c => c.id === CFG.stChar)) CFG.stChar = chars[0].id;
    sel.innerHTML = chars.map(c => `<option value="${esc(c.id)}"${c.id === CFG.stChar ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    st.textContent = 'Only the structures this character can dock at.';
  }
  function readForm(){
    CFG.regs = [...box.querySelectorAll('#mmRegList input:checked')].map(i => Number(i.value));
    const num = (id, d) => { const v = Number($(id).value); return isFinite(v) && v >= 0 ? v : d; };
    CFG.minM = num('#mmMinM', 10); CFG.minU = num('#mmMinU', 0); CFG.cargo = num('#mmCargo', 0); CFG.budget = num('#mmBudget', 0);
    CFG.tax = Math.min(15, num('#mmTax', 3.37)); store.set(TAX_K, CFG.tax); CFG.maxJ = Math.floor(num('#mmMaxJ', 0)); CFG.maxM = num('#mmMaxM', 300); CFG.nameQ = $('#mmName').value.trim();
    CFG.fromMe = $('#mmFromMe').checked; CFG.ships = $('#mmShips').checked; CFG.st = $('#mmSt').checked; if (!$('#mmStChar').hidden) CFG.stChar = $('#mmStChar').value;
    saveCfg();
  }
  box.addEventListener('click', e => {
    const s = e.target.closest('[data-sec]');
    if (s){ const k = s.dataset.sec, on = CFG.sec.includes(k); if (on && CFG.sec.length === 1) return toast('Keep at least one security level.', true);
      CFG.sec = on ? CFG.sec.filter(x => x !== k) : [...CFG.sec, k]; saveCfg(); s.setAttribute('aria-pressed', String(!on)); return; }
    const g = e.target.closest('[data-rg]');
    if (g){ box.querySelectorAll('#mmRegList input').forEach(i => { i.checked = g.dataset.rg === 'all' || (g.dataset.rg === 'hub' && HUB_REGIONS.includes(Number(i.value))); }); regCount(); return; }
  });
  $('#mmRegList').addEventListener('change', regCount);
  $('#mmSt').addEventListener('change', () => { CFG.st = $('#mmSt').checked; saveCfg(); drawStChars(); });
  $('#mmShips').addEventListener('change', () => { CFG.ships = $('#mmShips').checked; saveCfg(); if (RES) render(); });
  $('#mmStChar').addEventListener('change', () => { CFG.stChar = $('#mmStChar').value; saveCfg(); });
  box.querySelector('.mm-form').addEventListener('change', () => readForm());
  // la liste des persos change après une connexion : redessinée à l'ouverture de la fenêtre
  new MutationObserver(() => { if (box.classList.contains('window-open')) drawStChars(); }).observe(box, { attributes:true, attributeFilter:['class'] });

  /* ---------- Données statiques : objets du marché ---------- */
  let TYPES = null;   // id -> { name, vol, ship }
  const SKIP_CATS = new Set([9, 91, 16, 2118]);   // plans, SKINs, compétences, sequence binders
  async function loadTypes(){
    if (TYPES) return;
    const r = await fetch('/appraisal/data/types-lite.json'); if (!r.ok) throw new Error('Item data not found');   // version allégée (tools/types-lite/build.py) : [id, nom, volume, groupe, groupe du marché]
    const t = await r.json(); TYPES = new Map();
    for (const x of t.t) if (x[4] > 0 && t.g[x[3]] && !SKIP_CATS.has(t.g[x[3]][1])) TYPES.set(x[0], { name:x[1], vol:x[2] || 0.01, ship:t.g[x[3]][1] === 6 });
  }

  /* ---------- 1. Agrégats par région (Fuzzwork) : deviner ---------- */
  const AGG = new Map();   // region -> { t, d:{ type -> { sMin, sVol, bMax, bVol, s, b } } }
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
  // objets dont un couple (région d'achat, région de vente) semble passer les limites, les plus prometteurs d'abord
  function candidates(aggs){
    const tax = CFG.tax / 100, nameQ = CFG.nameQ.toLowerCase(), out = [];
    for (const [id, info] of TYPES){
      if (nameQ && !info.name.toLowerCase().includes(nameQ)) continue;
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

  /* ---------- 2. Carnets d'ordres ESI : la vérité ---------- */
  const BOOKS = new Map();   // "region:type:side" -> promesse des ordres (5 min)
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
  const isNpc = loc => loc >= 60000000 && loc < 64000000, isStruct = loc => loc >= 1e12;

  /* ---------- 3. Structures de joueurs : accessibles au perso, sinon écartées ---------- */
  const ST_KEY = 'anoikis.margins.st';   // { charId: { structureId: [ok 0/1, name, system, time] } }
  let stCache = store.get(ST_KEY, {});
  const stInfo = (charId, id) => { const x = (stCache[charId] || {})[id]; return x && Date.now() - x[3] < 24 * 3600e3 ? x : null; };
  async function checkStructures(charId, ids, say){
    const b = B(); if (!b || !b.esiRaw) return { checked:0, left:ids.length };
    const need = ids.filter(id => !stInfo(charId, id)).slice(0, 120);   // au plus 120 nouvelles par recherche : le reste est écarté
    let next = 0, done = 0, stop = false;
    const mine = stCache[charId] || (stCache[charId] = {});
    const worker = async () => { while (!stop && next < need.length){ const id = need[next++]; let r = null;
      try{ r = await b.esiRaw(charId, `/universe/structures/${id}/`); }catch(e){ r = null; }
      if (r){
        const rem = Number(r.headers.get('x-esi-error-limit-remain'));
        if (r.ok){ const j = await r.json().catch(() => ({})); mine[id] = [1, j.name || 'Structure ' + id, j.solar_system_id || 0, Date.now()]; }
        else if (r.status === 403 || r.status === 404) mine[id] = [0, '', 0, Date.now()];   // pas d'accès pour ce perso
        if (isFinite(rem) && rem < 20) stop = true;   // limite d'erreurs d'ESI proche : on arrête de demander
      }
      say(++done, need.length); } };
    await Promise.all(Array.from({ length:3 }, worker));
    // le cache ne garde que les réponses récentes
    for (const c in stCache) for (const id in stCache[c]) if (Date.now() - stCache[c][id][3] > 24 * 3600e3) delete stCache[c][id];
    store.set(ST_KEY, stCache);
    return { checked:done, left:ids.filter(id => !stInfo(charId, id)).length };
  }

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
  const rawCache = new Map();
  function rawFrom(src, max){   // sauts par toutes les portes, sans tenir compte de la sécurité, jusqu'à max (portée d'un ordre : 40 au plus)
    const c = rawCache.get(src); if (c && c.max >= max) return c.d;
    const d = new Map([[src, 0]]); let ring = [src];
    for (let i = 1; ring.length && i <= max; i++){ const nx = []; for (const s of ring) for (const t of NB.get(s) || []) if (!d.has(t)){ d.set(t, i); nx.push(t); } ring = nx; }
    rawCache.set(src, { max, d }); return d;
  }
  // un ordre d'achat peut-il être servi depuis la station loc (système sys) ? Comme dans le jeu : dans la région de l'ordre seulement
  function reaches(o, loc, sys){
    const r = o.range;
    if (r === 'station') return o.location_id === loc;
    if (regionOf(sys) !== regionOf(o.system_id)) return false;
    if (r === 'region') return true;
    if (r === 'solarsystem') return o.system_id === sys;
    const n = Number(r); if (!(n >= 1)) return false;
    const d = rawFrom(o.system_id, 40).get(sys); return d != null && d <= n;
  }

  /* ---------- Fiabilité d'une affaire (16/12/2026) ----------
     Historique ESI des 30 derniers jours dans la région où l'on vend (prix habituel, volume échangé par jour, cache 12 h dans anoikis.margins.hist),
     âge des ordres utilisés (issued = dernière mise à jour), part des ordres d'achat qu'il faut prendre, longueur du trajet.
     Note sur 100 : High ≥ 80, Medium ≥ 50, Low en dessous ; chaque retenue a sa raison, montrée sous la note et dans la bulle. */
  const HIST_K = 'anoikis.margins.hist', HIST = new Map();
  let histStore = store.get(HIST_K, {});   // "région:type" -> [prix moyen, volume par jour, heure de lecture]
  const histNow = (g, id) => { const c = histStore[g + ':' + id]; return c && Date.now() - c[2] < 12 * 3600e3 ? { avg:c[0], vol:c[1] } : null; };
  function histOf(g, id){
    if (histNow(g, id)) return Promise.resolve(histNow(g, id));
    const k = g + ':' + id; if (HIST.has(k)) return HIST.get(k);
    const p = (async () => {
      let r = null;
      for (let a = 0; a < 3 && !(r && (r.ok || r.status === 404)); a++){
        try{ r = await fetch(`${ESI}/markets/${g}/history/?type_id=${id}`); }catch(e){ r = null; }
        if (r && (r.status === 420 || r.status === 429)) await sleep(1000 * (Number(r.headers.get('retry-after')) || 5)); else if (!r || !(r.ok || r.status === 404)) await sleep(700 * (a + 1)); }
      if (!r || !(r.ok || r.status === 404)) return null;
      const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), days = r.ok ? (await r.json()).filter(d => d.date >= since) : [];
      let v = 0, sum = 0; for (const d of days){ v += d.volume; sum += d.average * d.volume; }
      histStore[k] = [v ? sum / v : 0, v / 30, Date.now()]; return histNow(g, id);
    })();
    HIST.set(k, p); return p;
  }
  function saveHist(){ const now = Date.now(), keys = Object.keys(histStore); for (const k of keys) if (now - histStore[k][2] > 12 * 3600e3) delete histStore[k];
    const left = Object.entries(histStore).sort((a, b) => b[1][2] - a[1][2]).slice(0, 3000); histStore = Object.fromEntries(left); store.set(HIST_K, histStore); }
  const hrs = t => t ? (Date.now() - Date.parse(t)) / 3600e3 : null;
  const ago = h => h == null ? '?' : h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : h < 48 ? Math.round(h) + ' h' : Math.round(h / 24) + ' days';
  function rate(p){
    let s = 100; const why = [], info = [], st0 = p.steps[0] || {}, hs = p.hs, sellEach = p.rev / p.n;
    const cut = (pts, lvl, short, long) => { s -= pts; why.push([lvl, short, long]); };
    if (!hs) cut(15, 'warn', 'no history', 'The price history could not be read: the usual price and the daily volume are unknown');
    else {
      info.push(`Usual price where you sell (30 days): ${isk(hs.avg)} · traded ${hs.vol >= 10 ? fmt(hs.vol) : hs.vol.toFixed(1)} a day`);
      const r = hs.avg ? sellEach / hs.avg : 0;
      if (r > 1.5) cut(40, 'bad', 'bait?', `The buy orders pay ${Math.round(r * 100)} % of the usual price: often bait (margin trading scam) or a mistake, cancelled or filled before you arrive`);
      else if (r > 1.15) cut(15, 'warn', 'above usual', `Sold ${Math.round((r - 1) * 100)} % above the usual price: these buy orders may not last`);
      if (hs.vol < 1) cut(25, 'bad', 'rarely traded', `Hardly ever traded where you sell (${hs.vol.toFixed(1)} a day): the buy orders may be stale or bait`);
      else if (hs.vol < 5) cut(15, 'warn', 'little traded', `Little traded where you sell (${hs.vol.toFixed(1)} a day)`);
    }
    const hb = hrs(st0.bi), hl = hrs(st0.si);
    info.push(`Best buy order updated ${ago(hb)} ago · cheapest sell order listed ${ago(hl)} ago`);
    if (hb != null && hb < 1 && p.j >= 5) cut(20, 'warn', 'contested', `The best buy order changed ${ago(hb)} ago and the trip is ${p.j} jumps: traders are active, it may move before you arrive`);
    if (hl != null && hl < 1) cut(10, 'warn', 'just listed', `The cheap sell order was listed ${ago(hl)} ago: someone else may buy it first`);
    const share = p.tot ? p.n / p.tot : 0;
    if (share > 0.95) cut(30, 'bad', 'takes them all', `You need ${Math.round(share * 100)} % of the buy orders that reach this station: if anyone sells before you, the deal is gone`);
    else if (share > 0.8) cut(15, 'warn', `takes ${Math.round(share * 100)} %`, `You need ${Math.round(share * 100)} % of the buy orders that reach this station: one other seller and the deal shrinks`);
    if (p.j > 35) cut(25, 'warn', 'very long trip', `Very long trip (${p.j} jumps): the orders will likely have moved when you arrive`);
    else if (p.j > 20) cut(15, 'warn', 'long trip', `Long trip (${p.j} jumps): prices change on the way`);
    s = Math.max(0, s);
    return { s, g:grade(s), why, info };
  }
  const tripRel = load => { const g = load.reduce((m, x) => m + Math.max(0, x.gain), 0) || 1, s = load.reduce((m, x) => m + x.rel.s * Math.max(0, x.gain), 0) / g;
    const why = load.flatMap(x => x.rel.why.map(w => [w[0], w[1], x.name + ': ' + w[2]])); return { s, g:grade(s), why, info:[] }; };
  const grade = s => s >= 80 ? 'High' : s >= 50 ? 'Medium' : 'Low';
  const relCell = r => { if (!r) return '<span class="dim">—</span>';
    const tip = [...r.why.map(w => '• ' + w[2]), ...r.info].join('\n'), top = r.why.slice().sort((a, b) => (a[0] === 'bad' ? 0 : 1) - (b[0] === 'bad' ? 0 : 1))[0];
    return `<span class="mm-rl mm-rl-${r.g[0].toLowerCase()}" title="${esc(tip) || 'Nothing against this deal'}">${r.g}</span>${top ? `<small class="mm-rw ${top[0]}">${esc(top[1])}${r.why.length > 1 ? ' +' + (r.why.length - 1) : ''}</small>` : ''}`; };

  /* ---------- Risque du trajet (16/12/2026) ----------
     Valeur de la soute (ce qu'elle vaut à la revente), systèmes low-sec / null-sec traversés (seulement si on les a autorisés),
     vaisseaux détruits la dernière heure sur la route (ESI /universe/system_kills/, relu toutes les 10 min). Points : High ≥ 50, Medium ≥ 20, Low. */
  let KILLS = null, killsAt = 0;
  async function loadKills(){ if (KILLS && Date.now() - killsAt < 10 * 60e3) return KILLS;
    try{ const r = await fetch(`${ESI}/universe/system_kills/`); if (r.ok){ KILLS = new Map((await r.json()).map(x => [x.system_id, x.ship_kills || 0])); killsAt = Date.now(); } }catch(e){}
    return KILLS || new Map(); }
  function pathOf(a, b){   // une route la plus courte par les systèmes autorisés (comme jumps())
    if (a === b) return [a]; const d = distFrom(b); if (!d.has(a)) return [];
    const out = [a]; let cur = a;
    while (cur !== b){ const k = d.get(cur), nx = (NB.get(cur) || []).find(t => d.get(t) === k - 1); if (nx == null) break; out.push(cur = nx); }
    return out;
  }
  function riskOf(from, to, value){
    const path = pathOf(from, to), why = []; let s = 0;
    const add = (pts, lvl, short, long) => { s += pts; why.push([lvl, short, long]); };
    if (value >= 2e9) add(50, 'bad', 'gank target', `Cargo worth ${isk(value)}: a target for suicide gankers even in high-sec (use a tanky hauler, a scout, or split the load)`);
    else if (value >= 500e6) add(30, 'warn', 'rich cargo', `Cargo worth ${isk(value)}: worth ganking in high-sec for some players`);
    else if (value >= 150e6) add(10, 'warn', 'cargo ' + isk(value), `Cargo worth ${isk(value)}`);
    const ls = path.filter(x => secCls(secOf(x)) === 'ls').length, ns = path.filter(x => secCls(secOf(x)) === 'ns').length;
    if (ns) add(40, 'bad', `${ns} null-sec`, `${ns} null-sec system${ns > 1 ? 's' : ''} on the route: bubbles and gate camps`);
    if (ls) add(ls > 3 ? 35 : 25, 'bad', `${ls} low-sec`, `${ls} low-sec system${ls > 1 ? 's' : ''} on the route: gate camps, no CONCORD`);
    // kills de la dernière heure : un hub en a toujours quelques-uns (duels, guerres) ; seul un système vraiment chaud compte,
    // et il compte plus quand la soute vaut la peine d'être gankée
    if (KILLS){ let k = 0, hot = null;
      for (const x of path){ const n = KILLS.get(x) || 0; k += n; const lim = secCls(secOf(x)) === 'hs' ? 10 : 5; if (n >= lim && (!hot || n > hot[1])) hot = [x, n]; }
      if (hot) add(value >= 150e6 ? 20 : value >= 50e6 ? 10 : 5, value >= 150e6 ? 'bad' : 'warn', `${hot[1]} kills in ${nameOf(hot[0])}`, `${hot[1]} ships destroyed in ${nameOf(hot[0])} in the last hour: gankers or a camp may be there`);
      if (k >= 25 && value >= 50e6) add(10, 'warn', `${k} kills on route`, `${k} ships destroyed on the route in the last hour`);
      why.push(['info', '', `Ships destroyed on the route in the last hour: ${k}`]); }
    return { s, g:s >= 50 ? 'High' : s >= 20 ? 'Medium' : 'Low', why, info:[path.length ? `Route: ${path.length} systems (${path.length - 1} jumps), ${ls} low-sec, ${ns} null-sec · cargo ${isk(value)}` : `Route unknown · cargo ${isk(value)}`] };
  }
  const riskCell = r => { if (!r) return '<span class="dim">—</span>';
    const tip = [...r.why.filter(w => w[0] !== 'info').map(w => '• ' + w[2]), ...r.info, ...r.why.filter(w => w[0] === 'info').map(w => w[2])].join('\n'), top = r.why.filter(w => w[0] !== 'info').sort((a, b) => (a[0] === 'bad' ? 0 : 1) - (b[0] === 'bad' ? 0 : 1))[0];
    return `<span class="mm-rk mm-rk-${r.g[0].toLowerCase()}" title="${esc(tip)}">${r.g}</span>${top ? `<small class="mm-rw ${top[0]}">${esc(top[1])}</small>` : ''}`; };

  /* ---------- Détail du calcul d'une ligne (16/12/2026) : achat → transport → vente → taxe → gain, les ordres utilisés un par un ---------- */
  function calcHtml(x, cid){
    const used = []; let q = 0;   // étapes utilisées pour les x.n unités
    for (const st of x.steps){ if (q >= x.n) break; const k = Math.min(st.n, x.n - q); q += k; used.push({ ...st, k }); }
    const lv = (key, age, loc) => { const m = new Map(); for (const u of used){ const id = u[key] + '|' + (loc ? u.loc : ''); const o = m.get(id) || m.set(id, { p:u[key], k:0, a:u[age], loc:u.loc }).get(id); o.k += u.k; } return [...m.values()]; };
    const buys = lv('buy', 'si'), sells = lv('sell', 'bi', true).sort((a, b) => b.p - a.p);
    const tax = x.rev * CFG.tax / 100, line = l => `<li>${l}</li>`;
    const ord = (l, side) => `<table class="mm-ct"><tbody>${l.map(o => `<tr><td class="r">${fmt(o.k)} ×</td><td class="r">${isk(o.p)}</td><td class="r">= ${isk(o.k * o.p)}</td><td class="dim">${side === 'sell' && o.loc !== x.lb ? 'order at ' + esc(shortSt(locName(o.loc, cid))) + ' (range) · ' : ''}${side === 'sell' ? 'updated' : 'listed'} ${ago(hrs(o.a))} ago</td></tr>`).join('')}</tbody></table>`;
    return `<ol class="mm-calc">
      ${line(`<b>Buy</b> ${fmt(x.n)} units at ${esc(shortSt(locName(x.la, cid)))} from ${buys.length} sell order${buys.length > 1 ? 's' : ''}: <b>${isk(x.cost)}</b> (${isk(x.cost / x.n)} each)${ord(buys, 'buy')}`)}
      ${line(`<b>Haul</b> ${fmt(x.n * x.vol)} m³ over ${x.j} jump${x.j === 1 ? '' : 's'}${x.jf ? ` (+${x.jf} from where you are)` : ''}${x.risk ? ` · route risk <b>${x.risk.g}</b>` : ''}`)}
      ${line(`<b>Sell</b> at ${esc(shortSt(locName(x.lb, cid)))} to ${sells.length} buy order${sells.length > 1 ? 's' : ''}: <b>${isk(x.rev)}</b> (${isk(x.rev / x.n)} each)${ord(sells, 'sell')}`)}
      ${line(`<b>Sales tax</b> ${CFG.tax} % of ${isk(x.rev)}: <b>−${isk(tax)}</b> <span class="dim">(no broker fee: you sell to buy orders)</span>`)}
      ${line(`<b>Gain</b> ${isk(x.rev)} − ${isk(tax)} − ${isk(x.cost)} = <b class="good">${isk(x.gain)}</b> · margin ${x.m.toFixed(1)} % · ${isk(x.gpj)} per jump`)}
    </ol>`;
  }

  /* ---------- Rapprochement des ordres, unité par unité ---------- */
  function match(sells, buys, tax){
    const sa = sells.map(o => ({ p:o.price, v:o.volume_remain, is:o.issued })), sb = buys.map(o => ({ p:o.price, v:o.volume_remain, mv:o.min_volume || 1, loc:o.location_id, is:o.issued }));
    const steps = []; let i = 0, j = 0;
    while (i < sa.length && j < sb.length){
      const s = sa[i], b = sb[j], unit = b.p * (1 - tax) - s.p, m = unit / s.p * 100;
      if (CFG.maxM && m > CFG.maxM){ j++; continue; }   // ordre d'achat bien au-dessus du reste : presque toujours un appât
      if (unit < CFG.minU || unit <= 0 || m < CFG.minM) break;
      const n = Math.min(s.v, b.v);
      if (b.mv > n){ j++; continue; }   // volume minimum de l'ordre trop grand pour ce qui reste : écarté
      steps.push({ n, buy:s.p, sell:b.p, unit, loc:b.loc, bi:b.is, si:s.is });
      s.v -= n; b.v -= n; if (!s.v) i++; if (!b.v) j++;
    }
    return steps;
  }
  function takeN(steps, n){ let q = 0, cost = 0, rev = 0, gain = 0; for (const st of steps){ const k = Math.min(st.n, n - q); if (k <= 0) break; q += k; cost += k * st.buy; rev += k * st.sell; gain += k * st.unit; } return { q, cost, rev, gain }; }
  // combien en prendre : la soute et le budget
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
  const locName = (loc, charId) => isNpc(loc) ? stNames.get(loc) || 'Station ' + loc : ((stInfo(charId, loc) || [])[1] || 'Structure ' + loc);
  const shortSt = n => String(n || '').replace(/ - .*$/, '').trim() || n;

  /* ---------- Recherche ---------- */
  let RES = null, busy = false, OPEN = '', FLT = { a:0, b:0 };   // FLT : systèmes d'achat et de vente choisis au-dessus du tableau (0 = tous)
  async function go(){
    if (busy) return;
    readForm();
    if (!CFG.regs.length) return toast('Tick at least one region.', true);
    const st = $('#mmSt0'), bar = $('#mmBar'), fill = bar.firstElementChild, btn = $('#mmGo');
    busy = true; btn.disabled = true; bar.hidden = false; fill.style.width = '0';
    const say = (t, p) => { st.textContent = t; if (p != null) fill.style.width = Math.round(p * 100) + '%'; };
    try{
      say('Loading the item list…', 0); await loadTypes();
      const ids = [...TYPES.keys()], per = Math.ceil(ids.length / 200), total = per * CFG.regs.length; let done = 0;
      const aggs = new Map();
      if (CFG.regs.length > 12) toast('Many regions: reading them takes a while.');
      for (const r of CFG.regs){ aggs.set(r, await regionAgg(r, ids, n => { done += n; say(`Reading the markets… ${Math.min(done, total)} / ${total}`, done / total * 0.45); })); }
      const cands = candidates(aggs).slice(0, 150);
      if (!cands.length){ RES = { rows:[], trips:[], cands:0, note:'' }; render(); say('No deal with these limits'); return; }
      // carnets d'ordres réels
      const jobs = []; for (const c of cands){ for (const r of c.sellR) jobs.push([r, c.id, 'sell']); for (const r of new Set([...c.buyR, ...c.sellR])) jobs.push([r, c.id, 'buy']); }
      let next = 0, got = 0, fails = 0;
      const worker = async () => { while (next < jobs.length){ const j = jobs[next++]; try{ await ordersOf(...j); }catch(e){ fails++; } got++; say(`Checking the real orders… ${got} / ${jobs.length}`, 0.45 + got / jobs.length * 0.4); } };
      await Promise.all(Array.from({ length:8 }, worker));
      const tax = CFG.tax / 100, books = [];
      for (const c of cands){
        const pick = async (regs, side) => (await Promise.all(regs.map(r => ordersOf(r, c.id, side).catch(() => [])))).flat()
          .filter(o => (allowedSec(o.system_id) || (side === 'buy' && o.range !== 'station')) && (isNpc(o.location_id) || (CFG.st && isStruct(o.location_id))));
        const buyAll = await pick([...new Set([...c.buyR, ...c.sellR])], 'buy');   // les régions d'achat aussi : un ordre d'achat à portée peut y être servi sur place
        books.push({ c, sells:groupBy(await pick(c.sellR, 'sell'), true).slice(0, 15), buys:groupBy(buyAll.filter(o => allowedSec(o.system_id)), false).slice(0, 15), buyAll });
      }
      // structures : seulement celles où le perso choisi peut entrer
      let stNote = '';
      const stChar = CFG.st ? (stChars().find(x => x.id === CFG.stChar) || null) : null;
      if (CFG.st){
        const want = new Set(); for (const bk of books) for (const g of [...bk.sells.slice(0, 6), ...bk.buys.slice(0, 6)]) if (isStruct(g.loc)) want.add(g.loc);
        if (!stChar) stNote = 'Player structures left out: log in with EVE (structures permission) to include the ones you can dock at.';
        else if (want.size){ const r = await checkStructures(stChar.id, [...want], (n, t) => say(`Checking your access to the structures… ${n} / ${t}`, 0.85 + n / Math.max(1, t) * 0.1));
          if (r.left) stNote = `${r.left} structure${r.left > 1 ? 's' : ''} left out: access not confirmed for ${stChar.name}.`; }
      }
      const stOk = loc => isNpc(loc) || (stChar && isStruct(loc) && (stInfo(stChar.id, loc) || [])[0] === 1);
      // couples (station d'achat, station de vente)
      const meSys = CFG.fromMe ? Number(B()?.me?.()) || 0 : 0, meOk = meSys && IDX.has(meSys) && meSys < 31000000;
      const cargo = CFG.cargo || Infinity, cash = (CFG.budget || 0) * 1e6 || Infinity, pairs = [];
      for (const { c, sells, buys, buyAll } of books){
        const S = sells.filter(g => stOk(g.loc)), mine = [];
        // où vendre : la station d'achat elle-même (vente sur place aux ordres dont la portée l'atteint) ou la station d'un ordre d'achat ;
        // à chaque endroit, tous les ordres d'achat qui l'atteignent (portée station, système, N sauts ou région, dans la région de l'ordre)
        const spot = (loc, sys) => { const list = buyAll.filter(o => reaches(o, loc, sys)).sort((x, y) => y.price - x.price); return list.length ? { loc, sys, list } : null; };
        const far = buys.filter(g => stOk(g.loc)).map(g => spot(g.loc, g.sys)).filter(Boolean);
        for (const a of S) for (const b of [spot(a.loc, a.sys), ...far.filter(g => g.loc !== a.loc)].filter(Boolean)){
          const top = b.list[0].price * (1 - tax) - a.list[0].price; if (top < CFG.minU || top <= 0 || top / a.list[0].price * 100 < CFG.minM) continue;
          const j = jumps(a.sys, b.sys); if (j == null || (CFG.maxJ && j > CFG.maxJ)) continue;
          const steps = match(a.list, b.list, tax); if (!steps.length) continue;
          const f = fit(steps, c.vol, cargo, cash); if (!f) continue;
          const jf = meOk ? jumps(meSys, a.sys) : null, jt = j + (jf || 0);
          let rng = false; for (let k = 0, q = 0; k < steps.length && q < f.n; q += steps[k++].n) if (steps[k].loc !== b.loc) rng = true;   // au moins un ordre utilisé est posé ailleurs (servi grâce à sa portée)
          const tot = b.list.reduce((m, o) => m + o.volume_remain, 0);
          mine.push({ id:c.id, name:c.name, vol:c.vol, ship:!!c.ship, la:a.loc, lb:b.loc, sa:a.sys, sb:b.sys, rng, tot, steps, n:f.n, cost:f.cost, rev:f.rev, gain:f.gain, unit:f.gain / f.n, m:f.gain / f.cost * 100, j, jf, gpj:f.gain / Math.max(1, jt) });
        }
        mine.sort((x, y) => y.gpj - x.gpj); pairs.push(...mine.slice(0, 25));
      }
      // fiabilité : historique des prix (30 jours) là où l'on vend, pour les meilleurs couples
      const want = []; { const seen = new Set();
        for (const p of pairs.slice().sort((x, y) => y.gpj - x.gpj)){ const k = regionOf(p.sb) + ':' + p.id; if (!seen.has(k)){ seen.add(k); want.push([regionOf(p.sb), p.id]); } if (want.length >= 300) break; } }
      let hn = 0, hnext = 0;
      const hw = async () => { while (hnext < want.length){ const [g, id] = want[hnext++]; await histOf(g, id).catch(() => null); say(`Reading the price history… ${++hn} / ${want.length}`, 0.9 + hn / Math.max(1, want.length) * 0.07); } };
      await Promise.all(Array.from({ length:8 }, hw)); saveHist();
      for (const p of pairs){ p.hs = histNow(regionOf(p.sb), p.id); p.rel = rate(p); }
      say('Kills on the routes…', 0.97); await loadKills();
      for (const p of pairs) p.risk = riskOf(p.sa, p.sb, p.rev);
      say('Naming the stations…', 0.97);
      await nameStations(pairs.flatMap(p => [p.la, p.lb]));
      RES = { pairs, trips:trips(pairs, cargo, cash), cands:cands.length, fails, stNote, charId:stChar ? stChar.id : '', at:new Date(), ships:CFG.ships !== false, meSys:meOk ? meSys : 0, fromMeAsked:CFG.fromMe };
      OPEN = ''; FLT = { a:0, b:0 }; render();
      say(`${new Set(pairs.map(p => p.id)).size} item${pairs.length === 1 ? '' : 's'} · ${RES.trips.length} trip${RES.trips.length === 1 ? '' : 's'}`, 1);
    }catch(e){ say(''); toast(e.message || String(e), true); }
    finally{ busy = false; btn.disabled = false; bar.hidden = true; }
  }
  // voyages : même station d'achat et même station de vente, la soute et le budget remplis par les meilleurs gains au m³
  function trips(pairs, cargo, cash){
    const m = new Map(); for (const p of pairs){ const k = p.la + '>' + p.lb; (m.get(k) || m.set(k, []).get(k)).push(p); }
    const out = [];
    for (const list of m.values()){
      let room = cargo, money = cash; const load = [];
      for (const p of list.slice().sort((x, y) => y.gain / (y.n * y.vol) - x.gain / (x.n * x.vol))){ if (room <= 0 || money <= 0) break;
        const f = fit(p.steps, p.vol, room, money); if (!f) continue;
        const x = { ...p, n:f.n, cost:f.cost, rev:f.rev, gain:f.gain, unit:f.gain / f.n, m:f.gain / f.cost * 100 }; x.rel = rate(x); x.risk = riskOf(x.sa, x.sb, x.rev);
        load.push(x); room -= f.n * p.vol; money -= f.cost; }
      if (!load.length) continue;
      const p0 = list[0], gain = load.reduce((s, x) => s + x.gain, 0), cost = load.reduce((s, x) => s + x.cost, 0), vol = load.reduce((s, x) => s + x.n * x.vol, 0);
      out.push({ la:p0.la, lb:p0.lb, sa:p0.sa, sb:p0.sb, j:p0.j, jf:p0.jf, rng:load.some(x => x.rng), rel:tripRel(load), risk:riskOf(p0.sa, p0.sb, load.reduce((m, x) => m + x.rev, 0)), load:load.sort((x, y) => y.gain - x.gain), gain, cost, vol, m:gain / cost * 100, gpj:gain / Math.max(1, p0.j + (p0.jf || 0)) });
    }
    return out.sort((a, b) => b.gpj - a.gpj);
  }

  /* ---------- Affichage ---------- */
  const SORTS = { gpj:'gain per jump', gain:'gain', m:'margin', j:'jumps', rel:'reliability', risk:'route risk' };
  const sorter = k => k === 'j' ? (a, b) => (a.j + (a.jf || 0)) - (b.j + (b.jf || 0)) || b.gpj - a.gpj : k === 'rel' ? (a, b) => ((b.rel || {}).s || 0) - ((a.rel || {}).s || 0) || b.gpj - a.gpj : k === 'risk' ? (a, b) => ((a.risk || {}).s || 0) - ((b.risk || {}).s || 0) || b.gpj - a.gpj : (a, b) => b[k] - a[k];
  const sysCell = sy => { const v = secOf(sy); return `<span class="mm-sys"><i style="color:${secColor(v)}">${secTxt(v)}</i> ${esc(nameOf(sy))}</span>`; };
  const locCell = (loc, sy, cid, each) => { const n = locName(loc, cid); return `<span class="mm-loc" data-sys="${sy}" title="${esc(n)}&#10;Right-click: set destination">${isStruct(loc) ? '<b class="mm-ps" title="Player structure">PS</b> ' : ''}${esc(shortSt(n))}<small>${sysCell(sy)}${each != null ? ` · <b class="mm-each">${isk(each)}</b>` : ''}</small></span>`; };
  // vente sur place (même station que l'achat) ou à un ordre d'achat posé ailleurs, servi grâce à sa portée
  const rngTag = x => x.la === x.lb ? ' <b class="mm-rg" title="Sell where you buy: buy orders of this region whose range reaches this station">on site</b>'
    : x.rng ? ' <b class="mm-rg" title="Part of it sells to buy orders placed at other stations, whose range reaches this one: open the market window here and sell">range</b>' : '';
  const jCell = x => `${x.j}${x.jf ? `<small class="in" title="Jumps from where you are to the purchase">+${x.jf}</small>` : ''}`;
  function render(){
    const out = $('#mmOut'); if (!RES) return;
    if (!RES.pairs.length){
      out.innerHTML = `<div class="empty">No deal with these limits${RES.cands ? ` (${RES.cands} items looked promising on the region-wide prices, none holds in the real orders of the allowed stations)` : ''}. Lower the minimum margin or the gain per unit, add regions or security levels.</div>${RES.stNote ? `<p class="note">${esc(RES.stNote)}</p>` : ''}`;
      return;
    }
    // filtre par système d'achat / de vente : chaque liste ne propose que les systèmes qui ont un résultat avec l'autre choix
    const okA = p => !FLT.a || p.sa === FLT.a, okB = p => !FLT.b || p.sb === FLT.b;
    const P = RES.pairs.filter(p => okA(p) && okB(p) && shipOk(p));
    const opts = (side, other, cur) => { const m = new Map(); for (const p of RES.pairs) if (other(p) && shipOk(p)){ const sy = p[side]; (m.get(sy) || m.set(sy, new Set()).get(sy)).add(p.id); }
      if (cur && !m.has(cur)) m.set(cur, new Set());
      return `<option value="0">All systems</option>` + [...m].sort((x, y) => nameOf(x[0]).localeCompare(nameOf(y[0]))).map(([sy, ids]) => `<option value="${sy}"${sy === cur ? ' selected' : ''}>${esc(nameOf(sy))} (${secTxt(secOf(sy))}) · ${ids.size}</option>`).join(''); };
    const flt = `<div class="mm-flt"><label>Buy in <select data-flt="a" aria-label="System where to buy">${opts('sa', okB, FLT.a)}</select></label><button type="button" class="small" data-fswap title="Swap the two systems" aria-label="Swap the two systems">⇄</button><label>Sell in <select data-flt="b" aria-label="System where to sell">${opts('sb', okA, FLT.b)}</select></label>${FLT.a || FLT.b ? `<button type="button" class="small" data-fclr>Clear</button>` : ''}<span class="dim">${FLT.a && FLT.b && FLT.a === FLT.b ? 'Bought and sold in the same system' : 'The number is the items found there'}</span></div>`;
    const best = new Map(); const sk = ['gpj', 'gain', 'm'].includes(CFG.sort) ? CFG.sort : 'gpj';
    for (const p of P){ const o = best.get(p.id); if (!o || p[sk] > o[sk]) best.set(p.id, p); }
    const items = [...best.values()].sort(sorter(CFG.sort)), tr = tripList(), cid = RES.charId;
    const th = (k, t, tip) => `<th class="r mm-sort${CFG.sort === k ? ' on' : ''}" data-sort="${k}" title="${esc(tip)}">${t}${CFG.sort === k ? ' ▾' : ''}</th>`;
    const head = `<div class="mm-tabs" role="tablist"><button type="button" role="tab" data-tab="items" aria-selected="${CFG.tab === 'items'}">Items <b>${items.length}</b></button><button type="button" role="tab" data-tab="trips" aria-selected="${CFG.tab === 'trips'}">Trips <b>${tr.length}</b></button><span class="dim mm-at">Orders read at ${RES.at.toLocaleTimeString()} · sorted by ${SORTS[CFG.sort]}</span></div>`;
    let html = '';
    if (!(CFG.tab === 'trips' ? tr : items).length) html = `<div class="empty">Nothing between these two systems. Pick another system or Clear.</div>`;
    else if (CFG.tab === 'trips'){
      html = `<div class="mm-tw"><table class="mm-t"><thead><tr><th>Buy in</th><th>Sell in</th>${th('j', 'Jumps', 'Gate jumps between the two stations, in the systems allowed (+ from where you are). 0 = sold where it is bought, to buy orders whose range reaches it')}<th class="r">Items</th><th class="r" title="Money to put in">Cost</th><th class="r">m³</th>${th('m', 'Margin', 'Gain divided by the money put in, after the sales tax')}${th('rel', 'Reliability', 'How likely the deal is still there when you arrive: usual price and daily volume where you sell (30 days), age of the orders, share of the buy orders you need, length of the trip. Hover for the reasons')}${th('risk', 'Route risk', 'Danger of the trip: value of the cargo (gankers), low-sec and null-sec systems on the route, ships destroyed there in the last hour. Hover for the details')}${th('gain', 'Gain', 'Gain of the trip after the sales tax: one cargo, within your budget')}${th('gpj', 'ISK / jump', 'Gain divided by the jumps')}</tr></thead><tbody>
        ${tr.slice(0, 60).map((t, i) => { const k = t.la + '>' + t.lb, open = OPEN === k; return `<tr class="mm-row${open ? ' open' : ''}" data-open="${k}"><td>${locCell(t.la, t.sa, cid)}</td><td>${locCell(t.lb, t.sb, cid)}${rngTag(t)}</td><td class="r">${jCell(t)}</td><td class="r">${t.load.length}</td><td class="r">${isk(t.cost)}</td><td class="r">${fmt(t.vol)}</td><td class="r">${t.m.toFixed(0)} %</td><td class="mm-rc">${relCell(t.rel)}</td><td class="mm-rc">${riskCell(t.risk)}</td><td class="r good"><b>${isk(t.gain)}</b></td><td class="r good"><b>${isk(t.gpj)}</b></td></tr>`
          + (open ? `<tr class="mm-sub"><td colspan="11"><table class="mm-t mm-in"><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Buy each</th><th class="r">Sell each</th><th class="r">Margin</th><th>Reliability</th><th class="r">Gain</th></tr></thead><tbody>${t.load.map(x => `<tr><td>${itemCell(x)}<details class="mm-cd"><summary>How this gain is found</summary>${calcHtml(x, cid)}</details></td><td class="r">${fmt(x.n)}</td><td class="r">${isk(x.cost / x.n)}</td><td class="r">${isk(x.rev / x.n)}</td><td class="r">${x.m.toFixed(0)} %</td><td class="mm-rc">${relCell(x.rel)}</td><td class="r good">${isk(x.gain)}</td></tr>`).join('')}</tbody></table><button type="button" class="small" data-copy="${i}">Copy the shopping list</button></td></tr>` : ''); }).join('')}
        </tbody></table></div>`;
    } else {
      html = `<div class="mm-tw"><table class="mm-t"><thead><tr><th>Item</th><th class="r" title="Units to buy: what the orders give within your limits, one cargo and your budget">Qty</th><th title="Station where to buy, the price of its cheapest sell order and the average paid">Buy at · price</th><th title="Station where to sell at once to buy orders, the price of the best buy order and the average received (before tax); other stations that also buy it from the same purchase">Sell at · direct sale price</th>${th('j', 'Jumps', 'Gate jumps between the two stations, in the systems allowed (+ from where you are). 0 = sold where it is bought, to buy orders whose range reaches it')}${th('m', 'Margin', 'Gain divided by the money put in, after the sales tax')}${th('rel', 'Reliability', 'How likely the deal is still there when you arrive: usual price and daily volume where you sell (30 days), age of the orders, share of the buy orders you need, length of the trip. Hover for the reasons')}${th('risk', 'Route risk', 'Danger of the trip: value of the cargo (gankers), low-sec and null-sec systems on the route, ships destroyed there in the last hour. Hover for the details')}${th('gain', 'Gain', 'Gain after the sales tax for these units')}${th('gpj', 'ISK / jump', 'Gain divided by the jumps')}</tr></thead><tbody>
        ${items.slice(0, 100).map(x => { const k = 'i' + x.id + ':' + x.la + '>' + x.lb, open = OPEN === k; return `<tr class="mm-row${open ? ' open' : ''}" data-open="${k}" title="Click: how this gain is found"><td>${itemCell(x)}</td><td class="r">${fmt(x.n)}<small>${fmt(x.n * x.vol)} m³</small></td><td>${buyCell(x, cid)}</td><td>${sellCell(x, cid, P.filter(a => a.id === x.id && a.la === x.la && a.lb !== x.lb).sort((a, b) => b.gain - a.gain).slice(0, 3))}</td><td class="r">${jCell(x)}</td><td class="r">${x.m.toFixed(0)} %</td><td class="mm-rc">${relCell(x.rel)}</td><td class="mm-rc">${riskCell(x.risk)}</td><td class="r good"><b>${isk(x.gain)}</b><small>${isk(x.cost)} in</small></td><td class="r good"><b>${isk(x.gpj)}</b></td></tr>` + (open ? `<tr class="mm-sub"><td colspan="10">${calcHtml(x, cid)}</td></tr>` : ''); }).join('')}
        </tbody></table></div>`;
    }
    const foot = [CFG.ships !== false && !RES.ships ? 'Ships were left out of this search: Read the markets again to include them.' : '', RES.stNote, RES.fromMeAsked && !RES.meSys ? 'Jumps from where you are not counted: your position is unknown or outside the systems allowed.' : '', RES.fails ? `${RES.fails} order book${RES.fails > 1 ? 's' : ''} could not be read.` : ''].filter(Boolean);
    out.innerHTML = head + flt + (FLT.a || FLT.b ? totals(items, tr) : '') + html + `<p class="note">Right-click a station to set the route there. Prices move: check them in game before you buy. ${foot.map(esc).join(' ')}</p>`;
  }
  // filtre appliqué : gain total et volume de cargaison de ce qui est affiché
  let LOAD = [];   // la soute remplie (onglet Items), pour Copy the shopping list
  function totals(items, tr){
    const cargo = CFG.cargo || Infinity, cash = (CFG.budget || 0) * 1e6 || Infinity;
    const cg = cargo === Infinity ? 'no cargo limit' : fmt(cargo) + ' m³';
    const jt = FLT.a && FLT.b ? jumps(FLT.a, FLT.b) : null, jTxt = jt != null ? ` · ${jt} jump${jt === 1 ? '' : 's'}` : '';
    const cell = (t, v, cls) => `<span><small>${t}</small><b${cls ? ` class="${cls}"` : ''}>${v}</b></span>`;
    if (CFG.tab === 'trips'){
      if (!tr.length) return '';
      const g = tr.reduce((a, t) => a + t.gain, 0), c = tr.reduce((a, t) => a + t.cost, 0), v = tr.reduce((a, t) => a + t.vol, 0);
      return `<div class="mm-tot"><div class="mm-tl">All ${tr.length} trip${tr.length === 1 ? '' : 's'} shown${jTxt}</div>${cell('Total gain', isk(g), 'good')}${cell('Cost', isk(c))}${cell('Cargo volume', fmt(v) + ' m³')}${cell('Margin', (g / c * 100).toFixed(0) + ' %')}</div>`;
    }
    if (!items.length){ LOAD = []; return ''; }
    const g = items.reduce((a, x) => a + x.gain, 0), c = items.reduce((a, x) => a + x.cost, 0), v = items.reduce((a, x) => a + x.n * x.vol, 0);
    // une soute : les meilleurs gains au m³ d'abord, dans la soute et le budget
    let room = cargo, money = cash; LOAD = [];
    for (const p of items.slice().sort((x, y) => y.gain / (y.n * y.vol) - x.gain / (x.n * x.vol))){ if (room <= 0 || money <= 0) break;
      const f = fit(p.steps, p.vol, room, money); if (!f) continue;
      LOAD.push({ name:p.name, n:f.n, gain:f.gain, cost:f.cost, v:f.n * p.vol }); room -= f.n * p.vol; money -= f.cost; }
    const lg = LOAD.reduce((a, x) => a + x.gain, 0), lc = LOAD.reduce((a, x) => a + x.cost, 0), lv = LOAD.reduce((a, x) => a + x.v, 0);
    const full = cargo === Infinity ? '' : ` <i class="dim">(${Math.round(lv / cargo * 100)} %)</i>`;
    return `<div class="mm-tot"><div class="mm-tl">All ${items.length} item${items.length === 1 ? '' : 's'} shown${jTxt}${cargo !== Infinity && v > cargo ? ` <span class="dim">· more than one cargo: ${Math.ceil(v / cargo)} trips of ${cg}</span>` : ''}</div>${cell('Total gain', isk(g), 'good')}${cell('Cost', isk(c))}${cell('Cargo volume', fmt(v) + ' m³')}${cell('Margin', c ? (g / c * 100).toFixed(0) + ' %' : '-')}</div>`
      + (LOAD.length ? `<div class="mm-tot"><div class="mm-tl">In one cargo (${cg}, budget ${cash === Infinity ? 'no limit' : isk(cash)}): ${LOAD.length} item${LOAD.length === 1 ? '' : 's'}, best gain per m³ first <button type="button" class="small" data-copyload>Copy the shopping list</button></div>${cell('Gain', isk(lg), 'good')}${cell('Cost', isk(lc))}${cell('Cargo volume', fmt(lv) + ' m³' + full)}${jt != null ? cell('ISK / jump', isk(lg / Math.max(1, jt)), 'good') : cell('Margin', (lg / lc * 100).toFixed(0) + ' %')}</div>` : '');
  }
  const shipOk = p => CFG.ships !== false || !p.ship;
  const tripList = () => (CFG.ships !== false || !RES.pairs.some(p => p.ship) ? RES.trips : (RES.tripsNoShip ||= trips(RES.pairs.filter(p => !p.ship), CFG.cargo || Infinity, (CFG.budget || 0) * 1e6 || Infinity))).filter(t => (!FLT.a || t.sa === FLT.a) && (!FLT.b || t.sb === FLT.b)).sort(sorter(CFG.sort));
  // lieu d'achat avec son prix, lieux de vente directe (aux ordres d'achat) avec leur prix (16/12/2026)
  const buyCell = (x, cid) => { const lo = x.steps.length ? x.steps[0].buy : x.cost / x.n;
    return `${locCell(x.la, x.sa, cid)}<small class="mm-px" title="Price of the cheapest sell order · average paid for the ${fmt(x.n)} units">buy <b class="mm-each">${isk(lo)}</b>${Math.abs(x.cost / x.n - lo) > lo * 0.005 ? ` · avg ${isk(x.cost / x.n)}` : ''}</small>`; };
  const sellCell = (x, cid, alts) => { const hi = x.steps.length ? x.steps[0].sell : x.rev / x.n;
    return `${locCell(x.lb, x.sb, cid)}<small class="mm-px" title="Direct sale to buy orders: price of the best buy order · average received for the ${fmt(x.n)} units, before tax">direct sale <b class="mm-each">${isk(hi)}</b>${Math.abs(x.rev / x.n - hi) > hi * 0.005 ? ` · avg ${isk(x.rev / x.n)}` : ''}</small>${rngTag(x)}`
      + (alts && alts.length ? `<div class="mm-alt"><span class="dim">also sells at</span>${alts.map(a => `<span class="mm-loc" data-sys="${a.sb}" title="${esc(locName(a.lb, cid))} · ${a.j} jump${a.j === 1 ? '' : 's'} · gain ${isk(a.gain)} for ${fmt(a.n)} units&#10;Right-click: set destination">${esc(shortSt(locName(a.lb, cid)))} <b class="mm-each">${isk(a.steps.length ? a.steps[0].sell : a.rev / a.n)}</b> <span class="dim">${a.j} j</span></span>`).join('')}</div>` : ''); };
  const itemCell = x => `<span class="mm-it"><img src="https://images.evetech.net/types/${x.id}/icon?size=32" width="20" height="20" alt="" loading="lazy">${esc(x.name)}<button type="button" class="mm-cp" data-cpn="${esc(x.name)}" title="Copy the name" aria-label="Copy the name">⧉</button></span>`;
  $('#mmGo').addEventListener('click', go);
  $('#mmOut').addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (t){ CFG.tab = t.dataset.tab; saveCfg(); render(); return; }
    const s = e.target.closest('[data-sort]'); if (s){ CFG.sort = s.dataset.sort; saveCfg(); render(); return; }
    const c = e.target.closest('[data-cpn]'); if (c){ navigator.clipboard.writeText(c.dataset.cpn).then(() => toast('Copied: ' + c.dataset.cpn), () => toast('Copy not allowed', true)); return; }
    const cp = e.target.closest('[data-copy]');
    if (cp){ const t = tripList()[Number(cp.dataset.copy)]; if (t) navigator.clipboard.writeText(t.load.map(x => `${x.name} ${x.n}`).join('\n')).then(() => toast('Shopping list copied'), () => toast('Copy not allowed', true)); return; }
    if (e.target.closest('[data-copyload]')){ navigator.clipboard.writeText(LOAD.map(x => `${x.name} ${x.n}`).join('\n')).then(() => toast('Shopping list copied'), () => toast('Copy not allowed', true)); return; }
    if (e.target.closest('[data-fswap]')){ FLT = { a:FLT.b, b:FLT.a }; OPEN = ''; render(); return; }
    if (e.target.closest('[data-fclr]')){ FLT = { a:0, b:0 }; OPEN = ''; render(); return; }
    const r = e.target.closest('[data-open]'); if (r){ OPEN = OPEN === r.dataset.open ? '' : r.dataset.open; render(); }
  });
  $('#mmOut').addEventListener('change', e => { const f = e.target.closest('[data-flt]'); if (!f) return; FLT[f.dataset.flt] = Number(f.value) || 0; OPEN = ''; render(); });
  // clic droit sur une station : le menu Set destination de la carte (modes de route habituels)
  $('#mmOut').addEventListener('contextmenu', e => {
    const l = e.target.closest('[data-sys]'); if (!l) return;
    const b = B(); if (!b || !b.nodeMenu) return;
    e.preventDefault(); const sy = Number(l.dataset.sys);
    b.nodeMenu(String(sy), e.clientX, e.clientY, nameOf(sy));
  });
  drawForm();
})();
