/* Contract watch: scans the public contracts in the background while the map is open and pops up the good ones.
   - near alert: a contract worth the thresholds, within N jumps of your pilot (re-checked every time you move)
   - "very interesting" alert: a much higher threshold, wherever the contract is
   Everything runs in this browser tab; nothing is sent anywhere. Settings live in localStorage (cwatch.s). */
(() => {
const ESI = 'https://esi.evetech.net/latest', KS = 'cwatch.s', KA = 'cwatch.alerted';
const DEF = { on:false, every:30, age:72, nearJ:10, nearG:30, nearP:10, hsOnly:false, anyG:500, anyP:50, pMin:1, pMax:2000, tax:3.6, notif:false };
const MKT = 60003760;   // Jita 4-4: contracts are valued at its buy orders, like the Contracts page
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const isk = n => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e9 ? (a / 1e9).toFixed(2) + ' B' : a >= 1e6 ? (a / 1e6).toFixed(1) + ' M' : a >= 1e3 ? (a / 1e3).toFixed(0) + ' k' : a.toFixed(0)); };
const ls = { get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jr = async (r, d) => { try{ const t = await r.text(); return t ? JSON.parse(t) : d; }catch(e){ return d; } };
const S = Object.assign({}, DEF, ls.get(KS, {}));
let ALERTED = new Set(ls.get(KA, []));
const LIVE = new Map();      // contract id -> contract (eligible, still online at the last list)
let SEEN = new Set();        // contracts already valued
const GOOD = new Map();      // contract id -> { c, lines, worth, gain, pct, sy, st }
const NAMES = new Map(), PX = new Map(), STN = new Map();   // type/station names, prices {t, buy}, station -> system
let GATES = null, SECS = null, POS = 0, DIST = null, REGS = null, running = false, stat = 'Off', total = 0, checked = 0, lastList = 0;

/* ---- tiny persistent store for the contracts already valued ---- */
const idb = { db:null, open(){ return this.db || (this.db = new Promise(res => { try{ const q = indexedDB.open('cwatch', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }catch(e){ res(null); } })); },
  async get(k){ const d = await this.open(); if (!d) return null; return new Promise(res => { try{ const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }catch(e){ res(null); } }); },
  async set(k, v){ const d = await this.open(); if (!d) return; try{ d.transaction('kv', 'readwrite').objectStore('kv').put(v, k); }catch(e){} } };

/* ---- ESI helpers ---- */
async function esiGet(url){ let r = null; for (let a = 0; a < 3; a++){ try{ r = await fetch(url); }catch(e){ r = null; } if (r && (r.ok || r.status === 404 || r.status === 403)) break; await sleep(700 * (a + 1)); } return r; }
async function regions(){ if (REGS) return REGS; try{ const r = await fetch(ESI + '/universe/regions/'); REGS = (await jr(r, [])).filter(i => i < 11000000); }catch(e){ REGS = []; } return REGS; }
async function regionList(id){ const out = []; let p = 1, pages = 1; do{ const r = await esiGet(`${ESI}/contracts/public/${id}/?page=${p}`); if (!r || !r.ok) break; pages = Number(r.headers.get('x-pages')) || 1; out.push(...await jr(r, [])); } while (++p <= pages); return out; }
async function items(id){ const r = await esiGet(`${ESI}/contracts/public/items/${id}/`); if (!r || !r.ok) return null; let it = await jr(r, []); const pages = Number(r.headers.get('x-pages')) || 1; for (let p = 2; p <= pages; p++){ const q = await esiGet(`${ESI}/contracts/public/items/${id}/?page=${p}`); if (q && q.ok) it = it.concat(await jr(q, [])); } return it; }
async function names(ids){ const need = [...new Set(ids)].filter(i => i && !NAMES.has(i)); for (let i = 0; i < need.length; i += 900){ try{ const r = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(need.slice(i, i + 900)) }); if (r.ok) for (const x of await jr(r, [])) NAMES.set(x.id, x.name); }catch(e){} } }
async function prices(ids){
  const now = Date.now(), need = [...new Set(ids)].filter(i => !PX.has(i) || now - PX.get(i).t > 20 * 60e3);
  for (let i = 0; i < need.length; i += 200){ const part = need.slice(i, i + 200); let j = null;
    for (let a = 0; a < 3 && !j; a++){ try{ const r = await fetch(`https://market.fuzzwork.co.uk/aggregates/?station=${MKT}&types=${part.join(',')}`); if (r.ok) j = await jr(r, null); }catch(e){} if (!j) await sleep(700 * (a + 1)); }
    if (!j) throw new Error('Fuzzwork did not answer');
    for (const id of part){ const x = j[id]; PX.set(id, { t:now, buy: x && Number(x.buy.orderCount) ? (Number(x.buy.percentile) || Number(x.buy.max) || 0) : 0 }); } }
}
async function stationSys(ids){ const need = [...new Set(ids)].filter(i => i < 1e9 && !STN.has(i)); let n = 0; const w = async () => { while (n < need.length){ const id = need[n++]; try{ const r = await fetch(`${ESI}/universe/stations/${id}/`); STN.set(id, r.ok ? ((await jr(r, {})).system_id || 0) : 0); }catch(e){ STN.set(id, 0); } } }; await Promise.all(Array.from({ length:5 }, w)); }

/* ---- distance from the pilot ---- */
async function graph(){ if (GATES) return; try{ GATES = await (await fetch('/appraisal/data/gates.json')).json(); SECS = await (await fetch('/appraisal/data/sys.json')).json(); }catch(e){ GATES = {}; SECS = {}; } }
function bfs(from, hs){ const d = new Map([[from, 0]]); let ring = [from]; for (let i = 0; ring.length && i < 150; i++){ const nx = []; for (const sy of ring) for (const t of (GATES[sy] || []).slice(1)) if (!d.has(t) && (!hs || (SECS[t] && SECS[t][1] >= 0.45))){ d.set(t, i + 1); nx.push(t); } ring = nx; } return d; }
async function setPos(sy){ POS = Number(sy) || 0; DIST = null; if (POS && S.on){ await graph(); DIST = bfs(POS, S.hsOnly); } check(); }
const sysName = id => (SECS && SECS[id] && SECS[id][0]) || NAMES.get(id) || ('#' + id);
const secClr = id => { const x = SECS && SECS[id]; return x ? `<span style="color:${x[1] >= 0.45 ? '#5fd68a' : x[1] > 0 ? '#f2c94b' : '#ef5a5a'}">${x[1].toFixed(1)}</span>` : ''; };

/* ---- the scan ---- */
function setStat(m){ stat = m; const e = $('#cwStat'); if (e) e.textContent = m; }
async function refresh(){
  setStat('Reading the contract lists…'); await regions(); if (!REGS.length) throw new Error('no region list');
  const all = []; let n = 0; const w = async () => { while (n < REGS.length){ const id = REGS[n++]; try{ all.push(...await regionList(id)); }catch(e){} } };
  await Promise.all(Array.from({ length:4 }, w)); if (!all.length) throw new Error('ESI gave no contract list');
  const oldest = S.age ? Date.now() - S.age * 3600e3 : 0; LIVE.clear();
  for (const c of all){ if (c.type !== 'item_exchange' || c.start_location_id >= 1e9) continue; if (c.price < S.pMin * 1e6 || (S.pMax && c.price > S.pMax * 1e6)) continue; if (oldest && new Date(c.date_issued).getTime() < oldest) continue; LIVE.set(c.contract_id, c); }
  for (const id of [...GOOD.keys()]) if (!LIVE.has(id)) GOOD.delete(id);
  for (const id of [...SEEN]) if (!LIVE.has(id)) SEEN.delete(id);
  lastList = Date.now(); total = LIVE.size; saveSeen();
}
const saveSeen = () => idb.set('seen', [...SEEN]);
async function drain(){
  while (S.on){
    const q = [...LIVE.values()].filter(c => !SEEN.has(c.contract_id)).sort((a, b) => new Date(b.date_issued) - new Date(a.date_issued)); checked = total - q.length;
    if (!q.length) break; setStat(`Valuing the contracts… ${checked} / ${total}`);
    const batch = q.slice(0, 120), got = []; let k = 0;
    const w = async () => { while (k < batch.length){ const c = batch[k++]; let it = null; try{ it = await items(c.contract_id); }catch(e){} if (it) got.push({ c, it }); SEEN.add(c.contract_id); } };
    await Promise.all(Array.from({ length:6 }, w));
    await value(got); saveSeen(); check(); await sleep(2000);
  }
  checked = total - [...LIVE.values()].filter(c => !SEEN.has(c.contract_id)).length;
}
async function value(got){
  const ids = new Set(); for (const g of got) for (const x of g.it) if (x.is_included !== false) ids.add(x.type_id);
  await names([...ids]); for (const g of got) for (const x of g.it) if (x.is_blueprint_copy) ids.delete(x.type_id);
  for (const id of [...ids]) if (/\bBlueprint$/i.test(NAMES.get(id) || '')) ids.delete(id);
  await prices([...ids]); const tax = S.tax / 100, minG = Math.min(S.nearG, S.anyG) * 1e6, minP = Math.min(S.nearP, S.anyP), found = [];
  for (const { c, it } of got){ let worth = 0; const lines = [];
    for (const x of it){ if (x.is_included === false || !ids.has(x.type_id)) continue; const b = PX.get(x.type_id) ? PX.get(x.type_id).buy : 0; worth += x.quantity * b * (1 - tax); lines.push({ id:x.type_id, q:x.quantity, v:x.quantity * b * (1 - tax) }); }
    const gain = worth - c.price, pct = c.price ? gain / c.price * 100 : 0;
    if (gain >= minG && pct >= minP) found.push({ c, lines: lines.sort((a, b) => b.v - a.v), worth, gain, pct, sy:0, st:'' }); }
  if (!found.length) return;
  await stationSys(found.map(f => f.c.start_location_id)); await graph();
  await names([...found.flatMap(f => f.lines.map(l => l.id)), ...found.map(f => f.c.start_location_id)]);
  for (const f of found){ f.sy = STN.get(f.c.start_location_id) || 0; f.st = NAMES.get(f.c.start_location_id) || ''; GOOD.set(f.c.contract_id, f); }
}

/* ---- the alerts ---- */
function check(){
  if (!S.on) return;
  for (const [id, g] of GOOD){
    if (ALERTED.has(id) || !LIVE.has(id)) continue;
    const very = g.gain >= S.anyG * 1e6 && g.pct >= S.anyP;
    const jumps = DIST && g.sy ? DIST.get(g.sy) : null;
    const near = g.gain >= S.nearG * 1e6 && g.pct >= S.nearP && jumps != null && jumps <= S.nearJ;
    if (very || near) alert1(g, very, jumps);
  }
}
function box(){ let b = $('#cwAlerts'); if (!b){ b = document.createElement('div'); b.id = 'cwAlerts'; document.body.appendChild(b); } return b; }
function alert1(g, very, jumps){
  ALERTED.add(g.c.contract_id); ls.set(KA, [...ALERTED].slice(-3000));
  const nm = id => NAMES.get(id) || ('#' + id), top = g.lines.slice(0, 3).map(l => `${l.q.toLocaleString('en-US')} × ${esc(nm(l.id))}`).join(', ') + (g.lines.length > 3 ? ` … +${g.lines.length - 3}` : '');
  const d = document.createElement('div'); d.className = 'cwa' + (very ? ' very' : '');
  d.innerHTML = `<button class="cwx" type="button" aria-label="Dismiss">✕</button><b>${very ? '★ Very interesting contract' : 'Contract nearby'}</b>
    <div>${esc(g.c.title || 'Contract ' + g.c.contract_id)}</div>
    <div class="dim">${esc(sysName(g.sy))} ${secClr(g.sy)} · ${esc(String(g.st).replace(/ - .*$/, ''))}${jumps != null ? ` · <b>${jumps}</b> jump${jumps === 1 ? '' : 's'}` : ' · ' + (POS ? 'no route' : 'position unknown')}</div>
    <div>Asks <b>${isk(g.c.price)}</b> · ${g.c.volume != null ? '<b>' + Math.round(g.c.volume).toLocaleString('en-US') + ' m³</b> · ' : ''}worth <b>${isk(g.worth)}</b> · gain <b style="color:#5fd68a">+${isk(g.gain)}</b> (+${Math.round(g.pct)} %)</div>
    <div class="dim">${top}</div><div class="cwb"><button type="button" class="cwcp">Copy the items</button></div>`;
  d.querySelector('.cwx').onclick = () => d.remove();
  d.querySelector('.cwcp').onclick = e => { const t = g.lines.map(l => `${nm(l.id)}\t${l.q}`).join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => e.target.textContent = 'Copied ✓').catch(() => e.target.textContent = 'Copy failed'); };
  const b = box(); b.prepend(d); while (b.children.length > 6) b.lastChild.remove();
  if (S.notif && window.Notification && Notification.permission === 'granted'){ try{ new Notification((very ? '★ ' : '') + 'Contract: +' + isk(g.gain), { body:`${sysName(g.sy)}${jumps != null ? ' · ' + jumps + ' jumps' : ''} · asks ${isk(g.c.price)}, worth ${isk(g.worth)}` }); }catch(e){} }
}

/* ---- the loop ---- */
async function loop(){
  if (running || !entOK()) return; running = true;
  try{ const s = await idb.get('seen'); if (Array.isArray(s)) SEEN = new Set(s); }catch(e){}
  await graph(); const p = window.__cwPos && window.__cwPos(); if (p) await setPos(p);
  while (S.on){
    const t0 = Date.now();
    try{ await refresh(); await drain(); setStat(`Watching: ${total} contracts online in the price range, all valued. Next list at ${new Date(t0 + S.every * 60e3).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}.`); }
    catch(e){ setStat('Error: ' + e.message + ' (new try in 2 min)'); await sleep(120e3); continue; }
    while (S.on && Date.now() - t0 < Math.max(15, S.every) * 60e3) await sleep(1000);
  }
  running = false; setStat('Off');
}
setInterval(() => { const p = window.__cwPos && window.__cwPos(); if (S.on && p && Number(p) !== POS) setPos(p); }, 3000);

/* the watch is part of the market tools: maps on the 10-characters tier or above (and the site owner's characters) */
function entOK(){
  const OWN = ['cloporte', 'Sava Yesh', 'Calimeroombrageux', 'le bourdon'];
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = JSON.parse(localStorage.getItem(k) || 'null'); if (t && OWN.includes(t.charName)) return true; } } }catch(e){}
  try{ for (const t of JSON.parse(localStorage.getItem('fit.chars') || '[]')) if (OWN.includes(t.charName)) return true; }catch(e){}
  try{ const e = JSON.parse(localStorage.getItem('at.ent') || 'null'); if (e && (e.site || e.tools || (e.paidMax >= 10 && e.paidUntil > Date.now()))) return true; }catch(e){}
  return false;
}
/* ---- settings panel ---- */
const F = [['nearJ', 'Nearby: max jumps from my pilot', 1], ['nearG', 'Nearby: min gain (M ISK)', 1], ['nearP', 'Nearby: min gain (%)', 1], ['anyG', 'Very interesting: min gain (M ISK)', 1], ['anyP', 'Very interesting: min gain (%)', 1],
  ['pMin', 'Contract price from (M ISK)', 1], ['pMax', 'Contract price to (M ISK, 0 = no limit)', 1], ['age', 'Only contracts issued in the last (hours, 0 = all)', 1], ['every', 'Re-read the lists every (minutes, 15 min.)', 1], ['tax', 'Tax on the resale (%)', 1]];
function css(){ if ($('#cwCss')) return; const s = document.createElement('style'); s.id = 'cwCss'; s.textContent = `
#cwAlerts{position:fixed;right:14px;bottom:14px;display:flex;flex-direction:column;gap:8px;z-index:60;max-width:min(380px,calc(100vw - 28px))}
.cwa{position:relative;background:#101826;border:1px solid #2c3d5a;border-left:4px solid #5aa9e6;border-radius:6px;padding:9px 30px 9px 11px;font-size:13px;line-height:1.4;box-shadow:0 6px 24px #000a;color:#dbe6f5}
.cwa.very{border-left-color:#f2a93b;border-color:#f2a93b;box-shadow:0 0 18px #f2a93b55}
.cwa .dim{color:#8fa1bd}.cwx{position:absolute;top:4px;right:6px;background:none;border:0;color:#8fa1bd;cursor:pointer;font-size:14px}
.cwb{margin-top:6px}.cwb button{background:#1b2a44;border:1px solid #2c3d5a;color:#dbe6f5;border-radius:4px;padding:3px 9px;cursor:pointer;font-size:12px}
#cwPanel{position:fixed;top:calc(var(--sbh,50px) + 12px);left:50%;transform:translateX(-50%);width:min(440px,calc(100vw - 20px));max-height:calc(100vh - var(--sbh,50px) - 30px);overflow:auto;background:#0d1522;border:1px solid #2c3d5a;border-radius:8px;padding:12px 14px;z-index:70;color:#dbe6f5;font-size:13px;box-shadow:0 10px 40px #000c}
#cwPanel h3{margin:0 0 6px;font-size:15px}#cwPanel .dim{color:#8fa1bd;font-size:12px}#cwPanel label{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:5px 0}
#cwPanel input[type=number]{width:90px;background:#0a111c;border:1px solid #2c3d5a;color:#dbe6f5;border-radius:4px;padding:4px 6px}
#cwPanel button{background:#1b2a44;border:1px solid #2c3d5a;color:#dbe6f5;border-radius:4px;padding:5px 10px;cursor:pointer;margin:6px 6px 0 0}#cwPanel button.on{background:#2f7d4f;border-color:#3fa56a}
#cwPanel hr{border:0;border-top:1px solid #22324d;margin:9px 0}`; document.head.appendChild(s); }
function panel(){
  css(); let p = $('#cwPanel'); if (p){ p.remove(); return; }
  p = document.createElement('div'); p.id = 'cwPanel';
  if (!entOK()){ p.innerHTML = '<h3>Contract watch</h3><p>This tool is for maps from the <b>10-characters tier</b> up. Open the map logged in with EVE so your subscription is recognised, or see the <a href="../guide/#pricing" style="color:#f2a74b">pricing</a>.</p><button id="cwClose" type="button">Close</button>'; document.body.appendChild(p); $('#cwClose').onclick = () => p.remove(); return; }
  p.innerHTML = `<h3>Contract watch</h3><div class="dim">Reads the public contracts in the background while this page is open, values them at Jita buy orders (blueprints left out) and pops up the good ones. Nothing runs when the page is closed.</div><hr>
  <button id="cwOn" type="button">${S.on ? 'Watching: ON' : 'Watching: OFF'}</button><button id="cwTest" type="button">Test a popup</button><button id="cwReset" type="button" title="Forget the contracts already valued and already shown, and scan again">Scan again</button><button id="cwClose" type="button" style="float:right">Close</button>
  <div class="dim" id="cwStat" style="margin-top:8px">${esc(stat)}</div><hr>
  ${F.map(([k, t]) => `<label>${t}<input type="number" step="any" min="0" data-k="${k}" value="${S[k]}"></label>`).join('')}
  <label>Nearby: count jumps through high-sec only<input type="checkbox" id="cwHs" ${S.hsOnly ? 'checked' : ''}></label>
  <label>Also a browser notification (works if the tab is in the background)<input type="checkbox" id="cwNotif" ${S.notif ? 'checked' : ''}></label>
  <div class="dim">A contract matching "very interesting" is shown wherever it is; otherwise it must reach the nearby thresholds <i>and</i> be within the jump limit from your pilot (re-checked each time you jump). Each contract is shown once.</div>`;
  document.body.appendChild(p);
  const save = () => ls.set(KS, S);
  p.querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { S[i.dataset.k] = Math.max(0, Number(i.value) || 0); save(); if (['pMin', 'pMax', 'age', 'tax'].includes(i.dataset.k)){ SEEN.clear(); GOOD.clear(); } if (i.dataset.k === 'nearG' || i.dataset.k === 'nearP' || i.dataset.k === 'anyG' || i.dataset.k === 'anyP') SEEN.clear(); check(); });
  $('#cwHs').onchange = e => { S.hsOnly = e.target.checked; save(); setPos(POS); };
  $('#cwNotif').onchange = e => { S.notif = e.target.checked; save(); if (S.notif && window.Notification && Notification.permission === 'default') Notification.requestPermission(); };
  $('#cwOn').onclick = e => { S.on = !S.on; save(); e.target.textContent = S.on ? 'Watching: ON' : 'Watching: OFF'; syncBtn(); if (S.on) loop(); };
  $('#cwClose').onclick = () => p.remove();
  $('#cwReset').onclick = () => { SEEN.clear(); GOOD.clear(); ALERTED.clear(); ls.set(KA, []); saveSeen(); setStat('Will scan again at the next pass.'); if (S.on && !running) loop(); };
  $('#cwTest').onclick = () => { const id = -Date.now(); NAMES.set(34, NAMES.get(34) || 'Tritanium'); alert1({ c:{ contract_id:id, title:'Test contract', price:50e6 }, lines:[{ id:34, q:1000000, v:120e6 }], worth:120e6, gain:70e6, pct:140, sy:POS || 30000142, st:'Jita IV - Moon 4' }, false, 3); };
}
function syncBtn(){ const b = $('#btnCw'); if (b) b.setAttribute('aria-pressed', S.on ? 'true' : 'false'); }
function init(){ const b = $('#btnCw'); if (b) b.onclick = panel; syncBtn(); css(); if (S.on && entOK()) loop(); }
window.CWatch = { open:panel };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
