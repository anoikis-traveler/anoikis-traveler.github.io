/* PI planner: production chain of a P1–P4 product, the systems that can supply its raw materials, and the colonies of a character */
(() => {
'use strict';
const $ = s => document.querySelector(s), esc = t => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
const fmt = (n, d = 0) => Number(n).toLocaleString('en', { minimumFractionDigits:d, maximumFractionDigits:d });
const toast = (t, bad) => { const e = $('#toast'); e.textContent = t; e.className = bad ? 'bad' : ''; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', bad ? 6000 : 2500); };
const SSO = 'https://login.eveonline.com/v2/oauth', ESI = 'https://esi.evetech.net/latest', SCOPE = 'esi-planets.manage_planets.v1';
let D, SCH = {}, byOut = {}, byName = new Map();

/* ---------- chain ---------- */
const nm = id => D.types[id][0], tier = id => D.types[id][1];
function need(prod, perHour){
  const res = {};                                   // type -> units per hour
  const walk = (t, q) => { res[t] = (res[t] || 0) + q; const s = byOut[t]; if (!s) return; const runs = q / s.oq; for (const [i, iq] of s.in) walk(i, runs * iq); };
  walk(prod, perHour); return res;
}
const p0Planets = id => D.order.filter(p => D.pt[p].includes(Number(id)));
function covers(p0s){                               // smallest sets of planet types that cover every raw material
  const out = []; let best = 99;
  for (let m = 1; m < 256; m++){
    const set = D.order.filter((_, i) => m & (1 << i)), n = set.length; if (n > best) continue;
    if (p0s.every(p => set.some(pt => D.pt[pt].includes(Number(p))))){ if (n < best){ best = n; out.length = 0; } out.push(set); }
  }
  return out;
}
function renderChain(){
  const prod = Number($('#prod').value), q = Math.max(1, Number($('#qty').value) || 1); store.set('pi.prod', prod); store.set('pi.qty', q);
  const res = need(prod, q), ids = Object.keys(res).map(Number);
  const lv = [4, 3, 2, 1, 0].map(t => ids.filter(i => tier(i) === t).sort((a, b) => nm(a).localeCompare(nm(b))));
  let fac = 0, rows = '';
  for (let t = 4; t >= 1; t--) for (const i of lv[4 - t]){
    const s = byOut[i], per = s.oq * 3600 / s.cy, f = res[i] / per; fac += Math.ceil(f - 1e-9);
    rows += `<tr><td>P${t}</td><td>${esc(nm(i))}</td><td class="r">${fmt(res[i], res[i] < 10 ? 2 : 0)}</td><td class="r">${fmt(per, per < 10 ? 1 : 0)}</td><td class="r"><b>${fmt(f, 2)}</b> → ${Math.ceil(f - 1e-9)}</td><td>${s.in.map(([a, aq]) => `<span class="chip">${fmt(aq)} ${esc(nm(a))}</span>`).join('')} → ${s.oq} per ${s.cy / 60} min</td></tr>`;
  }
  const p0 = lv[4];
  let h = `<div class="kpis"><div><small>Factories needed (rounded up)</small><b>${fac}</b></div><div><small>Raw materials (P0)</small><b>${p0.length}</b></div><div><small>Raw materials per hour</small><b>${fmt(p0.reduce((a, i) => a + res[i], 0))}</b></div></div>`;
  if (tier(prod) === 0) h = '<p class="dim">A raw material is extracted directly; choose a P1 or higher product.</p>';
  else {
    h += `<div class="tw"><table class="compact"><thead><tr><th>Tier</th><th>Product</th><th class="r">Needed / h</th><th class="r">One factory makes / h</th><th class="r">Factories</th><th>Recipe</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    h += `<h3 style="margin:16px 0 6px">Raw materials (P0) per hour, and where they come from</h3><div class="tw"><table class="compact"><thead><tr><th>Raw material</th><th class="r">Per hour</th><th>Found on</th></tr></thead><tbody>${p0.map(i => `<tr><td>${esc(nm(i))}</td><td class="r">${fmt(res[i])}</td><td>${p0Planets(i).map(p => `<span class="chip">${p}</span>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
    const cv = covers(p0);
    h += `<h3 style="margin:16px 0 6px">Fewest planet types that give every raw material</h3>` + (cv.length ? `<p>${cv[0].length > 1 ? cv[0].length + ' planet types are' : '1 planet type is'} enough:</p><p>${cv.slice(0, 8).map(s => `<span class="chip ok">${s.join(' + ')}</span>`).join(' ')}</p>` : '<p class="dim">No combination.</p>');
  }
  $('#chainOut').innerHTML = h;
}

/* ---------- where to build ---------- */
const kind = (id, sec) => id >= 31000000 && id < 32000000 ? 'wh' : sec >= 0.45 ? 'hs' : sec > 0 ? 'ls' : 'ns';
function renderSys(){
  const prod = Number($('#prod2').value), reg = $('#reg').value, space = $('#space').value, rad = Number($('#rad').value), nearName = $('#near').value.trim().toLowerCase(), nearN = Number($('#nearN').value) || 10;
  store.set('pi.sys', { prod, reg, space, rad, near: $('#near').value, nearN });
  if (tier(prod) === 0){ $('#sysOut').innerHTML = '<p class="dim">Choose a P1 or higher product.</p>'; return; }
  const p0 = Object.keys(need(prod, 1)).filter(i => tier(i) === 0).map(Number);
  const have = id => { const c = D.sys[id][3], s = new Set(); D.order.forEach((p, k) => { if (c[k]) D.pt[p].forEach(t => s.add(t)); }); return s; };
  let ball = null;
  if (nearName){ const e = Object.entries(D.sys).find(([, v]) => v[0].toLowerCase() === nearName); const start = e ? Number(e[0]) : null;
    if (start == null){ $('#sysOut').innerHTML = '<p class="bad">System not found (systems without planets are not listed).</p>'; return; }
    ball = new Set([start]); let fr = [start]; for (let d = 0; d < nearN; d++){ const nx = []; for (const a of fr) for (const b of D.adj[a] || []) if (!ball.has(b)){ ball.add(b); nx.push(b); } fr = nx; } }
  const near = new Map(); const nb = id => { if (!rad) return [id]; if (near.has(id)) return near.get(id); const s = new Set([id]); let fr = [id]; for (let d = 0; d < rad; d++){ const nx = []; for (const a of fr) for (const b of D.adj[a] || []) if (!s.has(b)){ s.add(b); nx.push(b); } fr = nx; } const r = [...s]; near.set(id, r); return r; };
  const out = [];
  for (const k of Object.keys(D.sys)){
    const id = Number(k), v = D.sys[k], kd = kind(id, v[1]);
    if (reg !== '' && String(v[2]) !== reg) continue;
    if (space !== 'all' && !(space === kd || (space === 'nowh' && kd !== 'wh'))) continue;
    if (ball && !ball.has(id)) continue;
    const got = new Set(); let planets = 0;
    for (const j of nb(id)) if (D.sys[j]){ have(j).forEach(t => got.add(t)); planets += D.sys[j][3].reduce((a, b) => a + b, 0); }
    const ok = p0.filter(t => got.has(t)); out.push({ id, v, kd, ok: ok.length, miss: p0.filter(t => !got.has(t)), planets });
  }
  out.sort((a, b) => b.ok - a.ok || b.planets - a.planets || a.v[0].localeCompare(b.v[0]));
  const full = out.filter(o => o.ok === p0.length).length, top = out.slice(0, 150);
  const secCol = s => s >= 0.45 ? 'good' : s > 0 ? 'warn' : 'bad';
  $('#sysOut').innerHTML = `<p>${p0.length} raw materials needed: ${p0.map(t => `<span class="chip t0">${esc(nm(t))}</span>`).join('')}</p><p>${full ? `<b class="good">${fmt(full)}</b> system${full > 1 ? 's' : ''} supply${full > 1 ? '' : 's'} all of them${rad ? ' (with the neighbours)' : ''}.` : '<span class="warn">No system supplies every raw material from this selection; the best ones are listed.</span>'}</p>
    <div class="tw"><table class="compact"><thead><tr><th>System</th><th>Region</th><th class="r">Sec</th><th class="r">Raw materials</th><th>Missing</th><th>Planets</th></tr></thead><tbody>${top.map(o => `<tr><td><b>${esc(o.v[0])}</b></td><td>${esc(D.reg[o.v[2]])}</td><td class="r ${secCol(o.v[1])}">${o.kd === 'wh' ? 'WH' : (o.v[1] + 0).toFixed(1).replace('-0.0', '0.0')}</td><td class="r">${o.ok} / ${p0.length}</td><td>${o.miss.map(t => `<span class="chip no">${esc(nm(t))}</span>`).join('') || '<span class="good">none</span>'}</td><td>${D.order.map((p, k) => o.v[3][k] ? `${o.v[3][k]} ${p}` : '').filter(Boolean).join(', ')}</td></tr>`).join('')}</tbody></table></div>${out.length > 150 ? `<p class="dim">First 150 of ${fmt(out.length)}. Narrow with a region or "near system".</p>` : ''}`;
}

/* ---------- colonies ---------- */
const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
const scopesOf = t => { const s = jwt((t && t.access_token) || '').scp || []; return Array.isArray(s) ? s : [s]; };
async function clientIdOf(){ try{ const r = await fetch('../../site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); if (j.clientId) return j.clientId; } }catch(e){} const c = store.get('whmap.cfg', {}); return c && c.clientId; }
const chars = () => { const o = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId) o.push(t); } } }catch(e){} return o.sort((a, b) => String(a.charName).localeCompare(String(b.charName))); };
async function fresh(t){
  if (Date.now() < (t.exp || 0) - 60000) return t;
  const cid = await clientIdOf(); if (!cid || !t.refresh_token) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:cid }) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token), n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000 }; store.set('whmap.tok.' + t.charId, n); return n; }catch(e){ return null; }
}
async function login(t){
  const cid = await clientIdOf(); if (!cid){ toast('No EVE application set for the site', true); return; }
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'ap' + b64(crypto.getRandomValues(new Uint8Array(12)));
  sessionStorage.setItem('appr.pkce', JSON.stringify({ verifier, state })); sessionStorage.setItem('appr.back', 'pi');
  const scope = [...new Set([...(t ? scopesOf(t) : ['esi-location.read_location.v1']), SCOPE])].join(' ');
  const root = location.origin + location.pathname.replace(/v2\/pi-planner\/(index\.html)?$/, '');
  location.href = `${SSO}/authorize/?` + new URLSearchParams({ response_type:'code', redirect_uri:root, client_id:cid, scope, code_challenge:challenge, code_challenge_method:'S256', state });
}
const ago = ms => { const m = Math.round(Math.abs(ms) / 60000), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} min` : `${m} min`; };
const sysName = id => (D.sys[id] || [])[0] || 'system ' + id;
const planetNames = store.get('pi.pnames', {});
async function pname(id){ if (planetNames[id]) return planetNames[id]; try{ const j = await (await fetch(`${ESI}/universe/planets/${id}/`)).json(); planetNames[id] = j.name; store.set('pi.pnames', planetNames); return j.name; }catch(e){ return 'planet ' + id; } }
async function loadCol(){
  const id = $('#who').value, st = $('#colSt'), out = $('#colOut'); store.set('pi.who', id); out.innerHTML = '';
  const t0 = chars().find(t => String(t.charId) === id); if (!t0){ st.textContent = 'Log a character in on the map first, then come back.'; return; }
  if (!scopesOf(t0).includes(SCOPE)){ st.innerHTML = `<span class="warn">${esc(t0.charName)} has not given access to its colonies yet.</span> Use the button “Give access to my colonies”: EVE asks for the permission once and sends you back here.`; return; }
  st.textContent = 'Reading from EVE…';
  const t = await fresh(t0); if (!t){ st.innerHTML = '<span class="bad">The EVE session expired: log in again on the map.</span>'; return; }
  try{
    const H = { headers:{ Authorization:'Bearer ' + t.access_token } };
    const r = await fetch(`${ESI}/characters/${t.charId}/planets/`, H); if (!r.ok) throw new Error('ESI ' + r.status);
    const list = await r.json(); if (!list.length){ st.textContent = 'This character has no colony.'; return; }
    const det = await Promise.all(list.map(async p => { const x = await fetch(`${ESI}/characters/${t.charId}/planets/${p.planet_id}/`, H); return x.ok ? { p, d: await x.json(), n: await pname(p.planet_id) } : { p, d: null, n: await pname(p.planet_id) }; }));
    const now = Date.now(); let rows = '', soon = 0;
    for (const { p, d, n } of det.sort((a, b) => a.n.localeCompare(b.n))){
      const pins = (d && d.pins) || [], ex = pins.filter(x => x.extractor_details), fa = pins.filter(x => x.schematic_id), stor = pins.filter(x => !x.extractor_details && !x.schematic_id && (x.contents || []).length);
      const exp = ex.map(x => x.expiry_time ? Date.parse(x.expiry_time) : 0).filter(Boolean).sort((a, b) => a - b);
      const first = exp[0], cls = !ex.length ? '' : first < now ? 'bad' : first - now < 86400000 ? 'warn' : 'good'; if (cls === 'bad' || cls === 'warn') soon++;
      const prods = [...new Set(ex.map(x => x.extractor_details.product_type_id).filter(Boolean))].map(i => D.types[i] ? D.types[i][0] : '#' + i);
      const made = [...new Set(fa.map(x => SCH[x.schematic_id] ? nm(SCH[x.schematic_id].out) : '').filter(Boolean))];
      const held = stor.flatMap(x => x.contents).reduce((m, c) => (m[c.type_id] = (m[c.type_id] || 0) + c.amount, m), {});
      rows += `<tr><td><b>${esc(n)}</b></td><td>${esc(sysName(p.solar_system_id))}</td><td>${esc(p.planet_type)}</td><td>${ex.length}</td><td class="${cls}">${ex.length ? (first < now ? 'expired ' + ago(now - first) + ' ago' : 'in ' + ago(first - now)) : '—'}</td><td>${prods.map(esc).join(', ') || '—'}</td><td>${made.map(esc).join(', ') || '—'}</td><td>${Object.entries(held).map(([i, a]) => `${fmt(a)} ${esc(D.types[i] ? D.types[i][0] : '#' + i)}`).join(', ') || '—'}</td><td class="dim">${ago(now - Date.parse(p.last_update))} ago</td></tr>`;
    }
    st.innerHTML = `${det.length} colonies of ${esc(t.charName)}.${soon ? ` <span class="warn">${soon} need attention (extractors expired or ending within 24 h).</span>` : ' Extractors are running.'}`;
    out.innerHTML = `<div class="tw"><table class="compact"><thead><tr><th>Planet</th><th>System</th><th>Type</th><th class="r">Extractors</th><th>First extractor ends</th><th>Extracting</th><th>Factories make</th><th>In storage</th><th>Last seen</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }catch(e){ st.innerHTML = `<span class="bad">Could not read the colonies (${esc(e.message)}).</span> If EVE refused the permission, the site's EVE application may not allow <code>${SCOPE}</code> yet.`; }
}

/* ---------- init ---------- */
async function init(){
  D = await (await fetch('pi.json')).json();
  for (const s of D.sch){ SCH[s.id] = s; byOut[s.out] = s; }
  for (const [id, v] of Object.entries(D.types)) byName.set(v[0], Number(id));
  const opts = [1, 2, 3, 4].map(t => `<optgroup label="P${t}">${Object.keys(D.types).filter(i => tier(i) === t).sort((a, b) => nm(a).localeCompare(nm(b))).map(i => `<option value="${i}">${esc(nm(i))}</option>`).join('')}</optgroup>`).join('');
  $('#prod').innerHTML = opts; $('#prod2').innerHTML = opts;
  const p = store.get('pi.prod', 0), s = store.get('pi.sys', {});
  if (p) $('#prod').value = p; $('#qty').value = store.get('pi.qty', 10); if (s.prod) $('#prod2').value = s.prod; else if (p) $('#prod2').value = p;
  $('#reg').innerHTML += D.reg.map((r, i) => [r, i]).sort((a, b) => a[0].localeCompare(b[0])).map(([r, i]) => `<option value="${i}">${esc(r)}</option>`).join('');
  if (s.reg != null) $('#reg').value = s.reg; if (s.space) $('#space').value = s.space; if (s.rad != null) $('#rad').value = s.rad; if (s.near) $('#near').value = s.near; if (s.nearN) $('#nearN').value = s.nearN;
  $('#sysl').innerHTML = Object.values(D.sys).map(v => `<option value="${esc(v[0])}">`).join('');
  const cs = chars(); $('#who').innerHTML = cs.length ? cs.map(t => `<option value="${t.charId}">${esc(t.charName)}${scopesOf(t).includes(SCOPE) ? '' : ' (no access yet)'}</option>`).join('') : '<option value="">(log a character in on the map)</option>';
  const w = store.get('pi.who', ''); if (w && cs.some(t => String(t.charId) === String(w))) $('#who').value = w;
  for (const id of ['prod', 'qty']) $('#' + id).addEventListener('input', renderChain);
  for (const id of ['prod2', 'reg', 'space', 'rad', 'near', 'nearN']) $('#' + id).addEventListener('change', renderSys);
  $('#load').onclick = loadCol; $('#who').onchange = () => { store.set('pi.who', $('#who').value); };
  $('#login').onclick = () => login(chars().find(t => String($('#who').value) === String(t.charId)) || null);
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b)); document.querySelectorAll('.pane').forEach(x => x.classList.toggle('on', x.id === 'p-' + b.dataset.tab)); store.set('pi.tab', b.dataset.tab); if (b.dataset.tab === 'sys') renderSys(); });
  renderChain();
  const tab = store.get('pi.tab', 'chain'); if (tab !== 'chain') document.querySelector(`.tabs button[data-tab="${tab}"]`).click();
  if (tab === 'col' && $('#who').value) loadCol();
}
init().catch(e => { $('#chainOut').innerHTML = '<p class="bad">Could not load the data.</p>'; console.error(e); });
})();
