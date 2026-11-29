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

function flowSvg(prod, res){
  const ids = Object.keys(res).map(Number), maxT = tier(prod), cols = []; for (let t = 0; t <= maxT; t++) cols.push(ids.filter(i => tier(i) === t).sort((a, b) => nm(a).localeCompare(nm(b))));
  const W = 168, H = 46, GX = 92, GY = 14, rows = Math.max(...cols.map(c => c.length)), width = cols.length * (W + GX) - GX + 20, height = rows * (H + GY) + 20, pos = {};
  cols.forEach((c, ci) => { const off = (rows - c.length) * (H + GY) / 2; c.forEach((i, ri) => pos[i] = { x:10 + ci * (W + GX), y:10 + off + ri * (H + GY) }); });
  const col = ['#c9913a', '#5fb4d6', '#7bd88f', '#c58be8', '#ef7d6b'];
  let edges = '', nodes = ''; const maxQ = Math.max(...Object.values(res));
  for (const i of ids){ const sc = byOut[i]; if (!sc) continue; const runs = res[i] / sc.oq;
    for (const [a, aq] of sc.in){ const A = pos[a], B = pos[i], flow = runs * aq, w = 1 + 5 * Math.sqrt(flow / (maxQ * 1.2)), x1 = A.x + W, y1 = A.y + H / 2, x2 = B.x, y2 = B.y + H / 2, mx = (x1 + x2) / 2;
      edges += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${col[tier(a)]}" stroke-opacity=".45" stroke-width="${w.toFixed(1)}"><title>${esc(nm(a))} → ${esc(nm(i))}: ${fmt(flow)} / h</title></path>`; } }
  for (const i of ids){ const P = pos[i], t = tier(i), sc = byOut[i], f = sc ? res[i] / (sc.oq * 3600 / sc.cy) : 0;
    nodes += `<g><rect x="${P.x}" y="${P.y}" width="${W}" height="${H}" rx="6" fill="#0d1526" stroke="${col[t]}" stroke-width="1.5"/><text x="${P.x + 8}" y="${P.y + 18}" fill="#e6ecf8" font-size="13" font-weight="600">${esc(nm(i))}</text><text x="${P.x + 8}" y="${P.y + 35}" fill="#9aa6bd" font-size="11.5">${t ? 'P' + t + ' · ' : 'P0 · '}${fmt(res[i], res[i] < 10 ? 1 : 0)} / h${sc ? ' · ' + Math.ceil(f - 1e-9) + ' factor' + (Math.ceil(f - 1e-9) > 1 ? 'ies' : 'y') : ''}</text></g>`; }
  const heads = cols.map((_, ci) => `<text x="${10 + ci * (W + GX)}" y="8" fill="${col[ci]}" font-size="11" font-weight="700">P${ci}</text>`).join('');
  return `<div class="tw" style="border:1px solid var(--line);border-radius:6px;background:radial-gradient(ellipse at 50% 40%,#0f1830,#070a12 80%);padding:8px 0"><svg viewBox="0 -4 ${width} ${height + 4}" style="display:block;margin:auto;width:100%;height:auto;max-width:${Math.round(width * 1.35)}px;min-width:${Math.min(width, 900)}px">${heads}${edges}${nodes}</svg></div>`;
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
    h += flowSvg(prod, res) + '<p class="dim" style="margin:6px 0 14px;font-size:12.5px">Line thickness follows the quantity moved. Hover a line for the exact flow.</p>';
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

const cap = x => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
const tnames = store.get('pi.tnames', {});
async function tname(id){ if (tnames[id]) return tnames[id]; try{ const j = await (await fetch(`${ESI}/universe/types/${id}/`)).json(); tnames[id] = j.name; store.set('pi.tnames', tnames); }catch(e){ tnames[id] = ''; } return tnames[id]; }
const PCOL = { temperate:'#3f7f4a', barren:'#7d6a55', oceanic:'#2f6f9f', ice:'#8fb8cf', gas:'#a27b4d', lava:'#9a3f2c', storm:'#5c5a99', plasma:'#a8508a' };
function planetSvg(pins, links, type, now){
  if (!pins.length) return '';
  const heads = []; for (const q of pins) if (q.extractor_details) for (const h of q.extractor_details.heads || []) heads.push({ pin:q.pin_id, lat:h.latitude, lon:h.longitude });
  const all = [...pins, ...heads.map(h => ({ latitude:h.lat, longitude:h.lon }))].filter(q => q.latitude != null);
  const lat0 = all.reduce((a, q) => a + q.latitude, 0) / all.length, lon0 = all.reduce((a, q) => a + q.longitude, 0) / all.length, k = Math.cos(lat0), pt = q => [(q.longitude - lon0) * k, -(q.latitude - lat0)];
  const xs = all.map(q => pt(q)[0]), ys = all.map(q => pt(q)[1]), W = 300, H = 220, M = 22;
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys), sc = Math.min((W - 2 * M) / Math.max(maxX - minX, 1e-6), (H - 2 * M) / Math.max(maxY - minY, 1e-6));
  const ox = W / 2 - (minX + maxX) / 2 * sc, oy = H / 2 - (minY + maxY) / 2 * sc, XY = q => { const r = pt(q); return [ox + r[0] * sc, oy + r[1] * sc]; };
  const col = PCOL[String(type).toLowerCase()] || '#556', P = {}; for (const q of pins) P[q.pin_id] = XY(q);
  // head disc size: about half the distance between neighbouring heads
  const hp = heads.map(h => XY({ latitude:h.lat, longitude:h.lon })); let nn = [];
  hp.forEach((a, i) => { let d = 1e9; hp.forEach((b, j) => { if (i !== j) d = Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1])); }); if (d < 1e9) nn.push(d); });
  nn.sort((a, b) => a - b); const hr = Math.max(4, Math.min(11, (nn.length ? nn[Math.floor(nn.length / 2)] : 20) * 0.48));
  let g = `<defs><radialGradient id="pg-${type}" cx="38%" cy="32%"><stop offset="0" stop-color="${col}" stop-opacity=".95"/><stop offset="1" stop-color="#0b1020"/></radialGradient></defs><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="url(#pg-${type})" stroke="#2a3552"/>`;
  for (const l of links) if (P[l.source_pin_id] && P[l.destination_pin_id]){ const a = P[l.source_pin_id], b = P[l.destination_pin_id]; g += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#e6ecf8" stroke-opacity=".55" stroke-width="1.4"/>`; }
  const state = {}; for (const q of pins) if (q.extractor_details){ const left = Date.parse(q.expiry_time || 0) - now; state[q.pin_id] = left < 0 ? '#e0524d' : left < 86400000 ? '#e8a23b' : '#d9a820'; }
  for (const h of heads){ const [x, y] = XY({ latitude:h.lat, longitude:h.lon }), c = state[h.pin], e = P[h.pin]; if (e) g += `<line x1="${e[0]}" y1="${e[1]}" x2="${x}" y2="${y}" stroke="${c}" stroke-opacity=".35"/>`; g += `<circle cx="${x}" cy="${y}" r="${hr}" fill="${c}" fill-opacity=".9" stroke="#3a2a05" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${(hr * 0.32).toFixed(1)}" fill="#1a1204"/>`; }
  for (const q of pins){ const [x, y] = P[q.pin_id], nmq = tnames[q.type_id] || '';
    let shape, c, tip = nmq;
    if (q.extractor_details){ const left = Date.parse(q.expiry_time || 0) - now; c = left < 0 ? '#e0524d' : left < 86400000 ? '#e8a23b' : '#4fd2ff'; shape = `<circle cx="${x}" cy="${y}" r="${hr + 3}" fill="#0b1020" stroke="${c}" stroke-width="2.2"/><circle cx="${x}" cy="${y}" r="${(hr * 0.4).toFixed(1)}" fill="${c}"/>`; tip += ' · ' + (left < 0 ? 'expired' : 'ends in ' + ago(left)); }
    else if (q.schematic_id){ c = '#4fd2ff'; shape = `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="${c}" stroke="#06101f" stroke-width="1.5"/>`; tip += ' · ' + (SCH[q.schematic_id] ? nm(SCH[q.schematic_id].out) : ''); }
    else if (/Command Center/i.test(nmq)){ c = '#f2c14e'; shape = `<polygon points="${x},${y - 11} ${x + 10},${y + 7} ${x - 10},${y + 7}" fill="${c}" stroke="#06101f" stroke-width="1.5"/>`; }
    else { c = '#c8d2e6'; shape = `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" rx="7" fill="${c}" stroke="#06101f" stroke-width="1.5"/>`; }
    g += `<g><title>${esc(tip)}</title>${shape}</g>`; }
  return `<svg viewBox="0 0 ${W} ${H}" class="psvg">${g}</svg>`;
}

/* a photo of the setup, kept per planet in this browser, shown in place of the generated map */
const SVGS = {}, PH = store.get('pi.pphoto', {}), PHMODE = {};
function paintCard(k){
  const v = document.querySelector(`.pview[data-k="${k}"]`), b = document.querySelector(`.pbtn[data-k="${k}"]`); if (!v) return;
  const has = !!PH[k], showPhoto = has && PHMODE[k] !== 'map';
  v.innerHTML = showPhoto ? `<img src="${PH[k]}" alt="Setup" data-zoom="${k}">` : SVGS[k];
  b.innerHTML = has ? `<button type="button" data-a="tog">${showPhoto ? 'Show the map' : 'Show the photo'}</button><button type="button" data-a="ph">Change the photo</button><button type="button" data-a="rm">Remove the photo</button>` : `<button type="button" data-a="ph">📷 Add a photo of my setup</button><span class="dim" style="font-size:12px;align-self:center">or drop / paste an image on this card</span>`;
}
async function givePhoto(k, file){
  if (!file || !/^image\//.test(file.type)) return; try{ const d = await shrink(file); PH[k] = d; PHMODE[k] = 'photo'; try{ localStorage.setItem('pi.pphoto', JSON.stringify(PH)); }catch(e){ delete PH[k]; toast('The browser storage is full: remove a photo or a library setup first.', true); return; } paintCard(k); toast('Photo saved'); }catch(e){ toast('That image could not be read', true); }
}
let HOT = null;
function colEvents(){
  const out = $('#colOut');
  out.addEventListener('click', e => {
    const a = e.target.dataset.a, z = e.target.dataset.zoom;
    if (z){ $('#lbox img').src = PH[z]; $('#lbox').style.display = 'flex'; return; }
    const card = e.target.closest('.pcard'); if (!card || !a) return; const k = card.dataset.k;
    if (a === 'ph'){ const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.onchange = () => givePhoto(k, f.files[0]); f.click(); }
    else if (a === 'tog'){ PHMODE[k] = PHMODE[k] === 'map' ? 'photo' : 'map'; paintCard(k); }
    else if (a === 'rm'){ delete PH[k]; try{ localStorage.setItem('pi.pphoto', JSON.stringify(PH)); }catch(err){} paintCard(k); }
  });
  out.addEventListener('mouseover', e => { const c = e.target.closest('.pcard'); if (c) HOT = c.dataset.k; });
  out.addEventListener('dragover', e => { const c = e.target.closest('.pcard'); if (c){ e.preventDefault(); c.classList.add('dragover'); } });
  out.addEventListener('dragleave', e => { const c = e.target.closest('.pcard'); if (c) c.classList.remove('dragover'); });
  out.addEventListener('drop', e => { const c = e.target.closest('.pcard'); if (!c) return; e.preventDefault(); c.classList.remove('dragover'); givePhoto(c.dataset.k, e.dataTransfer.files[0]); });
  document.addEventListener('paste', e => { if (!$('#p-col').classList.contains('on') || !HOT || !document.querySelector(`.pcard[data-k="${HOT}"]`)) return; const it = [...(e.clipboardData || {}).items || []].find(x => x.type.startsWith('image/')); if (it){ e.preventDefault(); givePhoto(HOT, it.getAsFile()); } });
}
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
    const now = Date.now(); let cards = '', soon = 0;
    const ids = [...new Set(det.flatMap(x => ((x.d && x.d.pins) || []).map(q => q.type_id)))]; await Promise.all(ids.map(tname));
    for (const { p, d, n } of det.sort((a, b) => a.n.localeCompare(b.n))){
      const pins = (d && d.pins) || [], ex = pins.filter(x => x.extractor_details), fa = pins.filter(x => x.schematic_id);
      const exp = ex.map(x => x.expiry_time ? Date.parse(x.expiry_time) : 0).filter(Boolean).sort((a, b) => a - b), first = exp[0];
      const cls = !ex.length ? '' : first < now ? 'bad' : first - now < 86400000 ? 'warn' : 'good'; if (cls === 'bad' || cls === 'warn') soon++;
      const made = [...new Set(fa.map(x => SCH[x.schematic_id] ? nm(SCH[x.schematic_id].out) : '').filter(Boolean))];
      const held = pins.filter(x => !x.extractor_details && !x.schematic_id).flatMap(x => x.contents || []).reduce((m, c) => (m[c.type_id] = (m[c.type_id] || 0) + c.amount, m), {});
      const exRows = ex.map(x => { const e = Date.parse(x.expiry_time || 0), left = e - now, pct = Math.max(0, Math.min(100, left / (7 * 86400000) * 100)), c = left < 0 ? 'bad' : left < 86400000 ? 'warn' : 'good', pr = D.types[x.extractor_details.product_type_id];
        return `<div class="ex"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(pr ? pr[0] : '?')} <span class="dim">· ${x.extractor_details.heads ? x.extractor_details.heads.length : '?'} heads</span></span><span class="${c}">${left < 0 ? 'expired ' + ago(-left) + ' ago' : 'ends in ' + ago(left)}</span></div><div class="bar"><i class="${c}" style="width:${left < 0 ? 100 : Math.max(3, pct)}%"></i></div></div>`; }).join('');
      const k = t.charId + ':' + p.planet_id; SVGS[k] = planetSvg(pins, d.links || [], p.planet_type, now);
      cards += `<div class="pcard ${cls}" data-k="${k}"><div class="ptop"><div><b>${esc(n)}</b><div class="dim">${esc(sysName(p.solar_system_id))} · ${esc(cap(p.planet_type))}</div></div><span class="pill ${cls}">${!ex.length ? 'no extractor' : cls === 'bad' ? 'stopped' : cls === 'warn' ? 'ends < 24 h' : 'running'}</span></div>
        <div class="pview" data-k="${k}"></div>
        <div class="pbtn" data-k="${k}"></div>
        <div class="exl">${exRows || '<span class="dim">No extractor.</span>'}</div>
        <div class="kv"><span class="dim">Factories</span> ${made.map(x => `<span class="chip">${esc(x)}</span>`).join('') || '—'}</div>
        <div class="kv"><span class="dim">Storage</span> ${Object.entries(held).map(([i, a]) => `<span class="chip ok">${fmt(a)} ${esc(D.types[i] ? D.types[i][0] : '#' + i)}</span>`).join('') || '—'}</div>
        <div class="dim" style="font-size:11.5px;margin-top:4px">Last update ${ago(now - Date.parse(p.last_update))} ago</div></div>`;
    }
    st.innerHTML = `${det.length} ${det.length > 1 ? 'colonies' : 'colony'} of ${esc(t.charName)}.${soon ? ` <span class="warn">${soon} need attention (extractors expired or ending within 24 h).</span>` : ' Extractors are running.'}`;
    out.innerHTML = `<div class="pgrid">${cards}</div>`; out.querySelectorAll('.pcard').forEach(c => paintCard(c.dataset.k));
  }catch(e){ st.innerHTML = `<span class="bad">Could not read the colonies (${esc(e.message)}).</span> If EVE refused the permission, the site's EVE application may not allow <code>${SCOPE}</code> yet.`; }
}


/* ---------- library: setups kept in this browser, with a screenshot ---------- */
const LIB_KEY = 'pi.lib'; let LIB = store.get(LIB_KEY, []), EDIT = null, IMG = '';
const saveLib = () => { try{ localStorage.setItem(LIB_KEY, JSON.stringify(LIB)); return true; }catch(e){ toast('The browser storage is full: remove a setup or export the library first.', true); return false; } };
function shrink(file){ return new Promise((ok, ko) => { const r = new FileReader(); r.onerror = ko; r.onload = () => { const im = new Image(); im.onerror = ko; im.onload = () => { const k = Math.min(1, 900 / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.8)); }; im.src = r.result; }; r.readAsDataURL(file); }); }
async function setImg(file){ if (!file || !/^image\//.test(file.type)) return; try{ IMG = await shrink(file); const p = $('#lPrev'); p.src = IMG; p.style.display = 'block'; }catch(e){ toast('That image could not be read', true); } }
function tplInfo(txt){
  if (!txt) return null; try{ const j = JSON.parse(txt); if (!j || typeof j !== 'object') return null;
    const n = k => Array.isArray(j[k]) ? j[k].length : 0; return { lv:j.CmdCtrLv, diam:j.Diam, cmt:j.Cmt, pins:n('P'), links:n('L'), routes:n('R') }; }catch(e){ return false; }
}
function resetForm(){ EDIT = null; IMG = ''; for (const id of ['lName', 'lNotes', 'lJson']) $('#' + id).value = ''; $('#lType').value = ''; $('#lProd').value = ''; $('#lPrev').style.display = 'none'; $('#lSt').textContent = ''; $('#libFormT').textContent = 'Add a setup'; $('#lSave').textContent = 'Save to the library'; $('#lCancel').style.display = 'none'; }
function saveSetup(){
  const name = $('#lName').value.trim(), json = $('#lJson').value.trim(), info = tplInfo(json);
  if (!name){ toast('Give the setup a name', true); return; }
  if (json && info === false){ toast('The template is not valid JSON', true); return; }
  const o = { id: EDIT || 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, type:$('#lType').value, prod:$('#lProd').value, notes:$('#lNotes').value.trim(), json, img:IMG, at:Date.now() };
  const prev = LIB.slice(); if (EDIT){ const i = LIB.findIndex(x => x.id === EDIT); if (i >= 0){ o.at = LIB[i].at; LIB[i] = o; } else LIB.unshift(o); } else LIB.unshift(o);
  if (!saveLib()){ LIB = prev; return; } toast('Saved'); resetForm(); renderLib();
}
function renderLib(){
  const q = $('#lQ').value.trim().toLowerCase(), f = $('#lF').value;
  const list = LIB.filter(x => (!f || x.type === f) && (!q || (x.name + ' ' + x.notes + ' ' + (x.prod ? nm(x.prod) : '')).toLowerCase().includes(q)));
  if (!LIB.length){ $('#libOut').innerHTML = '<p class="dim">Nothing yet. Add a setup above: its name, the template exported from the game, and a screenshot of the installation.</p>'; return; }
  $('#libOut').innerHTML = `<div class="lgrid">${list.map(x => { const i = tplInfo(x.json);
    return `<div class="lcard" data-id="${x.id}">${x.img ? `<img src="${x.img}" alt="${esc(x.name)}" data-zoom="1">` : '<div class="noimg">No screenshot</div>'}<div class="lb"><b>${esc(x.name)}</b>
      <div>${x.type ? `<span class="chip">${esc(x.type)}</span>` : ''}${x.prod ? `<span class="chip ok">${esc(nm(x.prod))}</span>` : ''}${i ? `<span class="chip">${i.pins ? i.pins + ' pins · ' : ''}${i.links} links${i.routes ? ' · ' + i.routes + ' routes' : ''}${i.lv != null ? ' · CC ' + i.lv : ''}</span>` : ''}</div>
      ${x.notes ? `<div class="dim" style="font-size:12.5px;white-space:pre-wrap">${esc(x.notes)}</div>` : ''}
      <div class="la">${x.json ? '<button type="button" data-a="copy">Copy JSON</button><button type="button" data-a="dl">Download .json</button>' : ''}<button type="button" data-a="edit">Edit</button><button type="button" data-a="del">Delete</button></div></div></div>`; }).join('')}</div>${list.length ? '' : '<p class="dim">No setup matches.</p>'}`;
}
function libInit(){
  $('#lType').innerHTML += D.order.map(p => `<option>${p}</option>`).join(''); $('#lF').innerHTML += D.order.map(p => `<option>${p}</option>`).join('');
  $('#lProd').innerHTML = $('#prod').innerHTML.replace(/^/, '<option value="">—</option>');
  const dz = $('#lDrop'); dz.onclick = () => $('#lFile').click(); $('#lFile').onchange = e => setImg(e.target.files[0]);
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); setImg(e.dataTransfer.files[0]); };
  document.addEventListener('paste', e => { if (!$('#p-lib').classList.contains('on')) return; const it = [...(e.clipboardData || {}).items || []].find(x => x.type.startsWith('image/')); if (it){ e.preventDefault(); setImg(it.getAsFile()); } });
  $('#lJsonFile').onclick = () => $('#lJsonIn').click();
  $('#lJsonIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; const t = await f.text(); $('#lJson').value = t; if (!$('#lName').value) $('#lName').value = f.name.replace(/\.json$/i, ''); e.target.value = ''; showInfo(); };
  const showInfo = () => { const t = $('#lJson').value.trim(), i = tplInfo(t); $('#lSt').innerHTML = !t ? '' : i === false ? '<span class="bad">Not valid JSON.</span>' : i ? `Template read: ${i.cmt ? '“' + esc(i.cmt) + '” · ' : ''}command center level ${i.lv ?? '?'} · ${i.pins ? i.pins + ' pins · ' : ''}${i.links} links${i.routes ? ' · ' + i.routes + ' routes' : ''}${i.diam ? ' · planet diameter ' + fmt(i.diam) + ' km' : ''}` : ''; if (i && i.cmt && !$('#lName').value) $('#lName').value = i.cmt; };
  $('#lJson').addEventListener('input', showInfo);
  $('#lSave').onclick = saveSetup; $('#lCancel').onclick = resetForm; $('#lQ').addEventListener('input', renderLib); $('#lF').onchange = renderLib;
  $('#lExp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app:'anoikis-pi-library', v:1, setups:LIB })], { type:'application/json' })); a.download = 'pi-library.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('#lImp').onclick = () => $('#lImpIn').click();
  $('#lImpIn').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try{ const j = JSON.parse(await f.text()), arr = Array.isArray(j) ? j : j.setups; if (!Array.isArray(arr)) throw 0; const have = new Set(LIB.map(x => x.id)), add = arr.filter(x => x && x.name && !have.has(x.id)).map(x => ({ id:x.id || 'l' + Math.random().toString(36).slice(2, 8), name:String(x.name), type:x.type || '', prod:x.prod || '', notes:x.notes || '', json:x.json || '', img:x.img || '', at:x.at || Date.now() })); const prev = LIB.slice(); LIB = [...add, ...LIB]; if (!saveLib()) LIB = prev; else toast(add.length + ' setup' + (add.length === 1 ? '' : 's') + ' added'); renderLib(); }catch(err){ toast('That file is not a library', true); } };
  $('#libOut').addEventListener('click', async e => {
    const card = e.target.closest('.lcard'); if (!card) return; const x = LIB.find(y => y.id === card.dataset.id); if (!x) return;
    if (e.target.dataset.zoom){ $('#lbox img').src = x.img; $('#lbox').style.display = 'flex'; return; }
    const a = e.target.dataset.a;
    if (a === 'copy'){ try{ await navigator.clipboard.writeText(x.json); toast('Copied: in the game, Import & Export → Load from clipboard'); }catch(err){ toast('Copy refused by the browser', true); } }
    else if (a === 'dl'){ const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([x.json], { type:'application/json' })); l.download = x.name.replace(/[^\w\- ]+/g, '').trim().replace(/ +/g, '_') + '.json'; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 2000); }
    else if (a === 'del'){ if (confirm('Delete “' + x.name + '”?')){ LIB = LIB.filter(y => y !== x); saveLib(); renderLib(); } }
    else if (a === 'edit'){ EDIT = x.id; IMG = x.img || ''; $('#lName').value = x.name; $('#lType').value = x.type; $('#lProd').value = x.prod; $('#lNotes').value = x.notes; $('#lJson').value = x.json; const p = $('#lPrev'); if (IMG){ p.src = IMG; p.style.display = 'block'; } else p.style.display = 'none'; $('#libFormT').textContent = 'Edit the setup'; $('#lSave').textContent = 'Save the changes'; $('#lCancel').style.display = ''; showInfo(); window.scrollTo({ top:0, behavior:'smooth' }); }
  });
  $('#lbox').onclick = () => $('#lbox').style.display = 'none';
  renderLib();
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
  libInit(); colEvents(); renderChain();
  const tab = store.get('pi.tab', 'chain'); if (tab !== 'chain') document.querySelector(`.tabs button[data-tab="${tab}"]`).click();
  if (tab === 'col' && $('#who').value) loadCol();
}
init().catch(e => { $('#chainOut').innerHTML = '<p class="bad">Could not load the data.</p>'; console.error(e); });
})();
