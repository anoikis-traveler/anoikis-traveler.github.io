/* Jump planner: route of a jump-drive ship across known space, with fuel, fatigue, waiting time, and a 3D map of the systems in range */
(() => {
'use strict';
const $ = s => document.querySelector(s), esc = t => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
// range (ly, base), fuel per ly, share of the distance that counts for fatigue, jump-freighter skill applies — values read from CCP's static data
const SHIPS = [
  { id:'carrier', n:'Carrier (Archon, Chimera, Thanatos, Nidhoggur)', r:3.5, f:3000, fm:1 },
  { id:'ccarrier', n:'Command carrier (Gaia, Ymir, Salvation, Simurgh)', r:3.75, f:3000, fm:1 },
  { id:'dread', n:'Dreadnought (Revelation, Naglfar, Moros, Phoenix…)', r:3.5, f:3000, fm:1 },
  { id:'lancer', n:'Lancer dreadnought (Hubris, Bane, Karura, Valravn)', r:4, f:3000, fm:1 },
  { id:'fax', n:'Force auxiliary (Apostle, Lif, Minokawa, Ninazu…)', r:3.5, f:3000, fm:1 },
  { id:'super', n:'Supercarrier (Aeon, Hel, Nyx, Wyvern, Revenant)', r:3, f:3000, fm:1 },
  { id:'titan', n:'Titan (Avatar, Erebus, Leviathan, Ragnarok…)', r:3, f:3000, fm:1 },
  { id:'blops', n:'Black ops (Redeemer, Sin, Widow, Panther, Marshal, Python)', r:4, f:700, fm:0.25, hs:1 },
  { id:'jf-anshar', n:'Jump freighter: Anshar', r:5, f:9400, fm:0.1, jf:1, hs:1 },
  { id:'jf-ark', n:'Jump freighter: Ark', r:5, f:8800, fm:0.1, jf:1, hs:1 },
  { id:'jf-nomad', n:'Jump freighter: Nomad', r:5, f:8200, fm:0.1, jf:1, hs:1 },
  { id:'jf-rhea', n:'Jump freighter: Rhea', r:5, f:10000, fm:0.1, jf:1, hs:1 },
  { id:'rorqual', n:'Rorqual', r:5, f:4000, fm:0.1 },
];
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
let GATES = [], GN = [], N = 0, ID = [], NAME = [], REG = [], SEC = [], X, Y, Z, REGN = [], byName = new Map(), OK = [];
const secR = s => (s > 0 && s < 0.05) ? 0.1 : Math.round(s * 10) / 10;
const fmt = (n, d = 0) => Number(n).toLocaleString('en', { minimumFractionDigits:d, maximumFractionDigits:d });
const mins = m => { m = Math.max(0, m); if (m < 1) return Math.round(m * 60) + ' s'; if (m < 120) return fmt(m, m < 10 ? 1 : 0) + ' min'; const h = m / 60; if (h < 48) return Math.floor(h) + ' h ' + String(Math.round(m % 60)).padStart(2, '0') + ' min'; return fmt(h / 24, 1) + ' days'; };
const dist = (i, j) => Math.hypot(X[i] - X[j], Y[i] - Y[j], Z[i] - Z[j]);
const toast = (t, bad) => { const e = $('#toast'); e.textContent = t; e.className = bad ? 'bad' : ''; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 3500); };
const regHue = r => (r * 137.508) % 360, regCol = r => `hsl(${regHue(r).toFixed(0)} 70% 62%)`;
const secCol = s => { const r = secR(s); return r <= 0 ? '#e0524d' : r < 0.5 ? '#e8a23b' : '#5fd68a'; };

/* ---------- state ---------- */
const P = store.get('at.jp', {});
let viewMode = 'auto', AVOID = store.get('at.jp.avoid', ['Ahbazon']), route = null, focus = -1, view = { yaw:0.6, pitch:0.55, zoom:1 }, colorBy = 'region', showAll = false, hover = -1, pts = [], inRange = [];
let params = null, altOpen = false;   // encadré de l'alternative : replié par défaut

function ship(){ return SHIPS.find(s => s.id === $('#ship').value) || SHIPS[0]; }
function readParams(){
  const sh = ship(), jdc = +$('#jdc').value, jfc = +$('#jfc').value, jfs = +$('#jfs').value;
  return { sh, range:sh.r * (1 + 0.2 * jdc), fuel:sh.f * (1 - 0.1 * jfc) * (sh.jf ? 1 - 0.1 * jfs : 1), fm:sh.fm, fat0:Math.max(0, +$('#fat0').value || 0), H:sh.hs ? Math.max(0, Math.min(30, Math.floor(+$('#hsg').value || 0))) : 0 };
}
function find(txt){ const k = String(txt || '').trim().toLowerCase(); return k ? (byName.has(k) ? byName.get(k) : -1) : -2; }   // -2: empty, -1: unknown

/* ---------- route search ---------- */
// jump drive between two systems you can light a cynosural field in (never high-sec, never Pochven); ships that may enter high-sec
// (jump freighters, black ops) can also take stargates through high-sec, up to the number of gate jumps you accept there
let HS = null, POCH = null, JC = null, NB = null, NBD = null;
function prepare(pr, avoid, a){
  HS = new Uint8Array(N); POCH = new Uint8Array(N); JC = new Uint8Array(N); const SRC = new Uint8Array(N);
  for (let i = 0; i < N; i++){ HS[i] = secR(SEC[i]) >= 0.5 ? 1 : 0; POCH[i] = REGN[REG[i]] === 'Pochven' ? 1 : 0; JC[i] = (!HS[i] && !POCH[i] && !avoid.has(i)) ? 1 : 0; OK[i] = JC[i]; SRC[i] = JC[i]; }
  // a jump drive may leave high-sec (it just cannot land there): the start, and any high-sec system reached by stargate
  if (pr.sh.hs) for (let i = 0; i < N; i++) if (HS[i] && !POCH[i] && (i === a || !avoid.has(i))) SRC[i] = 1;
  const R = pr.range; NB = new Array(N); NBD = new Array(N);
  for (let u = 0; u < N; u++){
    if (!SRC[u]){ NB[u] = []; NBD[u] = []; continue; }
    const l = [], dl = [], ux = X[u], uy = Y[u], uz = Z[u];
    for (let v = 0; v < N; v++){ if (v === u || !JC[v]) continue; const dx = X[v] - ux; if (dx > R || dx < -R) continue; const dy = Y[v] - uy; if (dy > R || dy < -R) continue; const dz = Z[v] - uz; if (dz > R || dz < -R) continue; const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d <= R){ l.push(v); dl.push(d); } }
    NB[u] = l; NBD[u] = dl;
  }
}
function plan(a, b, pr, mode, avoid){
  const fm = pr.fm, H = pr.H, L = H + 1, M = N * L, dd = new Float64Array(M).fill(Infinity), prev = new Int32Array(M).fill(-1), done = new Uint8Array(M);
  // 'fuel': fewest jumps first, then the fewest light-years (isotopes), stargates almost free
  const jcost = d => mode === 'jumps' || mode === 'fuel' ? 1000 + d : mode === 'dist' ? d + 0.001 : Math.log(1 + d * fm) + 0.02, gcost = mode === 'jumps' ? 1 : 0.0005;
  const heap = []; const push = it => { heap.push(it); let i = heap.length - 1; while (i > 0){ const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length){ heap[0] = last; let i = 0; for (;;){ let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const s0 = a * L; dd[s0] = 0; push([0, s0]); let goal = -1;
  while (heap.length){
    const [c, st] = pop(); if (done[st]) continue; done[st] = 1;
    const u = (st / L) | 0, h = st % L; if (u === b){ goal = st; break; }
    { const nb = NB[u], nd = NBD[u]; for (let k = 0; k < nb.length; k++){ const v = nb[k], t = v * L + h; if (done[t]) continue; const nc = c + jcost(nd[k]); if (nc < dd[t]){ dd[t] = nc; prev[t] = st; push([nc, t]); } } }
    if (pr.sh.hs && h < H){ for (const v of GN[u]){ if (POCH[v] || avoid.has(v) || !HS[v]) continue; const t = v * L + h + 1; if (done[t]) continue; const nc = c + gcost; if (nc < dd[t]){ dd[t] = nc; prev[t] = st; push([nc, t]); } } }
  }
  const rebuild = st => { const nodes = []; for (let x = st; x !== -1; x = prev[x]) nodes.push((x / L) | 0); nodes.reverse();
    const types = []; for (let k = 0; k + 1 < nodes.length; k++) types.push(GN[nodes[k]].includes(nodes[k + 1]) && !(NB[nodes[k]].includes(nodes[k + 1])) ? 'g' : (NB[nodes[k]].includes(nodes[k + 1]) ? 'j' : 'g')); return { path:nodes, types }; };
  if (goal >= 0) return rebuild(goal);
  // no route: the reached system that gets closest to the destination is the best intermediate stop
  let best = -1, bd = Infinity; for (let st = 0; st < M; st++){ if (!done[st]) continue; const u = (st / L) | 0, d = dist(u, b); if (d < bd){ bd = d; best = st; } }
  const r = best >= 0 ? rebuild(best) : { path:[a], types:[] }; r.partial = true; r.gap = bd; return r;
}
// stargate jumps between two systems, shortest way (shown beside each jump, like DOTLAN does)
function gateDist(a, b){ if (a === b) return 0; const dd = new Int16Array(N).fill(-1); dd[a] = 0; const q = [a]; for (let h = 0; h < q.length; h++){ const u = q[h]; for (const v of GN[u]){ if (dd[v] < 0){ dd[v] = dd[u] + 1; if (v === b) return dd[v]; q.push(v); } } } return null; }
// fatigue & cooldown, CCP's Phoebe rules (stargates never give fatigue)
function legs(route, pr){
  let F = pr.fat0, t = 0, ready = 0; const rows = [], p = route.path;
  for (let i = 0; i + 1 < p.length; i++){
    if (route.types[i] === 'g'){ const last = rows[rows.length - 1]; if (last && last.gate){ last.to = p[i + 1]; last.names.push(p[i + 1]); last.n++; } else rows.push({ gate:true, from:p[i], to:p[i + 1], names:[p[i], p[i + 1]], n:1 }); continue; }
    const d = dist(p[i], p[i + 1]), e = d * pr.fm, cd = Math.max(1 + e, F / 10), Fa = Math.min(43200, Math.max(F * (1 + e), 10 * (1 + e)));
    rows.push({ a:p[i], b:p[i + 1], d, fuel:d * pr.fuel, before:F, after:Fa, cd, gj:gateDist(p[i], p[i + 1]) }); ready = cd; t += cd; F = Math.max(0, Fa - cd);
  }
  const jr = rows.filter(r => !r.gate);
  return { rows, jumps:jr.length, gates:rows.filter(r => r.gate).reduce((s, r) => s + r.n, 0), dist:jr.reduce((s, r) => s + r.d, 0), fuel:jr.reduce((s, r) => s + r.fuel, 0), wait:t - ready, ready, fatEnd:jr.length ? jr[jr.length - 1].after : pr.fat0, jr };
}

/* the stops of a route, jumps (➜) and gate hops (⇢) in order */
function altPath(A){
  if (!A.rows.length) return '';
  const first = A.rows[0].gate ? A.rows[0].from : A.rows[0].a; let h = `<b>${esc(NAME[first])}</b>`;
  A.rows.forEach(r => { if (r.gate){ r.names.slice(1).forEach(n => { h += ` <span class="dim" title="stargate">⇢</span> ${HS[n] ? '<span style="color:#f2a74b">' : '<span>'}${esc(NAME[n])}</span>`; }); } else h += ` <span style="color:#f2a74b" title="jump">➜</span> <b>${esc(NAME[r.b])}</b>`; });
  return `<div style="margin-top:8px;line-height:1.7"><span class="dim">Route:</span> ${h}<div class="dim" style="font-size:12px">➜ jump drive · ⇢ stargate (high-sec in orange)</div></div>`;
}
/* set the destination in the EVE client (ESI, scope esi-ui.write_waypoint.v1, given by the map login with "Set destination" ticked) */
async function sendDest(idx){
  const all = pilots().filter(p => p.map && scopesOf(p.map).includes('esi-ui.write_waypoint.v1'));
  const p = all.find(x => x.id === $('#pilot').value) || all[0];
  if (!p){ toast('No character can receive destinations: on the map, log in with the "Set destination" option ticked', true); return; }
  const cid = await clientIdOf(), t = await refresh(p.map, cid, 'map'); if (!t){ toast(p.name + ': login expired, log in again on the map', true); return; }
  try{ const q = new URLSearchParams({ add_to_beginning:'false', clear_other_waypoints:'true', destination_id:String(ID[idx]) });
    const r = await fetch(`${ESI}/ui/autopilot/waypoint/?${q}`, { method:'POST', headers:{ Authorization:'Bearer ' + t.access_token } });
    if (!r.ok) throw new Error(r.status);
    toast(`${p.name}: destination set: ${NAME[idx]}`); window.atVoice && atVoice('sent', p.name); }
  catch(e){ toast(`EVE refused the destination (${e.message}). Is ${p.name} online?`, true); window.atVoice && atVoice('fail', p.name); }
}
/* ---------- output ---------- */
function render(){
  const out = $('#out'), pr = params;
  let html = '';
    if (route){
    const L = legs(route, pr); route.L = L;
    if (route.partial){ const nm = esc(NAME[route.path[route.path.length - 1]]), dn = esc(NAME[destIdx]);
      html += HS[destIdx] && pr.sh.hs
        ? `<div class="how warn">A jump drive cannot land in high-sec, and you accept no high-sec stargate jumps. The jumps below take you to <b>${nm}</b>, <b>${fmt(route.gap, 2)} ly</b> from <b>${dn}</b>: allow some high-sec stargate jumps to finish the trip by gate.</div>`
        : `<div class="how warn">No complete route with these settings. The closest you can get is <b>${nm}</b>, still <b>${fmt(route.gap, 2)} ly</b> from <b>${dn}</b>: ${HS[destIdx] ? 'a jump drive cannot land in high-sec.' : 'the gap is wider than your jump range, with no stop in between that works.'} ${pr.sh.hs ? 'Allow more high-sec stargate jumps, raise Jump Drive Calibration or remove avoided systems.' : 'Raise Jump Drive Calibration or remove avoided systems (only jump freighters and black ops can use high-sec stargates as a shortcut).'} The route below leads to that closest stop.</div>`; }
    const block = X => { let html = '', ji = 0;
    html += `<div class="kpis"><div><small>Jumps</small><b>${X.jumps}</b></div>${pr.sh.hs ? `<div><small>High-sec gate jumps</small><b>${X.gates}</b></div>` : ''}<div><small>Distance</small><b>${fmt(X.dist, 2)} ly</b></div><div><small>Isotopes</small><b>${fmt(X.fuel)}</b></div><div><small>Time between first and last jump</small><b>${mins(X.wait)}</b></div><div><small>Fatigue at the end</small><b>${mins(X.fatEnd)}</b></div><div><small>Ready to jump again in</small><b>${mins(X.ready)}</b></div></div>`;
    html += `<div class="tw"><table class="compact"><thead><tr><th>#</th><th>From</th><th>To</th><th>Region</th><th class="r">Sec</th><th class="r">Distance</th><th class="r">Isotopes</th><th class="r">Fatigue before</th><th class="r">Fatigue after</th><th class="r">Wait after</th></tr></thead><tbody>`
      + X.rows.map((l, i) => l.gate
        ? `<tr data-f="${l.from}" class="gt"><td>⇢</td><td>${esc(NAME[l.from])}</td><td><b>${esc(NAME[l.to])}</b></td><td>${esc(REGN[REG[l.to]])}</td><td class="r" style="color:${secCol(SEC[l.to])}">${secR(SEC[l.to]).toFixed(1)}</td><td class="r" colspan="5"><span class="dim">${l.n} stargate jump${l.n > 1 ? 's' : ''} (${l.names.map(x => esc(NAME[x])).join(' → ')}): no fatigue</span></td></tr>`
        : `<tr data-f="${l.a}" class="${focus === l.a ? 'on' : ''}"><td>${++ji}</td><td>${esc(NAME[l.a])}</td><td><b>${esc(NAME[l.b])}</b>${l.b !== destIdx ? ` <button type="button" class="small" data-av="${esc(NAME[l.b])}" title="Plan again without this system" style="padding:0 5px;font-size:11px">avoid</button>` : ''} <button type="button" class="small" data-sd="${l.b}" title="Set this system as the destination in your EVE client" style="padding:0 5px;font-size:11px">set dest</button></td><td>${esc(REGN[REG[l.b]])}</td><td class="r" style="color:${secCol(SEC[l.b])}">${secR(SEC[l.b]).toFixed(1)}</td><td class="r">${fmt(l.d, 2)} ly${l.gj != null ? ` <span class="dim">(${l.gj} by gate)</span>` : ''}</td><td class="r">${fmt(l.fuel)}</td><td class="r">${mins(l.before)}</td><td class="r">${mins(l.after)}</td><td class="r">${mins(l.cd)}</td></tr>`).join('')
      + `</tbody></table></div>`;
      return html; };
    html += `<div class="rbox rmain"><div class="rtitle">${route.prevMain ? `Alternative route, shown on the 3D map <button type="button" class="small" id="backMain">↩ Back to your route</button>` : 'Your route'}</div>` + block(L) + `</div>`;
    if (route.alt){ const A = legs(route.alt, pr), cur = route.partial;
      html += `<details class="rbox ralt" id="altBox"${altOpen ? ' open' : ''}><summary><div class="rtitle"><span class="chev" aria-hidden="true">▸</span>${cur ? 'Alternative: a complete route with a few high-sec gate jumps' : route.alt.why === 'fuel' ? `Alternative route: ${fmt(L.fuel - A.fuel)} isotopes saved with ${A.gates} high-sec gate jump${A.gates > 1 ? 's' : ''}${A.jumps < L.jumps ? '' : `, still ${A.jumps} jump${A.jumps > 1 ? 's' : ''}`}` : 'Alternative route: ' + (L.jumps - A.jumps) + ' jump' + (L.jumps - A.jumps > 1 ? 's' : '') + ' fewer with ' + A.gates + ' high-sec gate jump' + (A.gates > 1 ? 's' : '')} <button type="button" class="small" id="useAlt">Show this route on the 3D map</button><span class="dim altHint">${altOpen ? 'click to fold' : 'click to see the details'}</span></div>`
        + `<div class="save">${L.fuel > A.fuel ? `<b>Fuel saved: ${fmt(L.fuel - A.fuel)} isotopes</b> (−${Math.round((1 - A.fuel / L.fuel) * 100)} %)` : `<b>Isotopes: ${fmt(A.fuel)}</b> instead of ${fmt(L.fuel)}`} <span class="dim">· ${A.jumps} jump${A.jumps > 1 ? 's' : ''} instead of ${L.jumps} · ${fmt(A.fuel)} isotopes instead of ${fmt(L.fuel)} · fatigue at the end ${mins(A.fatEnd)} instead of ${mins(L.fatEnd)}</span></div></summary>` + block(A) + `</details>`; }
    html += `<p class="hint">Click a row to see the range around the system you leave from. The wait after the last jump is the time before you can jump again. Gate jumps count no fatigue and are taken as instant.</p>`;
  } else if (focus >= 0){
    html += `<div class="kpis"><div><small>Range</small><b>${fmt(pr.range, 2)} ly</b></div><div><small>Systems in range</small><b id="nIn">…</b></div><div><small>Isotopes at full range</small><b>${fmt(pr.range * pr.fuel)}</b></div></div>`;
  }
  html += `<div class="mapbox"><div class="mapbar"><b>Systems in range</b> <span class="dim" id="mapInfo"></span>
    <label>Colour <select id="colBy"><option value="region">by region</option><option value="sec">by security</option></select></label>
    <label><input type="checkbox" id="showAll"> also systems you cannot jump to (high-sec, avoided)</label>
    ${route && jc(route) > 0 ? `<label>Show <select id="vMode"><option value="auto">the whole route</option><option value="focus">the range around one stop (click a row)</option></select></label>` : ''}
    <button type="button" class="small" id="vTop">Top view</button><button type="button" class="small" id="vReset">Reset view</button></div>
    <canvas id="cv"></canvas><div id="hov" hidden></div><div class="legend" id="legend"></div></div>
    <p class="hint">Drag to rotate · wheel to zoom · click a system to look at the range around it. The ring is the jump range.</p>`;
  out.innerHTML = html;
  const vm = $('#vMode'); if (vm){ vm.value = viewMode === 'focus' ? 'focus' : 'auto'; vm.onchange = e => { viewMode = e.target.value; buildPts(); draw(); }; }
  $('#colBy').value = colorBy; $('#showAll').checked = showAll;
  $('#colBy').onchange = e => { colorBy = e.target.value; draw(); };
  $('#showAll').onchange = e => { showAll = e.target.checked; buildPts(); draw(); };
  $('#vTop').onclick = () => { view.pitch = Math.PI / 2; view.yaw = 0; draw(); };
  $('#vReset').onclick = () => { view = { yaw:0.6, pitch:0.55, zoom:1 }; draw(); };
  out.querySelectorAll('tbody tr').forEach(tr => tr.onclick = () => { focus = +tr.dataset.f; viewMode = 'focus'; if ($('#vMode')) $('#vMode').value = 'focus'; out.querySelectorAll('tbody tr').forEach(x => x.classList.toggle('on', x === tr)); buildPts(); draw(); });
  out.querySelectorAll('[data-sd]').forEach(b => b.onclick = e => { e.stopPropagation(); sendDest(+b.dataset.sd); });
  out.querySelectorAll('[data-av]').forEach(b => b.onclick = e => { e.stopPropagation(); avAdd(b.dataset.av); go(true); });
  const ua = $('#useAlt'); if (ua) ua.onclick = e => { e.preventDefault(); e.stopPropagation(); const alt = route.alt, main = route; delete main.alt; alt.alt = null; alt.prevMain = main; route = alt; focus = route.path.find((u, k) => route.types[k] === 'j') ?? route.path[0]; render(); toast(`Showing the alternative route (${alt.why === 'fuel' ? 'fewer isotopes' : 'fewer jumps'}). “↩ Back to your route” brings yours back.`); };
  const bm = $('#backMain'); if (bm) bm.onclick = () => { const main = route.prevMain, alt = route; delete alt.prevMain; main.alt = alt; route = main; focus = route.path.find((u, k) => route.types[k] === 'j') ?? route.path[0]; render(); };
  const ab = $('#altBox'); if (ab) ab.addEventListener('toggle', () => { altOpen = ab.open; const h = ab.querySelector('.altHint'); if (h) h.textContent = altOpen ? 'click to fold' : 'click to see the details'; });
  bindCanvas(); buildPts(); draw();
}

/* ---------- 3D map ---------- */
const routeMode = () => !!(route && route.path.length > 1 && (viewMode === 'route' || (viewMode === 'auto' && jc(route) > 0)));
// the systems you can jump to from any stop of the route (the whole corridor), when the whole route is shown
function buildRoutePts(){
  const pr = params, src = route.path.filter((u, k) => route.types[k] === 'j'); inRange = [];
  for (let j = 0; j < N; j++){ if (!showAll && !OK[j]) continue; let d = Infinity; for (const u of src){ const dd = dist(u, j); if (dd < d) d = dd; } if (d <= pr.range && !route.path.includes(j)) inRange.push({ i:j, d, ok:OK[j] }); }
  const ok = inRange.filter(p => p.ok), mi = $('#mapInfo'); if (mi) mi.textContent = `whole route: ${fmt(ok.length)} systems within jump range of a stop, ${new Set(ok.map(p => REG[p.i])).size} regions`;
  const e = $('#nIn'); if (e) e.textContent = fmt(ok.length);
  const cnt = {}; for (const p of ok) cnt[REG[p.i]] = (cnt[REG[p.i]] || 0) + 1;
  const lg = $('#legend'); if (lg) lg.innerHTML = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([r, c]) => `<span><i style="background:${regCol(+r)}"></i>${esc(REGN[r])} <span class="dim">${c}</span></span>`).join('');
}
function buildPts(){
  const pr = params; inRange = [];
  if (routeMode()) return buildRoutePts();
  if (focus < 0) return;
  if (HS && HS[focus]){ const mi = $('#mapInfo'); if (mi) mi.textContent = `${NAME[focus]} is high-sec: no jump from here`; const lg = $('#legend'); if (lg) lg.innerHTML = '<span class="dim">Click a row of the table or a system to see a range.</span>'; return; }
  for (let j = 0; j < N; j++){ if (j === focus) continue; const d = dist(focus, j); if (d > pr.range) continue; if (!showAll && !OK[j]) continue; inRange.push({ i:j, d, ok:OK[j] }); }
  const n = inRange.filter(p => p.ok).length; const e = $('#nIn'); if (e) e.textContent = fmt(n);
  const mi = $('#mapInfo'); if (mi) mi.textContent = `around ${NAME[focus]}: ${fmt(n)} systems to jump to, ${new Set(inRange.filter(p => p.ok).map(p => REG[p.i])).size} regions`;
  const cnt = {}; for (const p of inRange) if (p.ok) cnt[REG[p.i]] = (cnt[REG[p.i]] || 0) + 1;
  const lg = $('#legend'); if (lg) lg.innerHTML = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([r, c]) => `<span><i style="background:${regCol(+r)}"></i>${esc(REGN[r])} <span class="dim">${c}</span></span>`).join('') || '<span class="dim">No system to jump to in range.</span>';
}
function bindCanvas(){
  const cv = $('#cv'); let drag = null;
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = { x:e.clientX, y:e.clientY, moved:false }; cv.classList.add('drag'); };
  cv.onpointermove = e => {
    const r = cv.getBoundingClientRect();
    if (drag){ const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 3) drag.moved = true; if (drag.moved){ view.yaw += dx * 0.008; view.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, view.pitch + dy * 0.008)); drag.x = e.clientX; drag.y = e.clientY; draw(); } return; }
    pick(e.clientX - r.left, e.clientY - r.top);
  };
  cv.onpointerup = e => { cv.classList.remove('drag'); if (drag && !drag.moved){ const r = cv.getBoundingClientRect(); pick(e.clientX - r.left, e.clientY - r.top); if (hover >= 0){ focus = hover; buildPts(); draw(); } } drag = null; };
  cv.onwheel = e => { e.preventDefault(); view.zoom = Math.max(0.4, Math.min(6, view.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); draw(); };
  cv.onpointerleave = () => { if (!drag){ hover = -1; hoverBox(); draw(); } };
  window.addEventListener('resize', draw);
}
function pick(mx, my){
  let best = -1, bd = 12 * 12; for (const q of pts){ const d = (q.x - mx) ** 2 + (q.y - my) ** 2; if (d < bd){ bd = d; best = q.i; } }
  if (best !== hover){ hover = best; hoverBox(); draw(); }
}
function hoverBox(){
  const h = $('#hov'); if (!h) return;
  if (hover < 0){ h.hidden = true; return; }
  const i = hover; h.hidden = false;
  let d = dist(focus, i), from = NAME[focus];
  if (routeMode()){ d = Infinity; for (let k = 0; k < route.path.length - 1; k++) if (route.types[k] === 'j'){ const dd = dist(route.path[k], i); if (dd < d){ d = dd; from = NAME[route.path[k]]; } } }
  h.innerHTML = `<b>${esc(NAME[i])}</b> · ${esc(REGN[REG[i]])} · <span style="color:${secCol(SEC[i])}">${secR(SEC[i]).toFixed(1)}</span> · ${fmt(d, 2)} ly from ${esc(from)} · ${fmt(d * params.fuel)} isotopes${OK[i] ? '' : ' · <span class="warn">no jump here</span>'}<br><span class="dim">Click: look at the range around it</span>`;
}
function draw(){
  const cv = $('#cv'); if (!cv) return;
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  if (focus < 0){ g.fillStyle = '#8b98b0'; g.font = '14px IBM Plex Sans, sans-serif'; g.textAlign = 'center'; g.fillText('Choose the system you start from.', w / 2, h / 2); pts = []; return; }
  const pr = params, RM = routeMode();
  let fx = X[focus], fy = Y[focus], fz = Z[focus], span = pr.range;
  if (RM){ const ns = route.path; fx = fy = fz = 0; for (const u of ns){ fx += X[u]; fy += Y[u]; fz += Z[u]; } fx /= ns.length; fy /= ns.length; fz /= ns.length; span = Math.max(...ns.map(u => Math.hypot(X[u] - fx, Y[u] - fy, Z[u] - fz))) * 0.95 + pr.range * 0.3; }
  const S = Math.min(w, h) * 0.44 / span * view.zoom, cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  // x east, z north, y up: yaw turns around the vertical axis, pitch tilts the view
  const P3 = i => { const x = X[i] - fx, y = Y[i] - fy, z = Z[i] - fz, rx = x * cy - z * sy, rz = x * sy + z * cy; return { x:w / 2 + rx * S, y:h / 2 - (y * cp + rz * sp) * S, d:rz * cp - y * sp }; };
  // the jump range: a sphere; seen from any side it is a circle
  const fq = P3(focus);
  g.strokeStyle = 'rgba(143,176,216,.35)'; g.lineWidth = 1; g.setLineDash([5, 5]); g.beginPath(); g.arc(fq.x, fq.y, pr.range * S, 0, 7); g.stroke(); g.setLineDash([]);
  g.strokeStyle = 'rgba(143,176,216,.12)'; g.beginPath(); g.ellipse(fq.x, fq.y, pr.range * S, Math.abs(pr.range * S * sp), 0, 0, 7); g.stroke();
  const list = inRange.map(p => ({ i:p.i, ok:p.ok, ...P3(p.i) })).sort((a, b) => b.d - a.d);   // far first
  pts = [];
  for (const q of list){
    const near = 0.55 + 0.45 * (1 - (q.d / span + 1) / 2), r = (q.ok ? 3.2 : 2) * near * Math.min(2, Math.max(0.8, view.zoom ** 0.4));
    g.globalAlpha = q.ok ? 0.5 + 0.5 * near : 0.35; g.fillStyle = q.ok ? (colorBy === 'sec' ? secCol(SEC[q.i]) : regCol(REG[q.i])) : '#6b7385';
    g.beginPath(); g.arc(q.x, q.y, q.i === hover ? r + 2.5 : r, 0, 7); g.fill(); pts.push(q);
    if (q.i === hover){ g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
  }
  g.globalAlpha = 1;
  // the route, wherever it goes
  if (route){
    g.lineWidth = 2; g.shadowColor = '#f2a74b'; g.shadowBlur = 6;
    for (let k = 0; k + 1 < route.path.length; k++){ const q0 = P3(route.path[k]), q1 = P3(route.path[k + 1]), gate = route.types[k] === 'g'; g.strokeStyle = gate ? '#4fd2ff' : '#f2a74b'; g.setLineDash(gate ? [4, 4] : []); g.beginPath(); g.moveTo(q0.x, q0.y); g.lineTo(q1.x, q1.y); g.stroke(); }
    g.setLineDash([]); g.shadowBlur = 0;
    g.font = '12px IBM Plex Mono, monospace'; g.textAlign = 'left';
    route.path.forEach((i, k) => { const q = P3(i); if (q.x < -20 || q.x > w + 20 || q.y < -20 || q.y > h + 20) return; g.fillStyle = k === 0 ? '#5fd68a' : k === route.path.length - 1 ? '#ef5a5a' : '#f2a74b'; g.beginPath(); g.arc(q.x, q.y, 4.5, 0, 7); g.fill(); g.fillStyle = '#fff'; if (i !== focus) g.fillText(NAME[i], q.x + 8, q.y - 6); pts.push({ i, ...q }); });
  }
  // the system we look from
  g.fillStyle = '#fff'; g.beginPath(); g.arc(fq.x, fq.y, 5, 0, 7); g.fill(); g.strokeStyle = '#f2a74b'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#fff'; g.font = '600 13px IBM Plex Sans, sans-serif'; g.textAlign = 'left'; g.fillText(NAME[focus], fq.x + 10, fq.y - 8);
  if (hover >= 0){ const q = pts.find(x => x.i === hover); if (q){ g.font = '600 12px IBM Plex Sans, sans-serif'; g.fillStyle = '#fff'; g.fillText(NAME[hover], q.x + 9, q.y - 7); } }
}

/* ---------- run ---------- */
function avRender(){
  const box = $('#avList'); if (!box) return;
  box.innerHTML = AVOID.length ? AVOID.map((n, i) => `<span style="display:inline-flex;align-items:center;gap:4px;background:var(--panel-2);border:1px solid var(--line);border-radius:12px;padding:2px 4px 2px 9px;font-size:12.5px">${esc(n)}<button type="button" data-rm="${i}" title="Use it again" style="border:0;background:none;color:var(--dim);padding:0 4px;cursor:pointer">✕</button></span>`).join('') : '<span class="dim" style="font-size:12.5px">None. You can also click “avoid” beside a stop in the route.</span>';
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { AVOID.splice(+b.dataset.rm, 1); store.set('at.jp.avoid', AVOID); avRender(); });
}
function avAdd(name){ const k = find(name); if (k < 0){ toast('Unknown system.', true); return false; } const n = NAME[k]; if (!AVOID.includes(n)){ AVOID.push(n); store.set('at.jp.avoid', AVOID); } avRender(); return true; }
let destIdx = -1;
const jc = r => r.types.filter(t => t === 'j').length, gc = r => r.types.filter(t => t === 'g').length;
// is there a better way that needs only a few high-sec stargate jumps (gates never leave high-sec)?
// 1) fewer jumps; 2) otherwise no more jumps but clearly fewer isotopes (FUEL_MIN of the fuel at least). The smallest number of gates that gets it
const FUEL_MIN = 0.40, GATE_MIN = 0.05;
/* « Moins de sauts » n'est proposé que s'il ne finit pas avec plus de fatigue que ta route,
   et ne coûte pas plus de FEWER_FUEL_MAX (5 %) d'isotopes en plus (06/12/2026 : avant, un saut de moins suffisait,
   même au prix de plus d'isotopes et de fatigue) */
const FEWER_FUEL_MAX = 0.05;
const lyOf = r => { let s = 0; for (let k = 0; k < r.types.length; k++) if (r.types[k] === 'j') s += dist(r.path[k], r.path[k + 1]); return s; };
function smallest(run, ok, altMax){
  const hi = run(altMax); if (!ok(hi)) return null;
  let lo = 0, best = hi, bh = altMax;
  while (lo < bh){ const m = (lo + bh) >> 1, r = run(m); if (ok(r)){ best = r; bh = m; } else lo = m + 1; }
  return best;
}
function alternative(a, b, pr, avoid, cur, altMax){
  if (!pr.sh.hs || altMax <= 0) return null;
  const L0 = cur.partial ? null : legs(cur, pr);
  const better = r => { const A = legs(r, pr); return A.fatEnd <= L0.fatEnd + 1e-9 && A.fuel <= L0.fuel * (1 + FEWER_FUEL_MAX); };
  const fewer = smallest(h => plan(a, b, { ...pr, H:h }, 'jumps', avoid), r => !r.partial && (cur.partial || (jc(r) < jc(cur) && better(r))), altMax);
  if (fewer){ fewer.why = 'jumps'; return fewer; }
  if (cur.partial) return null;
  // each extra gate must save at least GATE_MIN of the fuel of your route, or it is not worth it
  const ly0 = lyOf(cur); let best = null, bs = Infinity;
  for (let h = 1; h <= altMax; h++){
    const r = plan(a, b, { ...pr, H:h }, 'fuel', avoid); if (r.partial || jc(r) > jc(cur) || !gc(r)) continue;
    const ly = lyOf(r); if (ly > ly0 * (1 - FUEL_MIN)) continue;
    const s = ly + gc(r) * ly0 * GATE_MIN; if (s < bs - 1e-9){ bs = s; best = r; }
  }
  if (best) best.why = 'fuel'; return best;
}
function go(say){
  params = readParams();
  const a = find($('#from').value), b = find($('#to').value);
  store.set('at.jp', { ship:$('#ship').value, jdc:$('#jdc').value, jfc:$('#jfc').value, jfs:$('#jfs').value, fat0:$('#fat0').value, hsg:$('#hsg').value, alt:$('#alt').value, from:$('#from').value, to:$('#to').value, mode:$('#mode').value });
  if (a === -2 || a < 0){ toast(a === -1 ? 'Unknown starting system.' : 'Choose the system you start from.', true); return; }
  if (b === -1){ toast('Unknown destination system.', true); return; }
  const avoid = new Set(); for (const nm of AVOID) { const k = find(nm); if (k >= 0) avoid.add(k); }
  avoid.delete(a); avoid.delete(b);
  prepare(params, avoid, a);
  route = null; focus = a; hover = -1; destIdx = b; viewMode = 'auto';
  const hsOk = params.sh.hs;
  if (REGN[REG[a]] === 'Pochven' || (b >= 0 && REGN[REG[b]] === 'Pochven')){ toast('Pochven cannot be reached by a jump drive or a stargate from known space.', true); }
  else if (HS[a] && !hsOk){ toast(`${NAME[a]} is high-sec: this ship cannot enter high-sec. Start from a low-sec or null-sec system.`, true); }
  else if (b >= 0){
    if (HS[b] && !hsOk){ toast(`${NAME[b]} is high-sec: this ship cannot go there. Choose a low-sec or null-sec destination.`, true); }
    else if (a === b){ toast('Start and destination are the same system.', true); }
    else {
      const t0 = performance.now(), r = plan(a, b, params, $('#mode').value, avoid);
      $('#st').textContent = `${Math.round(performance.now() - t0)} ms`;
      route = r;
      const alt = alternative(a, b, params, avoid, r, Math.max(0, Math.min(30, Math.floor(+$('#alt').value || 0))));
      if (alt) route.alt = alt;
    }
  }
  if (route){ const fj = route.path.find((u, k) => route.types[k] === 'j'); if (fj != null) focus = fj; }
  render();
  if (say === true && route) sayRoute();
}
/* voice (only when the voice is turned on, see site-nav.js): the route is ready, and what the alternative gains */
function sayRoute(){
  if (!window.atVoice) return;
  const L = legs(route, params), p = { j:L.jumps, partial:!!route.partial };
  if (route.alt){ const A = legs(route.alt, params); p.alt = { why:route.alt.why, g:A.gates, d:L.jumps - A.jumps, f:Math.max(0, Math.round(L.fuel - A.fuel)), pct:L.fuel > 0 ? Math.round((1 - A.fuel / L.fuel) * 100) : 0 }; }
  atVoice('jp', '', p);
}


/* ---------- the piloting character: skills (Fitting login), position and ship (map login) ---------- */
const SSO = 'https://login.eveonline.com/v2/oauth', ESI = 'https://esi.evetech.net/latest', FIT_CLIENT = '5a46c9a772c0466888cd6785d4fe7244', SK = { jdc:21611, jfc:21610, jfs:29029 };
const SHIP_OF = {}; for (const [id, names] of Object.entries({ blops:['Redeemer', 'Sin', 'Widow', 'Panther', 'Marshal', 'Python'], rorqual:['Rorqual'], carrier:['Archon', 'Thanatos', 'Chimera', 'Nidhoggur'], ccarrier:['Salvation', 'Simurgh', 'Gaia', 'Ymir'],
  dread:['Revelation', 'Naglfar', 'Moros', 'Phoenix', 'Vehement', 'Chemosh', 'Caiman', 'Zirnitra', 'Naglfar Fleet Issue', 'Revelation Navy Issue', 'Moros Navy Issue', 'Phoenix Navy Issue', 'Sarathiel'], fax:['Apostle', 'Minokawa', 'Lif', 'Ninazu', 'Dagon', 'Loggerhead'],
  'jf-rhea':['Rhea'], 'jf-nomad':['Nomad'], 'jf-anshar':['Anshar'], 'jf-ark':['Ark'], lancer:['Hubris', 'Bane', 'Karura', 'Valravn'], super:['Revenant', 'Hel', 'Nyx', 'Wyvern', 'Aeon', 'Vendetta'],
  titan:['Erebus', 'Leviathan', 'Avatar', 'Ragnarok', 'Vanquisher', 'Molok', 'Komodo', 'Azariel'] })) for (const n of names) SHIP_OF[n] = id;
const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
const scopesOf = t => { const s = jwt((t && t.access_token) || '').scp || []; return Array.isArray(s) ? s : [s]; };
async function clientIdOf(){ try{ const r = await fetch('../../site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); if (j.clientId) return j.clientId; } }catch(e){} const c = store.get('whmap.cfg', {}); return c && c.clientId; }
function pilots(){
  const m = new Map();
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = JSON.parse(localStorage.getItem(k) || 'null'); if (t && t.charId) m.set(String(t.charId), { id:String(t.charId), name:t.charName, map:t }); } } }catch(e){}
  for (const t of store.get('fit.chars', [])) if (t && t.charId){ const o = m.get(String(t.charId)) || { id:String(t.charId), name:t.charName }; o.fit = t; m.set(o.id, o); }
  return [...m.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
}
async function refresh(t, cid, key){
  if (Date.now() < (t.exp || 0) - 60000) return t;
  if (!cid || !t.refresh_token) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:cid }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token), n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 };
    if (key === 'map') store.set('whmap.tok.' + t.charId, n); else store.set('fit.chars', store.get('fit.chars', []).map(x => x.charId === t.charId ? n : x)); return n; }catch(e){ return null; }
}
async function loadPilot(){
  const id = $('#pilot').value, st = $('#pilotSt'); store.set('at.jp.pilot', id);
  if (!id){ st.textContent = 'Without a character, set the skills below by hand.'; return; }
  const p = pilots().find(x => x.id === id); if (!p){ st.textContent = ''; return; }
  st.textContent = 'Reading from EVE…'; const done = [], miss = [];
  // skills: the Fitting login has the permission
  try{
    let sk = null;
    if (p.fit){ const t = await refresh(p.fit, FIT_CLIENT, 'fit'); if (t){ const r = await fetch(`${ESI}/characters/${p.id}/skills/`, { headers:{ Authorization:'Bearer ' + t.access_token } }); if (r.ok) sk = Object.fromEntries(((await r.json()).skills || []).map(x => [x.skill_id, x.active_skill_level])); } }
    if (!sk){ const cd = store.get('fit.chardata', {})[id]; if (cd && cd.skills) sk = cd.skills; }
    if (sk){ $('#jdc').value = String(sk[SK.jdc] || 0); $('#jfc').value = String(sk[SK.jfc] || 0); $('#jfs').value = String(sk[SK.jfs] || 0); done.push(`skills (Jump Drive Calibration ${sk[SK.jdc] || 0}, Jump Fuel Conservation ${sk[SK.jfc] || 0}, Jump Freighters ${sk[SK.jfs] || 0})`); }
    else miss.push('skills: log this character in once on the <a href="../../fitting/" target="_blank" rel="noopener">Fitting page</a>');
  }catch(e){ miss.push('skills could not be read'); }
  // position and ship: the map login
  if (p.map && scopesOf(p.map).includes('esi-location.read_location.v1')){
    try{
      const t = await refresh(p.map, await clientIdOf(), 'map'); if (!t) throw new Error('login');
      const H = { headers:{ Authorization:'Bearer ' + t.access_token } };
      const loc = await (await fetch(`${ESI}/characters/${p.id}/location/`, H)).json(), at = ID.indexOf(loc.solar_system_id);
      if (at >= 0){ $('#from').value = NAME[at]; done.push(`position (${NAME[at]})`); } else miss.push('the position is not in known space');
      if (scopesOf(t).includes('esi-location.read_ship_type.v1')){ const sh = await (await fetch(`${ESI}/characters/${p.id}/ship/`, H)).json(), ty = await (await fetch(`${ESI}/universe/types/${sh.ship_type_id}/`)).json(), cls = SHIP_OF[ty.name];
        if (cls){ $('#ship').value = cls; $('#ship').onchange(); done.push(`ship (${ty.name})`); } else miss.push(`the ship (${ty.name}) has no jump drive`); }
    }catch(e){ miss.push('position: the map login expired, log in again on the <a href="../" target="_blank" rel="noopener">map</a>'); }
  } else miss.push('position and ship: log this character in on the <a href="../" target="_blank" rel="noopener">map</a>');
  miss.push('jump fatigue is not readable (EVE gives it only with another permission): type it if you have some');
  st.innerHTML = (done.length ? `Read for ${esc(p.name)}: ${done.join(', ')}.` : '') + (miss.length ? `<br><span class="warn">${miss.join(' · ')}</span>` : '');
}
function fillPilots(){
  const sel = $('#pilot'), cur = store.get('at.jp.pilot', '');
  sel.innerHTML = '<option value="">(none: enter the skills by hand)</option>' + pilots().map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  sel.value = pilots().some(p => p.id === cur) ? cur : ''; sel.onchange = loadPilot;
}
function clearRoute(){
  route = null; focus = -1; hover = -1; destIdx = -1; $('#to').value = ''; $('#from').value = ''; $('#st').textContent = '';
  const keep = { ...store.get('at.jp', {}), from:'', to:'' }; store.set('at.jp', keep);
  $('#out').innerHTML = '<div class="empty"><h3>How far can you jump, and how fast?</h3><p>Pick a ship and the system you start from: the 3D map shows every system inside your jump range, whatever its region. Add a destination to get the jump-by-jump route with the fuel, the fatigue and the time to wait between jumps.</p></div>';
}

/* ---------- start ---------- */
async function init(){
  const sel = $('#ship'); sel.innerHTML = SHIPS.map(s => `<option value="${s.id}">${esc(s.n)}</option>`).join('');
  let d; try{ d = await (await fetch('systems.json?v=1')).json(); }catch(e){ $('#out').innerHTML = '<div class="empty"><h3>Data not available</h3></div>'; return; }
  REGN = d.r; N = d.s.length; X = new Float64Array(N); Y = new Float64Array(N); Z = new Float64Array(N);
  d.s.forEach((s, i) => { ID[i] = s[0]; NAME[i] = s[1]; REG[i] = s[2]; SEC[i] = s[3]; X[i] = s[4]; Y[i] = s[5]; Z[i] = s[6]; byName.set(String(s[1]).toLowerCase(), i); });
  try{ const gp = await (await fetch('gates.json?v=1')).json(), ix = new Map(ID.map((x, i) => [x, i])); GN = Array.from({ length:N }, () => []); for (const [x, y] of gp){ const i = ix.get(x), j = ix.get(y); if (i != null && j != null){ GN[i].push(j); GN[j].push(i); } } }catch(e){ GN = Array.from({ length:N }, () => []); }
  $('#sysl').innerHTML = NAME.map(n => `<option value="${esc(n)}">`).join('');
  for (const k of ['ship', 'jdc', 'jfc', 'jfs', 'fat0', 'hsg', 'alt', 'from', 'to', 'mode']) if (P[k] != null && $('#' + k)) $('#' + k).value = P[k];
  const jf = () => { $('#jfL').style.display = ship().jf ? '' : 'none'; $('#hsL').style.display = $('#altL').style.display = ship().hs ? '' : 'none'; }; jf(); $('#ship').onchange = jf;
  fillPilots(); $('#clr').onclick = clearRoute; if ($('#pilot').value) loadPilot(); else $('#pilotSt').textContent = 'Without a character, set the skills below by hand.';
  avRender(); $('#avAdd').onclick = () => { if (avAdd($('#avIn').value)) $('#avIn').value = ''; }; $('#avIn').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); if (avAdd($('#avIn').value)) $('#avIn').value = ''; } });
  $('#go').onclick = () => go(true);
  for (const k of ['from', 'to']) $('#' + k).addEventListener('keydown', e => { if (e.key === 'Enter') go(true); });
  if (P.from && find(P.from) >= 0) go();
}
init();
})();
