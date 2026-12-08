/* Wallet: balance and history, income by source, market orders, transactions and profit — one character at a time */
(() => {
'use strict';
const $ = s => document.querySelector(s), esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } } };
const ico = (id, s = 20) => `<img class="ico" src="https://images.evetech.net/types/${id}/icon?size=${s > 32 ? 64 : 32}" width="${s}" height="${s}" alt="" loading="lazy">`;
const fmt = (n, d = 0) => Number(n).toLocaleString('en', { minimumFractionDigits:d, maximumFractionDigits:d });
const isk = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a >= 1e9 ? fmt(a / 1e9, 2) + ' B' : a >= 1e6 ? fmt(a / 1e6, 2) + ' M' : a >= 1e3 ? fmt(a / 1e3, 1) + ' k' : fmt(a, 0)); };
const iskF = n => fmt(n, 2);
const toast = (t, bad) => { const e = $('#toast'); e.textContent = t; e.className = bad ? 'bad' : ''; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', bad ? 6000 : 2500); };
const SSO = 'https://login.eveonline.com/v2/oauth', ESI = 'https://esi.evetech.net/latest', S_W = 'esi-wallet.read_character_wallet.v1', S_O = 'esi-markets.read_character_orders.v1', S_C = 'esi-contracts.read_character_contracts.v1';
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
async function login(t, extra){
  const cid = await clientIdOf(); if (!cid){ toast('No EVE application set for the site', true); return; }
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'ap' + b64(crypto.getRandomValues(new Uint8Array(12)));
  sessionStorage.setItem('appr.pkce', JSON.stringify({ verifier, state })); sessionStorage.setItem('appr.back', 'wallet');
  const scope = [...new Set([...(t ? scopesOf(t) : ['esi-location.read_location.v1']), S_W, ...(extra || [])])].join(' ');
  const root = location.origin + location.pathname.replace(/v2\/wallet\/(index\.html)?$/, '');
  location.href = `${SSO}/authorize/?` + new URLSearchParams({ response_type:'code', redirect_uri:root, client_id:cid, scope, code_challenge:challenge, code_challenge_method:'S256', state });
}


const LANG = (() => { try{ const q = new URLSearchParams(location.search).get('lang'); if (['fr', 'de', 'es', 'en'].includes(q)) return q; const l = localStorage.getItem('at.lang'); if (['fr', 'de', 'es', 'en'].includes(l)) return l; }catch(e){} return (navigator.language || 'en').slice(0, 2); })();
const TT = {
 fr:{ 'single-item contracts are included (price ÷ units).':'contrats à un seul objet sont inclus (prix ÷ unités).', 'items':'objets', 'item':'objet', 'profit':'profit', 'invested':'investis', 'on':'sur', 'of sales':'des ventes', 'of the amounts traded':'des montants échangés', 'First 200 shown.':'200 premiers affichés.', 'Nothing.':'Rien.',
  'How to read':"Comment lire : les objets sont répartis en trois listes. « Achetés puis revendus » est le vrai négoce : profit = unités revendues × (prix de vente moyen − prix d'achat moyen). « Vendus sans achat » : ce que tu n'as pas acheté sur la période (miné, produit, looté…), c'est du revenu pur, sans coût connu. « Achetés, pas encore vendus » : du stock, des vaisseaux ou modules gardés ou utilisés. Les taxes et frais sont affichés à part : ils sont payés sur chaque vente ou ordre.",
  'Same item':"Même objet acheté puis vendu sur la période. Unités comptées = le plus petit nombre entre achetées et vendues.", 'Mined':"Miné, produit, looté ou acheté avant la période. La vente est un revenu ; il n'y a pas de coût à comparer.", 'Bought, not':"Acheté sur la période et pas vendu : du stock en attente d'acheteur, ou des objets que tu as utilisés (vaisseaux, modules, matériaux).",
  'No tx':"Aucune transaction sur cette période (ou elles n'ont pas pu être lues).", 'foot':"EVE ne donne qu'environ les 30 derniers jours du journal : à chaque lecture, les nouvelles écritures sont ajoutées à celles gardées dans ce navigateur, l'historique grandit donc avec le temps. Les données restent dans ce navigateur." },
 de:{ 'single-item contracts are included (price ÷ units).':'Verträge mit nur einem Artikel sind enthalten (Preis ÷ Einheiten).', 'items':'Artikel', 'item':'Artikel', 'profit':'Gewinn', 'invested':'investiert', 'on':'auf', 'of sales':'der Verkäufe', 'of the amounts traded':'der gehandelten Beträge', 'First 200 shown.':'Die ersten 200 werden angezeigt.', 'Nothing.':'Nichts.',
  'How to read':"So liest du das: Die Artikel stehen in drei Listen. „Gekauft und weiterverkauft“ ist echter Handel: Gewinn = weiterverkaufte Einheiten × (Ø-Verkaufspreis − Ø-Einkaufspreis). „Ohne Kauf verkauft“: was du im Zeitraum nicht gekauft hast (gemint, produziert, erbeutet…), reiner Ertrag ohne bekannte Kosten. „Gekauft, noch nicht verkauft“: Lager, Schiffe oder Module, die du behalten oder benutzt hast. Steuern und Gebühren stehen separat, sie fallen bei jedem Verkauf oder Auftrag an.",
  'Same item':"Derselbe Artikel im Zeitraum gekauft und verkauft. Gezählte Einheiten = die kleinere Zahl aus gekauft und verkauft.", 'Mined':"Gemint, produziert, erbeutet oder vor dem Zeitraum gekauft. Der Verkauf ist Ertrag; es gibt keine Kosten zum Vergleichen.", 'Bought, not':"Im Zeitraum gekauft und nicht verkauft: Lager, das auf Käufer wartet, oder Dinge, die du benutzt hast (Schiffe, Module, Materialien).",
  'No tx':"Keine Transaktion in diesem Zeitraum (oder sie konnten nicht gelesen werden).", 'foot':"EVE liefert nur etwa die letzten 30 Tage des Journals: bei jedem Lesen werden die neuen Einträge zu den im Browser gespeicherten hinzugefügt, der Verlauf wächst also mit der Zeit. Die Daten bleiben in diesem Browser." },
 es:{ 'single-item contracts are included (price ÷ units).':'contratos de un solo objeto están incluidos (precio ÷ unidades).', 'items':'objetos', 'item':'objeto', 'profit':'beneficio', 'invested':'invertidos', 'on':'sobre', 'of sales':'de las ventas', 'of the amounts traded':'de los importes negociados', 'First 200 shown.':'Se muestran los primeros 200.', 'Nothing.':'Nada.',
  'How to read':"Cómo leerlo: los objetos se reparten en tres listas. «Comprados y revendidos» es comercio real: beneficio = unidades revendidas × (precio de venta medio − precio de compra medio). «Vendidos sin compra»: lo que no compraste en el periodo (minado, producido, saqueado…), ingreso puro sin coste conocido. «Comprados, aún sin vender»: existencias, naves o módulos que guardaste o usaste. Los impuestos y comisiones se muestran aparte: se pagan en cada venta u orden.",
  'Same item':"El mismo objeto comprado y vendido en el periodo. Unidades contadas = la menor entre compradas y vendidas.", 'Mined':"Minado, producido, saqueado o comprado antes del periodo. La venta es un ingreso; no hay coste con el que comparar.", 'Bought, not':"Comprado en el periodo y no vendido: existencias a la espera de comprador, u objetos que usaste (naves, módulos, materiales).",
  'No tx':"No hay transacciones en este periodo (o no se pudieron leer).", 'foot':"EVE solo da unos 30 días del diario: cada vez que lees, las entradas nuevas se añaden a las guardadas en este navegador, así que el historial crece con el tiempo. Los datos se quedan en este navegador." } };
const tt = (k, en) => (TT[LANG] && TT[LANG][k]) || en;

/* ---------- reference types: grouped by what they mean ---------- */
const GROUPS = [
  ['Bounties & ESS', /^(bounty|ess_|corporate_reward|kill_right)/], ['Missions', /^(agent_|mission|project_discovery|daily_goal)/], ['Market fees', /^(transaction_tax|brokers_fee)/], ['Market sales & purchases', /^(market_|transaction)/],
  ['Contracts', /^contract_/], ['Industry', /^(industry|manufacturing|researching|copying|reprocessing|reaction|blueprint|jump_clone|clone|structure_gate|office_rental|upkeep)/], ['Planetary industry', /^planetary_/],
  ['Player transfers', /^(player_|corporation_account|corporation_dividend|alliance_|bank)/], ['Insurance', /^insurance/], ['Loyalty & rewards', /^(lp_|loyalty|release_of|daily_reward|season|prize)/],
];
const groupOf = ref => { for (const [n, re] of GROUPS) if (re.test(ref)) return n; return 'Other'; };
const refName = r => r.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

/* ---------- data ---------- */
let CH = null, BAL = null, ORD = null, J = [], TR = [], ORDMSG = '', CON = [], CI = {}, CONMSG = '';
const names = store.get('wl.names', {});
async function nameOf(ids){
  const todo = [...new Set(ids)].filter(i => i && !names[i]); if (!todo.length) return;
  for (let k = 0; k < todo.length; k += 900){ try{ const r = await fetch(`${ESI}/universe/names/`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(todo.slice(k, k + 900)) }); if (r.ok) for (const x of await r.json()) names[x.id] = x.name; }catch(e){} }
  store.set('wl.names', names);
}
const nm = id => names[id] || ('#' + id);
async function paged(path, H){
  const out = []; const r = await fetch(`${ESI}${path}${path.includes('?') ? '&' : '?'}page=1`, H); if (!r.ok) throw new Error('ESI ' + r.status);
  const pages = Number(r.headers.get('x-pages')) || 1; out.push(...await r.json());
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetch(`${ESI}${path}${path.includes('?') ? '&' : '?'}page=${i + 2}`, H).then(x => x.ok ? x.json() : [])));
  for (const x of rest) out.push(...x); return out;
}
const days = () => Number($('#per').value) || 0;
const since = () => days() ? Date.now() / 1000 - days() * 86400 : 0;
const jIn = () => J.filter(x => x[1] >= since());
const tIn = () => TR.filter(x => x[1] >= since());

async function load(){
  const id = $('#who').value, st = $('#st'); store.set('wl.who', id);
  const t0 = chars().find(t => String(t.charId) === String(id)); CH = null;
  if (!t0){ st.textContent = 'Log a character in on the map first, then come back.'; return; }
  if (!scopesOf(t0).includes(S_W)){ st.innerHTML = `<span class="warn">${esc(t0.charName)} has not given access to its wallet yet.</span> Use “Give access to my wallet”.`; show(null); return; }
  st.textContent = 'Reading from EVE…';
  const t = await fresh(t0); if (!t){ st.innerHTML = '<span class="bad">The EVE session expired: log in again on the map.</span>'; return; }
  const H = { headers:{ Authorization:'Bearer ' + t.access_token }, cache:'no-store' }; CH = t;
  try{
    const bal = await fetch(`${ESI}/characters/${t.charId}/wallet/`, H); if (!bal.ok) throw new Error('ESI ' + bal.status); BAL = await bal.json();
    const [jr, tr] = await Promise.all([paged(`/characters/${t.charId}/wallet/journal/`, H), paged(`/characters/${t.charId}/wallet/transactions/`, H).catch(() => [])]);
    const jm = new Map(store.get('wl.j.' + t.charId, []).map(x => [x[0], x]));
    for (const e of jr) jm.set(e.id, [e.id, Math.floor(Date.parse(e.date) / 1000), e.ref_type, e.amount || 0, e.balance == null ? null : e.balance]);
    J = [...jm.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]).slice(-40000);
    const tm = new Map(store.get('wl.t.' + t.charId, []).map(x => [x[0], x]));
    for (const e of tr) tm.set(e.transaction_id, [e.transaction_id, Math.floor(Date.parse(e.date) / 1000), e.type_id, e.quantity, e.unit_price, e.is_buy ? 1 : 0, e.location_id]);
    TR = [...tm.values()].sort((a, b) => a[1] - b[1]).slice(-40000);
    if (!store.set('wl.j.' + t.charId, J) || !store.set('wl.t.' + t.charId, TR)) toast('The browser storage is full: the history could not be kept.', true);
    ORD = null; ORDMSG = '';
    if (scopesOf(t).includes(S_O)){ try{ const o = await fetch(`${ESI}/characters/${t.charId}/orders/`, H); if (!o.ok) throw new Error('ESI ' + o.status); ORD = await o.json(); await nameOf([...ORD.map(x => x.type_id), ...ORD.map(x => x.location_id).filter(x => x < 1e8)]); }catch(e){ ORDMSG = 'Could not read the orders (' + e.message + ').'; } }
    else ORDMSG = 'noscope';
    CON = []; CONMSG = '';
    if (scopesOf(t).includes(S_C)){ try{ await loadContracts(t, H); }catch(e){ CONMSG = 'Could not read the contracts (' + e.message + ').'; } } else CONMSG = 'noscope';
    await nameOf([...TR.map(x => x[2])]);
    const exph = bal.headers.get('expires');
    st.innerHTML = `Read at ${new Date().toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' })}${exph ? ' · EVE keeps this answer until ' + new Date(exph).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' }) : ''}. ${fmt(J.length)} journal entries kept (${J.length ? new Date(J[0][1] * 1000).toLocaleDateString('en-GB') : '—'} → today).`;
    render();
  }catch(e){ st.innerHTML = `<span class="bad">Could not read the wallet (${esc(e.message)}).</span> If EVE refused the permission, the site's EVE application may not allow <code>${S_W}</code> yet.`; }
}
function loadKept(){
  const id = $('#who').value; if (!id) return; const t = chars().find(x => String(x.charId) === String(id));
  J = store.get('wl.j.' + id, []); TR = store.get('wl.t.' + id, []); CH = t || null; BAL = store.get('wl.b.' + id, null); ORD = null; CON = store.get('wl.c.' + id, []); CI = store.get('wl.ci.' + id, {}); CONMSG = CON.length ? '' : (t && scopesOf(t).includes(S_C) ? '' : 'noscope');
  if (J.length){ $('#st').innerHTML = `Showing the ${fmt(J.length)} entries kept in this browser. Click “Read my wallet” to update.`; render(); } else show(null);
}
function show(x){ for (const p of ['bal', 'inc', 'ord', 'trn', 'con']) $('#p-' + p).innerHTML = x == null ? '' : x; }

/* ---------- charts ---------- */
function lineChart(pts, w = 1000, h = 260){
  if (pts.length < 2) return '<p class="dim">Not enough entries in this period.</p>';
  const x0 = pts[0].t, x1 = pts[pts.length - 1].t, ys = pts.map(p => p.v), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.08 || 1, a = lo - pad, b = hi + pad, L = 62, R = 12, T = 12, B = 26;
  const X = t => L + (t - x0) / Math.max(1, x1 - x0) * (w - L - R), Y = v => T + (1 - (v - a) / (b - a)) * (h - T - B);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ');
  const grid = [0, .25, .5, .75, 1].map(k => { const v = a + (b - a) * k; return `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#1b2745"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#9aa6bd" font-size="11">${isk(v)}</text>`; }).join('');
  const dl = t => new Date(t * 1000).toLocaleDateString('en-GB', { day:'2-digit', month:'short' });
  const xl = [0, .25, .5, .75, 1].map(k => { const t = x0 + (x1 - x0) * k; return `<text x="${X(t)}" y="${h - 8}" text-anchor="${k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}" fill="#9aa6bd" font-size="11">${dl(t)}</text>`; }).join('');
  return `<div class="chart" data-pts='${JSON.stringify(pts.filter((_, i) => i % Math.ceil(pts.length / 700) === 0 || i === pts.length - 1).map(p => [Math.round((X(p.t)) * 10) / 10, p.t, Math.round(p.v)]))}'><svg viewBox="0 0 ${w} ${h}">${grid}${xl}<path d="${path} L${X(x1)},${h - B} L${X(x0)},${h - B} Z" fill="#f2a43a" fill-opacity=".10"/><path d="${path}" fill="none" stroke="#f2a43a" stroke-width="1.8"/><line class="cur" x1="0" x2="0" y1="${T}" y2="${h - B}" stroke="#e6ecf8" stroke-opacity=".5" style="display:none"/></svg><div class="tip"></div></div>`;
}
function dayBars(map, w = 1000, h = 170){
  const keys = Object.keys(map).sort(); if (!keys.length) return '';
  const vals = keys.map(k => map[k]), m = Math.max(...vals.map(Math.abs), 1), L = 62, R = 12, T = 10, B = 22, bw = (w - L - R) / keys.length, mid = T + (h - T - B) / 2, sc = (h - T - B) / 2 / m;
  const bars = keys.map((k, i) => { const v = vals[i], hh = Math.abs(v) * sc; return `<rect x="${L + i * bw + 0.5}" y="${v >= 0 ? mid - hh : mid}" width="${Math.max(1, bw - 1.5)}" height="${Math.max(0.5, hh)}" fill="${v >= 0 ? '#5fd68a' : '#e0524d'}" fill-opacity=".85"><title>${k}: ${isk(v)}</title></rect>`; }).join('');
  return `<div class="chart"><svg viewBox="0 0 ${w} ${h}"><line x1="${L}" x2="${w - R}" y1="${mid}" y2="${mid}" stroke="#2a3552"/><text x="${L - 6}" y="${T + 8}" text-anchor="end" fill="#9aa6bd" font-size="11">+${isk(m)}</text><text x="${L - 6}" y="${h - B}" text-anchor="end" fill="#9aa6bd" font-size="11">−${isk(m)}</text>${bars}<text x="${L}" y="${h - 6}" fill="#9aa6bd" font-size="11">${keys[0]}</text><text x="${w - R}" y="${h - 6}" text-anchor="end" fill="#9aa6bd" font-size="11">${keys[keys.length - 1]}</text></svg></div>`;
}
function hbars(rows, col){
  const m = Math.max(...rows.map(r => Math.abs(r[1])), 1);
  return rows.map(r => `<div class="hb"><span>${esc(r[0])}</span><div class="bar"><i style="width:${Math.max(1, Math.abs(r[1]) / m * 100)}%;background:${col}"></i></div><span class="r">${isk(r[1])}</span></div>`).join('') || '<p class="dim">Nothing in this period.</p>';
}
function hoverCharts(){
  document.querySelectorAll('.chart[data-pts]').forEach(c => { if (c._h) return; c._h = 1; const pts = JSON.parse(c.dataset.pts), svg = c.querySelector('svg'), cur = c.querySelector('.cur'), tip = c.querySelector('.tip');
    svg.addEventListener('mousemove', e => { const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, x = (e.clientX - r.left) / r.width * vb.width; let best = pts[0]; for (const p of pts) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p; cur.setAttribute('x1', best[0]); cur.setAttribute('x2', best[0]); cur.style.display = ''; tip.style.display = 'block'; tip.textContent = new Date(best[1] * 1000).toLocaleString('en-GB', { dateStyle:'medium', timeStyle:'short' }) + ' · ' + fmt(best[2]) + ' ISK'; });
    svg.addEventListener('mouseleave', () => { cur.style.display = 'none'; tip.style.display = 'none'; }); });
}

/* ---------- tabs ---------- */
const dayKey = t => new Date(t * 1000).toISOString().slice(0, 10);
function renderBal(){
  const j = jIn(), inc = j.filter(x => x[3] > 0).reduce((a, x) => a + x[3], 0), exp = j.filter(x => x[3] < 0).reduce((a, x) => a + x[3], 0), net = inc + exp;
  const pts = j.filter(x => x[4] != null).map(x => ({ t:x[1], v:x[4] }));
  const per = {}; for (const x of j) per[dayKey(x[1])] = (per[dayKey(x[1])] || 0) + x[3];
  const bal = BAL != null ? BAL : (J.length ? J[J.length - 1][4] : null);
  $('#p-bal').innerHTML = `<div class="kpis"><div><small>Balance now</small><b>${bal == null ? '—' : isk(bal) + ' ISK'}</b></div><div><small>Income (period)</small><b class="good">${isk(inc)}</b></div><div><small>Expenses (period)</small><b class="bad">${isk(exp)}</b></div><div><small>Net (period)</small><b class="${net >= 0 ? 'good' : 'bad'}">${isk(net)}</b></div><div><small>Average per day</small><b>${isk(net / Math.max(1, days() || ((J.length ? (Date.now() / 1000 - J[0][1]) / 86400 : 1))))}</b></div></div>
  <h3 style="margin:6px 0">Balance</h3>${lineChart(pts)}<h3 style="margin:6px 0">Net per day</h3>${dayBars(per)}
  <h3 style="margin:10px 0 6px">Latest entries</h3><div class="tw"><table class="compact"><thead><tr><th>Date</th><th>Type</th><th>Group</th><th class="r">Amount</th><th class="r">Balance after</th></tr></thead><tbody>${j.slice(-120).reverse().map(x => `<tr><td>${new Date(x[1] * 1000).toLocaleString('en-GB', { dateStyle:'short', timeStyle:'short' })}</td><td>${esc(refName(x[2]))}</td><td><span class="chip">${esc(groupOf(x[2]))}</span></td><td class="r ${x[3] >= 0 ? 'good' : 'bad'}">${iskF(x[3])}</td><td class="r">${x[4] == null ? '' : iskF(x[4])}</td></tr>`).join('')}</tbody></table></div>`;
  hoverCharts();
}
function renderInc(){
  const j = jIn(), g = {}, r = {};
  for (const x of j){ const k = groupOf(x[2]); (g[k] = g[k] || [0, 0])[x[3] > 0 ? 0 : 1] += x[3]; const q = (r[x[2]] = r[x[2]] || [0, 0, 0]); q[x[3] > 0 ? 0 : 1] += x[3]; q[2]++; }
  const inc = Object.entries(g).map(([k, v]) => [k, v[0]]).filter(a => a[1] > 0).sort((a, b) => b[1] - a[1]), exp = Object.entries(g).map(([k, v]) => [k, v[1]]).filter(a => a[1] < 0).sort((a, b) => a[1] - b[1]);
  $('#p-inc').innerHTML = `<div class="two"><div><h3 style="margin:0 0 8px">Income by source</h3>${hbars(inc, '#5fd68a')}</div><div><h3 style="margin:0 0 8px">Expenses by source</h3>${hbars(exp, '#e0524d')}</div></div>
  <h3 style="margin:16px 0 6px">Every entry type</h3><div class="tw"><table class="compact"><thead><tr><th>Type</th><th>Group</th><th class="r">Entries</th><th class="r">Income</th><th class="r">Expenses</th><th class="r">Net</th></tr></thead><tbody>${Object.entries(r).sort((a, b) => Math.abs(b[1][0] + b[1][1]) - Math.abs(a[1][0] + a[1][1])).map(([k, v]) => `<tr><td>${esc(refName(k))}</td><td><span class="chip">${esc(groupOf(k))}</span></td><td class="r">${fmt(v[2])}</td><td class="r good">${v[0] ? iskF(v[0]) : ''}</td><td class="r bad">${v[1] ? iskF(v[1]) : ''}</td><td class="r">${iskF(v[0] + v[1])}</td></tr>`).join('')}</tbody></table></div>`;
}
const place = id => id < 1e8 ? nm(id) : 'a structure';
function renderOrd(){
  const p = $('#p-ord');
  if (ORDMSG === 'noscope'){ p.innerHTML = '<p class="warn">Your market orders need one more permission. Use “Give access to my market orders” above.</p>'; $('#loginOrd').style.display = ''; return; }
  $('#loginOrd').style.display = 'none';
  if (!ORD){ p.innerHTML = `<p class="dim">${esc(ORDMSG || 'Click “Read my wallet” to read the orders.')}</p>`; return; }
  const sell = ORD.filter(o => !o.is_buy_order), buy = ORD.filter(o => o.is_buy_order), sv = sell.reduce((a, o) => a + o.price * o.volume_remain, 0), bv = buy.reduce((a, o) => a + (o.escrow || 0), 0);
  const exp = o => { const e = Date.parse(o.issued) + o.duration * 86400000, left = e - Date.now(); return left <= 0 ? 'expired' : left < 86400000 ? `<span class="warn">${Math.round(left / 3600000)} h</span>` : `${Math.floor(left / 86400000)} d`; };
  p.innerHTML = `<div class="kpis"><div><small>Sell orders</small><b>${sell.length}</b></div><div><small>Value for sale</small><b>${isk(sv)}</b></div><div><small>Buy orders</small><b>${buy.length}</b></div><div><small>ISK in buy escrow</small><b>${isk(bv)}</b></div></div>
  <div class="row"><button type="button" id="chk">Compare my prices with the market</button><span class="dim" id="chkSt" style="font-size:12.5px;align-self:center"></span></div>
  <div class="tw"><table class="compact"><thead><tr><th>Side</th><th>Item</th><th>Where</th><th class="r">My price</th><th class="r">Remaining</th><th class="r">Value</th><th>Ends in</th><th>Market</th></tr></thead><tbody>${ORD.slice().sort((a, b) => a.is_buy_order - b.is_buy_order || b.price * b.volume_remain - a.price * a.volume_remain).map(o => `<tr data-oid="${o.order_id}"><td><span class="chip">${o.is_buy_order ? 'Buy' : 'Sell'}</span></td><td>${ico(o.type_id)}${esc(nm(o.type_id))}</td><td>${esc(place(o.location_id))}</td><td class="r">${iskF(o.price)}</td><td class="r">${fmt(o.volume_remain)} / ${fmt(o.volume_total)}</td><td class="r">${isk(o.price * o.volume_remain)}</td><td>${exp(o)}</td><td class="mk dim">—</td></tr>`).join('')}</tbody></table></div>`;
  $('#chk').onclick = checkMarket;
}
async function checkMarket(){
  const st = $('#chkSt'); st.textContent = 'Reading the market…'; const keys = [...new Set(ORD.map(o => o.region_id + ':' + o.type_id + ':' + (o.is_buy_order ? 'buy' : 'sell')))].slice(0, 60), best = {};
  await Promise.all(keys.map(async k => { const [rg, ty, sd] = k.split(':'); try{ let all = []; for (let pg = 1; pg <= 4; pg++){ const r = await fetch(`${ESI}/markets/${rg}/orders/?type_id=${ty}&order_type=${sd}&page=${pg}`); if (!r.ok) break; const j = await r.json(); all.push(...j); if (j.length < 1000) break; } best[k] = all; }catch(e){} }));
  for (const o of ORD){ const row = document.querySelector(`tr[data-oid="${o.order_id}"] .mk`); if (!row) continue; const all = (best[o.region_id + ':' + o.type_id + ':' + (o.is_buy_order ? 'buy' : 'sell')] || []).filter(x => x.location_id === o.location_id && x.order_id !== o.order_id); if (!all.length){ row.innerHTML = '<span class="good">alone at this place</span>'; continue; }
    if (o.is_buy_order){ const top = Math.max(...all.map(x => x.price)); row.innerHTML = o.price >= top ? '<span class="good">best bid</span>' : `<span class="warn">outbid: best ${iskF(top)}</span>`; }
    else { const low = Math.min(...all.map(x => x.price)); row.innerHTML = o.price <= low ? '<span class="good">cheapest</span>' : `<span class="warn">undercut: lowest ${iskF(low)} (−${fmt((o.price - low) / o.price * 100, 1)} %)</span>`; } }
  st.textContent = 'Compared at the same place, in the same region.';
}
function renderTrn(){
  const t = tIn(), it = {};
  for (const x of t){ const q = (it[x[2]] = it[x[2]] || { bq:0, bi:0, sq:0, si:0 }); if (x[5]){ q.bq += x[3]; q.bi += x[3] * x[4]; } else { q.sq += x[3]; q.si += x[3] * x[4]; } }
  let nCon = 0;
  for (const c of conIn()){ if (!FIN.has(c.st) || !c.p || c.ty === 'courier') continue; const fl = contractFlow(c); const one = a => a.length === 1 ? a[0] : null; let tid, qty, buy;
    if (fl.dir === 'bought' && one(fl.recv) && fl.iskOut){ [tid, qty] = one(fl.recv); buy = true; } else if (fl.dir === 'sold' && one(fl.gave) && fl.iskIn){ [tid, qty] = one(fl.gave); buy = false; } else continue;
    const q = (it[tid] = it[tid] || { bq:0, bi:0, sq:0, si:0 }); if (buy){ q.bq += qty; q.bi += c.p; } else { q.sq += qty; q.si += c.p; } nCon++; }
  const j = jIn(), tax = 0 - j.filter(x => x[2] === 'transaction_tax').reduce((a, x) => a + x[3], 0), brk = 0 - j.filter(x => x[2] === 'brokers_fee').reduce((a, x) => a + x[3], 0);
  const all = Object.entries(it).map(([k, q]) => ({ k, q, ab: q.bq ? q.bi / q.bq : 0, as: q.sq ? q.si / q.sq : 0 }));
  const both = all.filter(r => r.q.bq && r.q.sq).map(r => { const m = Math.min(r.q.bq, r.q.sq); return { ...r, m, prof: m * (r.as - r.ab), cost: m * r.ab }; }).sort((a, b) => b.prof - a.prof);
  const soldOnly = all.filter(r => !r.q.bq && r.q.sq).sort((a, b) => b.q.si - a.q.si), boughtOnly = all.filter(r => r.q.bq && !r.q.sq).sort((a, b) => b.q.bi - a.q.bi);
  const sold = all.reduce((a, r) => a + r.q.si, 0), bought = all.reduce((a, r) => a + r.q.bi, 0), profit = both.reduce((a, r) => a + r.prof, 0), cost = both.reduce((a, r) => a + r.cost, 0);
  const sec = (title, sub, head, rows, open, tot) => `<details ${open ? 'open' : ''} style="margin:12px 0"><summary style="cursor:pointer;font-weight:600;font-size:15px">${title} <span class="dim" style="font-weight:400">· ${rows.length} ${rows.length === 1 ? tt('item', 'item') : tt('items', 'items')}${tot ? ' · ' + tot : ''}</span></summary><p class="dim" style="font-size:12.5px;margin:4px 0 6px">${sub}</p>${rows.length ? `<div class="tw"><table class="compact"><thead><tr>${head}</tr></thead><tbody>${rows.slice(0, 200).join('')}</tbody></table></div>${rows.length > 200 ? `<p class="dim">${tt('First 200 shown.', 'First 200 shown.')}</p>` : ''}` : `<p class="dim">${tt('Nothing.', 'Nothing.')}</p>`}</details>`;
  $('#p-trn').innerHTML = !t.length && !nCon ? '<p class="dim">' + tt('No tx', 'No transaction in this period (or the transactions could not be read).') + '</p>' : `<div class="kpis"><div><small>Total sales</small><b class="good">${isk(sold)}</b></div><div><small>Total purchases</small><b class="bad">${isk(bought)}</b></div><div><small>Profit on resold items</small><b class="${profit >= 0 ? 'good' : 'bad'}">${isk(profit)}</b><small>${cost ? fmt(profit / cost * 100, 1) + ' % ' + tt('on', 'on') + ' ' + isk(cost) + ' ' + tt('invested', 'invested') : ''}</small></div><div><small>Sales tax paid</small><b>${isk(tax)}</b><small>${sold ? fmt(tax / sold * 100, 2) + ' % ' + tt('of sales', 'of sales') : ''}</small></div><div><small>Broker fees paid</small><b>${isk(brk)}</b><small>${sold + bought ? fmt(brk / (sold + bought) * 100, 2) + ' % ' + tt('of the amounts traded', 'of the amounts traded') : ''}</small></div></div>
  ${nCon ? `<p class="dim" style="font-size:12.5px">${nCon} ${tt('single-item contracts are included (price ÷ units).', 'single-item contracts are included (price ÷ units).')}</p>` : ''}<p class="dim" style="font-size:12.5px">${tt('How to read', 'How to read this: the items are sorted in three lists. “Bought and resold” is real trading: profit = units resold × (average selling price − average buying price). “Sold without a purchase” is what you did not buy in this period (mined, produced, looted…): that is all profit, with no cost known. “Bought, not sold yet” is stock, ships and modules you kept or used. Taxes and fees are shown apart, they are paid on every sale or order.')}</p>
  ${sec('Bought and resold', tt('Same item', 'Same item bought then sold in this period. Units matched = the smaller of the units bought and sold.'), '<th>Item</th><th class="r">Units bought</th><th class="r">Bought at (avg)</th><th class="r">Units sold</th><th class="r">Sold at (avg)</th><th class="r">Profit</th><th class="r">Profit %</th>', both.map(r => `<tr><td>${ico(r.k)}${esc(nm(r.k))}</td><td class="r">${fmt(r.q.bq)}</td><td class="r">${iskF(r.ab)}</td><td class="r">${fmt(r.q.sq)}</td><td class="r">${iskF(r.as)}</td><td class="r ${r.prof >= 0 ? 'good' : 'bad'}">${iskF(r.prof)}</td><td class="r">${r.ab ? fmt((r.as / r.ab - 1) * 100, 1) + ' %' : ''}</td></tr>`), true, tt('profit', 'profit') + ' ' + isk(profit))}
  ${sec('Sold without a purchase in this period', tt('Mined', 'Mined, produced, looted or bought before the period. The sale is income; there is no cost to compare with.'), '<th>Item</th><th class="r">Units sold</th><th class="r">Sold at (avg)</th><th class="r">Total</th>', soldOnly.map(r => `<tr><td>${ico(r.k)}${esc(nm(r.k))}</td><td class="r">${fmt(r.q.sq)}</td><td class="r">${iskF(r.as)}</td><td class="r good">${iskF(r.q.si)}</td></tr>`), true, isk(soldOnly.reduce((a, r) => a + r.q.si, 0)))}
  ${sec('Bought, not sold yet', tt('Bought, not', 'Bought in this period and not sold: stock waiting for a buyer, or items you used (ships, modules, materials).'), '<th>Item</th><th class="r">Units bought</th><th class="r">Bought at (avg)</th><th class="r">Total spent</th>', boughtOnly.map(r => `<tr><td>${ico(r.k)}${esc(nm(r.k))}</td><td class="r">${fmt(r.q.bq)}</td><td class="r">${iskF(r.ab)}</td><td class="r bad">${iskF(r.q.bi)}</td></tr>`), false, isk(boughtOnly.reduce((a, r) => a + r.q.bi, 0)))}`;
}

/* ---------- contracts ---------- */
const FIN = new Set(['finished', 'finished_issuer', 'finished_contractor']);
async function loadContracts(t, H){
  const kc = 'wl.c.' + t.charId, ki = 'wl.ci.' + t.charId, cm = new Map(store.get(kc, []).map(x => [x.id, x])); CI = store.get(ki, {});
  const cs = await paged(`/characters/${t.charId}/contracts/`, H);
  for (const c of cs) cm.set(c.contract_id, { id:c.contract_id, i:c.issuer_id, a:c.acceptor_id || 0, as:c.assignee_id || 0, ty:c.type, st:c.status, p:c.price || 0, r:c.reward || 0, t:Math.floor(Date.parse(c.date_issued) / 1000), d:c.date_completed ? Math.floor(Date.parse(c.date_completed) / 1000) : 0, ti:c.title || '', fc:c.for_corporation ? 1 : 0 });
  CON = [...cm.values()].sort((a, b) => (a.d || a.t) - (b.d || b.t)).slice(-5000); store.set(kc, CON);
  const need = CON.filter(c => FIN.has(c.st) && (c.ty === 'item_exchange' || c.ty === 'auction') && !CI[c.id] && !c.fc).slice(-150);
  for (let k = 0; k < need.length; k += 8) await Promise.all(need.slice(k, k + 8).map(async c => { try{ const r = await fetch(`${ESI}/characters/${t.charId}/contracts/${c.id}/items/`, H); if (r.ok) CI[c.id] = (await r.json()).map(x => [x.type_id, x.quantity, x.is_included ? 1 : 0]); else if (r.status === 404 || r.status === 403) CI[c.id] = []; }catch(e){} }));
  store.set(ki, CI);
  await nameOf([...Object.values(CI).flatMap(a => a.map(x => x[0])), ...CON.flatMap(c => [c.i, c.a])].filter(x => x));
}
const me = () => CH ? Number(CH.charId) : 0;
// what the character received and gave in a finished contract, and the ISK that moved
function contractFlow(c){
  const items = CI[c.id] || [], acc = c.a === me(), iss = c.i === me() && !acc;
  const recv = items.filter(x => acc ? x[2] : !x[2]).map(x => [x[0], x[1]]), gave = items.filter(x => acc ? !x[2] : x[2]).map(x => [x[0], x[1]]);
  const iskOut = acc ? c.p : 0, iskIn = iss ? c.p : 0, role = acc ? 'acceptor' : iss ? 'issuer' : '';
  const dir = !role || c.ty === 'courier' ? 'other' : recv.length && !gave.length ? 'bought' : gave.length && !recv.length ? 'sold' : recv.length || gave.length ? 'swap' : 'other';
  return { items, recv, gave, iskOut, iskIn, role, dir };
}
const conIn = () => CON.filter(c => (c.d || c.t) >= since());
function renderCon(){
  const p = $('#p-con');
  if (CONMSG === 'noscope'){ p.innerHTML = '<p class="warn">Your contracts need one more permission. Use “Give access to my contracts” above.</p>'; $('#loginCon').style.display = ''; return; }
  $('#loginCon').style.display = 'none';
  if (!CON.length){ p.innerHTML = `<p class="dim">${esc(CONMSG || 'No contract kept yet. Click “Read my wallet”.')}</p>`; return; }
  const f = $('#cf') ? $('#cf').value : store.get('wl.cf', 'all'), list = conIn().map(c => ({ c, fl: FIN.has(c.st) ? contractFlow(c) : null }));
  const bought = list.filter(x => x.fl && x.fl.dir === 'bought'), sold = list.filter(x => x.fl && x.fl.dir === 'sold'), open = list.filter(x => x.c.st === 'outstanding' || x.c.st === 'in_progress');
  const sum = (a, k) => a.reduce((s, x) => s + x.fl[k], 0), shown = list.filter(x => f === 'all' ? true : f === 'open' ? open.includes(x) : f === 'bought' ? bought.includes(x) : f === 'sold' ? sold.includes(x) : f === 'done' ? !!x.fl : true).slice().reverse();
  const pn = id => !id ? '—' : id === me() ? 'me' : nm(id);
  const chips = a => a.slice(0, 4).map(x => `<span class="chip">${fmt(x[1])} × ${ico(x[0])}${esc(nm(x[0]))}</span>`).join(' ') + (a.length > 4 ? ` <span class="dim" title="${esc(a.map(x => x[1] + ' × ' + nm(x[0])).join(', '))}">+${a.length - 4}</span>` : '');
  const stN = { outstanding:'open', in_progress:'in progress', finished:'finished', finished_issuer:'finished', finished_contractor:'finished', cancelled:'cancelled', rejected:'rejected', failed:'failed', deleted:'deleted', reversed:'reversed', expired:'expired' };
  p.innerHTML = `<div class="kpis"><div><small>Bought by contract</small><b>${bought.length}</b><small>${isk(sum(bought, 'iskOut'))} ISK paid</small></div><div><small>Sold by contract</small><b>${sold.length}</b><small>${isk(sum(sold, 'iskIn'))} ISK received</small></div><div><small>Open contracts</small><b>${open.length}</b></div><div><small>Contracts in this period</small><b>${list.length}</b></div></div>
  <div class="row"><label>Show<select id="cf"><option value="all">All</option><option value="bought">Bought</option><option value="sold">Sold</option><option value="open">Open</option><option value="done">Finished</option></select></label></div>
  <div class="tw"><table class="compact"><thead><tr><th>Date</th><th>What</th><th>Type</th><th>Status</th><th>From</th><th>To</th><th class="r">ISK</th><th>Items received</th><th>Items given</th></tr></thead><tbody>${shown.slice(0, 300).map(({ c, fl }) => `<tr><td>${new Date((c.d || c.t) * 1000).toLocaleDateString('en-GB')}</td><td>${fl ? `<span class="chip">${fl.dir === 'bought' ? 'Bought' : fl.dir === 'sold' ? 'Sold' : fl.dir === 'swap' ? 'Exchange' : 'Other'}</span>` : ''}${c.ti ? ' ' + esc(c.ti) : ''}</td><td>${esc(c.ty.replace('_', ' '))}</td><td class="${FIN.has(c.st) ? 'good' : c.st === 'outstanding' ? 'warn' : 'dim'}">${esc(stN[c.st] || c.st)}</td><td>${esc(pn(c.i))}</td><td>${esc(c.a ? pn(c.a) : (c.as ? pn(c.as) : 'anyone'))}</td><td class="r ${fl && fl.iskOut ? 'bad' : fl && fl.iskIn ? 'good' : ''}">${c.p ? (fl && fl.iskOut ? '−' : '') + iskF(c.p) : ''}</td><td>${fl ? chips(fl.recv) : ''}</td><td>${fl ? chips(fl.gave) : ''}</td></tr>`).join('')}</tbody></table></div>${shown.length > 300 ? '<p class="dim">First 300 shown.</p>' : ''}
  <p class="dim" style="font-size:12.5px">Items are read for finished item-exchange and auction contracts. EVE keeps contracts for a limited time: the ones already read stay in this browser. For an auction, the ISK shown is the contract price, which may differ from the final bid.</p>`;
  $('#cf').value = f; $('#cf').onchange = () => { store.set('wl.cf', $('#cf').value); renderCon(); };
}
function render(){ if (CH && BAL != null) store.set('wl.b.' + CH.charId, BAL); renderBal(); renderInc(); renderOrd(); renderTrn(); renderCon(); }

/* ---------- init ---------- */
function init(){
  if (TT[LANG]) $('#foot').textContent = TT[LANG].foot;
  const cs = chars(); $('#who').innerHTML = cs.length ? cs.map(t => `<option value="${t.charId}">${esc(t.charName)}${scopesOf(t).includes(S_W) ? '' : ' (no access yet)'}</option>`).join('') : '<option value="">(log a character in on the map)</option>';
  const w = store.get('wl.who', ''); if (w && cs.some(t => String(t.charId) === String(w))) $('#who').value = w;
  $('#per').value = String(store.get('wl.per', 30));
  $('#per').onchange = () => { store.set('wl.per', Number($('#per').value)); if (J.length) render(); };
  $('#who').onchange = () => { J = []; TR = []; BAL = null; ORD = null; show(null); $('#st').textContent = ''; loadKept(); };
  $('#load').onclick = load; $('#login').onclick = () => login(chars().find(t => String(t.charId) === String($('#who').value)) || null);
  $('#loginCon').onclick = () => login(chars().find(t => String($('#who').value) === String(t.charId)) || null, [S_C]);
  $('#loginOrd').onclick = () => login(chars().find(t => String(t.charId) === String($('#who').value)) || null, [S_O]);
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b)); document.querySelectorAll('.pane').forEach(x => x.classList.toggle('on', x.id === 'p-' + b.dataset.tab)); store.set('wl.tab', b.dataset.tab); });
  const tab = store.get('wl.tab', 'bal'); const tb = document.querySelector(`.tabs button[data-tab="${tab}"]`); if (tb) tb.click();
  loadKept(); const t = chars().find(x => String(x.charId) === String($('#who').value)); if (t && scopesOf(t).includes(S_W)) load();
}
init();
})();
