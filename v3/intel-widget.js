/* =====================================================================
   ANOIKIS TRAVELER · WIDGET ALARME INTEL
   Lit en direct les canaux d'intel d'EVE dans les journaux de chat du joueur
   (Documents\EVE\logs\Chatlogs, option « Log chat to file » du jeu), grâce à l'accès
   à un dossier local de Chrome / Edge (File System Access). Rien n'est envoyé ailleurs.
   Chaque message est analysé : systèmes cités, distance en sauts depuis le pilote
   (portes + jump bridges, ou sorties k-space de la chaîne en W-space).
   Alarme (son + bandeau) quand un système cité est à X sauts ou moins.
   ===================================================================== */
(function(){
  'use strict';
  const G = window.ANOIKIS_GALAXY, box = document.getElementById('intelWidget');
  if (!G || !box) return;
  const KEY = 'anoikis.intel.v1';
  const st = Object.assign({ range:3, sound:true, on:true, chans:[] }, (() => { try{ return JSON.parse(localStorage.getItem(KEY)) || {}; }catch(e){ return {}; } })());
  const save = () => { try{ localStorage.setItem(KEY, JSON.stringify(st)); }catch(e){} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const B = () => window.AnoikisBridge || null;
  const supported = typeof window.showDirectoryPicker === 'function';

  /* ---------- Carte (SDE) ---------- */
  const N = G.id.length, NAMES = G.n.split('|'), REGWH = G.regions.map(r => !!r[3]);
  const byId = new Map(), byName = new Map();
  for (let i = 0; i < N; i++){ byId.set(String(G.id[i]), i); byName.set(NAMES[i].toLowerCase(), i); byName.set(NAMES[i].toLowerCase().replace(/\s+/g, ''), i); }
  const isWh = i => REGWH[G.r[i]];
  const adj = Array.from({ length:N }, () => []);
  for (let j = 0; j < G.g.length; j += 2){ adj[G.g[j]].push(G.g[j + 1]); adj[G.g[j + 1]].push(G.g[j]); }
  const SEC_COL = ['#8d3264','#722020','#bb1116','#ce440f','#dc6d07','#f3fd82','#71e554','#60dba3','#4ecef8','#399aeb','#2c75e1'];
  const secR = s => (s > 0 && s < 0.05) ? 0.1 : Math.round(s * 10) / 10;
  const secCol = i => { if (isWh(i)) return '#7c74e8'; const s = secR(G.sec[i]); return SEC_COL[s <= 0 ? 0 : Math.min(10, Math.round(s * 10))]; };

  /* Distances depuis le pilote (recalculées quand il bouge) */
  let distSig = '', dist = new Map(), chainSet = new Set(), originLbl = '';
  function distances(){
    const b = B(); if (!b) return dist;
    const nodes = b.chain() || {}, me = b.me(), mi = me != null ? byId.get(String(me)) : undefined;
    const jb = (b.jumpBridges ? b.jumpBridges() : []) || [];
    // « Dans ta chaîne » = systèmes W-space de la carte seulement ; un système k-space resté sur la carte (ancien trajet) se mesure en sauts
    const idx = id => byId.get(String(id)) ?? (nodes[id] && nodes[id].name ? byName.get(String(nodes[id].name).toLowerCase()) : undefined);
    // Alarme personnelle : distances depuis MON personnage uniquement (pas depuis la chaîne partagée ni les autres pilotes de la carte).
    // Les trous de ver de la carte servent seulement de chemin (depuis un W-space, on sort par la chaîne).
    chainSet = new Set();
    const whl = [];
    for (const l of Object.values((b.links && b.links()) || {})){ if (!l) continue; const a = idx(l.a), c = idx(l.b); if (a != null && c != null && a !== c) whl.push([a, c]); }
    const src = mi != null ? [mi] : [];
    originLbl = mi != null ? NAMES[mi] : '';
    const sig = src.join(',') + '|' + jb.length + '|' + whl.map(p => p.join('-')).join(',');
    if (sig === distSig) return dist;
    distSig = sig; dist = new Map();
    const jba = new Map(), addE = (a, c) => { (jba.get(a) || jba.set(a, []).get(a)).push(c); (jba.get(c) || jba.set(c, []).get(c)).push(a); };
    for (const j of jb){ const a = byId.get(String(j.a)), c = byId.get(String(j.b)); if (a != null && c != null) addE(a, c); }
    for (const [a, c] of whl) addE(a, c);
    const q = []; for (const s of src){ dist.set(s, 0); q.push(s); }
    for (let h = 0; h < q.length; h++){ const u = q[h], du = dist.get(u); if (du >= 30) continue;
      for (const v of adj[u].concat(jba.get(u) || [])) if (!dist.has(v)){ dist.set(v, du + 1); q.push(v); } }
    return dist;
  }

  /* ---------- Analyse d'un message ---------- */
  // systèmes cités : nom complet (un ou plusieurs mots), ou début de nom null-sec abrégé (« 1DQ », « T5ZI ») unique près de vous
  function findSystems(text){
    const found = new Set();
    const words = text.replace(/[*,;:!?()[\]{}<>"]/g, ' ').split(/\s+/).filter(Boolean);
    for (let k = 0; k < words.length; k++){
      for (let n = 3; n >= 1; n--){
        if (k + n > words.length) continue;
        const w = words.slice(k, k + n).join(' ').replace(/\.+$/, '').toLowerCase();
        const i = byName.get(w); if (i != null){ found.add(i); k += n - 1; break; }
        if (n === 1 && w.length >= 3 && /[0-9-]/.test(w)){
          // abréviation : unique parmi les systèmes à moins de 15 sauts
          const d = distances(); let hit = -1, cnt = 0;
          for (const [i, dd] of d){ if (dd <= 15 && NAMES[i].toLowerCase().startsWith(w)){ hit = i; if (++cnt > 1) break; } }
          if (cnt === 1) found.add(hit);
        }
      }
    }
    return [...found];
  }
  const CLEAR = /\b(clr|clear|cleared|empty|nv|no ?vis(ual)?)\b/i;

  /* ---------- Types de vaisseaux cités (liste lue sur ESI, gardée 7 jours dans ce navigateur) ---------- */
  const ESI = 'https://esi.evetech.net/latest';
  let SHIPS = new Map();   // nom en minuscules -> nom
  async function loadShips(){
    try{ const c = JSON.parse(localStorage.getItem('anoikis.ships.v1') || 'null'); if (c && Date.now() - c.t < 7 * 864e5 && c.n.length > 100){ SHIPS = new Map(c.n.map(n => [n.toLowerCase(), n])); return; } }catch(e){}
    try{
      const cat = await (await fetch(ESI + '/universe/categories/6/')).json();
      const groups = await Promise.all((cat.groups || []).map(g => fetch(ESI + '/universe/groups/' + g + '/').then(r => r.ok ? r.json() : null).catch(() => null)));
      const ids = []; for (const g of groups) if (g && g.published) ids.push(...g.types);
      const names = [];
      for (let k = 0; k < ids.length; k += 900){ const r = await fetch(ESI + '/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(ids.slice(k, k + 900)) }); if (r.ok) names.push(...(await r.json()).map(o => o.name)); }
      if (names.length > 100){ SHIPS = new Map(names.map(n => [n.toLowerCase(), n])); localStorage.setItem('anoikis.ships.v1', JSON.stringify({ t:Date.now(), n:names })); }
    }catch(e){}
  }
  function findShips(text){
    const out = [], words = text.replace(/[*,;:!?()[\]{}<>"]/g, ' ').split(/\s+/).filter(Boolean);
    for (let k = 0; k < words.length; k++){
      for (let n = 3; n >= 1; n--){
        if (k + n > words.length) continue;
        const w = words.slice(k, k + n).join(' ').replace(/\.+$/, '').toLowerCase();
        const s = SHIPS.get(w) || (n === 1 && w.length > 3 && w.endsWith('s') ? SHIPS.get(w.slice(0, -1)) : null);   // « lokis » -> Loki
        if (s){ if (!out.includes(s)) out.push(s); k += n - 1; break; }
      }
    }
    return out;
  }

  /* ---------- Lecture des journaux de chat ---------- */
  let dir = null, files = {}, timer = 0, scanT = 0, reports = [], lastAlarm = 0;
  const FN = /^(.+)_(\d{8})_(\d{6})(?:_(\d+))?\.txt$/i;
  const idb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('anoikis-intel', 1); o.onupgradeneeded = () => o.result.createObjectStore('h'); o.onerror = () => rej(o.error);
    o.onsuccess = () => { const tx = o.result.transaction('h', mode), s = tx.objectStore('h'); const r = fn(s); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; });
  async function pick(){
    unlockAudio();
    try{ dir = await window.showDirectoryPicker({ id:'eve-chatlogs', mode:'read', startIn:'documents' }); }catch(e){ return; }
    try{ await idb('readwrite', s => s.put(dir, 'dir')); }catch(e){}
    files = {}; await scan(true); start();
  }
  async function resume(){
    unlockAudio();
    try{ if (await dir.requestPermission({ mode:'read' }) !== 'granted') return; }catch(e){ return; }
    await scan(true); start();
  }
  // channels : le fichier le plus récent de chaque canal (un par personnage : on garde le plus récemment modifié)
  let chanList = [];
  async function scan(first){
    if (!dir) return;
    const latest = {};
    try{
      for await (const [name, h] of dir.entries()){
        if (h.kind !== 'file') continue; const m = FN.exec(name); if (!m) continue;
        const f = await h.getFile(); if (Date.now() - f.lastModified > 36 * 3600e3) continue;
        const ch = m[1]; if (!latest[ch] || f.lastModified > latest[ch].mod) latest[ch] = { h, name, mod:f.lastModified, size:f.size };
      }
    }catch(e){ status('Cannot read the folder: pick it again.'); return; }
    chanList = Object.keys(latest).sort((a, b) => latest[b].mod - latest[a].mod);
    for (const ch of chanList){
      const L = latest[ch], cur = files[ch];
      if (!cur || cur.name !== L.name){
        // nouveau fichier : on part de la fin (seuls les nouveaux messages comptent), en relisant les 5 derniers pour l'affichage
        files[ch] = { h:L.h, name:L.name, off:L.size, pend:'' };
        if (first && st.chans.includes(ch)) await tail(ch, L);
      }
    }
    renderChans();
  }
  async function tail(ch, L){
    try{ const f = await L.h.getFile(); const from = Math.max(0, f.size - 4000) & ~1; const txt = dec(await f.slice(from).arrayBuffer());
      txt.split(/\r?\n/).slice(1).filter(l => /^\s*\[ \d{4}/.test(l)).slice(-5).forEach(l => handle(ch, l, true)); }catch(e){}
  }
  const dec = buf => { let t = new TextDecoder('utf-16le').decode(buf); return t.replace(/^﻿/, ''); };
  async function poll(){
    for (const ch of st.chans){
      const F = files[ch]; if (!F) continue;
      try{
        const f = await F.h.getFile(); if (f.size <= F.off) continue;
        const txt = F.pend + dec(await f.slice(F.off & ~1, f.size & ~1).arrayBuffer()); F.off = f.size & ~1;
        const lines = txt.split(/\r?\n/); F.pend = lines.pop() || '';
        for (const l of lines) handle(ch, l, false);
      }catch(e){}
    }
  }
  /* Minuterie dans un Worker : Chrome ralentit fortement les minuteries d'un onglet en arrière-plan (jusqu'à 1 fois par minute),
     pas celles d'un Worker ; l'intel est donc lue toutes les 1,5 s même quand EVE est au premier plan. */
  function tick(fn, ms){
    try{ const w = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){ postMessage(0); }, ' + ms + ');'], { type:'text/javascript' }))); w.onmessage = fn; return w; }
    catch(e){ const id = setInterval(fn, ms); return { terminate:() => clearInterval(id) }; }
  }
  let polling = false;
  const pollOnce = async () => { if (polling) return; polling = true; try{ await poll(); } finally { polling = false; } };
  function start(){
    if (timer) timer.terminate(); clearInterval(scanT);
    timer = tick(pollOnce, 1500); scanT = setInterval(() => scan(false), 30000);
    status(''); render();
  }
  const LINE = /^\s*\[\s*(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2}):(\d{2})\s*\]\s*(.+?)\s>\s(.*)$/;
  function handle(ch, line, old){
    const m = LINE.exec(line); if (!m) return;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), who = m[7].trim(), text = m[8].trim();
    if (/^EVE System$/i.test(who)) return;
    const sys = findSystems(text); if (!sys.length) return;
    const d = distances(), clear = CLEAR.test(text);
    let best = null;
    for (const i of sys){ const inCh = chainSet.has(i), dd = inCh ? 0 : (d.has(i) ? d.get(i) : null); if (!best || (dd != null && (best.d == null || dd < best.d))) best = { i, d:dd, inCh }; }
    const r = { t, ch, who, text, sys, ships:findShips(text), i:best.i, d:best.d, inCh:best.inCh, clear, old, alarm: !clear && best.d != null && best.d <= st.range };
    reports.unshift(r); reports = reports.slice(0, 60);
    if (r.alarm && !old && st.on && Date.now() - t < 5 * 60000) alarm(r);
    render();
  }

  /* ---------- Alarme ---------- */
  let actx = null;
  function unlockAudio(){ try{ actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); }catch(e){} }
  ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, unlockAudio, { capture:true, passive:true }));
  const audioOk = () => !!actx && actx.state === 'running';
  function beep(){   // petite sirène : deux montées-descentes, ~1,4 s
    if (!st.sound || !actx) return;
    if (actx.state === 'suspended') try{ actx.resume(); }catch(e){}
    const now = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(620, now);
    for (let k = 0; k < 2; k++){ o.frequency.linearRampToValueAtTime(1150, now + k * 0.7 + 0.35); o.frequency.linearRampToValueAtTime(620, now + k * 0.7 + 0.7); }
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.22, now + 0.05);
    g.gain.setValueAtTime(0.22, now + 1.25); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    o.connect(g).connect(actx.destination); o.start(now); o.stop(now + 1.42);
  }
  let titleT = 0; const title0 = document.title;
  function alarm(r){
    lastAlarm = Date.now(); beep();
    if (window.AnoikisGalaxy && window.AnoikisGalaxy.alert) window.AnoikisGalaxy.alert(G.id[r.i]);   // halo rouge clignotant sur la carte
    const where = r.inCh ? 'in your chain' : r.d === 0 ? (originLbl === 'your chain exits' ? 'at your chain exit' : 'in your system') : r.d + ' jump' + (r.d > 1 ? 's' : '');
    B()?.alarmToast('intel', `🚨 ${NAMES[r.i]} · ${where}${r.ships.length ? ' · ' + r.ships.join(', ') : ''} (${r.who})`);
    box.classList.add('intel-alarm'); setTimeout(() => box.classList.remove('intel-alarm'), 6000);
    if (st.notify && window.Notification && Notification.permission === 'granted' && (document.hidden || !document.hasFocus())){
      try{ const nt = new Notification(`🚨 ${NAMES[r.i]} · ${where}`, { body:(r.ships.length ? r.ships.join(', ') + ' · ' : '') + r.who + ': ' + r.text.slice(0, 120), tag:'anoikis-intel', renotify:true });
        nt.onclick = () => { window.focus(); nt.close(); }; }catch(e){}
    }
    clearInterval(titleT); let n = 0; titleT = setInterval(() => { document.title = (n++ % 2) ? title0 : `🚨 ${NAMES[r.i]} · ${where}`; if (n > 12){ clearInterval(titleT); document.title = title0; } }, 700);
  }

  /* ---------- Interface ---------- */
  box.querySelector('.w-body').innerHTML = `
    <div class="in-src" id="inSrc"></div>
    <div class="in-ctl">
      <label>Alarm within <input type="number" id="inRange" min="0" max="30" step="1" inputmode="numeric" aria-label="Alarm distance in jumps"> jumps</label>
      <label>Intel popup <input type="number" id="inDuration" min="3" max="120" step="1" inputmode="numeric" aria-label="Intel alarm popup duration in seconds"> s</label>
      <label class="in-chk"><input type="checkbox" id="inSound"> Siren</label>
      <label class="in-chk" title="Windows notification when the browser is not the active window (shows over EVE)"><input type="checkbox" id="inNotify"> Notification</label>
      <button type="button" class="small" id="inTest" title="Play the alarm siren">🔊 Test</button>
    </div>
    <div class="in-chans" id="inChans"></div>
    <div class="in-st" id="inSt"></div>
    <div class="in-selection" id="inSelection" hidden>
      <strong id="inSystem"></strong>
      <button type="button" class="small" id="inDest">Set Destination</button>
      <span class="in-st" id="inDestNote" hidden>Autopilot destinations require a known-space system.</span>
    </div>
    <div class="in-list" id="inList" aria-live="polite"></div>`;
  const css = document.createElement('style');
  css.textContent = `
#intelWidget .w-body{gap:8px}
#intelWidget.intel-alarm{animation:inFlash .5s steps(2) 12;box-shadow:0 0 0 2px #ff3b3b,0 0 26px rgba(255,40,40,.6)}
@keyframes inFlash{50%{box-shadow:0 0 0 2px #ff3b3b,0 0 40px rgba(255,40,40,.9)}}
.in-src{display:grid;gap:6px;font-size:12px;color:var(--dim)}
.in-src code{font-family:var(--mono);font-size:11px;color:var(--hud)}
.in-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;color:var(--dim)}
.in-ctl label{display:flex;align-items:center;gap:5px}
.in-ctl input[type=number]{width:3.6em;padding:2px 4px;text-align:center;font-family:var(--mono)}
.in-tg[aria-pressed="true"]{border-color:#ff5a5a;background:rgba(255,60,60,.15)}
#intelWidget.in-off .in-row.al{border-left-color:var(--line);background:rgba(255,255,255,.02)}
#intelWidget.in-off .in-row.al .d{background:none;border-color:var(--line);color:inherit}
.in-chans{display:flex;flex-wrap:wrap;gap:4px}
.in-chans label{display:flex;align-items:center;gap:5px;font-family:var(--mono);font-size:11px;border:1px solid var(--line);padding:2px 7px;cursor:pointer}
.in-chans label.on{border-color:var(--accent);color:#fff;background:rgba(242,167,75,.1)}
.in-st{font-family:var(--mono);font-size:10.5px;color:var(--dim)}
.in-list{display:grid;gap:3px;max-height:380px;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:var(--line-hi) transparent}
.in-row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1px 8px;padding:4px 6px;border-left:2px solid var(--line);background:rgba(255,255,255,.02);font-size:12px}
.in-row.al{border-left-color:#ff3b3b;background:rgba(255,50,50,.12)}
.in-row.cl{border-left-color:#5fd36a;background:rgba(95,211,106,.06)}
.in-row.old{opacity:.6}
.in-row .d{font-family:var(--mono);font-size:11px;font-weight:600;min-width:3.2em;text-align:center;align-self:center;padding:2px 4px;border:1px solid var(--line)}
.in-row.al .d{background:#ff3b3b;border-color:#ff3b3b;color:#fff}
.in-row.cl .d{border-color:#5fd36a;color:#5fd36a}
.in-row .m{min-width:0}
.in-selection{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;padding:5px 7px;border:1px solid var(--line);font-size:12px}
.in-selection[hidden],.in-selection [hidden]{display:none}
.in-systems{display:inline-flex;flex-wrap:wrap;gap:0 6px}
.in-row .in-system{font-family:var(--display);font-size:14px;letter-spacing:.03em;text-transform:none;padding:0 2px;background:none;border:0;clip-path:none;box-shadow:none}
.in-row .in-system:hover,.in-row .in-system[aria-pressed="true"]{text-decoration:underline}
.in-row .m small{font-family:var(--mono);font-size:10px;color:var(--dim);margin-left:6px}
.in-row .sh{font-family:var(--mono);font-size:10.5px;color:#ffb27a;border:1px solid rgba(255,178,122,.45);padding:0 5px;margin-left:6px}
.in-row .x{grid-column:2;font-size:11.5px;color:#c9d4e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
  document.head.appendChild(css);
  const $ = s => box.querySelector(s);
  const rin = $('#inRange'), sin = $('#inSound'), nin = $('#inNotify');
  const durationInput = $('#inDuration');
  durationInput.value = B()?.alarmSeconds('intel') ?? 15;
  rin.value = st.range; sin.checked = st.sound; nin.checked = !!st.notify && !!window.Notification && Notification.permission === 'granted';
  if (!window.Notification) nin.parentElement.hidden = true;
  /* Bouton 🔔 dans l'en-tête du widget : alarme activée / désactivée (la lecture de l'intel continue) */
  const head = box.querySelector('.w-head'), fold = head.querySelector('.w-fold');
  const tg = document.createElement('button'); tg.type = 'button'; tg.className = 'w-set in-tg'; tg.id = 'inOn';
  head.insertBefore(tg, fold);
  const paintTg = () => { tg.textContent = st.on ? '🔔' : '🔕'; tg.setAttribute('aria-pressed', String(st.on));
    tg.title = st.on ? 'Alarm on: click to turn it off (intel is still read)' : 'Alarm off: click to turn it on'; tg.setAttribute('aria-label', tg.title);
    box.classList.toggle('in-off', !st.on); };
  tg.addEventListener('click', e => { e.stopPropagation(); st.on = !st.on; unlockAudio(); save(); paintTg(); render(); });
  paintTg();
  const status = t => { $('#inSt').textContent = t; };
  function renderSrc(){
    const s = $('#inSrc');
    if (!supported){ s.innerHTML = `<p class="note">Reading EVE chat logs needs <b>Chrome</b> or <b>Edge</b> on a computer.</p>`; return; }
    if (!dir){ s.innerHTML = `<button type="button" class="primary small" id="inPick">📂 Choose the EVE chat logs folder</button>
      <span>Usually <code>Documents\\EVE\\logs\\Chatlogs</code>. In EVE: <i>Settings › Chat › Log chat to file</i> must be ticked. Your logs stay on your computer.</span>`; return; }
    if (!timer){ s.innerHTML = `<button type="button" class="primary small" id="inResume">▶ Resume reading intel</button><span>Your browser asks again for the folder after a restart.</span>`; return; }
    s.innerHTML = `<span>Reading <code>${esc(dir.name)}</code> · <button type="button" class="plink" id="inPick">change folder</button></span>`;
  }
  function renderChans(){
    const c = $('#inChans');
    if (!dir || !chanList.length){ c.innerHTML = dir && timer ? '<span class="dim" style="font-size:11.5px">No chat log from the last 36 h in this folder.</span>' : ''; return; }
    c.innerHTML = chanList.map(ch => `<label class="${st.chans.includes(ch) ? 'on' : ''}" title="Read the ${esc(ch)} channel"><input type="checkbox" data-ch="${esc(ch)}"${st.chans.includes(ch) ? ' checked' : ''}>${esc(ch)}</label>`).join('');
  }
  const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min' : Math.floor(s / 3600) + ' h'; };
  let selectedSystem = null;
  let previousReports = '';
  function selectIntelSystem(i) {
    selectedSystem = i;
    const wormhole = isWh(i);
    $('#inSelection').hidden = false;
    $('#inSystem').textContent = NAMES[i];
    $('#inDest').hidden = wormhole;
    $('#inDest').setAttribute('aria-label', 'Set Destination to ' + NAMES[i]);
    $('#inDestNote').hidden = !wormhole;
    $('#inList').querySelectorAll('[data-i]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.i) === i)));
    const galaxy = window.AnoikisGalaxy;
    if (galaxy && !wormhole) {
      if (!galaxy.on()) document.getElementById('btnGalaxy')?.click();
      setTimeout(() => galaxy.follow(G.id[i]), 80);
    }
  }

  function render(){
    renderSrc();
    distances();
    const meta = document.getElementById('intelMeta');
    if (meta) meta.textContent = !st.on ? 'alarm off' : !timer ? 'off' : st.chans.length ? (Date.now() - lastAlarm < 120000 ? '🚨 ALARM' : '● ' + st.chans.length + ' chan') : 'no channel';
    if (timer && !st.chans.length) status('Tick the intel channels to watch.');
    else if (timer) status((originLbl ? `Distances from ${originLbl}.` : 'Your position is unknown: log in with EVE to get distances.') + (st.on && st.sound && !audioOk() ? ' · Click once anywhere on the page to allow the siren.' : ''));
    const reportHtml = reports.map(r => {
      const dl = r.inCh ? 'chain' : r.d == null ? '?' : r.d === 0 ? (originLbl === 'your chain exits' ? 'exit' : 'here') : r.d + ' j';
      return `<div class="in-row${r.alarm ? ' al' : ''}${r.clear ? ' cl' : ''}${r.old ? ' old' : ''}">
        <span class="d">${dl}</span>
        <span class="m"><span class="in-systems">${[r.i, ...r.sys.filter(i => i !== r.i)].map(i => `<button type="button" class="in-system" data-i="${i}" aria-pressed="${selectedSystem === i}" style="color:${secCol(i)}">${esc(NAMES[i])}</button>`).join('')}</span>${r.ships.length ? `<span class="sh">${r.ships.map(esc).join(', ')}</span>` : ''}<small>${esc(r.ch)} · ${esc(r.who)} · ${ago(r.t)}</small></span>
        <span class="x" title="${esc(r.text)}">${esc(r.text)}</span></div>`; }).join('') || (timer && st.chans.length ? '<span class="empty">Waiting for intel…</span>' : '');
    if (reportHtml !== previousReports) {
      const active = $('#inList').contains(document.activeElement) ? document.activeElement?.dataset.i : null;
      $('#inList').innerHTML = reportHtml;
      if (active != null) $('#inList').querySelector('[data-i="' + active + '"]')?.focus({preventScroll:true});
      previousReports = reportHtml;
    }
  }
  box.addEventListener('click', e => {
    if (e.target.closest('#inPick')){ pick(); return; }
    if (e.target.closest('#inResume')){ resume(); return; }
    if (e.target.closest('#inTest')){ unlockAudio(); const s = st.sound; st.sound = true; beep(); st.sound = s; return; }
    if (e.target.closest('#inDest')) {
      if (selectedSystem !== null && !isWh(selectedSystem)) B()?.dest(G.id[selectedSystem]);
      return;
    }
    const system = e.target.closest('.in-system');
    if (system) selectIntelSystem(Number(system.dataset.i));
  });
  box.addEventListener('change', e => {
    const x = e.target;
    if (x === durationInput) {
      durationInput.value = B()?.saveAlarmSeconds('intel', durationInput.valueAsNumber) ?? 15;
      return;
    }
    if (x === rin){ const v = Math.round(Number(rin.value)); st.range = v >= 0 ? Math.min(30, v) : st.range; rin.value = st.range; reports.forEach(r => r.alarm = !r.clear && r.d != null && r.d <= st.range); }
    else if (x === sin){ st.sound = sin.checked; if (st.sound) unlockAudio(); }
    else if (x === nin){ if (nin.checked && Notification.permission !== 'granted'){ Notification.requestPermission().then(pm => { st.notify = pm === 'granted'; nin.checked = st.notify; save(); render(); if (!st.notify) status('Notifications are blocked: allow them for this site in the browser (padlock left of the address).'); }); return; } st.notify = nin.checked; }
    else if (x.dataset.ch){ const ch = x.dataset.ch; st.chans = x.checked ? [...new Set([...st.chans, ch])] : st.chans.filter(c => c !== ch); renderChans(); }
    else return;
    save(); render();
  });
  // le pilote bouge : distances et alarmes des derniers messages recalculées
  setInterval(() => {
    const prev = distSig, d = distances();
    if (prev !== distSig) reports.forEach(r => { r.inCh = chainSet.has(r.i); r.d = r.inCh ? 0 : (d.has(r.i) ? d.get(r.i) : null); r.alarm = !r.clear && r.d != null && r.d <= st.range; });
    render(); }, 5000);
  loadShips();
  // dossier déjà choisi : on le retrouve (le navigateur redemandera l'autorisation d'un clic)
  (async () => {
    if (!supported) return render();
    try{ dir = await idb('readonly', s => s.get('dir')) || null; }catch(e){}
    if (dir){ try{ if (await dir.queryPermission({ mode:'read' }) === 'granted'){ await scan(true); start(); return; } }catch(e){} }
    render();
  })();
  window.AnoikisIntel = Object.freeze({ _feed:(ch, line) => handle(ch, line, false), _unlock:unlockAudio });   // tests
})();
