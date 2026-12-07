/* =====================================================================
   ANOIKIS TRAVELER · WIDGET ACTIVITÉ
   Systèmes à X sauts (portes) autour du pilote, classés du plus actif au moins actif.
   Données de la dernière heure publiées par CCP (ESI, les mêmes que Dotlan) :
   kills de vaisseaux, de capsules, de NPC (ratting) et sauts.
   Position : le système du pilote ; en W-space, les sorties k-space de la carte de chaîne ;
   ou un système saisi. Réglages gardés dans ce navigateur.
   ===================================================================== */
(function(){
  'use strict';
  const G = window.ANOIKIS_GALAXY, box = document.getElementById('actWidget');
  if (!G || !box) return;
  const ESI = 'https://esi.evetech.net/latest';
  const KEY = 'anoikis.activity.v1';
  const st = Object.assign({ range:5, sort:'score', from:'' }, (() => { try{ return JSON.parse(localStorage.getItem(KEY)) || {}; }catch(e){ return {}; } })());
  const save = () => { try{ localStorage.setItem(KEY, JSON.stringify(st)); }catch(e){} };
  const $ = s => box.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

  /* ---------- Données statiques (SDE) ---------- */
  const N = G.id.length, NAMES = G.n.split('|'), REGN = G.regions.map(r => r[0]), REGWH = G.regions.map(r => !!r[3]);
  const byId = new Map(), byName = new Map();
  for (let i = 0; i < N; i++){ byId.set(String(G.id[i]), i); byName.set(NAMES[i].toLowerCase(), i); }
  const adj = Array.from({ length:N }, () => []);
  for (let j = 0; j < G.g.length; j += 2){ adj[G.g[j]].push(G.g[j + 1]); adj[G.g[j + 1]].push(G.g[j]); }
  const isWh = i => REGWH[G.r[i]];
  const SEC_COL = ['#8d3264','#722020','#bb1116','#ce440f','#dc6d07','#f3fd82','#71e554','#60dba3','#4ecef8','#399aeb','#2c75e1'];
  const secR = s => (s > 0 && s < 0.05) ? 0.1 : Math.round(s * 10) / 10;
  const secCol = i => { const s = secR(G.sec[i]); return REGN[G.r[i]] === 'Pochven' ? '#d65a9a' : SEC_COL[s <= 0 ? 0 : Math.min(10, Math.round(s * 10))]; };
  const dotlan = i => 'https://evemaps.dotlan.net/system/' + encodeURIComponent(NAMES[i].replace(/ /g, '_'));

  /* ---------- Activité (ESI, dernière heure) ---------- */
  let act = null, prev = null, actAt = 0, nextAt = 0, loadT = 0, loading = false, err = '';
  async function load(){
    if (loading) return; loading = true; err = ''; render();
    try{
      const [k, j] = await Promise.all([fetch(ESI + '/universe/system_kills/'), fetch(ESI + '/universe/system_jumps/')]);
      if (!k.ok || !j.ok) throw new Error('ESI ' + (k.ok ? j.status : k.status));
      const kills = await k.json(), jumps = await j.json(), m = new Map();
      for (const x of kills) m.set(x.system_id, { ship:x.ship_kills | 0, pod:x.pod_kills | 0, npc:x.npc_kills | 0, jumps:0 });
      for (const x of jumps){ const o = m.get(x.system_id) || { ship:0, pod:0, npc:0, jumps:0 }; o.jumps = x.ship_jumps | 0; m.set(x.system_id, o); }
      const at = Date.parse(k.headers.get('Last-Modified') || '') || Date.now();
      if (act && at !== actAt) prev = act;   // nouvelle heure publiée : l'ancienne sert à la tendance ▲▼
      act = m; actAt = at;
      // prochaine relecture : juste après la prochaine publication de CCP (en-tête Expires), entre 2 et 20 min
      const exps = [k, j].map(r => Date.parse(r.headers.get('Expires') || '') || 0).filter(x => x > Date.now());
      const exp = exps.length ? Math.min(...exps) : 0;
      nextAt = Date.now() + Math.min(20 * 60000, Math.max(2 * 60000, (exp ? exp - Date.now() : 10 * 60000) + 30000));
    }catch(e){ err = 'CCP data unavailable, retrying soon.'; nextAt = Date.now() + 2 * 60000; }
    loading = false; render();
    clearTimeout(loadT); loadT = setTimeout(load, Math.max(60000, nextAt - Date.now()));
  }

  /* ---------- Origine et distances ---------- */
  function origin(){
    if (st.from){ const i = byName.get(st.from.toLowerCase()); if (i != null && !isWh(i)) return { src:[i], label:NAMES[i] }; }
    const b = window.AnoikisBridge; if (!b) return { src:[], label:'' };
    const me = b.me(), mi = me != null ? byId.get(String(me)) : undefined;
    if (mi != null && !isWh(mi)) return { src:[mi], label:NAMES[mi] };
    const nodes = b.chain() || {}, src = [];
    for (const [id, n] of Object.entries(nodes)){ if (!n) continue; const i = byId.get(String(id)) ?? (n.name ? byName.get(String(n.name).toLowerCase()) : undefined); if (i != null && !isWh(i)) src.push(i); }
    return { src, label: src.length ? 'your chain exits' : '' };
  }
  function around(src, max){
    const d = new Map(), q = [];
    for (const s of src){ d.set(s, 0); q.push(s); }
    for (let h = 0; h < q.length; h++){ const u = q[h], du = d.get(u); if (du >= max) continue;
      for (const v of adj[u]) if (!d.has(v)){ d.set(v, du + 1); q.push(v); } }
    return d;
  }
  // « Activité » : un kill de joueur compte pour 10, une capsule pour 5, un NPC tué pour 1, un saut pour 0,5
  const score = a => a.ship * 10 + a.pod * 5 + a.npc + a.jumps * 0.5;
  const SORTS = [['score', 'Activity', 'Overall activity: player kills ×10, pods ×5, NPC kills ×1, jumps ×0.5'], ['ship', 'Kills', 'Ships destroyed by players'], ['npc', 'NPC', 'NPCs killed (ratting)'], ['jumps', 'Jumps', 'Ship jumps through the system']];
  const val = (a, k) => k === 'score' ? score(a) : k === 'ship' ? a.ship + a.pod : a[k];

  /* ---------- Rendu ---------- */
  box.querySelector('.w-body').innerHTML = `
    <div class="act-ctl">
      <label class="act-rng">Within <input type="number" id="actRange" min="1" max="15" step="1" inputmode="numeric" aria-label="Jumps around you"> jumps of</label>
      <input id="actFrom" list="actSysList" placeholder="where you are" autocomplete="off" spellcheck="false" aria-label="Start system (empty: where you are)"><datalist id="actSysList"></datalist>
    </div>
    <div class="act-sort" role="group" aria-label="Rank by">${SORTS.map(([k, l, t]) => `<button type="button" data-sort="${k}" title="${esc(t)}" aria-pressed="false">${l}</button>`).join('')}</div>
    <div class="act-st" id="actSt"></div>
    <div class="act-list" id="actList"></div>
    <p class="note">Last hour, published by CCP (ESI): the same figures as Dotlan. Gates only.</p>`;
  const css = document.createElement('style');
  css.textContent = `
#actWidget .w-body{gap:8px}
.act-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12px;color:var(--dim)}
.act-rng{display:flex;align-items:center;gap:5px}
.act-rng input{width:3.6em;padding:2px 4px;text-align:center;font-family:var(--mono)}
#actFrom{flex:1;min-width:110px;padding:3px 6px;font-family:var(--mono);font-size:12px}
.act-sort{display:flex;gap:3px;flex-wrap:wrap}
.act-sort button{clip-path:none;padding:3px 8px;font-size:11px;font-family:var(--mono);letter-spacing:0;text-transform:none}
.act-sort button[aria-pressed="true"]{background:linear-gradient(180deg,rgba(242,167,75,.3),rgba(242,167,75,.1));border-color:var(--accent);color:#fff}
.act-st{font-family:var(--mono);font-size:10.5px;color:var(--dim)}
.act-list{display:grid;gap:3px;max-height:430px;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:var(--line-hi) transparent}
.act-row{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:2px 7px;align-items:center;padding:4px 6px;border-left:2px solid var(--line);background:rgba(255,255,255,.02);cursor:pointer}
.act-row:hover{background:rgba(56,200,255,.07);border-left-color:var(--hud)}
.act-row .n{font-family:var(--mono);font-size:10.5px;color:var(--dim);text-align:right}
.act-row .s{min-width:0;display:flex;align-items:baseline;gap:6px;white-space:nowrap;overflow:hidden}
.act-row .s b{font-family:var(--display);font-size:14.5px;letter-spacing:.03em;color:#eaf2ff;overflow:hidden;text-overflow:ellipsis}
.act-row .s i{font-style:normal;font-family:var(--mono);font-size:10.5px}
.act-row .s em{font-style:normal;font-family:var(--mono);font-size:10px;color:var(--dim);overflow:hidden;text-overflow:ellipsis}
.act-row a{font-family:var(--mono);font-size:10px;color:var(--hud);text-decoration:none;border:1px solid var(--line);padding:1px 5px}
.act-row a:hover{border-color:var(--hud);color:#fff}
.act-row .f{grid-column:2 / 4;display:flex;gap:10px;font-family:var(--mono);font-size:10.5px;color:var(--dim)}
.act-row .f span b{color:#eaf2ff;font-weight:500}
.act-row .f .k b{color:#ff7a7a}.act-row .f .p b{color:#ffb27a}.act-row .f .r b{color:#9be37a}
.act-row .tr{font-size:10px}.act-row .tr.up{color:#ff6b6b}.act-row .tr.dn{color:#5fd36a}
.act-row .f u{text-decoration:none;color:#ff4d4d;font-weight:700;margin-left:2px}
.act-bar{grid-column:2 / 4;height:3px;background:rgba(255,255,255,.05)}
.act-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),#ff5a5a)}`;
  document.head.appendChild(css);

  const rin = $('#actRange'), fin = $('#actFrom'), dl = $('#actSysList'), list = $('#actList'), stEl = $('#actSt');
  rin.value = st.range; fin.value = st.from;
  let lastSig = '';
  // tendance par rapport à l'heure précédente publiée par CCP
  const trend = r => { if (r.pv == null) return ''; const up = r.v > r.pv * 1.25 + 2, dn = r.v < r.pv * 0.75 - 2;
    return up ? `<span class="tr up" title="More active than the previous hour (${Math.round(r.pv)} → ${Math.round(r.v)})">▲</span>` : dn ? `<span class="tr dn" title="Less active than the previous hour (${Math.round(r.pv)} → ${Math.round(r.v)})">▼</span>` : ''; };
  function render(){
    box.querySelectorAll('[data-sort]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === st.sort)));
    const o = origin(), meta = document.getElementById('actMeta');
    if (!o.src.length){
      stEl.textContent = st.from ? `"${st.from}" not found in k-space.` : 'Your position is unknown: log in with EVE, or type a system above.';
      list.innerHTML = ''; if (meta) meta.textContent = ''; return;
    }
    if (!act){ stEl.textContent = err || 'Reading CCP activity data…'; list.innerHTML = ''; return; }
    const d = around(o.src, st.range), rows = [];
    const gx = window.AnoikisGalaxy, live = new Map();
    if (gx && gx.liveKills) for (const k of gx.liveKills(actAt)){ if (k.npc) continue; const o2 = live.get(k.sys) || { ship:0, pod:0 }; k.pod ? o2.pod++ : o2.ship++; live.set(k.sys, o2); }
    for (const [i, dist] of d){ if (isWh(i)) continue;
      const base = act.get(G.id[i]) || { ship:0, pod:0, npc:0, jumps:0 }, lv = live.get(G.id[i]) || { ship:0, pod:0 };
      const a = { ship:base.ship + lv.ship, pod:base.pod + lv.pod, npc:base.npc, jumps:base.jumps, lship:lv.ship, lpod:lv.pod };
      const pa = prev ? prev.get(G.id[i]) : null, pv = prev ? val(pa || { ship:0, pod:0, npc:0, jumps:0 }, st.sort) : null;
      rows.push({ i, dist, a, v:val(a, st.sort), pv }); }
    rows.sort((x, y) => y.v - x.v || y.a.jumps - x.a.jumps || x.dist - y.dist);
    const top = rows.slice(0, 40), max = Math.max(1, top.length ? top[0].v : 1);
    const hm = x => { const t = new Date(x); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
    const liveOn = gx && gx.liveOn && gx.liveOn();
    stEl.textContent = `${rows.length} systems within ${st.range} jump${st.range > 1 ? 's' : ''} of ${o.label} · CCP hour of ${hm(actAt)}` + (nextAt ? `, next ~${hm(nextAt)}` : '') + (liveOn ? ' · + live kills since' : ' · live kills off (☠ Live kills)') + (err ? ' · ' + err : '');
    if (meta) meta.textContent = rows.length ? NAMES[top[0].i] : '';
    list.innerHTML = top.map((r, n) => { const i = r.i, s = secR(G.sec[i]);
      return `<div class="act-row" data-i="${i}" title="Show ${esc(NAMES[i])} on the map">
        <span class="n">${n + 1}</span>
        <span class="s"><b>${esc(NAMES[i])}</b>${trend(r)}<i style="color:${secCol(i)}">${s.toFixed(1)}</i><em>${r.dist ? r.dist + ' j' : 'here'} · ${esc(REGN[G.r[i]])}</em></span>
        <a href="${dotlan(i)}" target="_blank" rel="noopener" title="Open ${esc(NAMES[i])} on Dotlan">dotlan ↗</a>
        <span class="f"><span class="k" title="Ships destroyed by players (CCP hour + live from zKillboard)">⚔ <b>${r.a.ship}</b>${r.a.lship ? `<u>+${r.a.lship}</u>` : ''}</span><span class="p" title="Pods destroyed">☠ <b>${r.a.pod}</b>${r.a.lpod ? `<u>+${r.a.lpod}</u>` : ''}</span><span class="r" title="NPCs killed (ratting)">⚙ <b>${r.a.npc}</b></span><span title="Ship jumps">⇄ <b>${r.a.jumps}</b></span></span>
        <span class="act-bar"><i style="width:${Math.max(2, Math.round(r.v / max * 100))}%"></i></span>
      </div>`; }).join('') || '<span class="empty">No system in range.</span>';
  }
  rin.addEventListener('change', () => { const v = Math.round(Number(rin.value)); st.range = v >= 1 ? Math.min(15, v) : st.range; rin.value = st.range; save(); render(); });
  fin.addEventListener('input', () => {
    const q = fin.value.trim().toLowerCase(); dl.innerHTML = '';
    if (q.length >= 2){ let c = 0; for (let i = 0; i < N && c < 12; i++) if (!isWh(i) && NAMES[i].toLowerCase().startsWith(q)){ const o = document.createElement('option'); o.value = NAMES[i]; dl.appendChild(o); c++; } }
  });
  fin.addEventListener('change', () => { st.from = fin.value.trim(); save(); render(); });
  box.addEventListener('click', e => {
    const s = e.target.closest('[data-sort]'); if (s){ st.sort = s.dataset.sort; save(); render(); return; }
    if (e.target.closest('a')) return;
    const r = e.target.closest('.act-row'); if (!r) return;
    const i = Number(r.dataset.i), g = window.AnoikisGalaxy, b = window.AnoikisBridge;
    if (g){ if (!g.on()) document.getElementById('btnGalaxy')?.click(); setTimeout(() => g.follow(G.id[i]), 80); }
    else if (b) b.toast(NAMES[i]);
  });
  // la position du pilote change : on recalcule ; kills en direct ajoutés toutes les 30 s ; données CCP relues à chaque publication
  setInterval(() => { const b = window.AnoikisBridge, sig = b ? String(b.me()) + '|' + Object.keys(b.chain() || {}).length : ''; if (sig !== lastSig){ lastSig = sig; render(); } }, 4000);
  setInterval(render, 30000);
  load();
})();
