(() => {
'use strict';
/* Who lives in a wormhole? From the WH Residency Intelligence export (killmails of one year, corporation by corporation).
   The data tells who fights and loses ships in a system again and again; it is evidence, not proof. Alliances are read live from ESI. */
const ESI = 'https://esi.evetech.net/latest';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
function toast(m, err){ const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', err ? 6000 : 2500); }
const LABEL = ['Recurring', 'Possible resident', 'Likely resident'], CLS = ['rec', 'pos', 'lik'];

let DATA = null, CORPS = null;            // CORPS: id -> { id, name }
const names = new Map();                   // id -> name (systems, corporations, alliances), from ESI
const corpInfo = new Map();                // corp id -> { name, aid, ticker } | { gone:true }
const ally = new Map();                    // alliance id -> { name }
const post = async (path, body) => { const r = await fetch(ESI + path, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) }); if (!r.ok) throw new Error('ESI ' + r.status); return r.json(); };
async function nameMany(ids){ const need = [...new Set(ids)].filter(i => i && !names.has(i)); for (let i = 0; i < need.length; i += 900){ const part = need.slice(i, i + 900);
  try{ for (const x of await post('/universe/names/', part)) names.set(x.id, x.name); }catch(e){ /* a closed corporation or an unknown id makes the whole batch fail: one by one then */ for (const id of part){ try{ for (const x of await post('/universe/names/', [id])) names.set(x.id, x.name); }catch(_){} } } } }
async function loadData(){ if (DATA) return; const r = await fetch('/v2/wh-residents/data/residents.json'); if (!r.ok) throw new Error('Data file missing'); DATA = await r.json();
  CORPS = new Map(); for (const [sy, rows] of Object.entries(DATA.systems)) for (const x of rows){ const c = CORPS.get(x[0]) || CORPS.set(x[0], { id:x[0], name:x[1], n:0 }).get(x[0]); c.n++; if (x[1] && !c.name) c.name = x[1]; } }
const corpName = id => (CORPS.get(id) && CORPS.get(id).name) || names.get(id) || 'corporation ' + id;
const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

async function resolveAlliances(corpIds, redraw){
  const todo = [...new Set(corpIds)].filter(id => !corpInfo.has(id)); let i = 0;
  await Promise.all(Array.from({ length:8 }, async () => { while (i < todo.length){ const id = todo[i++];
    try{ const r = await fetch(`${ESI}/corporations/${id}/`); if (r.ok){ const j = await r.json(); corpInfo.set(id, { name:j.name, aid:j.alliance_id || 0, ticker:j.ticker, members:j.member_count }); } else corpInfo.set(id, { gone:true }); }catch(e){ corpInfo.set(id, { gone:true }); } } }));
  const aids = [...new Set([...corpInfo.values()].map(c => c.aid).filter(a => a && !ally.has(a)))];
  if (aids.length){ try{ await nameMany(aids); }catch(e){} for (const a of aids) ally.set(a, { name:names.get(a) || 'alliance ' + a }); }
  redraw();
}
const allianceCell = id => { const c = corpInfo.get(id); if (!c) return '<span class="dim">…</span>'; if (c.gone) return '<span class="dim" title="No answer from EVE: closed corporation?">—</span>';
  if (!c.aid) return '<span class="dim">no alliance</span>'; const a = ally.get(c.aid); return `<a href="https://zkillboard.com/alliance/${c.aid}/" target="_blank" rel="noopener">${esc(a ? a.name : 'alliance ' + c.aid)}</a>`; };

/* ---------- Views ---------- */
function ago(last){ const d = dayDiff(last, DATA.span[1]); return d <= 0 ? 'the last day of the data' : `${d} day${d > 1 ? 's' : ''} before the data ends`; }
/* Certification: "this corporation / alliance really lives here". Written to an inbox in the browser's storage; the map (same site) moves it into its WH holders list,
   where it shows as verified. Undo removes it again. */
const KCERT = 'whmap.reg.holders.cert', KHOLD = 'whmap.reg.holders';
const lj = (k, d) => { try{ const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; }catch(e){ return d; } };
function isCert(sys, kind, id){
  let v = null; for (const o of lj(KCERT, [])) if (String(o.sys) === String(sys) && o.h.id === id && o.h.kind === kind) v = o.op === 'add';
  if (v !== null) return v;
  const r = lj(KHOLD, {})[String(sys)], hs = !r ? [] : Array.isArray(r.holders) && r.holders.length ? r.holders : r.holder ? [r.holder] : [];
  return hs.some(h => h.id === id && h.kind === kind);
}
function setCert(sys, sysName, kind, id, name, on){
  const q = lj(KCERT, []).filter(o => !(String(o.sys) === String(sys) && o.h.id === id && o.h.kind === kind));
  q.push({ sys:String(sys), sn:sysName || '', op:on ? 'add' : 'remove', h:{ id, name, kind }, t:Date.now() });
  try{ localStorage.setItem(KCERT, JSON.stringify(q)); }catch(e){ toast('Could not save in this browser', true); return; }
  toast(on ? `${name}: certified as resident of ${sysName || sys}` : `${name}: certification removed`);
}
const certBtn = (sys, kind, id, name) => { const on = isCert(sys, kind, id);
  return `<button type="button" class="small${on ? ' primary' : ''}" data-cert="${kind}|${id}" data-cname="${esc(name)}" title="${on ? 'Certified: click to remove' : 'Certify that ' + esc(name) + ' lives here: it goes to the WH holders list of the map, as verified'}">${on ? '✓ Certified' : 'Certify'}${kind === 'alliance' ? ' (alliance)' : ''}</button>`; };
function showSystem(id, sysName){
  const out = $('#out'), rows = DATA.systems[String(id)] || [], tot = DATA.sysKills[String(id)];
  const head = `<h2 style="margin:0 0 4px;font-family:var(--display);font-size:1.6rem;letter-spacing:.04em">${esc(sysName || 'System ' + id)} <small class="dim" style="font-size:.9rem">#${id}</small></h2>
    <div class="dim" style="font-size:12.5px;margin-bottom:10px"><a href="https://zkillboard.com/system/${id}/" target="_blank" rel="noopener">zKillboard</a> · <a href="https://anoik.is/systems/${esc(sysName || '')}" target="_blank" rel="noopener">Anoik.is</a>${tot ? ` · ${fmt(tot)} killmails seen here over the year` : ''}</div>`;
  if (!rows.length){
    out.innerHTML = head + `<div class="verdict ${tot ? 'fair' : 'bad'}"><div><b>${tot ? 'No resident identified' : 'No data on this system'}</b><div class="dim" style="font-size:12.5px">${tot ? 'Some killmails exist here, but no corporation shows activity sustained enough over the year to look like a resident: the system is probably empty, or very quiet (a quiet resident leaves no killmails).' : 'It is not in the analysis: not a classic wormhole (Drifter, Thera, k-space), or no killmail at all in a year.'}</div></div></div>`;
    return; }
  const best = Math.max(...rows.map(r => r[10])), base = rows.filter(r => r[10] >= 1), last = (base.length ? base : rows).map(r => r[7]).sort().pop();
  const quiet = dayDiff(last, DATA.span[1]), stale = best >= 1 && quiet > 60;   // residents not seen for two months: gone, or just quiet
  const verdict = stale ? ['fair', `${best === 2 ? 'Was inhabited' : 'Possibly was inhabited'}, silent for ${quiet} days`] : best === 2 ? ['good', 'Very probably inhabited'] : best === 1 ? ['fair', 'Possibly inhabited'] : ['fair', 'Visitors, no clear resident'];
  const draw = () => {
    const res = rows.filter(r => r[10] >= 1), byAl = new Map();
    for (const r of res){ const c = corpInfo.get(r[0]); const key = c && c.aid ? 'a' + c.aid : c && !c.gone ? 'n' : 'u'; if (key === 'u') continue;
      const o = byAl.get(key) || byAl.set(key, { aid:c.aid, corps:[], ri:0 }).get(key); o.corps.push(r); o.ri = Math.max(o.ri, r[8]); }
    const al = [...byAl.values()].filter(o => o.aid).sort((a, b) => b.ri - a.ri);
    out.innerHTML = head + `<div class="verdict ${verdict[0]}"><div><b>${verdict[1]}</b><div class="dim" style="font-size:12.5px">Last activity of a resident candidate: <b>${esc(last)}</b> (${ago(last)}; data ends ${esc(DATA.span[1])}). ${best === 0 ? 'Only recurring activity: someone comes back, but not enough to call it a home.' : ''}</div></div></div>
      ${al.length ? `<div class="cats" style="margin:10px 0">${al.map(o => `<span>${esc((ally.get(o.aid) || {}).name || 'alliance')}<b>${o.corps.length} corp${o.corps.length > 1 ? 's' : ''}</b></span>`).join('')}</div>` : ''}
      <table><thead><tr><th>Corporation</th><th>Alliance</th><th>Verdict</th><th class="r" title="Residency index, 0 to 100">Index</th><th class="r" title="How much evidence the rating rests on, 0 to 100">Evidence</th><th class="r">Killmails</th><th class="r">Pilots</th><th class="r" title="Days with at least one killmail / months with activity">Days · months</th><th>Last seen</th><th>Certify</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><b>${esc(r[1] || corpName(r[0]))}</b><small class="dim" style="display:block"><a href="https://zkillboard.com/corporation/${r[0]}/" target="_blank" rel="noopener">zKillboard</a>${r[11] ? ` · with ${esc(r[11])}` : ''}</small></td>
        <td>${allianceCell(r[0])}</td><td><span class="bd ${CLS[r[10]]}">${LABEL[r[10]]}</span></td><td class="r num"><b>${r[8].toFixed(0)}</b></td><td class="r num">${r[9].toFixed(0)}</td><td class="r num">${fmt(r[2])}</td><td class="r num">${fmt(r[3])}</td><td class="r num">${r[4]} · ${r[5]}</td><td class="num">${esc(r[7])}<small class="dim" style="display:block">${dayDiff(r[7], DATA.span[1])} d before end</small></td><td>${certBtn(id, 'corporation', r[0], r[1] || corpName(r[0]))}${(() => { const c = corpInfo.get(r[0]); return c && c.aid ? `<div style="margin-top:4px">${certBtn(id, 'alliance', c.aid, (ally.get(c.aid) || {}).name || 'alliance ' + c.aid)}</div>` : ''; })()}</td></tr>`).join('')}
      </tbody></table>
      <p class="dim" style="font-size:12px">Certify = you know they live here. It goes to the WH holders list of the map (shown there as <b>verified</b>); the map takes it over when it is open on this browser.</p>`;
    out.querySelectorAll('[data-cert]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.cert.split('|'); setCert(id, sysName || names.get(id), k, Number(i), b.dataset.cname, !isCert(id, k, Number(i))); draw(); drawCertList(); });
  };
  draw(); resolveAlliances(rows.map(r => r[0]), draw);
  nameMany(rows.filter(r => !r[1]).map(r => r[0])).then(draw).catch(() => {});
}
function showCorp(id){
  const out = $('#out'), list = [];
  for (const [sy, rows] of Object.entries(DATA.systems)) for (const r of rows) if (r[0] === id) list.push({ sy:Number(sy), r });
  list.sort((a, b) => b.r[10] - a.r[10] || b.r[8] - a.r[8]);
  const draw = () => {
    const c = corpInfo.get(id);
    out.innerHTML = `<h2 style="margin:0 0 4px;font-family:var(--display);font-size:1.6rem;letter-spacing:.04em">${esc(corpName(id))}</h2>
      <div class="dim" style="font-size:12.5px;margin-bottom:10px">${c && c.aid ? `Alliance: ${allianceCell(id)} · ` : ''}<a href="https://zkillboard.com/corporation/${id}/" target="_blank" rel="noopener">zKillboard</a> · ${list.length} wormhole${list.length > 1 ? 's' : ''} with evidence</div>
      <table><thead><tr><th>System</th><th>Verdict</th><th class="r">Index</th><th class="r">Evidence</th><th class="r">Killmails</th><th class="r">Pilots</th><th class="r">Days · months</th><th>Last seen</th><th>Certify</th></tr></thead><tbody>
      ${list.map(({ sy, r }) => `<tr><td><b><a href="#" data-sys="${sy}">${esc(names.get(sy) || 'system ' + sy)}</a></b></td><td><span class="bd ${CLS[r[10]]}">${LABEL[r[10]]}</span></td><td class="r num"><b>${r[8].toFixed(0)}</b></td><td class="r num">${r[9].toFixed(0)}</td><td class="r num">${fmt(r[2])}</td><td class="r num">${fmt(r[3])}</td><td class="r num">${r[4]} · ${r[5]}</td><td class="num">${esc(r[7])}</td><td>${certBtn(sy, 'corporation', id, corpName(id))}</td></tr>`).join('')}</tbody></table>`;
    out.querySelectorAll('[data-cert]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.cert.split('|'), sy = Number(b.closest('tr').querySelector('[data-sys]').dataset.sys); setCert(sy, names.get(sy), k, Number(i), b.dataset.cname, !isCert(sy, k, Number(i))); draw(); drawCertList(); });

    out.querySelectorAll('[data-sys]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.sys); });
  };
  draw();
  resolveAlliances([id], draw);
  nameMany(list.map(x => x.sy).concat(CORPS.get(id).name ? [] : [id])).then(draw).catch(() => {});
}
async function showAlliance(aid, aname){
  const out = $('#out'); out.innerHTML = '<p class="dim">Reading the alliance’s corporations…</p>';
  let ids = []; try{ const r = await fetch(`${ESI}/alliances/${aid}/corporations/`); if (r.ok) ids = await r.json(); }catch(e){}
  const set = new Set(ids), list = [];
  for (const [sy, rows] of Object.entries(DATA.systems)) for (const r of rows) if (set.has(r[0])) list.push({ sy:Number(sy), r });
  list.sort((a, b) => b.r[10] - a.r[10] || b.r[8] - a.r[8]);
  const draw = () => {
    out.innerHTML = `<h2 style="margin:0 0 4px;font-family:var(--display);font-size:1.6rem;letter-spacing:.04em">${esc(aname)} <small class="dim" style="font-size:.9rem">alliance</small></h2>
      <div class="dim" style="font-size:12.5px;margin-bottom:10px"><a href="https://zkillboard.com/alliance/${aid}/" target="_blank" rel="noopener">zKillboard</a> · ${ids.length} corporation${ids.length === 1 ? '' : 's'} · ${list.length} wormhole${list.length === 1 ? '' : 's'} with evidence for its corporations</div>
      ${list.length ? `<table><thead><tr><th>System</th><th>Corporation</th><th>Verdict</th><th class="r">Index</th><th class="r">Evidence</th><th class="r">Killmails</th><th>Last seen</th><th>Certify</th></tr></thead><tbody>
      ${list.map(({ sy, r }) => `<tr><td><b><a href="#" data-sys="${sy}">${esc(names.get(sy) || 'system ' + sy)}</a></b></td><td>${esc(corpName(r[0]))}</td><td><span class="bd ${CLS[r[10]]}">${LABEL[r[10]]}</span></td><td class="r num"><b>${r[8].toFixed(0)}</b></td><td class="r num">${r[9].toFixed(0)}</td><td class="r num">${fmt(r[2])}</td><td>${esc(r[7])}</td><td>${certBtn(sy, 'alliance', aid, aname)}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty"><h3>No wormhole found</h3><p>None of its corporations has enough killmails in a classic wormhole in the last year.</p></div>'}`;
    out.querySelectorAll('[data-cert]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.cert.split('|'), sy = Number(b.closest('tr').querySelector('[data-sys]').dataset.sys); setCert(sy, names.get(sy), k, Number(i), b.dataset.cname, !isCert(sy, k, Number(i))); draw(); drawCertList(); });
    out.querySelectorAll('[data-sys]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.sys); });
  };
  draw(); nameMany(list.map(x => x.sy)).then(draw).catch(() => {});
}
function showCorpChoices(q, hits){
  $('#out').innerHTML = `<div class="meta" style="margin:0 0 8px"><span>${hits.length} corporation${hits.length > 1 ? 's' : ''} match “${esc(q)}”</span></div><table><thead><tr><th>Corporation</th><th class="r">Wormholes</th></tr></thead><tbody>${hits.slice(0, 40).map(c => `<tr><td><a href="#" data-corp="${c.id}">${esc(c.name)}</a></td><td class="r num">${c.n}</td></tr>`).join('')}</tbody></table>`;
  $('#out').querySelectorAll('[data-corp]').forEach(a => a.onclick = e => { e.preventDefault(); showCorp(Number(a.dataset.corp)); });
}


/* ---------- Liste des WH habités identifiés ---------- */
let listMin = 2, listView = 'auto', listTerm = '';   // auto : likely/possible (listMin 2/1) · cert : certifiés
const sysNm = id => names.get(Number(id)) || 'system ' + id;
function listRows(){
  const rows = [];
  for (const sy in DATA.systems){ const rs = DATA.systems[sy];
    let best = 0, top = rs[0]; for (const r of rs) if (r[10] > best){ best = r[10]; top = r; }
    if (best < listMin) continue;
    const last = rs.filter(r => r[10] >= 1).map(r => r[7]).sort().pop() || top[7];
    rows.push({ sy:Number(sy), best, top, last }); }
  rows.sort((a, b) => b.best - a.best || b.top[8] - a.top[8]);
  const t = listTerm.trim().toLowerCase();
  return t ? rows.filter(r => sysNm(r.sy).toLowerCase().includes(t) || String(r.top[1] || corpName(r.top[0])).toLowerCase().includes(t)) : rows;
}
function certLiveRows(){
  const q = lj(KCERT, []).filter(o => o.op === 'add'), h = lj(KHOLD, {}), rows = [];
  for (const o of q) rows.push({ sys:String(o.sys), sn:o.sn, id:o.h.id, name:o.h.name, kind:o.h.kind, t:o.t || 0 });
  for (const sy in h){ const r = h[sy], hs = Array.isArray(r.holders) && r.holders.length ? r.holders : r.holder ? [r.holder] : [];
    for (const x of hs) if (!rows.some(y => y.sys === String(sy) && y.id === x.id && y.kind === x.kind)) rows.push({ sys:String(sy), sn:r.n, id:x.id, name:x.name, kind:x.kind, t:r.t || 0 }); }
  const live = rows.filter(r => isCert(r.sys, r.kind, r.id)).sort((a, b) => b.t - a.t);
  const t = listTerm.trim().toLowerCase();
  return t ? live.filter(r => sysNm(r.sys).toLowerCase().includes(t) || String(r.name || '').toLowerCase().includes(t)) : live;
}
function renderListBody(){
  if (!$('#listBody')) return;
  if (listView === 'cert'){
    const rows = certLiveRows(), shown = rows.slice(0, 600);
    $('#listCount').innerHTML = `<b>${rows.length}</b> certified resident${rows.length > 1 ? 's' : ''} <span class="dim">· verified by you</span>`;
    $('#listBody').innerHTML = shown.map(r => `<tr><td><b><a href="#" data-sys="${r.sys}">${esc(sysNm(r.sys))}</a></b></td><td>${esc(r.name)}</td><td class="dim">${esc(r.kind)}</td><td><span class="bd lik">✓ Verified</span></td><td class="r dim">—</td><td class="r dim">—</td><td class="dim">—</td></tr>`).join('') || `<tr><td colspan="7" class="dim" style="padding:14px">${listTerm ? 'Nothing matches this filter.' : 'No certified resident yet. Certify one from a system, or with the form on the left.'}</td></tr>`;
    $('#listMore').textContent = rows.length > shown.length ? `Showing the first ${shown.length}.` : '';
    $('#listBody').querySelectorAll('[data-sys]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.sys); });
    const missN = shown.map(r => Number(r.sys)).filter(id => !names.has(id));
    if (missN.length) nameMany(missN).then(renderListBody).catch(() => {});
    return;
  }
  const rows = listRows(), shown = rows.slice(0, 600);
  $('#listCount').innerHTML = `<b>${rows.length}</b> inhabited wormhole${rows.length > 1 ? 's' : ''} <span class="dim">${listMin === 2 ? '· likely residents' : '· likely or possible'}</span>`;
  $('#listBody').innerHTML = shown.map(r => `<tr><td><b><a href="#" data-sys="${r.sy}">${esc(sysNm(r.sy))}</a></b></td><td>${esc(r.top[1] || corpName(r.top[0]))}</td><td>${allianceCell(r.top[0])}</td><td><span class="bd ${CLS[r.best]}">${LABEL[r.best]}</span></td><td class="r num"><b>${r.top[8].toFixed(0)}</b></td><td class="r num">${fmt(r.top[2])}</td><td class="num">${esc(r.last)}</td></tr>`).join('') || '<tr><td colspan="7" class="dim" style="padding:14px">Nothing matches this filter.</td></tr>';
  $('#listMore').textContent = rows.length > shown.length ? `Showing the first ${shown.length}. Narrow with the filter above, or use the database search.` : '';
  $('#listBody').querySelectorAll('[data-sys]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.sys); });
  const missN = shown.map(r => r.sy).filter(id => !names.has(id));
  if (missN.length) nameMany(missN).then(renderListBody).catch(() => {});
  const missA = [...new Set(shown.map(r => r.top[0]))].filter(id => !corpInfo.has(id));
  if (missA.length) resolveAlliances(missA, renderListBody);
}
function showList(){
  const out = $('#out'); if (!DATA) return;
  const cert = listView === 'cert';
  out.innerHTML = `<div class="listhead"><span id="listCount" class="meta"></span>
      <span class="seg" role="group" aria-label="View"><button type="button" data-lv="likely"${!cert && listMin === 2 ? ' class="on"' : ''}>Likely</button><button type="button" data-lv="possible"${!cert && listMin === 1 ? ' class="on"' : ''}>+ Possible</button><button type="button" data-lv="cert"${cert ? ' class="on"' : ''}>✓ Certified</button></span>
      <input id="listQ" placeholder="Filter by system or ${cert ? 'name' : 'corporation'}…" autocomplete="off" spellcheck="false" aria-label="Filter the list"></div>
    <table><thead><tr><th>Wormhole</th><th>${cert ? 'Resident' : 'Top resident'}</th><th>${cert ? 'Kind' : 'Alliance'}</th><th>Verdict</th><th class="r">Index</th><th class="r">Killmails</th><th>Last seen</th></tr></thead><tbody id="listBody"></tbody></table>
    <p class="hint" id="listMore"></p>`;
  const lq = $('#listQ'); lq.value = listTerm; lq.oninput = () => { listTerm = lq.value; renderListBody(); };
  out.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { const v = b.dataset.lv; if (v === 'cert'){ listView = 'cert'; } else { listView = 'auto'; listMin = v === 'possible' ? 1 : 2; } showList(); });
  renderListBody();
}

/* ---------- Search ---------- */
async function go(q){
  q = String(q || '').trim(); if (!q) return; $('#q').value = q; location.hash = encodeURIComponent(q);
  $('#out').innerHTML = '<p class="dim">Searching…</p>';
  try{
    await loadData();
    if (/^3100\d{4}$/.test(q)){ const id = Number(q); await nameMany([id]).catch(() => {}); return showSystem(id, names.get(id)); }
    if (/^j\d{6}$/i.test(q)){
      const r = await post('/universe/ids/', [q.toUpperCase()]), s = (r.systems || [])[0];
      if (!s){ $('#out').innerHTML = `<div class="empty"><h3>Unknown system</h3><p>EVE knows no system called ${esc(q.toUpperCase())}.</p></div>`; return; }
      names.set(s.id, s.name); return showSystem(s.id, s.name); }
    const low = q.toLowerCase(), hits = [...CORPS.values()].filter(c => c.name && c.name.toLowerCase().includes(low)).sort((a, b) => (b.name.toLowerCase() === low) - (a.name.toLowerCase() === low) || b.n - a.n);
    // exact name of an alliance (or of a corporation the data does not know): ask EVE
    if (!(hits.length && hits[0].name.toLowerCase() === low)){
      try{ const r = await post('/universe/ids/', [q]);
        if ((r.alliances || [])[0]) return showAlliance(r.alliances[0].id, r.alliances[0].name);
        const c = (r.corporations || [])[0];
        if (c && !hits.length){ if (CORPS.has(c.id)) return showCorp(c.id);
          $('#out').innerHTML = `<div class="empty"><h3>${esc(c.name)}: no wormhole found</h3><p>This corporation has no clear presence in a classic wormhole in the last year of killmails. It may live in a hole without ever fighting there, or not in wormhole space.</p></div>`; return; }
      }catch(e){ /* offline or unknown name: the local search below answers */ }
    }
    if (!hits.length){ $('#out').innerHTML = `<div class="empty"><h3>Nothing found</h3><p>No wormhole system with that name, and no corporation of the data contains “${esc(q)}”. Type a J-code (J123456), a system id, part of a corporation name, or the exact name of an alliance.</p></div>`; return; }
    if (hits.length === 1 || hits[0].name.toLowerCase() === low) return showCorp(hits[0].id);
    showCorpChoices(q, hits);
  }catch(e){ $('#out').innerHTML = `<div class="empty"><h3>Something went wrong</h3><p>${esc(e.message)}</p></div>`; }
}

/* ---------- Certify by hand: a wormhole and who lives there ---------- */
function drawCertList(){
  if (!$('#certList')) return;   // page v3 : la liste des certifiés est dans l'onglet ✓ Certified du tableau
  const q = lj(KCERT, []).filter(o => o.op === 'add'), h = lj(KHOLD, {}), rows = [];
  for (const o of q) rows.push({ sys:o.sys, sn:o.sn, ...o.h, t:o.t || 0 });
  for (const [sy, r] of Object.entries(h)){ const hs = Array.isArray(r.holders) && r.holders.length ? r.holders : r.holder ? [r.holder] : [];
    for (const x of hs) if (!rows.some(y => y.sys === sy && y.id === x.id && y.kind === x.kind)) rows.push({ sys:sy, sn:r.n, ...x, t:r.t || 0 }); }
  const live = rows.filter(r => isCert(r.sys, r.kind, r.id)).sort((a, b) => b.t - a.t);   // newest first
  const box = $('#certList'), inp = $('#certQ'), term = inp.value.trim().toLowerCase();
  inp.style.display = live.length > 5 || term ? '' : 'none';
  const sname = r => names.get(Number(r.sys)) || r.sn || r.sys;
  const shown = live.filter(r => !term || [r.name, r.kind, sname(r), r.sys].some(v => String(v).toLowerCase().includes(term)));
  box.innerHTML = live.length ? `<div class="dim" style="font-size:12px;margin:6px 0 4px">Certified here: ${term ? `${shown.length} of ${live.length}` : live.length}</div>` +
    (shown.length ? shown.map(r => `<div style="display:flex;gap:6px;align-items:center;font-size:12.5px;margin:3px 0"><span style="flex:1"><b>${esc(r.name)}</b> <span class="dim">${esc(r.kind)} · <a href="#" data-opensys="${r.sys}">${esc(sname(r))}</a></span></span><button type="button" class="small" data-undo="${r.kind}|${r.id}|${r.sys}" title="Remove">✕</button></div>`).join('') : '<div class="dim" style="font-size:12.5px">Nothing matches.</div>') : '';
  box.querySelectorAll('[data-opensys]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.opensys); });
  box.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { const [k, i, sy] = b.dataset.undo.split('|'); const r = live.find(x => x.sys === sy && String(x.id) === i && x.kind === k); setCert(sy, sname({ sys:sy, sn:r && r.sn }), k, Number(i), r ? r.name : '', false); drawCertList(); });
}
if ($('#certQ')) $('#certQ').oninput = drawCertList;
$('#cf').onsubmit = async e => {
  e.preventDefault();
  const sysQ = $('#cSys').value.trim().toUpperCase(), who = $('#cWho').value.trim(); if (!sysQ || !who) return toast('Give the wormhole and the name', true);
  try{
    let sid = /^3100\d{4}$/.test(sysQ) ? Number(sysQ) : 0, sname = sid ? '' : sysQ;
    const r = await post('/universe/ids/', [who].concat(sid ? [] : [sysQ]));
    if (!sid){ const s = (r.systems || [])[0]; if (!s) return toast('EVE knows no system called ' + sysQ, true); sid = s.id; sname = s.name; } else { await nameMany([sid]).catch(() => {}); sname = names.get(sid) || sysQ; }
    if (!(sid >= 31000000 && sid < 32000000)) return toast(sname + ' is not a wormhole', true);
    names.set(sid, sname);
    const a = (r.alliances || [])[0], c = (r.corporations || [])[0], x = a ? { kind:'alliance', ...a } : c ? { kind:'corporation', ...c } : null;
    if (!x) return toast('EVE knows no corporation or alliance called “' + who + '” (exact name)', true);
    setCert(sid, sname, x.kind, x.id, x.name, true); $('#cWho').value = ''; drawCertList(); if (listView === 'cert') renderListBody();
  }catch(err){ toast(err.message, true); }
};
addEventListener('storage', () => { drawCertList(); if (listView === 'cert') renderListBody(); });
$('#f').onsubmit = e => { e.preventDefault(); go($('#q').value); };
if ($('#btnList')) $('#btnList').onclick = () => { location.hash = ''; showList(); };
drawCertList();
/* Vue par défaut : la liste des WH habités ; un hash rouvre une recherche. */
(async () => { try{ await loadData(); const h = decodeURIComponent(location.hash.slice(1)); if (h) go(h); else showList(); }catch(e){ $('#out').innerHTML = '<div class="empty"><h3>Data unavailable</h3><p>' + esc(e.message) + '</p></div>'; } })();
})();
