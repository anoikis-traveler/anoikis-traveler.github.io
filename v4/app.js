/* Maquette sobre de Traveler (/v4/, branche test seulement, 20/12/2026) : bandeau + galaxie 3D de New Eden, sans fonctionnalité.
   Données /v3/galaxy-data.js (même projection que le fond d'écran et la Kill Map). Dessin à la demande, pas d'animation continue. */
(function(){
'use strict';
if (document.documentElement.classList.contains('locked')) return;
const G = window.ANOIKIS_GALAXY; if (!G) return;

/* ---------- horloge d'EVE (UTC) ---------- */
const clock = document.getElementById('clock');
const tick = () => { const d = new Date(); clock.textContent = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
tick(); setInterval(tick, 10e3);

/* ---------- réglages (localStorage v4.cfg) et menus du bandeau (Carte, Galaxie) ---------- */
const CFG = Object.assign({ glow:1, thera:true, turnur:true, flat:false, regNames:true }, (() => { try{ return JSON.parse(localStorage.getItem('v4.cfg') || '{}'); }catch(e){ return {}; } })());
const saveCfg = () => { try{ localStorage.setItem('v4.cfg', JSON.stringify(CFG)); }catch(e){} };
const MENUS = [['tabMap', 'mapMenu'], ['tabGal', 'galMenu']].map(([b, m]) => [document.getElementById(b), document.getElementById(m)]);
const openMenu = (btn, on) => { for (const [b, m] of MENUS){ const o = b === btn && on; m.hidden = !o; b.classList.toggle('open', o); b.setAttribute('aria-expanded', o); } };
for (const [b, m] of MENUS) b.addEventListener('click', e => { e.stopPropagation(); openMenu(b, m.hidden); });
document.addEventListener('pointerdown', e => { if (!MENUS.some(([b, m]) => m.contains(e.target) || b.contains(e.target))) openMenu(null, false); });
addEventListener('keydown', e => { if (e.key === 'Escape') openMenu(null, false); });
const glow = document.getElementById('glow'), glowV = document.getElementById('glowV');
const showGlow = () => { glow.value = Math.round(CFG.glow * 100); glowV.textContent = Math.round(CFG.glow * 100) + ' %'; };
showGlow();
glow.addEventListener('input', () => { CFG.glow = +glow.value / 100; showGlow(); saveCfg(); draw(); });
glow.addEventListener('dblclick', () => { CFG.glow = 1; showGlow(); saveCfg(); draw(); });
for (const k of ['thera', 'turnur']){ const box = document.getElementById(k + 'On'); box.checked = CFG[k];
  box.addEventListener('change', () => { CFG[k] = box.checked; saveCfg(); if (box.checked) loadHubs(true); draw(); }); }
/* menu Galaxie : vue 2D (de dessus, à plat) ou 3D, noms des régions ON / OFF (boutons à deux choix, data-k = réglage, data-v = valeur) */
const segs = [...document.querySelectorAll('.seg')];
const showSegs = () => { for (const g of segs) for (const b of g.querySelectorAll('button')) b.classList.toggle('on', String(CFG[g.dataset.k]) === b.dataset.v);
  document.getElementById('hint').textContent = CFG.flat ? 'Glisser : déplacer · Clic droit : tourner · Molette : zoom · Double-clic : recadrer' : 'Glisser : tourner · Clic droit : déplacer · Molette : zoom · Double-clic : recadrer'; };
for (const g of segs) g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
  const k = g.dataset.k, v = b.dataset.v === 'true'; if (CFG[k] === v) return; CFG[k] = v; saveCfg(); showSegs();
  if (k === 'flat'){ home(); reset(); } else draw(); });
showSegs();
document.getElementById('recenter').addEventListener('click', () => { reset(); openMenu(null, false); });

/* ---------- New Eden (k-space seulement) ---------- */
const N = G.id.length, NAMES = G.n.split('|'), REGN = G.regions, VEX = 1.5;
const isWh = i => !!REGN[G.r[i]][3];
const SHOW = new Uint8Array(N); for (let i = 0; i < N; i++) SHOW[i] = isWh(i) ? 0 : 1;
/* palette de sécurité du client EVE, de 0.0 (et moins, Pochven compris : rouge vif #ff2020, choix du propriétaire comme Roamer) à 1.0 ; arrondi comme dans le jeu (0.0x positif = 0.1) */
const SEC_COL = ['#ff2020','#722020','#bb1116','#ce440f','#dc6d07','#f3fd82','#71e554','#60dba3','#4ecef8','#399aeb','#2c75e1'];
const secRound = v => (v > 0 && v < 0.05) ? 0.1 : Math.max(0, Math.round(v * 10) / 10);
const TONE = SEC_COL;
const toneOf = i => Math.round(secRound(G.sec[i]) * 10);
const BYTONE = (() => { const m = SEC_COL.map(() => []); for (let i = 0; i < N; i++) if (SHOW[i]) m[toneOf(i)].push(i); return m.map((l, k) => [k, l]); })();
const GATES = []; for (let q = 0; q < G.g.length; q += 2){ const a = G.g[q], b = G.g[q + 1]; if (SHOW[a] && SHOW[b]) GATES.push(a, b); }
const REG_C = (() => { const acc = REGN.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < N; i++) if (SHOW[i]){ const a = acc[G.r[i]]; a[0] += G.x[i]; a[1] += G.y[i]; a[2] += G.h[i] * VEX; a[3]++; }
  return acc.map((a, k) => a[3] ? { k, x:a[0] / a[3], y:a[1] / a[3], h:a[2] / a[3] } : null).filter(Boolean); })();

/* ---------- Thera et Turnur, rendu de la galaxie de Traveler v3 (choix du propriétaire) : point plein, losange en contour, nom en capitales espacées.
   Thera (W-space, sans vraie place) au même point fixe que la v3 et Roamer (theraAnchor / THERA_AT), au-dessus du centre du k-space ; Turnur à sa place, couleur de sa sécurité.
   Connexions d'EVE-Scout (public, relues toutes les 5 min) : arc vers chaque sortie k-space, couleur de la sortie (vert HS, orange LS, rouge 0.0 et Pochven, secLk de la v3),
   anneau sur la sortie, clignote à moins de 4 h. Affichage de chacun : menu Galaxie (CFG.thera, CFG.turnur). ---------- */
const LK = { hs:'#4fc36b', ls:'#e0a43a', ns:'#e05a4f' };
const exitCol = i => REGN[G.r[i]][0] === 'Pochven' ? LK.ns : secRound(G.sec[i]) >= 0.5 ? LK.hs : secRound(G.sec[i]) > 0 ? LK.ls : LK.ns;
const THERA_AT = (() => {
  const K = []; for (let i = 0; i < N; i++) if (SHOW[i]) K.push(i);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, kh = 0;
  for (const i of K){ x0 = Math.min(x0, G.x[i]); x1 = Math.max(x1, G.x[i]); y0 = Math.min(y0, G.y[i]); y1 = Math.max(y1, G.y[i]); kh += G.h[i] * VEX; }
  kh /= K.length; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, height = kh + 950, maxOffset = 640, clearance = 200;
  const near = K.filter(i => Math.abs(G.x[i] - cx) <= maxOffset + clearance && Math.abs(G.y[i] - cy) <= maxOffset + clearance);
  let best = [cx, cy, height], bestGap = -1;
  for (let off = 0; off <= maxOffset; off += 80){ const count = off ? 16 : 1;
    for (let j = 0; j < count; j++){ const a = j * 2 * Math.PI / count, x = cx + off * Math.cos(a), y = cy + off * Math.sin(a);
      let gap = Infinity; for (const i of near) gap = Math.min(gap, (G.x[i] - x) ** 2 + (G.y[i] - y) ** 2);
      if (gap >= clearance ** 2) return [x, y, height]; if (gap > bestGap){ bestGap = gap; best = [x, y, height]; } } }
  return best;
})();
const IDX = new Map(); for (let i = 0; i < N; i++) IDX.set(G.id[i], i);
const TU = IDX.get(30002086);
/* hov : valeur de HOV quand le hub est survolé (-2 = Thera, qui n'a pas de place ; Turnur = son système) */
const HUBS = [
  { key:'thera', id:31000005, name:'Thera', col:'#e8d25a', hov:-2, at:() => projAt(THERA_AT[0], THERA_AT[1], THERA_AT[2]) },
  { key:'turnur', id:30002086, name:'Turnur', col:TU != null ? SEC_COL[toneOf(TU)] : '#dc6d07', hov:TU, at:() => ({ x:SX[TU], y:SY[TU] }) }
].filter(h => h.key === 'thera' || TU != null);
const SIZE = { small:'S', medium:'M', large:'L', xlarge:'XL', capital:'XL' };
let CONN = [], hubAt = 0, hubErr = false;
async function loadHubs(force){
  if (!HUBS.some(h => CFG[h.key]) || (!force && Date.now() - hubAt < 300e3)) return; hubAt = Date.now();
  try{
    const r = await fetch('https://api.eve-scout.com/v2/public/signatures'); if (!r.ok) throw r;
    const j = await r.json();
    CONN = (Array.isArray(j) ? j : []).filter(c => c && (c.signature_type || 'wormhole') === 'wormhole' && c.in_system_id && HUBS.some(h => h.id === Number(c.out_system_id)))
      .map(c => ({ hub:HUBS.find(h => h.id === Number(c.out_system_id)), i:IDX.get(Number(c.in_system_id)), size:SIZE[String(c.max_ship_size || '').toLowerCase()] || '?',
        exp:Date.parse(c.expires_at) || null, inSig:c.in_signature || '' }))
      .filter(c => c.i != null && SHOW[c.i]);
    hubErr = false;
  }catch(e){ hubErr = true; }
  draw();
}
const connLive = () => { const now = Date.now(); return CONN.filter(c => CFG[c.hub.key] && (!c.exp || c.exp > now)); };
const left = ms => { const m = Math.max(0, Math.round(ms / 60e3)); return m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') : m + ' min'; };
let TP = null;   // position de Thera à l'écran (survol)
let blinkT = 0;
function drawHubs(){
  TP = null;
  const now = Date.now(), live = connLive(), shown = HUBS.filter(h => CFG[h.key]);
  if (!shown.length) return;
  const pulse = 0.2 + 0.8 * (0.5 + 0.5 * Math.cos(performance.now() / 1000 * 2 * Math.PI));
  let blinking = false;
  ctx.save(); ctx.lineCap = 'round';
  const pos = new Map(shown.map(h => [h, h.at()]));
  if (CFG.thera) TP = pos.get(HUBS[0]);
  for (const c of live){
    const a = pos.get(c.hub); if (!a) continue;
    const bx = SX[c.i], by = SY[c.i], dx = bx - a.x, rise = Math.max(25, Math.min(115, Math.hypot(dx, by - a.y) * 0.24)), crest = Math.min(a.y, by) - rise;
    const eol = c.exp && c.exp - now < 4 * 3600e3; if (eol) blinking = true;
    const hot = HOV === c.i || HOV === c.hub.hov;
    ctx.globalAlpha = eol ? pulse : 1;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.bezierCurveTo(a.x + dx * 0.18, crest, bx - dx * 0.22, crest, bx, by);
    ctx.strokeStyle = 'rgba(2,4,8,.85)'; ctx.lineWidth = hot ? 5.5 : 4.5; ctx.stroke();
    ctx.strokeStyle = exitCol(c.i); ctx.lineWidth = hot ? 3 : 2.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(bx, by, 4.5, 0, 6.2832); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const t0 = TP;
  for (const h of shown){
    const a = pos.get(h); if (a.x < -60 || a.x > W + 60 || a.y < -30 || a.y > H + 30) continue;
    const ri = Math.max(1.6, Math.min(3.2, 1 + cam.s * 1.6)) + 0.6, d = ri + 5;
    ctx.fillStyle = h.col; ctx.beginPath(); ctx.arc(a.x, a.y, ri, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = h.col; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - d); ctx.lineTo(a.x + d, a.y); ctx.lineTo(a.x, a.y + d); ctx.lineTo(a.x - d, a.y); ctx.closePath(); ctx.stroke();
    if (HOV === h.hov){ ctx.strokeStyle = '#9db8e8'; ctx.beginPath(); ctx.arc(a.x, a.y, d + 4, 0, 6.2832); ctx.stroke(); }
    ctx.font = '700 12px Inter,"Segoe UI",system-ui,sans-serif'; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '.12em';
    // Turnur trop près de Thera : son nom passe à gauche (comme Roamer)
    const lf = h.key === 'turnur' && t0 && Math.abs(a.y - t0.y) < 18 && Math.abs(a.x - t0.x) < 110, tx = lf ? a.x - ri - 9 : a.x + ri + 9, nm = h.name.toUpperCase();
    ctx.textAlign = lf ? 'right' : 'left';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.strokeText(nm, tx, a.y); ctx.fillStyle = h.col; ctx.fillText(nm, tx, a.y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
  ctx.restore();
  clearTimeout(blinkT); if (blinking) blinkT = setTimeout(draw, 66);   // fin de vie : on redessine ~15 fois par seconde tant qu'une connexion clignote
}

/* ---------- caméra ---------- */
const cv = document.getElementById('cv'), ctx = cv.getContext('2d'), tip = document.getElementById('tip');
let W = 0, H = 0, DPR = 1;
const cam = { yaw:0, pitch:0.95, cx:0, cy:0, cz:0, s:0.1 };
let HOME = null;
function home(){
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, h0 = 1e9, h1 = -1e9;
  const hv = CFG.flat ? 0 : VEX, pitch = CFG.flat ? Math.PI / 2 : 0.95;   // 2D : vue de dessus
  for (let i = 0; i < N; i++) if (SHOW[i]){ x0 = Math.min(x0, G.x[i]); x1 = Math.max(x1, G.x[i]); y0 = Math.min(y0, G.y[i]); y1 = Math.max(y1, G.y[i]); h0 = Math.min(h0, G.h[i] * hv); h1 = Math.max(h1, G.h[i] * hv); }
  const ex = (x1 - x0) / 2, ez = (y1 - y0) / 2, sp = Math.sin(pitch);
  HOME = { cx:(x0 + x1) / 2, cy:(h0 + h1) / 2, cz:(y0 + y1) / 2, yaw:0, pitch, s:Math.min(W / 2 / ex, H / 2 / (ez * sp + (h1 - h0) / 2)) * 0.92 };
}
function reset(){ Object.assign(cam, HOME); draw(); }

const SX = new Float32Array(N), SY = new Float32Array(N), SD = new Float32Array(N), SOK = new Uint8Array(N);
function project(){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s, D = 2.2 * Math.max(W, H), ox = W / 2, oy = H / 2, hv = CFG.flat ? 0 : VEX;   // 2D : tout à plat
  for (let i = 0; i < N; i++){
    if (!SHOW[i]){ SOK[i] = 0; continue; }
    const dx = G.x[i] - cam.cx, up = G.h[i] * hv - cam.cy, dz = G.y[i] - cam.cz;
    const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
    const x = ox + x1 * s * f, y = oy + (z1 * sp - up * cp) * s * f;
    SX[i] = x; SY[i] = y; SD[i] = d * s / D; SOK[i] = x > -30 && x < W + 30 && y > -30 && y < H + 30 ? 1 : 0;
  }
}
function projAt(x, y, h){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s, D = 2.2 * Math.max(W, H), dx = x - cam.cx, up = (CFG.flat ? 0 : h) - cam.cy, dz = y - cam.cz;
  const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
  return { x:W / 2 + x1 * s * f, y:H / 2 + (z1 * sp - up * cp) * s * f };
}

/* ---------- dessin ---------- */
let HOV = -1, pending = 0;
const draw = () => { if (!pending) pending = requestAnimationFrame(paint); };
function paint(){
  pending = 0;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = '#0a0b0d'; ctx.fillRect(0, 0, W, H);
  project();
  const s = cam.s;
  // portes : un trait très fin, plus présent quand on s'approche
  ctx.lineWidth = 1; ctx.beginPath();
  for (let q = 0; q < GATES.length; q += 2){ const a = GATES[q], b = GATES[q + 1]; if (!(SOK[a] || SOK[b])) continue; ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); }
  ctx.strokeStyle = `rgba(120,132,150,${Math.min(0.32, 0.08 + s * 0.12)})`; ctx.stroke();
  // systèmes : petits points, trois teintes
  // intensité réglée dans le menu Carte (CFG.glow, 0 à 3) : en dessous de 100 % les points pâlissent, au-dessus un halo doux s'ajoute
  const k = CFG.glow, r = Math.max(1.2, Math.min(3.2, 1 + s * 1.6)), al = Math.min(1, Math.min(0.9, 0.5 + s * 0.4) * Math.min(1, k) + Math.max(0, k - 1) * 0.1);
  if (k > 1){ const hr = r * (1.8 + 1.4 * (k - 1)); ctx.globalCompositeOperation = 'lighter';
    for (const [t, list] of BYTONE){ ctx.fillStyle = TONE[t]; ctx.globalAlpha = Math.min(0.35, 0.13 * (k - 1)); ctx.beginPath();
      for (const i of list) if (SOK[i]){ ctx.moveTo(SX[i] + hr, SY[i]); ctx.arc(SX[i], SY[i], hr, 0, 6.2832); } ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over'; }
  if (k > 0) for (const [t, list] of BYTONE){ ctx.fillStyle = TONE[t]; ctx.globalAlpha = al; ctx.beginPath();
    for (const i of list) if (SOK[i]){ ctx.moveTo(SX[i] + r, SY[i]); ctx.arc(SX[i], SY[i], r, 0, 6.2832); } ctx.fill(); }
  ctx.globalAlpha = 1;
  drawHubs();
  // noms des régions, discrets ; noms des systèmes quand on est assez près
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const taken = [];
  const free = (x, y, w, h) => { if (taken.some(b => Math.abs(b[0] - x) < (w + b[2]) / 2 && Math.abs(b[1] - y) < (h + b[3]) / 2)) return false; taken.push([x, y, w, h]); return true; };
  if (s > 1.1){
    ctx.font = '11px Inter,"Segoe UI",system-ui,sans-serif'; ctx.fillStyle = 'rgba(200,206,214,.62)'; ctx.textAlign = 'left';
    for (let i = 0; i < N; i++){ if (!SOK[i]) continue; const w = ctx.measureText(NAMES[i]).width;
      if (free(SX[i] + 6 + w / 2, SY[i], w + 4, 13)) ctx.fillText(NAMES[i], SX[i] + 6, SY[i]); }
    ctx.textAlign = 'center';
  }
  ctx.font = '500 11px Inter,"Segoe UI",system-ui,sans-serif';
  const ra = s > 1.1 ? 0.2 : 0.38;
  if (CFG.regNames) for (const rg of REG_C){ const p = projAt(rg.x, rg.y, rg.h); if (p.x < -60 || p.x > W + 60 || p.y < -20 || p.y > H + 20) continue;
    const n = REGN[rg.k][0], w = ctx.measureText(n).width; if (!free(p.x, p.y, w + 10, 16)) continue;
    ctx.fillStyle = `rgba(170,180,196,${ra})`; ctx.fillText(n, p.x, p.y); }
  // système survolé
  if (HOV >= 0 && SOK[HOV]){ ctx.strokeStyle = '#9db8e8'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(SX[HOV], SY[HOV], r + 4, 0, 6.2832); ctx.stroke(); }
  ctx.textBaseline = 'alphabetic';
}

/* ---------- souris : glisser = tourner, clic droit (ou Maj) = déplacer, molette = zoom vers le pointeur ---------- */
function pan(mx, my){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), sp = Math.max(0.2, Math.sin(cam.pitch));
  const x1 = -mx / cam.s, z1 = -my / (cam.s * sp);
  cam.cx += x1 * cyw + z1 * syw; cam.cz += -x1 * syw + z1 * cyw;
}
let drag = null;
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { const alt = e.button === 2 || e.shiftKey; drag = { x:e.clientX, y:e.clientY, mode:(CFG.flat ? !alt : alt) ? 'pan' : 'rot' }; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); hide(); });   // 2D : glisser = déplacer, clic droit = tourner
cv.addEventListener('pointermove', e => {
  if (!drag){ hover(e); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (drag.mode === 'pan') pan(dx, dy);
  else { cam.yaw += dx * 0.005; if (!CFG.flat) cam.pitch = Math.max(0.15, Math.min(Math.PI / 2, cam.pitch + dy * 0.004)); }
  draw();
});
const end = () => { drag = null; cv.classList.remove('drag'); };
cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), px = e.clientX - r.left - W / 2, py = e.clientY - r.top - H / 2;
  const k = Math.exp(-e.deltaY * 0.0015), s2 = Math.max(HOME.s * 0.5, Math.min(12, cam.s * k));
  pan(-px * (1 - cam.s / s2), -py * (1 - cam.s / s2));   // le point sous le pointeur reste sous le pointeur
  cam.s = s2; draw();
}, { passive:false });
cv.addEventListener('dblclick', reset);
cv.addEventListener('pointerleave', hide);

function hover(e){
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = -1, bd = 100;
  for (let i = 0; i < N; i++){ if (!SOK[i]) continue; const d = (SX[i] - x) ** 2 + (SY[i] - y) ** 2; if (d < bd){ bd = d; best = i; } }
  { let ed = 81; for (const c of connLive()){ const d = (SX[c.i] - x) ** 2 + (SY[c.i] - y) ** 2; if (d < ed){ ed = d; best = c.i; } } }   // une sortie de Thera / Turnur passe avant ses voisins
  if (TP && (TP.x - x) ** 2 + (TP.y - y) ** 2 < Math.max(bd, 64)) best = -2;   // Thera
  if (best !== HOV){ HOV = best; draw(); }
  if (best === -1){ tip.style.display = 'none'; return; }
  const live = connLive(), now = Date.now();
  const count = h => { const n = live.filter(c => c.hub === h).length; return hubErr && !n ? 'EVE-Scout ne répond pas' : n + (n > 1 ? ' connexions' : ' connexion') + ' (EVE-Scout)'; };
  if (best === -2){
    tip.innerHTML = `Thera <b style="color:${HUBS[0].col}">W-space</b><i>${count(HUBS[0])}</i>`;
    tip.style.left = TP.x + 'px'; tip.style.top = TP.y + 'px'; tip.style.display = 'block'; return;
  }
  const sec = secRound(G.sec[best]), tu = HUBS.find(h => h.key === 'turnur' && h.hov === best && CFG.turnur);
  const th = (tu ? `<div class="th">${count(tu)}</div>` : '') + live.filter(c => c.i === best).map(c => `<div class="th" style="color:${exitCol(best)}">↔ ${c.hub.name} · ${c.size} · ${c.exp ? 'encore ' + left(c.exp - now) : 'durée inconnue'}${c.inSig ? ' · sig ' + c.inSig : ''}</div>`).join('');
  tip.innerHTML = `${NAMES[best]} <b style="color:${SEC_COL[Math.round(sec * 10)]}">${sec.toFixed(1)}</b><i>${REGN[G.r[best]][0]}</i>${th}`;
  tip.style.left = SX[best] + 'px'; tip.style.top = SY[best] + 'px'; tip.style.display = 'block';
}
function hide(){ tip.style.display = 'none'; if (HOV >= 0){ HOV = -1; draw(); } }

/* ---------- taille ---------- */
function resize(){
  const first = !HOME;
  DPR = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const prev = HOME; home();
  if (first) Object.assign(cam, HOME); else cam.s *= HOME.s / prev.s;
  draw();
}
addEventListener('resize', resize);
resize();
loadHubs(true); setInterval(() => { if (!document.hidden) loadHubs(); }, 60e3);
})();
