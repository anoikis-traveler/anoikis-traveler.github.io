/* =====================================================================
   ANOIKIS TRAVELER · ASSET ROUTE (widget de la carte ET page v3/asset-route)
   Toutes les stations NPC où le personnage a des biens, et le trajet le plus
   court pour passer par toutes, en high-sec seulement par défaut, région par
   région ou tout d'un coup. Un seul code pour les deux endroits :
   - dans la carte : [data-wid="assets"] du dock, pont window.AnoikisBridge de la carte ;
   - sur la page v3/asset-route/ : même boîte, pont fourni par asset-route/page.js
     (connexion EVE de la page, standalone:true).
   Le pont donne : chars(), current(charId) (peut renvoyer une promesse), demo(),
   esi(charId, path, method) -> Response, loginAssets(asAlt, charId), toast(m, err).
   - carte du k-space : galaxy-data.js
   - volumes des objets : appraisal/data/types.json (si présent sur le site)
   - prix estimés : ESI /markets/prices (comme la fenêtre des biens du jeu)
   Style : v3/asset-route.css. Réglages communs (clé « route.cfg »).
   ===================================================================== */
(function(){
  'use strict';
  const box = document.querySelector('[data-wid="assets"]');
  if (!box || !window.ANOIKIS_GALAXY) return;
  const $ = s => box.querySelector(s);
  { const body = box.querySelector('.ar'); if (body && !body.children.length) body.innerHTML = `
    <div class="ar-form">
      <label class="f">Character<select id="arChar"></select></label>
      <div class="ar-cs"><span id="arCharSt"></span><button type="button" class="small primary" id="arAllow" hidden>Allow assets access</button></div>
      <label class="f">Start <span class="dim">(empty: where you are)</span><input id="arStart" list="arSysList" placeholder="e.g. Jita" autocomplete="off" spellcheck="false"></label>
      <span class="ar-lbl">Route</span>
      <div class="ar-seg" role="group" aria-label="Compute"><button type="button" data-armode="region">Region by region</button><button type="button" data-armode="all">All at once</button></div>
      <label class="f">Region<select id="arRegion" aria-label="Region to visit"></select></label>
      <span class="ar-lbl">Systems allowed</span>
      <div class="ar-seg" role="group" aria-label="Systems allowed"><button type="button" data-arsec="hs" title="Stations and paths in high-sec only">High-sec</button><button type="button" data-arsec="ls" title="Also low-sec">+ Low</button><button type="button" data-arsec="ns" title="Also null-sec (never wormhole space)">+ Null</button></div>
      <div class="ar-rad"><label><input type="checkbox" id="arRadOn"> Only within</label><input type="number" id="arRad" min="1" max="99" step="1" value="10" aria-label="Jumps around the start"><span>jumps of the start, any region</span></div>
      <label class="ar-chk"><input type="checkbox" id="arRet"> Come back to the start</label>
      <div class="row"><button type="button" class="primary" id="arGo">Read my assets &amp; route</button><span class="dim" id="arSt"></span></div>
      <details id="arReg" class="ar-reg" hidden></details>
    </div>
    <div id="arOut" aria-live="polite"><p class="note">Every NPC station where the character has assets, in the systems allowed, and the shortest trip through them. Wormhole space is always left out.</p></div>`; }
  const ESI = 'https://esi.evetech.net/latest';
  const B = () => window.AnoikisBridge || null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const toast = (m, e) => { const b = B(); if (b) b.toast(m, e); };
  const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
  const CFG = Object.assign({ char:'', mode:'region', ret:false, start:'', skip:[], skipSys:[], skipStations:[], full:true, sec:'hs', radOn:false, rad:10, only:0 }, store.get('route.cfg', {}));
  const radius = () => CFG.radOn ? Math.max(1, Math.min(99, Number(CFG.rad) || 10)) : Infinity;   // rayon en sauts autour du départ, toutes régions confondues
  const saveCfg = () => store.set('route.cfg', CFG);

  /* ---------- Carte du k-space (galaxy-data.js) ---------- */
  const G = window.ANOIKIS_GALAXY, NAMES = G.n.split('|');
  const IDX = new Map(), BYNAME = new Map();
  G.id.forEach((id, i) => { IDX.set(id, i); BYNAME.set(NAMES[i].toLowerCase(), id); });
  const NB = new Map(); for (let k = 0; k < G.g.length; k += 2){ const a = G.id[G.g[k]], b = G.id[G.g[k + 1]]; (NB.get(a) || NB.set(a, []).get(a)).push(b); (NB.get(b) || NB.set(b, []).get(b)).push(a); }
  const secOf = sy => IDX.has(sy) ? G.sec[IDX.get(sy)] : null, nameOf = sy => IDX.has(sy) ? NAMES[IDX.get(sy)] : 'system ' + sy;
  const regionOf = sy => IDX.has(sy) ? G.regions[G.r[IDX.get(sy)]][4] : 0;
  const regionName = g => (G.regions.find(r => r[4] === g) || ['Region ' + g])[0];
  const secColor = v => v == null ? 'var(--dim)' : v >= 0.45 ? (v >= 0.75 ? '#5fb8f2' : '#5fd68a') : v > 0 ? '#f2a74b' : '#ef5a5a';
  const secTxt = v => v == null ? '' : (v > 0 && v < 0.05 ? 0.1 : Math.round(v * 10) / 10).toFixed(1);
  const isPoch = sy => IDX.has(sy) && G.regions[G.r[IDX.get(sy)]][0] === 'Pochven';
  const allowed = sy => { const v = secOf(sy); if (v == null || sy >= 31000000 || isPoch(sy)) return false; return CFG.sec === 'ns' ? true : CFG.sec === 'ls' ? v > 0 : v >= 0.45; };
  const SEC_TXT = { hs:'high-sec only', ls:'high-sec + low-sec', ns:'high, low and null-sec' };
  const bfsCache = new Map();
  function bfs(src){
    if (bfsCache.has(src)) return bfsCache.get(src);
    const dist = new Map([[src, 0]]), par = new Map(); let ring = [src];
    while (ring.length){ const next = []; for (const s of ring) for (const t of (NB.get(s) || [])) if (allowed(t) && !dist.has(t)){ dist.set(t, dist.get(s) + 1); par.set(t, s); next.push(t); } ring = next; }
    const o = { dist, par }; bfsCache.set(src, o); return o;
  }
  const D = (a, b) => { const d = bfs(a).dist.get(b); return d === undefined ? Infinity : d; };
  function pathBetween(a, b){ const { par } = bfs(a), out = [b]; let c = b; while (c !== a){ c = par.get(c); if (c === undefined) return [a, b]; out.unshift(c); } return out; }

  /* ---------- Plus court trajet (exact jusqu'à 14 arrêts, sinon plus proche voisin + 2-opt) ---------- */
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

  /* ---------- Volumes et prix ---------- */
  let TYPES = null, PRICES = null;
  async function loadTypes(){
    if (TYPES) return TYPES; TYPES = new Map();
    for (const u of ['/appraisal/data/types-lite.json', '../appraisal/data/types-lite.json', '../../appraisal/data/types-lite.json']){   // version allégée (tools/types-lite/build.py)
      try{ const r = await fetch(u); if (!r.ok) continue; const d = await r.json(), shipCat = Object.keys(d.c).find(k => d.c[k] === 'Ship');
        for (const [id, name, vol, grp] of d.t){ const g = d.g[grp]; TYPES.set(id, [Number(vol) || 0, !!g && String(g[1]) === String(shipCat), name]); } break; }catch(e){} }
    return TYPES;
  }
  async function loadPrices(){
    if (PRICES) return PRICES; PRICES = new Map();
    try{ for (const x of await (await fetch(`${ESI}/markets/prices/`)).json()) PRICES.set(x.type_id, Number(x.average_price || x.adjusted_price) || 0); }catch(e){}
    return PRICES;
  }
  const isk = v => v >= 1e12 ? (v / 1e12).toFixed(2) + ' T' : v >= 1e9 ? (v / 1e9).toFixed(2) + ' B' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : v >= 1e3 ? (v / 1e3).toFixed(0) + ' k' : fmt(v);
  const m3 = v => v >= 100 ? fmt(v) : v.toLocaleString('en-US', { maximumFractionDigits:1 });

  /* ---------- Biens -> stations ---------- */
  async function loadStations(charId, say){
    const b = B(); say('Reading the assets…');
    const first = await b.esi(charId, `/characters/${charId}/assets/?page=1`), pages = Number(first.headers.get('x-pages')) || 1, all = await first.json();
    for (let p = 2; p <= pages; p++){ say(`Reading the assets… ${p} / ${pages}`); all.push(...await (await b.esi(charId, `/characters/${charId}/assets/?page=${p}`)).json()); }
    const byId = new Map(all.map(a => [a.item_id, a]));
    const root = a => { let c = a, n = 0; while (c.location_type === 'item' && byId.has(c.location_id) && n++ < 30) c = byId.get(c.location_id); return c; };
    say('Item volumes and prices…'); const types = await loadTypes(), prices = await loadPrices();
    const perStation = new Map(), load = new Map(); let inSpace = 0, structures = 0, safety = 0;
    for (const a of all){ const r = root(a);
      if (a.location_flag === 'AssetSafety' || r.location_flag === 'AssetSafety'){ safety++; continue; }
      if (r.location_type === 'station'){ perStation.set(r.location_id, (perStation.get(r.location_id) || 0) + 1);
        const L = load.get(r.location_id) || load.set(r.location_id, { vol:0, ships:0, unk:0, isk:0, itemIsk:0, shipIsk:0, inventory:new Map() }).get(r.location_id), ty = types.get(a.type_id);
        const quantity = Number(a.quantity) || 1;
        const value = a.is_blueprint_copy ? 0 : (prices.get(a.type_id) || 0) * quantity;
        const key = String(a.type_id) + (a.is_blueprint_copy ? ':copy' : '');
        const item = L.inventory.get(key) || { name:ty?.[2] || 'Type #' + a.type_id, quantity:0, value:0, copy:!!a.is_blueprint_copy };
        item.quantity += quantity;
        item.value += value;
        L.inventory.set(key, item);
        L.isk += value;
        // vaisseaux : la coque et les modules montés comptent dans la valeur des vaisseaux, pas dans le volume ni la valeur des objets
        if (ty && ty[1]){ L.ships += a.quantity || 1; L.shipIsk += value; }
        else if (a.location_type === 'item' && /Slot/.test(a.location_flag || '')) L.shipIsk += value;
        else { L.itemIsk += value;
        if (ty) L.vol += ty[0] * (a.quantity || 1); else L.unk++; } }
      else if (r.location_type === 'solar_system') inSpace++; else structures++; }
    const ids = [...perStation.keys()], info = new Map(); let done = 0;
    await Promise.all(Array.from({ length:8 }, async () => { while (ids.length){ const id = ids.pop();
      try{ const r = await fetch(`${ESI}/universe/stations/${id}/`); if (r.ok){ const x = await r.json(); info.set(id, { name:x.name, sys:x.system_id }); } }catch(e){}
      say(`Stations: ${++done} / ${perStation.size}`); } }));
    return { total:all.length, perStation, load, info, inSpace, structures, safety };
  }
  // carte de démonstration : des biens fictifs dans de vraies stations
  function demoStations(){
    const L = [['Jita IV - Moon 4 - Caldari Navy Assembly Plant','Jita',212,8400,3,4.2e9],['Perimeter II - Moon 1 - Caldari Navy Testing Facilities','Perimeter',18,620,0,1.4e8],
      ['Amarr VIII (Oris) - Emperor Family Academy','Amarr',64,12500,2,9.1e8],['Dodixie IX - Moon 20 - Federation Navy Assembly Plant','Dodixie',41,3100,1,6.5e8],
      ['Rens VI - Moon 8 - Brutor Tribe Treasury','Rens',27,1900,1,3.0e8],['Hek VIII - Moon 12 - Boundless Creation Factory','Hek',9,240,0,2.2e7],
      ['Osmon II - Moon 1 - Spacelane Patrol Testing Facilities','Osmon',33,5200,2,4.8e8],['Sobaseki VII - Moon 6 - Caldari Navy Logistic Support','Sobaseki',6,90,0,9.0e6],
      ['Botane IX - Moon 2 - Federal Intelligence Office','Botane',12,700,0,6.6e7],['Tama VII - Moon 9 - Republic Security Services Testing Facilities','Tama',15,410,1,1.1e8]];
    const perStation = new Map(), load = new Map(), info = new Map();
    L.forEach(([n, s, items, vol, ships, v], k) => { const id = 60000000 + k, sy = BYNAME.get(s.toLowerCase()); if (!sy) return;
      perStation.set(id, items);
      const inventory = new Map([
        ['minerals', {name:'Tritanium',quantity:items * 250,value:v * .15}],
        ['modules', {name:'Large Shield Extender II',quantity:Math.max(1,Math.floor(items / 3)),value:v * (ships ? .25 : .85)}]
      ]);
      if (ships) inventory.set('ships', {name:'Vexor',quantity:ships,value:v * .60});
      load.set(id, { vol, ships, unk:0, isk:v, itemIsk:ships ? v * .40 : v, shipIsk:ships ? v * .60 : 0, inventory }); info.set(id, { name:n, sys:sy }); });
    return { total:[...perStation.values()].reduce((a, b) => a + b, 0), perStation, load, info, inSpace:2, structures:5, safety:0, demo:true };
  }

  /* ---------- Plan ---------- */
  function plan(data, start, mode, ret, skip, skipSys, skipStations){
    const stops = new Map(), off = new Map(), offStations = new Map(), ignored = { notHS:0, unknown:0, unreachable:0, far:0, list:[] }, R = radius();
    for (const [stId, cnt] of data.perStation){ const i = data.info.get(stId); if (!i){ ignored.unknown++; continue; }
      if (!allowed(i.sys)){ ignored.notHS++; ignored.list.push(`${i.name.split(' - ')[0]} (${secTxt(secOf(i.sys))})`); continue; }
      if (D(start, i.sys) === Infinity){ ignored.unreachable++; continue; }
      if (D(start, i.sys) > R){ ignored.far++; continue; }
      if (CFG.only && regionOf(i.sys) !== CFG.only){ ignored.otherReg = (ignored.otherReg || 0) + 1; continue; }
      if (skip.has(regionOf(i.sys))) continue;
      const into = skipSys.has(i.sys) ? off : skipStations.has(stId) ? offStations : stops;
      const s = into.get(i.sys) || { sys:i.sys, stations:[] }, ld = data.load.get(stId) || { vol:0, ships:0, unk:0, isk:0 };
      s.stations.push({ id:stId, name:i.name, items:cnt, vol:ld.vol, ships:ld.ships, unk:ld.unk, isk:ld.isk || 0, itemIsk:ld.itemIsk ?? ld.isk ?? 0, shipIsk:ld.shipIsk || 0 }); into.set(i.sys, s); }
    const groups = new Map();
    for (const sy of stops.keys()){ const g = mode === 'region' ? regionOf(sy) : 0; (groups.get(g) || groups.set(g, []).get(g)).push(sy); }
    const legs = []; let cur = start; const remaining = new Set(groups.keys());
    while (remaining.size){
      let bg = null, bd = Infinity; for (const g of remaining){ const d = Math.min(...groups.get(g).map(s => D(cur, s))); if (d < bd){ bd = d; bg = g; } }
      remaining.delete(bg);
      const origin = cur, order = tour(groups.get(bg), cur, false), seq = [];
      for (const sy of order){ const p = pathBetween(cur, sy); seq.push({ stop:stops.get(sy), jumps:p.length - 1, path:p }); cur = sy; }
      legs.push({ region:bg, origin, seq, jumps:seq.reduce((m, x) => m + x.jumps, 0) });
    }
    let back = null; if (ret && cur !== start){ const p = pathBetween(cur, start); back = { jumps:p.length - 1, path:p }; }
    return { legs, back, total:legs.reduce((m, l) => m + l.jumps, 0) + (back ? back.jumps : 0), off:[...off.values()], offStations:[...offStations.values()].flatMap(s => s.stations), stops:stops.size, stations:[...stops.values()].reduce((m, s) => m + s.stations.length, 0), ignored };
  }

  /* ---------- Points de passage dans le jeu ---------- */
  function wpList(seqs, back){
    const L = [];
    for (const x of seqs){ if (CFG.full) for (const sy of x.path.slice(1, -1)) L.push({ id:sy, label:nameOf(sy) }); for (const st of x.stop.stations) L.push({ id:st.id, label:st.name }); }
    if (back){ if (CFG.full) for (const sy of back.path.slice(1)) L.push({ id:sy, label:nameOf(sy) }); else { const e = back.path[back.path.length - 1]; L.push({ id:e, label:nameOf(e) }); } }
    return L;
  }
  async function sendWaypoints(list){
    const b = B(); if (!list.length) return;
    const showRoute = () => { try{ const g = window.AnoikisGalaxy; if (g && g.route) list.forEach((x, i) => g.route(x.id, i > 0)); }catch(e){} };   // la tournée, dessinée sur la galaxie
    if (b.demo() || STATE.data.demo){ toast(`Demo: ${list.length} waypoint${list.length > 1 ? 's' : ''} would be sent to EVE`); showRoute(); return; }
    const c = b.chars().find(x => x.id === String(CFG.char)); if (!c){ toast('Choose a logged-in character', true); return; }
    if (!c.wp){ toast('Allow "Set destination" first: EVE login', true); b.loginAssets(c.id !== (b.chars()[0] || {}).id, c.id); return; }
    try{
      for (let i = 0; i < list.length; i++){
        if (list.length > 3) toast(`Sending to EVE… ${i + 1} / ${list.length}`);
        const q = new URLSearchParams({ destination_id:list[i].id, add_to_beginning:'false', clear_other_waypoints:String(i === 0) });
        await b.esi(c.id, `/ui/autopilot/waypoint/?${q}`, 'POST'); }
      toast(list.length > 1 ? `${list.length} waypoints sent to EVE` : `Destination set: ${list[0].label}`);
      showRoute();
    }catch(e){ toast(e.message, true); }
  }

  /* ---------- Affichage ---------- */
  const out = $('#arOut'), say = m => { $('#arSt').textContent = m; };
  const ZERO = { vol:0, ships:0, unk:0, isk:0, itemIsk:0, shipIsk:0 };
  const addLoad = (o, x) => ({ vol:o.vol + (x.vol || 0), ships:o.ships + (x.ships || 0), unk:o.unk + (x.unk || 0), isk:o.isk + (x.isk || 0), itemIsk:o.itemIsk + (x.itemIsk || 0), shipIsk:o.shipIsk + (x.shipIsk || 0) });
  const sysLoad = st => st.stations.reduce(addLoad, ZERO);
  // une étape : volume des objets (sans vaisseaux), valeur des objets, puis les vaisseaux et leur valeur (un morceau de texte chacun, traduits sur la page)
  const loadTxt = ld => `<span>${volTxt(ld)}</span> · <span>Items: ${isk(ld.itemIsk)} ISK</span>${ld.ships ? ` · <span>Ships (${ld.ships}): ${isk(ld.shipIsk)} ISK</span>` : ''}`;
  // réglages en morceaux séparés (un nœud de texte chacun : la page complète les traduit avec v3/i18n.js)
  const optTxt = () => ` · <span>${SEC_TXT[CFG.sec]}</span>${CFG.only ? ` · <span>${esc(regionName(CFG.only))}</span> <span>only</span>` : ''}${CFG.radOn ? ` · <span>within ${radius()} jumps</span>` : ''}${CFG.ret ? ' · <span>back to the start</span>' : ''}`;
  const volTxt = x =>`${m3(x.vol || 0)} m³${x.unk ? '+' : ''}`;
  const pathTxt = p => p.map(sy => `<span style="color:${secColor(secOf(sy))}">${esc(nameOf(sy))}</span>`).join(' → ');
  function stationMarkup(station, included = true){
    return `<details class="ar-station" data-inventory="${station.id}">
      <summary><b>${esc(station.name)}</b> <span class="dim">· ${fmt(station.items)} stacks · ${isk(station.isk)} ISK est.</span></summary>
      <label class="ar-station-toggle"><input type="checkbox" data-skipstation="${station.id}"${included ? ' checked' : ''} aria-label="Include ${esc(station.name)} as a waypoint"> Include waypoint</label>
      <div class="ar-stock"></div>
    </details>`;
  }
  // inventaire d'une station (rempli à la première ouverture) et case « Include waypoint » : route affichée et fenêtre de revue
  function wireStations(root, data, openStations){
    root.querySelectorAll('[data-skipstation]').forEach(input => input.onchange = () => {
      const id = Number(input.dataset.skipstation), excluded = new Set(CFG.skipStations || []);
      if (input.checked) excluded.delete(id); else excluded.add(id);
      CFG.skipStations = [...excluded]; saveCfg(); if (root === mb) STATE.ok = false; replan();
      root.querySelector('[data-skipstation="' + id + '"]')?.focus();
    });
    root.querySelectorAll('[data-inventory]').forEach(details => {
      details.addEventListener('toggle', () => {
        const target = details.querySelector('.ar-stock');
        if (!details.open || target.childElementCount) return;
        const inventory = data.load.get(Number(details.dataset.inventory))?.inventory;
        const items = inventory ? [...inventory.values()].sort((a,b) => b.value - a.value || a.name.localeCompare(b.name)) : [];
        target.innerHTML = items.length ? `<table aria-label="Station inventory"><thead><tr><th>Item</th><th>Qty</th><th>ISK est.</th></tr></thead><tbody>${items.map(item => `<tr><td>${esc(item.name)}${item.copy ? ' (BPC)' : ''}</td><td>${fmt(item.quantity)}</td><td>${item.value > 0 ? isk(item.value) : '—'}</td></tr>`).join('')}</tbody></table>` : '<span class="dim">No inventory available.</span>';
      });
      details.open = openStations.has(details.dataset.inventory);
    });
  }
  function showPlan(P, start, data){
    const openStations = new Set([...out.querySelectorAll('[data-inventory][open]')].map(el => el.dataset.inventory));
    const openStops = new Set([...out.querySelectorAll('.ar-stop[open]')].map(el => el.dataset.system));
    let n = 0;
    const lowSys = new Set(), nullSys = new Set();
    for (const p of P.legs.flatMap(l => l.seq.map(x => x.path)).concat(P.back ? [P.back.path] : [])) for (const sy of p){ const v = secOf(sy); if (v != null && v < 0.45) (v > 0 ? lowSys : nullSys).add(sy); }
    const all = P.legs.flatMap(l => l.seq.map(x => sysLoad(x.stop))).reduce(addLoad, ZERO);
    const bad = P.ignored;
    out.innerHTML = `
      <div class="ar-tiles"><div><b>${fmt(P.total)}</b><span>jumps</span></div><div><b>${fmt(P.stops)}</b><span>stops</span></div><div><b>${volTxt(all).replace(' m³', '')}</b><span>items m³</span></div><div><b>${isk(all.itemIsk)}</b><span>items ISK</span></div><div><b>${isk(all.shipIsk)}</b><span>${all.ships ? `${all.ships} ship${all.ships > 1 ? 's' : ''} ISK` : 'ships ISK'}</span></div></div>
      <p class="ar-meta">From <b style="color:${secColor(secOf(start))}">${esc(nameOf(start))}</b>${optTxt()} · <span>${fmt(data.total)} assets read</span>${data.demo ? ' · <b class="ar-demo">demo data</b>' : ''}</p>
      ${lowSys.size || nullSys.size ? `<div class="ar-warn">⚠ Leaves high-sec: ${lowSys.size ? `${lowSys.size} low-sec` : ''}${lowSys.size && nullSys.size ? ' and ' : ''}${nullSys.size ? `${nullSys.size} null-sec` : ''} system(s) on the way.</div>` : ''}
      <div class="row ar-send"><button type="button" class="primary small" id="arWpAll"${P.stations ? '' : ' disabled'} title="Clears your waypoints in EVE and sends the whole route">⤳ Send route to EVE</button><button type="button" class="small" id="arCopy">Copy</button>
        <label title="EVE plans each leg with your own autopilot setting. Sending every system keeps you on this route."><input type="checkbox" id="arFull"${CFG.full ? ' checked' : ''}> every system</label></div>
      ${P.legs.map((l, li) => `<div class="ar-leg">
        <div class="ar-lh"><b>${l.region ? esc(regionName(l.region)) : 'All regions'}</b><span>${l.seq.length} stop${l.seq.length > 1 ? 's' : ''} · ${l.jumps} j</span>${P.legs.length > 1 ? `<button type="button" class="small" data-wpleg="${li}" title="Clears your waypoints and sends this region">⤳</button>` : ''}</div>
        ${l.seq.map(x => { const ld = sysLoad(x.stop); return `<details class="ar-stop" data-system="${x.stop.sys}"${openStops.has(String(x.stop.sys)) || x.stop.stations.some(st => openStations.has(String(st.id))) ? ' open' : ''}><summary title="Click to see the stations and what is in them">
          <input type="checkbox" checked data-skipsys="${x.stop.sys}" title="Untick to leave this system out" aria-label="Go to ${esc(nameOf(x.stop.sys))}"><span class="ar-n">${++n}</span>
          <span class="ar-sys"><i style="color:${secColor(secOf(x.stop.sys))}">${secTxt(secOf(x.stop.sys))}</i> <b>${esc(nameOf(x.stop.sys))}</b><small>${loadTxt(ld)}</small></span>
          <span class="ar-j">${x.jumps} j</span><button type="button" class="small" data-wpstop="${x.stop.stations[0].id}" data-wpl="${esc(x.stop.stations[0].name)}" title="Set this station as your destination in EVE">⤳</button></summary>
          <div class="ar-det">${x.stop.stations.map(st => stationMarkup(st)).join('')}<div class="ar-path">${pathTxt(x.path)}</div></div></details>`; }).join('')}
      </div>`).join('')}
      ${P.back ? `<div class="ar-leg"><div class="ar-lh"><b>Back to the start</b><span>${P.back.jumps} j</span></div><div class="ar-path">${pathTxt(P.back.path)}</div></div>` : ''}
      ${P.off.length ? `<div class="ar-leg ar-off"><div class="ar-lh"><b>Left out by you</b><span>${P.off.length}</span><button type="button" class="small" id="arOffAll">All back</button></div>
        ${P.off.map(st => `<label class="ar-offi"><input type="checkbox" data-skipsys="${st.sys}"><i style="color:${secColor(secOf(st.sys))}">${secTxt(secOf(st.sys))}</i> ${esc(nameOf(st.sys))}<small>${isk(sysLoad(st).isk)} ISK</small></label>`).join('')}</div>` : ''}
      ${P.offStations.length ? `<div class="ar-leg ar-off"><div class="ar-lh"><b>Stations left out</b><span>${P.offStations.length}</span></div>${P.offStations.map(st => stationMarkup(st, false)).join('')}</div>` : ''}
      ${(bad.notHS || bad.far || bad.otherReg || bad.unreachable || bad.unknown || data.structures || data.inSpace || data.safety) ? `<details class="ar-left"><summary>Not on the route</summary>
        ${bad.notHS ? `<div>${bad.notHS} station(s) outside the systems allowed: ${esc(bad.list.slice(0, 8).join(', '))}${bad.list.length > 8 ? '…' : ''}</div>` : ''}
        ${bad.otherReg ? `<div>${bad.otherReg} station(s) in other regions</div>` : ''}
        ${bad.far ? `<div>${bad.far} station(s) farther than ${radius()} jumps from the start</div>` : ''}
        ${bad.unreachable ? `<div>${bad.unreachable} station(s) not reachable without leaving the systems allowed</div>` : ''}
        ${bad.unknown ? `<div>${bad.unknown} station(s) whose system could not be read, try again</div>` : ''}
        ${data.structures ? `<div>${data.structures} asset line(s) in player structures</div>` : ''}${data.inSpace ? `<div>${data.inSpace} in space</div>` : ''}${data.safety ? `<div>${data.safety} in asset safety</div>` : ''}</details>` : ''}`;
    $('#arFull').onchange = e => { CFG.full = e.target.checked; saveCfg(); };
    out.querySelectorAll('[data-skipsys]').forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = () => { const sy = Number(c.dataset.skipsys), set = new Set(CFG.skipSys || []);
      if (c.checked) set.delete(sy); else set.add(sy); CFG.skipSys = [...set]; saveCfg(); replan(); }; });
    const oa = $('#arOffAll'); if (oa) oa.onclick = () => { CFG.skipSys = []; saveCfg(); replan(); };
    wireStations(out, data, openStations);
    // une étape ouverte qui n'a qu'une station montre tout de suite son inventaire
    out.querySelectorAll('.ar-stop').forEach(d => d.addEventListener('toggle', () => { const st = d.querySelectorAll('.ar-det > [data-inventory]'); if (d.open && st.length === 1) st[0].open = true; }));
    $('#arWpAll').onclick = () => sendWaypoints(wpList(P.legs.flatMap(l => l.seq), P.back));
    out.querySelectorAll('[data-wpleg]').forEach(b => b.onclick = () => sendWaypoints(wpList(P.legs[Number(b.dataset.wpleg)].seq, null)));
    out.querySelectorAll('[data-wpstop]').forEach(b => b.onclick = e => { e.preventDefault(); sendWaypoints([{ id:Number(b.dataset.wpstop), label:b.dataset.wpl }]); });
    $('#arCopy').onclick = async () => { const L = []; let k = 0;
      for (const l of P.legs){ L.push(`== ${l.region ? regionName(l.region) : 'All regions'} (${l.jumps} jumps)`); for (const x of l.seq) L.push(`${++k}. ${nameOf(x.stop.sys)} ${secTxt(secOf(x.stop.sys))} (${x.jumps} j): ` + x.stop.stations.map(s => `${s.name} [${s.items} items, ${m3(s.vol || 0)} m³, items ~${isk(s.itemIsk || 0)} ISK${s.ships ? `, ${s.ships} ship(s) ~${isk(s.shipIsk || 0)} ISK` : ''}]`).join(' / ')); }
      if (P.back) L.push(`== Back to ${nameOf(start)} (${P.back.jumps} jumps)`); L.push(`Total: ${P.total} jumps`);
      try{ await navigator.clipboard.writeText(L.join('\n')); toast('Route copied'); }catch(e){ toast('Copy refused by the browser', true); } };
  }

  /* ---------- Régions à visiter ---------- */
  let STATE = null;
  function regionList(data, start){
    const by = new Map();
    const R = radius();
    for (const [stId, cnt] of data.perStation){ const i = data.info.get(stId); if (!i || !allowed(i.sys) || D(start, i.sys) > R || (CFG.only && regionOf(i.sys) !== CFG.only)) continue;
      const g = regionOf(i.sys), r = by.get(g) || by.set(g, { id:g, stations:0, items:0 }).get(g); r.stations++; r.items += cnt; }
    return [...by.values()];
  }
  function drawRegions(){
    const rb = $('#arReg'); if (!STATE || !STATE.regions.length || CFG.only){ rb.hidden = true; return; }
    const skip = new Set(CFG.skip), rs = STATE.regions.slice().sort((a, b) => regionName(a.id).localeCompare(regionName(b.id)));
    if (rb.hidden){ rb.hidden = false; rb.open = true; }   // la liste des régions s'affiche ouverte
    rb.innerHTML = `<summary>Regions to visit <span class="dim">${rs.length - rs.filter(r => skip.has(r.id)).length} / ${rs.length}</span></summary>
      <div class="row" style="gap:4px;margin:4px 0"><button type="button" class="small" id="arRegAll">All</button><button type="button" class="small" id="arRegNone">None</button></div>
      ${rs.map(r => `<label class="ar-ri"><input type="checkbox" data-reg="${r.id}"${skip.has(r.id) ? '' : ' checked'}><span>${esc(regionName(r.id))}</span><small>${r.stations} st.</small></label>`).join('')}`;
    const set = fn => { CFG.skip = fn(); saveCfg(); const o = rb.open; drawRegions(); rb.open = o; replan(); };
    rb.querySelectorAll('[data-reg]').forEach(c => c.onchange = () => set(() => [...rb.querySelectorAll('[data-reg]')].filter(x => !x.checked).map(x => Number(x.dataset.reg))));
    $('#arRegAll').onclick = () => set(() => []);
    $('#arRegNone').onclick = () => set(() => STATE.regions.map(r => r.id));
  }
  function replan(){
    if (!STATE) return;
    const P = plan(STATE.data, STATE.start, CFG.mode, CFG.ret, new Set(CFG.skip), new Set(CFG.skipSys || []), new Set(CFG.skipStations || []));
    if (modal.classList.contains('open')) return reviewPlan(P);
    if (!P.legs.length && !P.off.length && !P.offStations.length && CFG.only){ out.innerHTML = `<div class="empty">No assets in ${esc(regionName(CFG.only))}${CFG.radOn ? ` within ${radius()} jumps` : ''} in the systems allowed.</div>`; return; }
    if (!P.legs.length && !P.off.length && !P.offStations.length){ out.innerHTML = CFG.radOn && P.ignored.far && !STATE.regions.length ? `<div class="empty">No assets within ${radius()} jumps of ${esc(nameOf(STATE.start))}: widen the radius.</div>` : '<div class="empty">No region selected: tick at least one above.</div>'; return; }
    if (!STATE.ok){ out.innerHTML = `<div class="ar-wait"><p>Route ready: <b>${P.stops} stop${P.stops > 1 ? 's' : ''}</b>, ${fmt(P.total)} jumps. Check it and validate it.</p><button type="button" class="primary" id="arReview">Review &amp; validate the route</button></div>`; $('#arReview').onclick = openReview; return; }
    showPlan(P, STATE.start, STATE.data);
    const rv = document.createElement('div'); rv.className = 'row'; rv.innerHTML = '<button type="button" class="small" id="arReview">Review the route</button>'; out.prepend(rv); $('#arReview').onclick = openReview;
  }

  /* ---------- Fenêtre de revue : chaque système de la route, case à décocher, recalcul, validation ---------- */
  const modal = document.createElement('div');
  modal.className = 'modal'; modal.id = 'arModal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'armTitle');
  modal.innerHTML = `<div class="mbox ar-mbox"><h2 id="armTitle">Asset route · review</h2><div id="armBody"></div>
    <div class="row ar-mfoot"><button type="button" id="armCancel">Cancel</button><span class="grow" style="flex:1"></span><button type="button" class="primary" id="armOk">✓ Validate the route</button></div></div>`;
  document.body.appendChild(modal);
  const mb = modal.querySelector('#armBody');
  const armOpen = new Set(), armStations = new Set();   // systèmes et stations ouverts dans la revue (gardés quand la route est recalculée)
  function openReview(){ modal.classList.add('open'); replan(); }
  function closeReview(){ modal.classList.remove('open'); }
  modal.querySelector('#armCancel').onclick = () => { closeReview(); replan(); };
  modal.querySelector('#armOk').onclick = () => { STATE.ok = true; closeReview(); replan(); toast('Route validated'); };
  modal.addEventListener('click', e => { if (e.target === modal){ closeReview(); replan(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')){ closeReview(); replan(); } });
  function reviewPlan(P){
    const rows = P.legs.flatMap(l => l.seq.map(x => ({ l, x })));
    const tot = rows.map(r => sysLoad(r.x.stop)).reduce(addLoad, ZERO);
    let n = 0, lastReg = null, cum = 0;   // cum : volume des objets ramassés depuis le départ (sans les vaisseaux)
    mb.innerHTML = `<p class="note">From <b style="color:${secColor(secOf(STATE.start))}">${esc(nameOf(STATE.start))}</b>${optTxt()}. <span>Untick a system to leave it out: the route is computed again at once.</span></p>
      <div class="ar-tiles arm-tiles"><div><b>${fmt(P.total)}</b><span>jumps</span></div><div><b>${fmt(P.stops)}</b><span>systems</span></div><div><b>${volTxt(tot)}</b><span>items, ships left out</span></div><div><b>${isk(tot.itemIsk)}</b><span>items ISK</span></div><div><b>${fmt(tot.ships)}</b><span>ships</span></div><div><b>${isk(tot.shipIsk)}</b><span>ships ISK</span></div></div>
      ${rows.length ? `<table class="arm-t"><thead><tr><th title="Untick to leave the system out">Go</th><th>#</th><th>System</th><th class="r" title="Packaged volume of the items, ships and their fitted modules left out">Items m³</th><th class="r" title="Items picked up since the start, ships left out: what your hold carries after this stop">Total m³</th><th class="r" title="Estimated value of the items, ships and their fitted modules left out">Items value</th><th class="r">Ships</th><th class="r" title="Estimated value of the ships, with their fitted modules">Ships value</th><th class="r" title="Jumps from the previous stop">Jumps</th></tr></thead><tbody>
        ${rows.map(({ l, x }) => { const ld = sysLoad(x.stop), head = CFG.mode === 'region' && l.region !== lastReg ? (lastReg = l.region, `<tr class="arm-reg"><td colspan="9">${esc(regionName(l.region))} · ${l.seq.length} stop${l.seq.length > 1 ? 's' : ''} · ${l.jumps} j</td></tr>`) : '';
          const sy = x.stop.sys, op = armOpen.has(sy); cum += ld.vol || 0;
          return head + `<tr><td><input type="checkbox" checked data-skipsys="${sy}" aria-label="Go to ${esc(nameOf(sy))}"></td><td class="dim mono">${++n}</td>
            <td><b>${esc(nameOf(sy))}</b> <span class="mono" style="color:${secColor(secOf(sy))}">${secTxt(secOf(sy))}</span> <button type="button" class="small arm-open" data-armsys="${sy}" aria-expanded="${op}" title="See the stations and what is in them"><span class="arm-cv">${op ? '▾' : '▸'}</span> <span>Contents</span></button><small>${x.stop.stations.length} station${x.stop.stations.length > 1 ? 's' : ''}${CFG.mode !== 'region' ? ' · ' + esc(regionName(regionOf(sy))) : ''}</small></td>
            <td class="r mono">${volTxt(ld).replace(' m³', '')}</td><td class="r mono dim">${m3(cum)}</td><td class="r mono">${isk(ld.itemIsk)}</td><td class="r mono">${ld.ships || '–'}</td><td class="r mono">${ld.ships ? isk(ld.shipIsk) : '–'}</td><td class="r mono">${x.jumps}</td></tr>
            <tr class="arm-det" data-armdet="${sy}"${op ? '' : ' hidden'}><td colspan="9">${x.stop.stations.map(st => stationMarkup(st)).join('')}</td></tr>`; }).join('')}
        ${P.back ? `<tr class="arm-reg"><td colspan="8">Back to ${esc(nameOf(STATE.start))}</td><td class="r mono">${P.back.jumps}</td></tr>` : ''}</tbody></table>` : '<p class="empty">Every system is left out.</p>'}
      ${P.off.length ? `<h3>Left out <button type="button" class="small" id="armAll">Put them all back</button></h3><table class="arm-t arm-off"><tbody>${P.off.map(st => { const ld = sysLoad(st);
          return `<tr><td><input type="checkbox" data-skipsys="${st.sys}" aria-label="Go to ${esc(nameOf(st.sys))}"></td><td><b>${esc(nameOf(st.sys))}</b> <span class="mono" style="color:${secColor(secOf(st.sys))}">${secTxt(secOf(st.sys))}</span></td><td class="r mono">${volTxt(ld)}</td><td class="r mono">${isk(ld.itemIsk)}</td><td class="r mono">${ld.ships ? ld.ships + ' ship' + (ld.ships > 1 ? 's' : '') : ''}</td><td class="r mono">${ld.ships ? isk(ld.shipIsk) : ''}</td></tr>`; }).join('')}</tbody></table>` : ''}`;
    mb.querySelectorAll('[data-skipsys]').forEach(c => c.onchange = () => { const sy = Number(c.dataset.skipsys), set = new Set(CFG.skipSys || []);
      if (c.checked) set.delete(sy); else set.add(sy); CFG.skipSys = [...set]; saveCfg(); STATE.ok = false; replan(); });
    const all = mb.querySelector('#armAll'); if (all) all.onclick = () => { CFG.skipSys = []; saveCfg(); STATE.ok = false; replan(); };
    wireStations(mb, STATE.data, armStations);
    mb.querySelectorAll('[data-inventory]').forEach(d => d.addEventListener('toggle', () => { if (d.open) armStations.add(d.dataset.inventory); else armStations.delete(d.dataset.inventory); }));
    // « Contents » : les stations du système et leur inventaire (ouvert d'office s'il n'y a qu'une station)
    mb.querySelectorAll('[data-armsys]').forEach(b => b.onclick = () => {
      const sy = Number(b.dataset.armsys), row = mb.querySelector(`[data-armdet="${sy}"]`), open = row.hidden;
      row.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.querySelector('.arm-cv').textContent = open ? '▾' : '▸';
      if (open){ armOpen.add(sy); const st = row.querySelectorAll('[data-inventory]'); if (st.length === 1) st[0].open = true; } else armOpen.delete(sy);
    });
    modal.querySelector('#armOk').disabled = !rows.length;
  }

  /* ---------- Commandes ---------- */
  function fillChars(){
    const b = B(); if (!b) return;
    const cs = b.chars(), sel = $('#arChar'), st = $('#arCharSt'), demo = b.demo();
    sel.innerHTML = cs.length ? cs.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('') : `<option value="">${demo ? 'Demo pilot' : 'Not logged in'}</option>`;
    if (cs.length){ if (!cs.some(c => c.id === String(CFG.char))) CFG.char = cs[0].id; sel.value = CFG.char; }
    const c = cs.find(x => x.id === String(CFG.char)), btn = $('#arAllow');
    st.innerHTML = demo && !cs.length ? '<span class="dim">Demo: sample assets, no EVE login needed.</span>' : !c ? `<span class="dim">${b.standalone ? 'No character logged in on this browser yet.' : 'Log in with EVE on the map first.'}</span>` : c.assets ? '<span style="color:var(--ok)">✓ Assets access</span>' : '<span class="bad">No access to the assets yet.</span>';
    // sur la page, le bouton de connexion reste toujours là (personnage choisi ou nouveau personnage)
    btn.hidden = b.standalone ? false : !c || c.assets; btn.textContent = c && c.assets ? 'Log in again with EVE' : 'Allow assets access';
    btn.onclick = () => b.loginAssets(cs.indexOf(c) > 0, c ? c.id : '');
  }
  async function startOf(){
    const typed = $('#arStart').value.trim();
    if (typed){ const id = BYNAME.get(typed.toLowerCase()); if (!id) throw new Error(`System "${typed}" not found`); return id; }
    const b = B(), cur = b && await Promise.resolve(b.current(CFG.char)).catch(() => null); const id = cur && (BYNAME.get(String(cur.name || '').toLowerCase()) || Number(cur.id));
    if (id && IDX.has(Number(id))) return Number(id);
    throw new Error('Type your starting system');
  }
  async function run(){
    const b = B(); if (!b) return;
    const demo = b.demo() && !b.chars().length, c = b.chars().find(x => x.id === String(CFG.char));
    if (!demo && !c){ toast(b.standalone ? 'Log in with EVE first' : 'Log in with EVE on the map first', true); return; }
    if (!demo && !c.assets){ toast('Allow the access to the assets first', true); return; }
    CFG.start = $('#arStart').value.trim(); saveCfg(); bfsCache.clear();
    $('#arGo').disabled = true;
    try{
      say('Where are you…');
      let start = await startOf().catch(e => { if (demo) return BYNAME.get('jita'); throw e; });
      if (demo && !$('#arStart').value.trim() && !allowed(start)) start = BYNAME.get('jita');   // démo : vous êtes dans un trou de ver, on part de Jita
      if (!allowed(start)) throw new Error(`The start (${nameOf(start)}, ${secTxt(secOf(start))}) is not in the systems allowed: type another starting system${CFG.sec !== 'ns' ? ', or allow more' : ''}`);
      const data = demo ? demoStations() : await loadStations(c.id, say);
      say('Computing the route…'); await new Promise(r => setTimeout(r, 20));
      const regions = regionList(data, start);
      CFG.skip = CFG.skip.filter(g => regions.some(r => r.id === g)); saveCfg();
      STATE = { data, start, regions, ok:false }; armOpen.clear(); armStations.clear(); drawRegions(); say(''); openReview();
    }catch(e){ say(''); toast(e.message || 'Something went wrong', true); }
    $('#arGo').disabled = false;
  }
  function setSec(v){
    CFG.sec = v; saveCfg(); bfsCache.clear(); fillSysList();
    if (!STATE) return;
    if (!allowed(STATE.start)){ STATE = null; drawRegions(); out.innerHTML = '<div class="empty">The start is outside the systems allowed: type another starting system, or allow more.</div>'; return; }
    STATE.regions = regionList(STATE.data, STATE.start); drawRegions(); replan();
  }
  function fillSysList(){
    let dl = document.getElementById('arSysList');
    if (!dl){ dl = document.createElement('datalist'); dl.id = 'arSysList'; box.appendChild(dl); }
    dl.innerHTML = G.id.filter(allowed).map(id => `<option value="${esc(nameOf(id))}">`).join('');
  }
  const seg = (attr, val, fn) => box.querySelectorAll(`[${attr}]`).forEach(b => { b.setAttribute('aria-pressed', String(b.getAttribute(attr) === val));
    b.onclick = () => { box.querySelectorAll(`[${attr}]`).forEach(x => x.setAttribute('aria-pressed', String(x === b))); fn(b.getAttribute(attr)); }; });
  $('#arChar').onchange = e => { CFG.char = e.target.value; saveCfg(); fillChars(); };
  $('#arStart').value = CFG.start || '';
  seg('data-armode', CFG.mode, v => { CFG.mode = v; saveCfg(); replan(); });
  // systèmes autorisés : niveaux cumulés (+ Null comprend le low-sec et le high-sec), donc tous les niveaux inclus sont allumés
  { const LV = ['hs', 'ls', 'ns'], bs = [...box.querySelectorAll('[data-arsec]')];
    const show = v => bs.forEach(b => b.setAttribute('aria-pressed', String(LV.indexOf(b.dataset.arsec) <= LV.indexOf(v))));
    show(CFG.sec || 'hs'); bs.forEach(b => b.onclick = () => { show(b.dataset.arsec); setSec(b.dataset.arsec); }); }
  const radSync = () => { $('#arRad').disabled = !CFG.radOn; $('#arRadOn').checked = !!CFG.radOn; $('#arRad').value = CFG.rad; };
  const radChange = () => { CFG.radOn = $('#arRadOn').checked; CFG.rad = Math.max(1, Math.min(99, Number($('#arRad').value) || 10)); saveCfg(); radSync();
    if (STATE){ STATE.regions = regionList(STATE.data, STATE.start); drawRegions(); replan(); } };
  $('#arRadOn').onchange = radChange; $('#arRad').onchange = radChange; $('#arRad').oninput = () => { if (Number($('#arRad').value) >= 1) radChange(); };
  radSync();
  { const sel = $('#arRegion'), ks = G.regions.filter(r => !r[3] && r[0] !== 'Pochven' && G.r.some((g, i) => G.regions[g] === r && G.sec[i] !== undefined)).sort((a, b) => a[0].localeCompare(b[0]));
    sel.innerHTML = '<option value="0">All regions</option>' + ks.map(r => `<option value="${r[4]}">${esc(r[0])}</option>`).join('');
    sel.value = String(CFG.only || 0); if (sel.value !== String(CFG.only || 0)){ CFG.only = 0; sel.value = '0'; }
    sel.onchange = () => { CFG.only = Number(sel.value) || 0; saveCfg(); if (STATE){ STATE.regions = regionList(STATE.data, STATE.start); drawRegions(); replan(); } }; }
  $('#arRet').checked = !!CFG.ret; $('#arRet').onchange = e => { CFG.ret = e.target.checked; saveCfg(); replan(); };
  $('#arGo').onclick = run;
  fillSysList();
  // la liste des personnages suit les connexions de la carte
  let lastC = ''; setInterval(() => { const b = B(); if (!b) return; const k = JSON.stringify(b.chars()) + b.demo(); if (k !== lastC){ lastC = k; fillChars(); } }, 1500);
})();
