/* Anoikis live wallpaper (/wallpaper/, 20/12/2026, demande du propriétaire) : fond d'écran Windows animé (Lively Wallpaper, Wallpaper Engine).
   Galaxie 3D de New Eden (/v3/galaxy-data.js, même projection que la Kill Map) et kills en direct du flux R2Z2 (/zkill-feed.js) en points lumineux
   qui s'éteignent peu à peu. Aucune interface, aucune publicité, aucun compteur. Réglages dans l'adresse :
     spin=6     rotation en degrés par minute (un tour par heure ; 0 = vue fixe)        tilt=55   inclinaison en degrés (90 = vue de dessus)
     fade=30    minutes avant qu'un kill s'éteigne (5 à 240)       fps=20    images par seconde au plus (5 à 60)
     glow=100   intensité des systèmes et des portes (0 à 300 %)  npc=0     1 = kills de PNJ aussi
     wh=0       1 = W-space aussi                                   region=   nom d'une région (ex. Delve) : cadrée et mise en avant
     names=0    1 = nom du système à l'arrivée d'un kill           alerts=0  1 = panneaux dropper et pastilles GANK
     labels=0   1 = noms des régions
     zoom=100   agrandissement en %                                  2d=0      1 = carte à plat
   Kills gardés dans localStorage wall.kills (rechargement de la page par le logiciel de fond d'écran). */
(function(){
'use strict';
const G = window.ANOIKIS_GALAXY, ZK = window.AtZkill;
if (!G) return;
const Q = new URLSearchParams(location.search);
const num = (k, d, lo, hi) => { const v = parseFloat(Q.get(k)); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const OPT = {
  spin:num('spin', 6, -60, 60), tilt:num('tilt', 55, 10, 90), fade:num('fade', 30, 5, 240) * 60e3, fps:num('fps', 20, 5, 60),
  glow:num('glow', 100, 0, 300) / 100, npc:Q.get('npc') === '1', wh:Q.get('wh') === '1', names:Q.get('names') === '1',
  alerts:Q.get('alerts') === '1', labels:Q.get('labels') === '1', zoom:num('zoom', 100, 30, 500) / 100, flat:Q.get('2d') === '1', region:(Q.get('region') || '').trim().toLowerCase()
};

/* ---------- New Eden ---------- */
const N = G.id.length, NAMES = G.n.split('|'), REGN = G.regions, VEX = 1.5;
const IDX = new Map(); for (let i = 0; i < N; i++) IDX.set(G.id[i], i);
const isWh = i => !!REGN[G.r[i]][3];
const SEC_COL = ['#ff2020','#722020','#bb1116','#ce440f','#dc6d07','#f3fd82','#71e554','#60dba3','#4ecef8','#399aeb','#2c75e1'];
const secRound = s => (s > 0 && s < 0.05) ? 0.1 : Math.round(s * 10) / 10;
const colorOf = i => { if (isWh(i)) return '#7c74e8'; if (REGN[G.r[i]][0] === 'Pochven') return '#d65a9a'; const s = secRound(G.sec[i]); return SEC_COL[s <= 0 ? 0 : Math.min(10, Math.round(s * 10))]; };
const SHOW = new Uint8Array(N); for (let i = 0; i < N; i++) SHOW[i] = OPT.wh || !isWh(i) ? 1 : 0;
const REG = OPT.region ? REGN.findIndex(r => r[0].toLowerCase() === OPT.region) : -1;
const inReg = i => REG >= 0 && G.r[i] === REG;
const BYCOL = (() => { const m = new Map(); for (let i = 0; i < N; i++) if (SHOW[i]){ const c = colorOf(i); (m.get(c) || m.set(c, []).get(c)).push(i); } return [...m]; })();
const REG_C = (() => { const acc = REGN.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < N; i++){ const a = acc[G.r[i]]; a[0] += G.x[i]; a[1] += G.y[i]; a[2] += G.h[i] * VEX; a[3]++; }
  return acc.map((a, k) => a[3] && !REGN[k][3] ? { k, x:a[0] / a[3], y:a[1] / a[3], h:a[2] / a[3] } : null).filter(Boolean); })();
const GATES = []; for (let q = 0; q < G.g.length; q += 2){ const a = G.g[q], b = G.g[q + 1]; if (SHOW[a] && SHOW[b]) GATES.push(a, b); }

/* ---------- caméra : tourne autour du centre des systèmes cadrés ---------- */
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const cam = { yaw:0.4, pitch:OPT.tilt * Math.PI / 180, cx:0, cy:0, cz:0, s:0.08 };
const H3 = i => OPT.flat ? 0 : G.h[i] * VEX;
let FR = null;   // étendue des systèmes cadrés : centre et rayons, indépendants de l'angle de rotation
function bounds(){
  const list = []; for (let i = 0; i < N; i++) if (REG >= 0 ? inReg(i) : SHOW[i]) list.push(i);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, h0 = 1e9, h1 = -1e9;
  for (const i of list){ x0 = Math.min(x0, G.x[i]); x1 = Math.max(x1, G.x[i]); y0 = Math.min(y0, G.y[i]); y1 = Math.max(y1, G.y[i]); h0 = Math.min(h0, H3(i)); h1 = Math.max(h1, H3(i)); }
  const c = [(x0 + x1) / 2, (h0 + h1) / 2, (y0 + y1) / 2];
  let rr = 0; for (const i of list){ const dx = G.x[i] - c[0], dz = G.y[i] - c[2]; rr = Math.max(rr, Math.hypot(dx, dz)); }
  // vue fixe : on cadre au plus juste sous cet angle ; en rotation : le cercle qui contient tout
  let ex = rr, ez = rr;
  if (!OPT.spin){ ex = 0; ez = 0; const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    for (const i of list){ const dx = G.x[i] - c[0], dz = G.y[i] - c[2]; ex = Math.max(ex, Math.abs(dx * cy - dz * sy)); ez = Math.max(ez, Math.abs(dx * sy + dz * cy)); } }
  FR = { c, ex, ez, hh:(h1 - h0) / 2 };
}
function fit(){
  const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch), ey = FR.ez * sp + FR.hh * cp;
  cam.cx = FR.c[0]; cam.cy = FR.c[1]; cam.cz = FR.c[2];
  cam.s = Math.min(W / 2 / Math.max(FR.ex, 25), H / 2 / Math.max(ey, 25)) * 1.08 * OPT.zoom;   // un peu plus grand que l'écran : les bords de New Eden peuvent sortir, le cœur remplit le fond
}
const SX = new Float32Array(N), SY = new Float32Array(N), SOK = new Uint8Array(N);
function projectAll(){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s, D = 2.2 * Math.max(W, H), ox = W / 2, oy = H / 2;
  for (let i = 0; i < N; i++){
    if (!SHOW[i]){ SOK[i] = 0; continue; }
    const dx = G.x[i] - cam.cx, up = H3(i) - cam.cy, dz = G.y[i] - cam.cz;
    const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
    const x = ox + x1 * s * f, y = oy + (z1 * sp - up * cp) * s * f;
    SX[i] = x; SY[i] = y; SOK[i] = x > -40 && x < W + 40 && y > -40 && y < H + 40 ? 1 : 0;
  }
}
function projAt(x, y, h){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s, D = 2.2 * Math.max(W, H), dx = x - cam.cx, up = (OPT.flat ? 0 : h) - cam.cy, dz = y - cam.cz;
  const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
  return { x:W / 2 + x1 * s * f, y:H / 2 + (z1 * sp - up * cp) * s * f };
}
function resize(){
  DPR = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  bounds(); fit(); moved = true;
}

/* ---------- kills ---------- */
const KEY = 'wall.kills';
let KILLS = [];   // { id, sys, t (heure du kill), a (arrivée sur la page), v (valeur), hv (dropper), gk (gank) }
const SEEN = new Set();
try{ const l = JSON.parse(localStorage.getItem(KEY) || '[]'); const lim = Date.now() - OPT.fade;
  for (const k of l) if (k && k.t > lim && !SEEN.has(k.id)){ k.a = 0; KILLS.push(k); SEEN.add(k.id); } }catch(e){}
let saveT = 0;
const saveNow = () => { clearTimeout(saveT); saveT = 0; try{ localStorage.setItem(KEY, JSON.stringify(KILLS.slice(-3000).map(k => ({ id:k.id, sys:k.sys, t:k.t, v:k.v, hv:k.hv, gk:k.gk, npc:k.npc ? 1 : 0 })))); }catch(e){} };
const save = () => { if (!saveT) saveT = setTimeout(saveNow, 5000); };   // au plus une écriture toutes les 5 s, même quand les kills arrivent sans arrêt
addEventListener('pagehide', saveNow);
function onKill(j){
  const e = j && j.esi, z = (j && j.zkb) || {}; if (!e || SEEN.has(j.killmail_id)) return;
  const i = IDX.get(e.solar_system_id); if (i == null || !SHOW[i]) return;
  const npc = !!z.npc || !(e.attackers || []).some(a => a.character_id); if (npc && !OPT.npc) return;
  const t = Date.parse(e.killmail_time) || Date.now(); if (Date.now() - t > OPT.fade) return;
  SEEN.add(j.killmail_id); if (SEEN.size > 50000) SEEN.clear();
  const hv = ZK && ZK.heavy ? !!ZK.heavy(e) : false;
  KILLS.push({ id:j.killmail_id, sys:e.solar_system_id, t, a:performance.now(), v:+z.totalValue || 0, hv:hv ? 1 : 0, gk:j._gk ? 1 : 0, npc });
  save(); kick();
}
if (ZK){ ZK.subscribe(onKill);
  if (ZK.onGank) ZK.onGank(id => { const k = KILLS.find(x => x.id === id); if (k){ k.gk = 1; save(); kick(); } }); }

/* couleur et taille selon la valeur : rouge sombre (petit kill) → orange → blanc chaud (plus d'un milliard) */
function look(v){
  const l = Math.max(0, Math.min(1, (Math.log10(Math.max(v, 1e5)) - 6) / 4));   // 1 M → 0, 10 B → 1
  const r = 255, g = Math.round(60 + 170 * l), b = Math.round(50 + 150 * l * l);
  return { c:`${r},${g},${b}`, r:1.6 + 3.4 * l };
}

/* ---------- dessin ---------- */
function drawBack(){
  const s = cam.s, k = OPT.glow, dim = REG >= 0 ? 0.25 : 1;
  if (k > 0){
    const ga = Math.min(0.7, Math.min(0.36, 0.12 + s * 0.1) * k);
    ctx.lineWidth = 1; ctx.beginPath();
    for (let q = 0; q < GATES.length; q += 2){ const a = GATES[q], b = GATES[q + 1]; if (!(SOK[a] || SOK[b])) continue; ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); }
    ctx.strokeStyle = `rgba(110,130,180,${ga * dim})`; ctx.stroke();
    if (REG >= 0){ ctx.beginPath();
      for (let q = 0; q < GATES.length; q += 2){ const a = GATES[q], b = GATES[q + 1]; if (!(inReg(a) || inReg(b))) continue; ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); }
      ctx.strokeStyle = `rgba(150,172,220,${Math.min(0.8, ga * 2.2)})`; ctx.stroke(); }
    const r = Math.max(0.8, Math.min(2.4, 0.9 + s * 1.1)), a = Math.min(1, Math.min(0.75, 0.4 + s * 0.3) * k);
    for (const [c, list] of BYCOL){ ctx.fillStyle = c; ctx.beginPath();
      for (const i of list) if (SOK[i]){ const rr = inReg(i) ? r * 1.5 : r; ctx.rect(SX[i] - rr / 2, SY[i] - rr / 2, rr, rr); }
      ctx.globalAlpha = a * dim; ctx.fill(); }
    if (REG >= 0){ ctx.globalAlpha = Math.min(1, a * 1.6);
      for (const [c, list] of BYCOL){ ctx.fillStyle = c; ctx.beginPath(); for (const i of list) if (SOK[i] && inReg(i)){ ctx.moveTo(SX[i] + 1.6, SY[i]); ctx.arc(SX[i], SY[i], 1.6, 0, 7); } ctx.fill(); } }
    ctx.globalAlpha = 1;
  }
  // noms des régions, très discrets (labels=1 ; par défaut ni nom ni icône, choix du propriétaire 20/12/2026)
  if (!OPT.labels) return;
  ctx.font = '600 11px "Segoe UI",system-ui,sans-serif'; ctx.textAlign = 'center';
  const taken = [];   // pas de chevauchement : une région cachée par une autre n'est pas écrite
  for (const rg of REG_C){ if (REG >= 0 && rg.k !== REG) continue; const p = projAt(rg.x, rg.y, rg.h);
    if (p.x < -60 || p.x > W + 60 || p.y < -20 || p.y > H + 20) continue;
    const w = ctx.measureText(REGN[rg.k][0]).width * 0.6 + 4; if (taken.some(b => Math.abs(b[0] - p.x) < w + b[2] && Math.abs(b[1] - p.y) < 14)) continue; taken.push([p.x, p.y, w]);
    ctx.fillStyle = rg.k === REG ? 'rgba(150,190,240,.55)' : 'rgba(160,175,210,.16)'; ctx.fillText(REGN[rg.k][0].toUpperCase(), p.x, p.y); }
}
function drawKills(now){
  let anim = false; const wall = Date.now(), lim = wall - OPT.fade;
  if (KILLS.length && KILLS[0].t < lim){ KILLS = KILLS.filter(k => k.t >= lim); save(); }
  ctx.globalCompositeOperation = 'lighter';
  for (const k of KILLS){
    const i = IDX.get(k.sys); if (i == null || !SOK[i]) continue;
    const life = 1 - (wall - k.t) / OPT.fade, L = look(k.v), x = SX[i], y = SY[i];
    const al = Math.max(0, Math.min(1, life)) * (k.npc ? 0.45 : 1), age = k.a ? (now - k.a) / 1000 : 99;
    const boost = age < 6 ? 1 + 1.5 * (1 - age / 6) : 1, r = L.r * boost;
    // halo
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
    gr.addColorStop(0, `rgba(${L.c},${0.55 * al})`); gr.addColorStop(1, `rgba(${L.c},0)`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r * 5, 0, 7); ctx.fill();
    // cœur
    ctx.fillStyle = `rgba(${L.c},${0.95 * al})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    // onde à l'arrivée
    if (age < 4){ anim = true; for (let q = 0; q < 2; q++){ const f = Math.min(1, (age + q * 0.7) / 3); if (f <= 0 || f >= 1) continue;
      ctx.strokeStyle = `rgba(${L.c},${0.8 * (1 - f)})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 3 + f * 46, 0, 7); ctx.stroke(); } }
  }
  ctx.globalCompositeOperation = 'source-over';
  // droppers et ganks de la dernière heure
  if (OPT.alerts){
    const beat = 0.5 + 0.5 * Math.sin(now / 300), done = new Set();
    for (const k of KILLS){ if (!(k.hv || k.gk) || wall - k.t > 3600e3) continue; const i = IDX.get(k.sys); if (i == null || !SOK[i]) continue;
      const key = (k.hv ? 'h' : 'g') + i; if (done.has(key)) continue; done.add(key); anim = true;
      if (k.hv) danger(SX[i], SY[i] - 14, 6 * (1 + 0.12 * beat), beat);
      else gank(SX[i] - 10, SY[i], beat); }
  }
  // nom du système pendant 12 s à l'arrivée d'un kill
  if (OPT.names){
    ctx.font = '600 12px "Segoe UI",system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.85)';
    for (const k of KILLS){ if (!k.a) continue; const age = (now - k.a) / 1000; if (age > 12) continue; const i = IDX.get(k.sys); if (i == null || !SOK[i]) continue;
      anim = true; const a = age < 9 ? 0.9 : 0.9 * (12 - age) / 3; ctx.globalAlpha = a; ctx.strokeText(NAMES[i], SX[i] + 9, SY[i] + 4);
      ctx.fillStyle = '#f2e6dc'; ctx.fillText(NAMES[i], SX[i] + 9, SY[i] + 4); ctx.globalAlpha = 1; }
  }
  return anim;
}
function danger(x, y, s, beat){
  const h = s * 1.73;
  ctx.beginPath(); ctx.arc(x, y + h * 0.12, s * (1.3 + 0.5 * beat), 0, 7); ctx.fillStyle = `rgba(255,40,30,${0.15 + 0.2 * beat})`; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.55); ctx.lineTo(x + s, y + h * 0.45); ctx.lineTo(x - s, y + h * 0.45); ctx.closePath();
  ctx.fillStyle = '#ffd21f'; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.4, s * 0.2); ctx.strokeStyle = '#ff3a1e'; ctx.stroke(); ctx.lineJoin = 'miter';
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${Math.round(s * 1.1)}px Consolas,monospace`; ctx.fillText('!', x, y + h * 0.14); ctx.textBaseline = 'alphabetic';
}
function gank(x, y, beat){
  ctx.font = '600 9px Consolas,monospace'; const w = ctx.measureText('GANK').width + 8, h = 13, cx = x - w / 2;
  ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(cx - w / 2, y - h / 2, w, h, h / 2); else ctx.rect(cx - w / 2, y - h / 2, w, h);
  ctx.fillStyle = 'rgba(70,6,38,.85)'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = `rgba(255,79,163,${0.6 + 0.4 * beat})`; ctx.stroke();
  ctx.fillStyle = '#ffd3ea'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('GANK', cx, y + 0.5); ctx.textBaseline = 'alphabetic';
}

/* ---------- boucle : images limitées à OPT.fps ; vue fixe sans kill qui arrive = une image par seconde (les kills s'éteignent lentement) ---------- */
let moved = true, last = 0, lastT = 0, wake = 0, raf = 0;
const kick = () => { wake = 1; if (!raf) raf = requestAnimationFrame(loop); };
function loop(now){
  raf = 0;
  if (document.hidden) return;
  const spinning = OPT.spin !== 0, step = 1000 / OPT.fps;
  const need = spinning || moved || wake || now - last > 1000;
  if (need && now - last >= step - 2){
    if (spinning && lastT) cam.yaw += (OPT.spin * Math.PI / 180) * (now - lastT) / 60000;
    lastT = now; last = now; moved = false;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = '#03050a'; ctx.fillRect(0, 0, W, H);
    projectAll(); drawBack(); wake = drawKills(now) ? 1 : 0;
  }
  if (spinning || wake || moved) raf = requestAnimationFrame(loop);
  else setTimeout(() => { if (!raf) raf = requestAnimationFrame(loop); }, 1000);
}
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden){ lastT = 0; moved = true; if (!raf) raf = requestAnimationFrame(loop); } });
resize(); raf = requestAnimationFrame(loop);
// page cachée ou mise en pause par le logiciel de fond d'écran : le flux continue d'être lu de temps en temps
setInterval(() => { if (document.hidden && ZK && ZK.pump) ZK.pump(); }, 5000);
})();
