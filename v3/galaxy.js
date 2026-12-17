/* =====================================================================
   ANOIKIS TRAVELER · VUE GALAXIE (New Eden complet, positions réelles)
   - Tous les systèmes connus (données SDE de CCP, fichier galaxy-data.js)
   - Vue d'ensemble dézoomée au départ, zoom molette / pincement, glisser
   - Bouton 3D : la même carte en relief (vraie hauteur des systèmes),
     rotation à la souris ; la vue 2D est la caméra 3D vue du dessus
   - Superpose la chaîne (systèmes + trous de ver) et la position du pilote
   Les cartes de chaîne (2D / 3D) ne sont pas modifiées.
   ===================================================================== */
(function(){
  'use strict';
  const G = window.ANOIKIS_GALAXY;
  const wrap = document.getElementById('mapwrap');
  if (!G || !wrap) return;
  const B = () => window.AnoikisBridge || null;
  const KEY = 'anoikis.galaxy.v1';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = { get(){ try{ return JSON.parse(localStorage.getItem(KEY)) || {}; }catch(e){ return {}; } },
                  set(v){ try{ localStorage.setItem(KEY, JSON.stringify(Object.assign(store.get(), v))); }catch(e){} } };

  /* ---------- Données ---------- */
  const N = G.id.length, X = G.x, Y = G.y, SEC = G.sec, REG = G.r, IDS = G.id;
  const VEX = 1.5;                                  // relief accentué ×1,5 en 3D (la vue plate n'utilise pas la hauteur)
  const HH = (G.h || new Array(N).fill(0)).map(v => v * VEX);   // hauteur réelle × VEX (même unité que x / y)
  const NAMES = G.n.split('|');
  const REGIONS = G.regions.map(r => ({ name:r[0], x:r[1], y:r[2], wh:!!r[3], id:r[4], n:0, h:0 }));
  const byId = new Map(), byName = new Map();
  for (let i = 0; i < N; i++){ byId.set(String(IDS[i]), i); byName.set(NAMES[i].toLowerCase(), i); }
  for (let i = 0; i < N; i++){ const R = REGIONS[REG[i]]; R.n++; R.h += HH[i]; }
  for (const R of REGIONS) R.h = R.n ? R.h / R.n : 0;
  const REG_ORDER = REGIONS.slice().sort((a, b) => b.n - a.n);
  const WH_CLASS = { A:'C1', B:'C2', C:'C3', D:'C4', E:'C5', F:'C6', G:'Thera', H:'C13', K:'Drifter' };
  // couleurs des liaisons (variables CSS de la carte, modifiables dans Legend ⚙) ; vert / orange / rouge = liaison k-space selon la sécurité
  const LKC = {}, lkVar = (k, d) => (k in LKC) ? LKC[k] : (LKC[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim() || d);
  const LK_SEC = { HS:0, LS:1, NS:2, POCH:2 }, LK_DEF = { hs:'#4fc36b', ls:'#e0a43a', ns:'#e05a4f' };
  // k-space ↔ k-space : la plus basse des deux ; W-space (Thera compris) ↔ k-space : la sortie ; Turnur ↔ k-space : la sortie (comme Thera)
  const secLk = (ca, cb, ia, ib) => {
    let x = LK_SEC[ca], y = LK_SEC[cb];
    if (String(ia) === '30002086' && y != null) x = null;
    if (String(ib) === '30002086' && x != null) y = null;
    if (x == null && y == null) return null;
    const k = ['hs', 'ls', 'ns'][Math.max(x ?? -1, y ?? -1)]; return lkVar('lk-' + k, LK_DEF[k]);
  };
  // liaison / sortie en fin de vie (EOL) : clignote (fixe à mi-éclat si l'animation est réduite)
  const eolBlink = () => reduced ? 0.55 : 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(performance.now() / 1000 * 2 * Math.PI));
  const exitLk = cls => secLk(cls, cls) || '#ffcf8a';   // couleur d'une sortie k-space
  // The SVG map reads these variables directly. Canvas needs their resolved colours.
  const CLS_COL = {};
  function readPalette(){
    const css = getComputedStyle(document.documentElement);
    for (const key of Object.keys(CLASS)){
      if (key !== '?') CLS_COL[key] = css.getPropertyValue('--' + key.toLowerCase()).trim();
    }
  }
  readPalette();
  const secRound = displaySecurity;
  const whClass = i => { const m = /^([A-K])-R\d/.exec(REGIONS[REG[i]].name); return m ? WH_CLASS[m[1]] : null; };
  const isPoch = i => REGIONS[REG[i]].name === 'Pochven';
  /* Couleur des systèmes k-space : selon leur sécurité, ou gris pour tous (bouton SEC, gardé dans ce navigateur) */
  const GREY_K = '#7d8696';
  let greyK = false;
  const systemClass = Array.from({length:N}, (_,i) => classify(REGIONS[REG[i]].name,SEC[i]));
  const colorOf = i => greyK && !REGIONS[REG[i]].wh ? GREY_K : (CLS_COL[systemClass[i]] || '#9aa6b8');
  const COL = new Array(N); for (let i = 0; i < N; i++) COL[i] = colorOf(i);
  const secLabel = i => REGIONS[REG[i]].wh ? whClass(i) : (isPoch(i) ? 'Pochven' : secRound(SEC[i]).toFixed(1));
  const HUBS = ['Jita','Amarr','Dodixie','Rens','Hek','Thera','Turnur'];
  const HUB_IDX = HUBS.map(n => byName.get(n.toLowerCase())).filter(i => i != null);

  // Limites du monde, centre du k-space, hauteur moyenne
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, kx = 0, ky = 0, kh = 0, kn = 0;
  for (let i = 0; i < N; i++){
    if (X[i] < minX) minX = X[i]; if (X[i] > maxX) maxX = X[i]; if (Y[i] < minY) minY = Y[i]; if (Y[i] > maxY) maxY = Y[i];
    if (!REGIONS[REG[i]].wh){ kx += X[i]; ky += Y[i]; kh += HH[i]; kn++; }
  }
  kx /= kn; ky /= kn; kh /= kn;
  const ISWH = new Uint8Array(N); for (let i = 0; i < N; i++) ISWH[i] = REGIONS[REG[i]].wh ? 1 : 0;
  const theraIndex = byName.get('thera'), turnurIndex = byName.get('turnur');
  const isHubSys = i => i === theraIndex || (turnurIndex != null && i === turnurIndex);   // Thera et Turnur : même icône, jamais estompés
  let kMinX = Infinity, kMaxX = -Infinity, kMinY = Infinity, kMaxY = -Infinity;
  for (let i = 0; i < N; i++) if (!ISWH[i]){ kMinX = Math.min(kMinX, X[i]); kMaxX = Math.max(kMaxX, X[i]); kMinY = Math.min(kMinY, Y[i]); kMaxY = Math.max(kMaxY, Y[i]); }

  /* ---------- Interface ---------- */
  const cv = document.createElement('canvas');
  cv.id = 'galaxy'; cv.tabIndex = 0; cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Map of New Eden: every system at its real position. Drag to pan (or rotate in 3D), wheel or pinch to zoom.');
  wrap.insertBefore(cv, wrap.querySelector('#killAlarm'));
  const ctx = cv.getContext('2d');
  /* Bouton « Aa » : masque seulement les noms de la carte de fond (régions, systèmes, hubs de commerce).
     Tout ce que l'on y fait afficher reste : chaînes, sorties, routes, kills, joueurs, Thera / Turnur, panneaux. */
  let noText = false, keepOn = 0;
  let kDim = Math.max(0.1, Math.min(1, Number(store.get().kDim) || 1));   // éclat du k-space (curseur ☀), les WH ne changent pas
  const keepText = fn => { keepOn++; try{ fn(); } finally{ keepOn--; } };

  const hud = document.createElement('div');
  hud.className = 'gx-hud'; hud.hidden = true;
  hud.innerHTML = `
    <div class="gx-top">
      <form class="gx-find" autocomplete="off"><input id="gxFind" placeholder="Find a system…" aria-label="Find a system in New Eden" list="gxList"><button type="submit">Go</button><datalist id="gxList"></datalist></form>
      <button type="button" id="gx3d" class="gx-3d" aria-pressed="false" title="Show New Eden in relief (real system heights)">3D</button>
      <button type="button" id="gxSov" hidden class="gx-3d" title="Sovereignty volumes and estimated coalitions" aria-pressed="false">SOV</button>
      <button type="button" id="gxSec" class="gx-3d" aria-pressed="true" title="K-space systems: coloured by security status, or all grey">SEC</button>
      <button type="button" id="btnJb" class="gx-jb" aria-pressed="false">🌉 JB</button>
      <button type="button" id="gxTxt" class="gx-3d" aria-pressed="true" title="Hide region and system names of the map (your chains, routes, kills and pilots stay)">Aa</button>
      <label class="gx-kdim gx-jdc" id="gxJdcL" hidden title="Blue halos mark systems within jump range where a cyno can be lit. Choose your Jump Drive Calibration level, or Off.">◯ Jump<select id="gxJdc" aria-label="Jump range"><option value="off">Off</option><option value="5">JDC V</option><option value="4">JDC IV</option><option value="3">JDC III</option><option value="2">JDC II</option><option value="1">JDC I</option><option value="0">JDC 0</option></select></label>
      <label class="gx-kdim" title="Brightness of k-space systems, gates, names and kills. Wormholes, your chain, Thera and routes stay bright.">☀<input type="range" id="gxKDim" min="10" max="100" step="5" aria-label="Brightness of k-space systems"><output id="gxKDimV"></output></label>
    </div>
    <div class="gx-route" id="gxRoute" hidden>
      <div class="gx-rh"><b>▶ Route</b><span id="gxRtTxt"></span></div>
      <div class="gx-rsub" id="gxRtSub"></div>
      <div class="gx-rb"><button type="button" id="gxRtDim" aria-pressed="true" title="Dim the rest of the galaxy, or keep it as it is">◐ Dim galaxy</button><button type="button" id="gxRtFit" title="Fit the route on screen">⤢ Fit</button><button type="button" id="gxRtX" title="Hide the route">✕</button></div>
    </div>
    <div class="gx-chains" id="gxChains" hidden>
      <button type="button" class="gx-chh" id="gxChHead" aria-expanded="true" aria-controls="gxChBody">Wormhole chains <span id="gxChCount"></span><span class="chev" aria-hidden="true">▾</span></button>
      <div class="gx-chb" id="gxChBody"></div>
    </div>
    <div class="gx-chains gx-kills" id="gxKills">
      <button type="button" class="gx-chh" id="gxKHead" aria-expanded="true" aria-controls="gxKBody">☠ Live kills <span id="gxKCount"></span><span class="chev" aria-hidden="true">▾</span></button>
      <div class="gx-chb gx-kb" id="gxKBody">
        <label class="gx-all"><input type="checkbox" id="gxKOn"> Show zKillboard kills live</label>
        <div class="gx-krange" role="group" aria-label="Range from your position" id="gxKRange"></div>
        <label class="gx-all"><input type="checkbox" id="gxKChain"> Always show kills in my chain (W-space too)</label>
        <label class="gx-all"><input type="checkbox" id="gxKNpc"> Include kills by NPCs</label>
        <label class="gx-all gx-kwin">Show each kill on the map for <input type="number" id="gxKWin" min="1" max="120" step="1" inputmode="numeric" aria-label="Minutes a kill stays on the map"> minutes</label>
        <div class="gx-kst" id="gxKSt"></div>
        <div class="gx-klist" id="gxKList"></div>
      </div>
    </div>
    <div class="gx-card" id="gxCard" hidden></div>`;
  wrap.appendChild(hud);
  const legend = document.createElement('div');
  legend.className = 'gx-legend'; legend.hidden = true;
  legend.innerHTML = `<span class="gx-sec"><i style="background:var(--hs)"></i><b>HS</b><i style="background:var(--ls)"></i><b>LS</b><i style="background:var(--ns)"></i><b>NS</b></span>
    <span class="gx-key"><i class="k-chain"></i>Your chain</span><span class="gx-key"><i class="k-me"></i>You</span>
    <span class="gx-key" id="gxJbKey" hidden><i class="k-jb"></i><span id="gxJbTxt">Jump bridges</span><button type="button" class="gx-jbr" id="gxJbReload" title="Read your jump bridges again from EVE" aria-label="Reload jump bridges">⟳</button></span>
    <span class="gx-help" id="gxHelp">Drag: pan · Wheel: zoom</span>`;
  wrap.appendChild(legend);
  const tip = document.createElement('div'); tip.className = 'gx-tip'; tip.hidden = true; wrap.appendChild(tip);

  /* ---------- Jump bridges (lus par la carte via ESI : window.AnoikisBridge.jumpBridges) ---------- */
  let JB = [];   // [{ a, b, ia, ib, an, bn, label }] avec les index de la galaxie
  function readJb(){
    const b = B(), list = (b && b.jumpBridges) ? b.jumpBridges() : [];
    JB = list.map(j => ({ ...j, ia:byId.get(String(j.a)), ib:byId.get(String(j.b)) })).filter(j => j.ia != null && j.ib != null);
    const st = (b && b.jbState) ? b.jbState() : { on:false };
    legend.querySelector('#gxJbKey').hidden = !st.on;
    legend.querySelector('#gxJbTxt').textContent = st.busy ? 'Jump bridges: reading…' : `Jump bridges · ${JB.length}`;
    if (b && b.renderJb) b.renderJb();
  }
  const jbOf = i => JB.filter(j => j.ia === i || j.ib === i).map(j => j.ia === i ? j.ib : j.ia);
  hud.querySelector('#btnJb').addEventListener('click', () => { const b = B(); if (b && b.toggleJb) b.toggleJb(); });
  legend.querySelector('#gxJbReload').addEventListener('click', () => { const b = B(); if (b && b.reloadJb) b.reloadJb(); });
  window.addEventListener('anoikis:jb', () => { readJb(); if (selected >= 0 && !card.hidden) showCard(selected); else draw(); });

  const btn = document.getElementById('btnGalaxy');

  /* ---------- Caméra (une seule : la 2D est la 3D vue du dessus, sans perspective) ---------- */
  const TOP = Math.PI / 2, P3 = 0.95, DIST = 9000;
  let W = 0, H = 0, DPR = 1;
  const cam = { x:(minX + maxX) / 2, y:(minY + maxY) / 2, h:0, k:0.05, yaw:0, pitch:TOP, ps:0 };
  let kFit = 0.05, anim = null, mode3d = false;
  const t3 = () => Math.max(0, Math.min(1, (TOP - Math.abs(cam.pitch)) / (TOP - P3), cam.ps));   // 0 = plat, 1 = relief complet (dessus ou dessous)
  let cy_ = 1, sy_ = 0, cp_ = 0, sp_ = 1;
  function camPrep(){ cy_ = Math.cos(cam.yaw); sy_ = Math.sin(cam.yaw); cp_ = Math.cos(cam.pitch); sp_ = Math.sin(cam.pitch); }
  // Projection d'un point du monde : renvoie [sx, sy, échelle] (échelle 0 = derrière la caméra)
  function proj(wx, wy, wh){
    const px = wx - cam.x, py = wy - cam.y, ph = wh - cam.h;
    const x1 = px * cy_ - py * sy_, y1 = px * sy_ + py * cy_;
    const v = y1 * sp_ - ph * cp_, depth = y1 * cp_ + ph * sp_;
    const q = 1 - cam.ps * depth / DIST;
    if (q < 0.08) return [0, 0, 0];
    const f = 1 / q;
    return [W / 2 + x1 * cam.k * f, H / 2 + v * cam.k * f, f];
  }
  const flat = () => cam.ps < 0.001 && Math.abs(cam.pitch - TOP) < 0.001 && Math.abs(cam.yaw) < 0.001;
  const toWorld = (sx, sy) => [(sx - W / 2) / cam.k + cam.x, (sy - H / 2) / cam.k + cam.y];   // vue plate uniquement
  const clampK = k => Math.max(kFit * 0.5, Math.min(kFit * 90, k));
  // Ancrage calculé une fois dans les coordonnées de New Eden, indépendamment de la caméra.
  const theraAnchor = (() => {
    const cx = (kMinX + kMaxX) / 2, cy = (kMinY + kMaxY) / 2;
    const height = kh + 950, maxOffset = 640, clearance = 200;
    const nearby = [];
    for (let i = 0; i < N; i++){
      if (!ISWH[i] && Math.abs(X[i] - cx) <= maxOffset + clearance && Math.abs(Y[i] - cy) <= maxOffset + clearance) nearby.push(i);
    }
    let best = [cx, cy, height], bestGap = -1;
    for (let offset = 0; offset <= maxOffset; offset += 80){
      const count = offset ? 16 : 1;
      for (let j = 0; j < count; j++){
        const angle = j * 2 * Math.PI / count;
        const x = cx + offset * Math.cos(angle), y = cy + offset * Math.sin(angle);
        let gap = Infinity;
        for (const i of nearby) gap = Math.min(gap, (X[i] - x) ** 2 + (Y[i] - y) ** 2);
        if (gap >= clearance ** 2) return [x, y, height];
        if (gap > bestGap){ bestGap = gap; best = [x, y, height]; }
      }
    }
    return best;
  })();
  function fitAll(){
    const P = panelRect(), side = P[1] > H * 0.4 ? 'bottom' : 'right';
    const aw = side === 'right' ? P[0] : W, ah = side === 'right' ? H : P[1];   // place libre pour le k-space
    const pad = 60, bw = kMaxX - kMinX, bh = kMaxY - kMinY + 300;
    kFit = Math.min(Math.max(1, aw - pad * 2) / bw, Math.max(1, ah - pad * 2) / bh);
    const cx = (kMinX + kMaxX) / 2 + (W / 2 - aw / 2) / kFit, cy = (kMinY + kMaxY) / 2 + (H / 2 - ah / 2) / kFit;
    return mode3d ? { x:cx, y:cy + 200, h:kh, k:kFit * 1.05, pitch:P3, ps:1, yaw:-0.3 }
                  : { x:cx, y:cy + 40, h:0, k:kFit, pitch:TOP, ps:0, yaw:0 };
  }
  /* Panneau W-space : fixe à l'écran (à droite, ou en bas sur petit écran) */
  // haut du widget de route (en bas de la carte) : le panneau W-space s'arrête au-dessus
  const trackTop = wr => { const t = wrap.querySelector('.rt-track'); if (!t) return Infinity; const r = t.getBoundingClientRect(); return r.height ? r.top - wr.top : Infinity; };
  function panelRect(){
    if (!shownChains().length) return [W, 34, 0, 0];   // aucune chaîne cochée : pas de panneau W-space, la galaxie prend toute la place
    if (W < 720){
      const ka = wrap.querySelector('#killAlarm'), kh2 = ka && ka.childElementCount ? ka.getBoundingClientRect().height + 16 : 10;
      const top = Math.round(H * 0.5); return [10, top, W - 20, Math.max(120, H - top - kh2)];
    }
    const pw = Math.round(Math.max(270, Math.min(430, W * 0.34)));
    let top = 34;
    const ka = wrap.querySelector('#killAlarm'), wr = wrap.getBoundingClientRect();
    if (ka && ka.childElementCount){ const r = ka.getBoundingClientRect(); if (r.height) top = Math.max(top, r.bottom - wr.top + 10); }
    const hc = wrap.querySelector('.hudctl'), bottom = Math.min(hc ? hc.getBoundingClientRect().top - wr.top - 12 : H - 60, trackTop(wr) - 10);
    return [W - pw - 16, top, pw, Math.max(160, bottom - top)];
  }
  function flyTo(t, ms = 650){
    const tt = { ...t }; if (tt.k != null) tt.k = clampK(tt.k);
    if (reduced || ms <= 0){ Object.assign(cam, tt); anim = null; draw(); return; }
    const s = { ...cam }, t0 = performance.now(), e = u => 1 - Math.pow(1 - u, 3);
    if (tt.yaw != null){ let d = tt.yaw - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); tt.yaw = s.yaw + d; }
    anim = now => {
      const u = Math.min(1, (now - t0) / ms), v = e(u);
      for (const key of ['x', 'y', 'h', 'yaw', 'pitch', 'ps']) if (tt[key] != null) cam[key] = s[key] + (tt[key] - s[key]) * v;
      if (tt.k != null) cam.k = Math.exp(Math.log(s.k) + (Math.log(tt.k) - Math.log(s.k)) * v);   // zoom logarithmique
      if (u >= 1) anim = null;
    };
    kick();
  }
  function zoomAround(f, sx, sy){
    if (!flat()){
      // 3D : le point visé (sur le plan du pivot, face à la caméra) reste sous le pointeur ; le pivot glisse dans ce plan.
      camPrep(); const k0 = cam.k; cam.k = clampK(cam.k * f);
      const c = 1 / k0 - 1 / cam.k, x1 = (sx - W / 2) * c, v = (sy - H / 2) * c, y1 = v * sp_;
      cam.x += x1 * cy_ + y1 * sy_; cam.y += -x1 * sy_ + y1 * cy_; cam.h += -v * cp_;
      anim = null; draw(); return;
    }
    const [wx, wy] = toWorld(sx, sy);
    cam.k = clampK(cam.k * f);
    cam.x = wx - (sx - W / 2) / cam.k; cam.y = wy - (sy - H / 2) / cam.k;
    anim = null; draw();
  }
  function setMode(d3, ms){
    mode3d = d3; sov?.set3d(d3); store.set({ d3 });
    const b = hud.querySelector('#gx3d'); b.setAttribute('aria-pressed', String(d3)); b.textContent = d3 ? '2D' : '3D';
    b.title = d3 ? 'Back to the flat map' : 'Show New Eden in relief (real system heights)';
    legend.querySelector('#gxHelp').textContent = d3 ? 'Drag: rotate · Shift or right-drag: pan · Wheel: zoom' : 'Drag: pan · Wheel: zoom';
    flyTo(d3 ? { pitch:P3, ps:1, yaw:cam.yaw || -0.3, h:selected >= 0 ? HH[selected] : kh, k:cam.k * 1.05 }
             : { pitch:TOP, ps:0, yaw:0, h:0 }, ms == null ? 900 : ms);
  }

  /* ---------- Nébuleuse pré-calculée (vue plate) ---------- */
  let neb = null;
  const SHOW_NEBULA = false;   // halo flou derrière les régions : retiré à la demande
  function buildNebula(){
    const S = 1024, sc = S / (maxX - minX + 1600), oc = document.createElement('canvas');
    oc.width = S; oc.height = Math.ceil((maxY - minY + 1600) * sc);
    const o = oc.getContext('2d'); o.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++){
      if (ISWH[i]) continue;
      const px = (X[i] - minX + 800) * sc, py = (Y[i] - minY + 800) * sc, r = (REGIONS[REG[i]].wh ? 70 : 120) * sc;
      const g = o.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, hexA(COL[i], 0.08)); g.addColorStop(1, hexA(COL[i], 0));
      o.fillStyle = g; o.fillRect(px - r, py - r, r * 2, r * 2);
    }
    neb = { c:oc, sc, ox:minX - 800, oy:minY - 800 };
  }
  function hexA(h, a){ const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

  /* ---------- Superposition : chaîne et pilotes ---------- */
  let overlay = { kwh:[], chain:[], me:-1, meId:null, pilots:[], chains:[], entrances:new Map(), nodes:{}, sig:'' };
  const J_CLS = new Set(['C1','C2','C3','C4','C5','C6','THERA','C13','DRIFT']);
  addEventListener('anoikis:colors', () => {
    for (const k in LKC) delete LKC[k];
    readPalette();
    refreshSystemColours();
  });
  const CLS_LBL = { THERA:'Thera', DRIFT:'Drifter', POCH:'Pochven' };
  function chainIndex(node, id){
    if (byId.has(String(id))) return byId.get(String(id));
    if (node && node.name && byName.has(String(node.name).toLowerCase())) return byName.get(String(node.name).toLowerCase());
    return -1;
  }
  const isJn = n => !!n && J_CLS.has(n.cls);
  /* Une « chaîne » = un groupe de systèmes reliés entre eux sur la carte de chaîne, qui contient au moins un système W-space.
     Sorties = systèmes k-space reliés par un trou de ver à un système W-space de ce groupe. */
  const HUB_KEY = { 31000005:'THERA', 30002086:'TURNUR' };
  const plainName = n => String((n && n.name) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const isHubN = (n, id) => (id != null && !!HUB_KEY[id]) || (!!n && /^(thera|turnur)$/i.test(plainName(n)));
  const hubKey = (n, id) => HUB_KEY[id] || plainName(n).toUpperCase();
  /* Chaînes :
     - normales : systèmes reliés entre eux (sans passer par Thera / Turnur) avec au moins un système W-space ;
       sorties = systèmes k-space reliés par trou de ver à un système W-space de la chaîne ;
     - THERA et TURNUR : toujours des chaînes à part, avec leurs connexions directes (EVE-Scout ou saisies). */
  function buildChains(nodes, links, meId){
    const ids = Object.keys(nodes).filter(id => nodes[id]);
    const hubIds = ids.filter(id => isHubN(nodes[id], id));
    const hubSet = new Set(hubIds);
    const L = Object.values(links).filter(l => l && nodes[l.a] && nodes[l.b]);
    const adj = {}; ids.forEach(id => adj[id] = []);
    // deux chaînes ne font qu'une si elles ont un système en commun (une sortie k-space partagée) : une porte entre deux systèmes k-space ne les relie pas
    for (const l of L){ const a = String(l.a), b = String(l.b); if (hubSet.has(a) || hubSet.has(b) || l.type === 'gate') continue; adj[a].push(b); adj[b].push(a); }
    const seen = new Set(hubIds), out = [];
    for (const root of ids){
      if (seen.has(root)) continue;
      const comp = [root]; seen.add(root);
      for (let q = 0; q < comp.length; q++) for (const v of adj[comp[q]]) if (!seen.has(v)){ seen.add(v); comp.push(v); }
      const set = new Set(comp), J = comp.filter(id => isJn(nodes[id]));
      if (!J.length) continue;
      const cl = L.filter(l => set.has(String(l.a)) && set.has(String(l.b)));
      const exits = comp.filter(id => !isJn(nodes[id]) && cl.some(l => l.type !== 'gate' && ((String(l.a) === id && isJn(nodes[l.b])) || (String(l.b) === id && isJn(nodes[l.a])))));
      // liaisons vers Thera / Turnur : étiquette sur le système concerné
      const hubTags = {};
      for (const l of L){ const a = String(l.a), b = String(l.b);
        if (hubSet.has(a) && set.has(b)) (hubTags[b] = hubTags[b] || []).push(hubKey(nodes[a], a));
        if (hubSet.has(b) && set.has(a)) (hubTags[a] = hubTags[a] || []).push(hubKey(nodes[b], b)); }
      const hasMe = meId != null && set.has(String(meId));
      // un système seul, relié uniquement à Thera / Turnur, fait partie de leur chaîne (sauf si vous y êtes)
      if (comp.length === 1 && hubTags[comp[0]] && !hasMe) continue;
      const lead = hasMe && isJn(nodes[meId]) ? String(meId) : J.slice().sort((a, b) => adj[b].length - adj[a].length)[0];
      out.push({ kind:'chain', key:'', ids:comp, J, exits, links:cl, hasMe, hubTags, name:nodes[lead].name || lead });
    }
    for (const h of hubIds){
      const hl = L.filter(l => String(l.a) === h || String(l.b) === h);
      const nb = [...new Set(hl.map(l => String(l.a) === h ? String(l.b) : String(l.a)))].filter(id => !hubSet.has(id));
      const J = [h, ...nb.filter(id => isJn(nodes[id]))];
      const exits = nb.filter(id => !isJn(nodes[id]));
      const name = hubKey(nodes[h], h);
      out.push({ kind:'hub', key:name, ids:[h, ...nb], J, exits, links:hl, hasMe: meId != null && String(meId) === h, hubTags:{}, name, hubId:h });
    }
    // la vôtre d'abord, puis les plus grandes, Thera et Turnur à la fin
    return out.sort((a, b) => (b.hasMe - a.hasMe) || ((a.kind === 'hub') - (b.kind === 'hub')) || (b.J.length - a.J.length));
  }
  const GREEK = ['ALPHA','BETA','GAMMA','DELTA','EPSILON','ZETA','ETA','THETA','IOTA','KAPPA','LAMBDA','MU','NU','XI','OMICRON','PI','RHO','SIGMA','TAU','UPSILON','PHI','CHI','PSI','OMEGA'];
  const canonNames = o => JSON.stringify(Object.keys(o || {}).sort().map(k => [k, String((o[k] || {}).ids || '')]));
  function nameChains(all){
    const chains = all.filter(c => c.kind === 'chain');
    // registre partagé (dans la carte, identique pour tous) ; sinon celui de ce navigateur
    const b = B(), shared = b && b.chainNames ? b.chainNames() : null;
    let reg = shared ? Object.entries(shared).filter(([, v]) => v && v.ids).map(([n, v]) => ({ n, ids:String(v.ids).split(',') })) : (store.get().names || []);
    const used = new Set();
    // d'abord les correspondances les plus fortes (systèmes W-space en commun)
    const pairs = [];
    chains.forEach((c, ci) => reg.forEach((r, ri) => { const ov = c.J.filter(id => r.ids.includes(String(id))).length; if (ov) pairs.push([ov, ci, ri]); }));
    pairs.sort((a, b) => b[0] - a[0]);
    const takenC = new Set(), takenR = new Set();
    for (const [, ci, ri] of pairs){ if (takenC.has(ci) || takenR.has(ri) || used.has(reg[ri].n)) continue; chains[ci].key = reg[ri].n; used.add(reg[ri].n); takenC.add(ci); takenR.add(ri); }
    // nouvelles chaînes : premier nom grec libre
    const pool = [...GREEK, ...GREEK.map(g => g + '-2'), ...GREEK.map(g => g + '-3')];
    chains.forEach((c, ci) => { if (takenC.has(ci)) return; c.key = pool.find(n => !used.has(n)) || ('CHAIN-' + ci); used.add(c.key); });
    // mémorise (les noms d'anciennes chaînes disparues restent pour pouvoir revenir, sauf si réutilisés)
    reg = reg.filter(r => !used.has(r.n)).concat(chains.map(c => ({ n:c.key, ids:c.J.map(String) }))).slice(-60);
    store.set({ names:reg });
    // écrit dans la carte partagée si quelque chose a changé (seulement pour ceux qui peuvent la modifier)
    const obj = {}; for (const r of reg) obj[r.n] = { ids:r.ids.join(',') };
    if (b && b.saveChainNames && canonNames(obj) !== canonNames(shared)) b.saveChainNames(obj);
    return all;
  }
  function chainEntrances(chains, idx, nodes){
    const entrances = new Map(), counted = new Set();
    for (const chain of chains){
      if (chain.kind === 'hub') continue;
      const exits = new Set(chain.exits);
      for (const link of chain.links){
        if (link.type === 'gate' || counted.has(link)) continue;
        const a = String(link.a), b = String(link.b);
        const system = exits.has(a) ? a : exits.has(b) ? b : null;
        if (system === null) continue;
        const index = idx[system];
        if (index == null || index < 0 || ISWH[index]) continue;
        counted.add(link);
        const destination = system === a ? b : a;
        if (!entrances.has(index)) entrances.set(index, []);
        entrances.get(index).push(nodes[destination].cls);
      }
    }
    return entrances;
  }
  function readOverlay(){
    const b = B(); if (!b) return false;
    const nodes = b.chain() || {}, links = b.links() || {}, pilots = b.pilots() || {}, meId = b.me();
    const sig = JSON.stringify([b.overviewScope?.() || null, Object.keys(nodes).length, Object.values(links).map(l => l && [l.a, l.b, l.mass, l.eol, l.type]), meId, Object.values(pilots).map(p => p && p.sys),
      Object.values(nodes).map(n => n && [n.x, n.y, n.cls]), canonNames(b.chainNames ? b.chainNames() : null)]);
    if (sig === overlay.sig) return false;
    const idx = {}; const chain = [];
    for (const [id, n] of Object.entries(nodes)){ if (!n) continue; const i = chainIndex(n, id); idx[id] = i; if (i >= 0) chain.push(i); }
    const ps = [];
    for (const p of Object.values(pilots)){ if (!p || p.sys == null) continue; const i = idx[p.sys] ?? chainIndex(nodes[p.sys], p.sys); ps.push([i, p.name || '', String(p.sys)]); }
    const chains = nameChains(buildChains(nodes, links, meId));
    // trous de ver entre deux systèmes k-space (ex. HS → HS) : aucune chaîne W-space ne les montre, ils sont tracés directement sur la galaxie
    const kwh = [];
    for (const l of Object.values(links)){
      if (!l || l.type === 'gate' || l.src === 'eve-scout') continue;
      const na = nodes[l.a], nb = nodes[l.b]; if (!na || !nb || isJn(na) || isJn(nb) || isHubN(na, String(l.a)) || isHubN(nb, String(l.b))) continue;
      const ia = idx[l.a] ?? chainIndex(na, l.a), ib = idx[l.b] ?? chainIndex(nb, l.b); if (ia >= 0 && ib >= 0) kwh.push({ ia, ib, l });
    }
    overlay = { kwh, chain, idx, me: meId != null ? (idx[meId] ?? chainIndex(nodes[meId], meId)) : -1, meId: meId != null ? String(meId) : null, pilots:ps, nodes, chains, entrances:chainEntrances(chains, idx, nodes), sig };
    renderChainList();
    return true;
  }
  /* Chaînes à afficher : mémorisées dans le navigateur. Par défaut : la vôtre (ou la première). */
  const overviewChainPrefs = new Map();
  function chainPrefs(){
    const scope = B()?.overviewScope?.();
    return scope ? overviewChainPrefs.get(scope) || { all:true } : store.get().chains;
  }
  function saveChainPrefs(prefs){
    const scope = B()?.overviewScope?.();
    if (scope) overviewChainPrefs.set(scope, prefs);
    else store.set({ chains:prefs });
  }
  const hubChainKeys = new Set(['THERA', 'TURNUR']);
  const enabledHubChains = new Set();
  function chainSel(){
    const prefs = chainPrefs();
    const regular = overlay.chains.filter(c => !hubChainKeys.has(c.key));
    const mine = regular.find(c => c.hasMe);
    let selected;
    if (prefs?.all) selected = new Set(regular.map(c => c.key));
    else if (Array.isArray(prefs?.keys)){
      selected = new Set(prefs.keys.filter(key => !hubChainKeys.has(key)));
      if (mine && B()?.follow?.() && prefs.skipMe !== mine.key) selected.add(mine.key);
    }else{
      const first = mine || regular[0];
      selected = new Set(first ? [first.key] : []);
    }
    for (const key of enabledHubChains) selected.add(key);
    return selected;
  }
  function showChain(key){
    if (hubChainKeys.has(key)){ enabledHubChains.add(key); return; }
    const selected = chainSel();
    if (selected.has(key)) return;
    selected.add(key);
    const previous = chainPrefs()?.skipMe;
    saveChainPrefs({ keys:[...selected].filter(id => !hubChainKeys.has(id)), skipMe:previous === key ? null : previous });
  }
  const shownChains = () => { const s = chainSel(); return overlay.chains.filter(c => s.has(c.key)); };
  /* Panneau W-space : par défaut toutes les chaînes cochées sur une seule page (Thera et Turnur gardent leur case) ;
     « Separate » : une case par chaîne (ALPHA, BETA…). Choix gardé dans ce navigateur (merge). */
  const MERGE_KEY = 'ALL';
  let mergePref = store.get().merge !== false;   // lu une fois : le panneau est redessiné à chaque image
  const mergeOn = () => mergePref;
  function panelChains(list = shownChains()){
    const reg = list.filter(c => c.kind === 'chain');
    if (!mergeOn() || reg.length < 2) return list;
    const m = { kind:'chain', key:MERGE_KEY, parts:reg, ids:[], J:[], exits:[], links:[], hubTags:{}, hasMe:reg.some(c => c.hasMe), name:reg.map(c => c.key).join(' · ') };
    for (const c of reg){ m.ids.push(...c.ids); m.J.push(...c.J); m.exits.push(...c.exits); m.links.push(...c.links);
      for (const k in c.hubTags) (m.hubTags[k] = m.hubTags[k] || []).push(...c.hubTags[k]); }
    return [m, ...list.filter(c => c.kind !== 'chain')];
  }

  /* ---------- Dessin ---------- */
  let hover = -1, selected = -1, raf = 0, on = false, focusKey = null;
  const focusChain = () => focusKey ? panelChains().find(c => c.key === focusKey) || null : null;
  const SX = new Float32Array(N), SY = new Float32Array(N), SF = new Float32Array(N), VIS = new Uint8Array(N);
  const font = (w, s) => `${w} ${s}px "Saira Condensed","Arial Narrow",sans-serif`;
  const mono = s => `500 ${s}px "IBM Plex Mono",ui-monospace,monospace`;
  const sov=window.createGalaxySov?.({hud,G,redraw:kick,dist:DIST,vex:VEX,
    focus(ids){
      if(!ids.length)return;
      const coords=[X,Y,HH].map(a=>ids.map(i=>a[i]));
      const [x,y,h]=coords.map(a=>(Math.min(...a)+Math.max(...a))/2);
      const radius=Math.max(300,...ids.map(i=>Math.hypot(X[i]-x,Y[i]-y,HH[i]-h)))+175;
      flyTo({x,y,h,k:clampK(Math.min(W,H)*.39/radius),ps:1});
    }});
  function kick(){ if (!raf && on) raf = requestAnimationFrame(frame); }
  function frame(now){
    raf = 0;
    if (anim) anim(now);
    draw(now);
    // animation continue uniquement si besoin (vol de caméra, pulsation de « vous »)
    if (on && (anim || (!reduced && (routeSt || overlay.me >= 0 || overlay.kwh.length || ALERTS.size || lkFresh() || lkHeavy().length || focusChain() || (overlay.entrances.size || shownChains().some(c => c.exits.length || c.links.some(l => l && l.eol)))) && document.visibilityState === 'visible'))) raf = requestAnimationFrame(frame);
  }
  function setLS(c, v){ if ('letterSpacing' in c) c.letterSpacing = v; }
  function draw(now = performance.now()){
    if (!on || !W) return;
    camPrep();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const k = cam.k, z = k / kFit, T = t3();
    const SHOWN = shownChains(), hubs = SHOWN.filter(c => c.kind === 'hub');
    const showThera = hubs.some(c => c.key === 'THERA');
    // Projection de tous les systèmes une fois par image
    for (let i = 0; i < N; i++){
      const p = i === theraIndex ? [0, 0, 0] : proj(X[i], Y[i], HH[i]); SX[i] = p[0]; SY[i] = p[1]; SF[i] = p[2];
      VIS[i] = !ISWH[i] && p[2] > 0 && p[0] > -40 && p[0] < W + 40 && p[1] > -40 && p[1] < H + 40 ? 1 : 0;
    }
    // Thera : toujours à son point fixe (même quand sa chaîne n'est pas cochée), pour qu'une route qui y passe se voie
    if (theraIndex != null){
      const [x, y, depth] = proj(...theraAnchor);
      SX[theraIndex] = x; SY[theraIndex] = y; SF[theraIndex] = depth;
      VIS[theraIndex] = depth > 0 && x > -40 && x < W + 40 && y > -40 && y < H + 40 ? 1 : 0;
    }
    const placed = []; placedBoxes = [];
    // les panneaux posés sur la carte sont réservés : aucun nom ni étiquette ne s'y cache
    { const wr = wrap.getBoundingClientRect();
      for (const el of [hud, legend, wrap.querySelector('.hudctl'), wrap.querySelector('#killAlarm')]){
        if (!el || el.hidden) continue; const r = el.getBoundingClientRect(); if (r.width && r.height) placed.push([r.left - wr.left - 4, r.top - wr.top - 4, r.width + 8, r.height + 8]);
      }
      placed.push(expandedChain() ? expandedRect() : panelRect()); }
    const room = (x, y, w, h, force) => { if (!force) for (const q of placed) if (x < q[0] + q[2] && x + w > q[0] && y < q[1] + q[3] && y + h > q[1]) return false; placed.push([x, y, w, h]); return true; };

    const FC = focusChain(), DIM = FC ? 0.09 : 1;   // chaîne sélectionnée : le reste de la carte est très estompé
    const sovOn=mode3d && sov?.visible();
    // 1. nébuleuse (vue plate) / plan galactique (relief)
    if (SHOW_NEBULA && neb && T < 0.98){
      const s = k / neb.sc, a = Math.max(0.25, Math.min(1, 1.6 - z * 0.08)) * (1 - T) * DIM;
      const o = proj(neb.ox, neb.oy, 0);
      if (a > 0.01 && o[2]){ ctx.globalAlpha = a; ctx.drawImage(neb.c, o[0], o[1], neb.c.width * s, neb.c.height * s); ctx.globalAlpha = 1; }
    }
    if (T > 0.02){
      ctx.save(); ctx.lineWidth = 1; ctx.strokeStyle = `rgba(56,200,255,${0.13 * T})`;
      for (let rr = 1000; rr <= 6000; rr += 1000){
        ctx.beginPath(); let first = true;
        for (let a = 0; a <= 64; a++){ const ang = a / 64 * 6.2832, p = proj(kx + Math.cos(ang) * rr, ky + Math.sin(ang) * rr, 0); if (!p[2]){ first = true; continue; } first ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); first = false; }
        ctx.stroke();
      }
      ctx.beginPath();
      for (let a = 0; a < 12; a++){ const ang = a / 12 * 6.2832, p0 = proj(kx, ky, 0), p1 = proj(kx + Math.cos(ang) * 6000, ky + Math.sin(ang) * 6000, 0); if (p0[2] && p1[2]){ ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); } }
      ctx.stroke(); ctx.restore();
    }
    ctx.globalAlpha = DIM * kDim;   // curseur ☀ : k-space estompé (portails, systèmes, noms), les WH gardent leur éclat
    if(sovOn){
      sov.draw(ctx,cam,W,H,DPR);
      ctx.globalAlpha*=.28;
    }
    // 3. portails
    ctx.lineWidth = Math.max(0.5, Math.min(2.2, 0.35 * z));
    const g = G.g, cross = [];
    ctx.beginPath(); ctx.strokeStyle = `rgba(90,140,200,${Math.min(0.55, 0.16 + z * 0.02)})`;
    for (let j = 0; j < g.length; j += 2){
      const a = g[j], b = g[j + 1];
      if ((!VIS[a] && !VIS[b]) || !SF[a] || !SF[b]) continue;
      if (REG[a] !== REG[b]){ cross.push(a, b); continue; }
      ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]);
    }
    ctx.stroke();
    ctx.beginPath(); ctx.strokeStyle = `rgba(242,167,75,${Math.min(0.5, 0.2 + z * 0.02)})`;
    for (let j = 0; j < cross.length; j += 2){ ctx.moveTo(SX[cross[j]], SY[cross[j]]); ctx.lineTo(SX[cross[j + 1]], SY[cross[j + 1]]); }
    ctx.stroke();
    // 3b. jump bridges : arcs verts en pointillé (courbés pour ne pas se confondre avec les portails)
    if (JB.length){
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = Math.max(1.1, Math.min(2.4, 0.4 * z + 0.8));
      ctx.strokeStyle = `rgba(61,220,151,${Math.min(0.95, 0.55 + z * 0.03)})`; ctx.beginPath();
      const ends = [];
      for (const j of JB){
        const a = j.ia, b = j.ib;
        if (!SF[a] || !SF[b]) continue;
        const ax = SX[a], ay = SY[a], bx = SX[b], by = SY[b];
        if (Math.max(ax, bx) < -40 || Math.min(ax, bx) > W + 40 || Math.max(ay, by) < -40 || Math.min(ay, by) > H + 40) continue;
        const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay;
        ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx - dy * 0.18, my + dx * 0.18, bx, by);
        ends.push(a, b);
      }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#3ddc97'; ctx.beginPath();
      const er = Math.max(1.6, Math.min(3.5, 0.4 * z + 1));
      for (const i of ends){ ctx.moveTo(SX[i] + er, SY[i]); ctx.arc(SX[i], SY[i], er, 0, 6.2832); }
      ctx.fill(); ctx.restore();
    }

    // 4. en relief : tiges vers le plan pour les sorties des chaînes affichées et la sélection
    if (T > 0.05){
      ctx.save(); ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.strokeStyle = `rgba(242,167,75,${0.55 * T})`;
      const stems = new Set([selected, overlay.me]);
      for (const c of SHOWN) for (const id of c.exits) stems.add(overlay.idx[id]);
      ctx.beginPath();
      for (const i of stems){ if (i == null || i < 0 || !SF[i]) continue; const f = proj(X[i], Y[i], 0); if (!f[2]) continue; ctx.moveTo(SX[i], SY[i]); ctx.lineTo(f[0], f[1]); ctx.moveTo(f[0] + 4, f[1]); ctx.arc(f[0], f[1], 4, 0, 6.2832); }
      ctx.stroke(); ctx.restore();
    }

    if (!expandedChain()) drawHubLinks(hubs);

    // 6. systèmes (par paquets de couleur ; taille selon la profondeur en relief)
    const r = Math.max(0.9, Math.min(4.2, 0.55 * z + 0.5));
    const rad = i => T > 0 ? Math.max(0.7, Math.min(r * 2.2, r * (1 + (SF[i] - 1) * T))) : r;
    const buckets = new Map();
    ctx.globalAlpha = DIM * kDim;
    for (let i = 0; i < N; i++){ if (!VIS[i] || isHubSys(i)) continue; const color=sovOn?sov.color(i):COL[i]; (buckets.get(color) || buckets.set(color, []).get(color)).push(i); }
    for (const [c, list] of buckets){
      ctx.fillStyle = c; ctx.beginPath();
      for (const i of list){ const ri = rad(i); ctx.moveTo(SX[i] + ri, SY[i]); ctx.arc(SX[i], SY[i], ri, 0, 6.2832); }
      ctx.fill();
    }
    if (theraIndex != null && VIS[theraIndex]){ ctx.globalAlpha = 1; ctx.fillStyle = COL[theraIndex]; ctx.beginPath(); ctx.arc(SX[theraIndex], SY[theraIndex], rad(theraIndex), 0, 6.2832); ctx.fill(); }   // Thera : W-space, jamais estompé
    if (turnurIndex != null && VIS[turnurIndex]){ ctx.globalAlpha = 1; ctx.fillStyle = COL[turnurIndex]; ctx.beginPath(); ctx.arc(SX[turnurIndex], SY[turnurIndex], rad(turnurIndex), 0, 6.2832); ctx.fill(); }   // Turnur : sécurité du système, icône de hub

    // 7. hubs commerciaux et Thera / Turnur (prioritaires pour la place)
    ctx.font = font(700, 12); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; setLS(ctx, '.12em');
    for (const i of HUB_IDX){
      if (!VIS[i]) continue;
      const sx = SX[i], sy = SY[i], ri = rad(i);
      ctx.globalAlpha = isHubSys(i) ? 1 : DIM * kDim;
      ctx.strokeStyle = isHubSys(i) ? COL[i] : 'rgba(242,167,75,.9)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(sx, sy - ri - 5); ctx.lineTo(sx + ri + 5, sy); ctx.lineTo(sx, sy + ri + 5); ctx.lineTo(sx - ri - 5, sy); ctx.closePath(); ctx.stroke();
      const tw = ctx.measureText(NAMES[i]).width + 14;
      if ((z <= 7 || isHubSys(i)) && !(noText && !isHubSys(i)) && room(sx + ri + 7, sy - 8, tw, 16)){ ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.strokeText(NAMES[i].toUpperCase(), sx + ri + 9, sy); ctx.fillStyle = isHubSys(i) ? COL[i] : '#ffcf8a'; ctx.fillText(NAMES[i].toUpperCase(), sx + ri + 9, sy); }
    }
    ctx.globalAlpha = DIM * kDim;
    setLS(ctx, '0px');
    // 8. noms des régions (s'effacent en zoomant ; les plus grandes d'abord)
    const ra = Math.max(0, Math.min(1, 1.5 - z * 0.12));
    if(sovOn)sov.names(ctx,SX,SY,VIS,room,z,W,H,activeRect());
    if (!sovOn && ra > 0.02 && !noText){   // Aa : noms des régions masqués
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const R of REG_ORDER){
        if (R.wh) continue;
        const p = proj(R.x, R.y, R.h); if (!p[2]) continue;
        const sx = p[0], sy = p[1]; if (sx < -200 || sx > W + 200 || sy < -50 || sy > H + 50) continue;
        const fs = Math.max(10, Math.min(20, (9 + z * 1.6) * (1 + (p[2] - 1) * T * 0.6)));
        ctx.font = font(700, fs); setLS(ctx, '.22em');
        const t = R.name.toUpperCase();
        const tw = ctx.measureText(t).width + 6; if (!room(sx - tw / 2, sy - fs * 0.6, tw, fs * 1.2)) continue;
        ctx.lineWidth = 3; ctx.strokeStyle = `rgba(3,5,10,${0.85 * ra})`;
        ctx.fillStyle = `rgba(219,230,245,${0.85 * ra})`;
        ctx.strokeText(t, sx, sy); ctx.fillText(t, sx, sy);
      }
      setLS(ctx, '0px');
    }
    // 9. noms des systèmes en zoom rapproché (sans chevauchement ; nom + sécurité ensemble)
    if (z > 7 && !noText){   // Aa : noms des systèmes masqués
      const a = Math.min(1, (z - 7) / 4), fs = Math.min(12, 8 + (z - 7) * 0.35), withSec = z > 12;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)';
      const order = [];
      if (selected >= 0) order.push(selected); if (hover >= 0) order.push(hover);
      for (const i of overlay.chain) order.push(i);
      for (let i = 0; i < N; i++) if (VIS[i]) order.push(i);
      const done = new Set();
      for (const i of order){
        if (done.has(i) || !VIS[i] || i === theraIndex) continue; done.add(i);
        const ri = rad(i), sx = SX[i] + ((i === selected || i === hover) ? 15 : 0), sy = SY[i];
        ctx.font = mono(fs); const tw = ctx.measureText(NAMES[i]).width;
        const h = withSec ? fs + 11 : fs + 2;
        if (!room(sx + ri + 2, sy - fs / 2 - 1, tw + 4, h)) continue;
        ctx.fillStyle = `rgba(219,230,245,${0.85 * a})`;
        ctx.strokeText(NAMES[i], sx + ri + 3, sy); ctx.fillText(NAMES[i], sx + ri + 3, sy);
        if (withSec){ ctx.font = mono(9); ctx.fillStyle = COL[i]; ctx.fillText(secLabel(i), sx + ri + 3, sy + fs / 2 + 5); }
      }
    }

    ctx.globalAlpha = 1;
    // 9 ter. portée de saut de votre vaisseau (capital, JF, Rorqual, black ops) : sphère à l'échelle réelle, anneau sur les systèmes à portée où un cyno peut s'ouvrir
    drawJump(rad);
    // 9 bis. route envoyée au jeu (Set dest. / Add waypoint), galaxie estompée ou non
    drawRoute(rad, room, z);
    if (!expandedChain()) drawKspaceWh(rad, now);
    // 10. chaînes wormhole affichées : panneau W-space, relié aux sorties k-space
    drawPanel(panelChains(SHOWN), T, z, room, rad, FC);
    // ce qui est dessiné après le panneau ne doit pas apparaître dessus (vue agrandie d'une chaîne, ou panneau W-space)
    const underPanel = i => { const r = activeRect(); return r[2] > 0 && inR(SX[i], SY[i], [r[0] - 30, r[1] - 30, r[2] + 60, r[3] + 60]); };
    if (overlay.me >= 0 && SF[overlay.me] && !isJn(overlay.nodes[overlay.meId]) && !underPanel(overlay.me)){
      const i = overlay.me, sx = SX[i], sy = SY[i], ri = rad(i);
      const p = reduced ? 0.5 : (now % 1800) / 1800;
      ctx.beginPath(); ctx.arc(sx, sy, ri + 6 + p * 22, 0, 6.2832); ctx.strokeStyle = `rgba(56,200,255,${0.9 * (1 - p)})`; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(sx, sy, ri + 5, 0, 6.2832); ctx.strokeStyle = '#38c8ff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = font(700, 17); setLS(ctx, '.2em'); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(3,5,10,.95)'; ctx.fillStyle = '#38c8ff';
      ctx.textAlign = 'right'; keepText(() => { ctx.strokeText('YOU', sx - ri - 12, sy + 1); ctx.fillText('YOU', sx - ri - 12, sy + 1); }); ctx.textAlign = 'left'; setLS(ctx, '0px');
    }
    // 10a. kills en direct (zKillboard), sous les noms des joueurs
    drawKills(now, underPanel, rad);
    // 10a ter. kills avec black ops ou capitaux : panneau danger qui pulse une heure
    drawHeavy(now, underPanel, rad);
    // 10a ter bis. kills de gankers (suicide gank en high-sec) : pastille « GANK » rose à gauche du système, une heure
    drawGanks(now, underPanel, rad);
    // 10a quater. camps de gate probables (note de confiance, /gate-camps.js)
    drawCamps(now, underPanel, rad);
    // 10a bis. alarmes intel : gros halo rouge clignotant sur le système annoncé
    drawAlerts(now, underPanel, rad);
    if (!SHOWN.length) drawChainEntrances(now, underPanel, rad);
    // 10b. autres pilotes (groupe et vos autres personnages) en k-space, partout sur la carte (en W-space : dans le cadre de la chaîne)
    { const by = new Map();
      for (const [i, name] of overlay.pilots){ if (i == null || i < 0 || !VIS[i] || !SF[i] || underPanel(i)) continue; (by.get(i) || by.set(i, []).get(i)).push(name); }
      if (by.size){
        // noms des joueurs : gros, en gras, sur une étiquette sombre bordée de turquoise
        ctx.save(); ctx.font = font(700, 16); setLS(ctx, '.04em'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        for (const [i, names] of by){
          const sx = SX[i], sy = SY[i], ri = rad(i);
          ctx.beginPath(); ctx.arc(sx, sy, ri + 5, 0, 6.2832); ctx.strokeStyle = '#5affe0'; ctx.lineWidth = 2.5; ctx.stroke();
          const t = '▸ ' + (names.length > 3 ? names.slice(0, 3).join(', ') + ` +${names.length - 3}` : names.join(', '));
          const ty = i === overlay.me ? sy + 20 : sy - 16;   // sous « YOU » si vous êtes dans le même système
          const tx = sx + ri + 10, tw = ctx.measureText(t).width;
          ctx.fillStyle = 'rgba(3,8,14,.88)'; ctx.fillRect(tx - 5, ty - 11, tw + 10, 22);
          ctx.strokeStyle = 'rgba(90,255,224,.75)'; ctx.lineWidth = 1; ctx.strokeRect(tx - 4.5, ty - 10.5, tw + 9, 21);
          ctx.fillStyle = '#5affe0';
          keepText(() => ctx.fillText(t, tx, ty + 1));
        }
        setLS(ctx, '0px'); ctx.restore();
      }
    }
    // 11. survol et sélection
    for (const [i, c] of [[selected, '#ffcf8a'], [hover, '#ffffff']]){
      if (i < 0 || !SF[i] || underPanel(i)) continue;
      const sx = SX[i], sy = SY[i], ri = rad(i);
      ctx.beginPath(); ctx.arc(sx, sy, ri + 7, 0, 6.2832); ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); for (const a of [0, 1.5708, 3.1416, 4.7124]){ const cx = Math.cos(a), cy = Math.sin(a); ctx.moveTo(sx + cx * (ri + 10), sy + cy * (ri + 10)); ctx.lineTo(sx + cx * (ri + 16), sy + cy * (ri + 16)); } ctx.stroke();
    }
    // 12. échelle (vue plate seulement : en perspective elle n'aurait pas de sens)
    if (T < 0.05 && !expandedChain()){
      const ly = 1e14 * 100 / 9.4607e15;   // années-lumière par 100 unités du monde (1 unité = 1e14 m)
      let units = 100; const want = 120 / k; while (units < want) units *= 2; while (units / 2 > want && units > 1) units /= 2;
      const PR = panelRect(), right = PR[1] < H * 0.4;
      const px = units * k, sx0 = (right ? PR[0] - 24 : W - 30) - px, sy0 = right ? H - 74 : PR[1] - 14;
      ctx.strokeStyle = 'rgba(56,200,255,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx0, sy0 - 4); ctx.lineTo(sx0, sy0); ctx.lineTo(sx0 + px, sy0); ctx.lineTo(sx0 + px, sy0 - 4); ctx.stroke();
      ctx.font = mono(10); ctx.fillStyle = 'rgba(56,200,255,.85)'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      ctx.fillText(`${(units / 100 * ly).toFixed(units * ly < 100 ? 1 : 0)} ly`, sx0 + px, sy0 - 6);
    }
  }

  /* Eligible cyno systems for the current pilot. */
  const cynoOk = i => !ISWH[i] && !isPoch(i) && secRound(SEC[i]) < 0.5;
  function drawJump(rad){
    const J = window.AtJump, b = B(), sh = b && b.myShip ? b.myShip() : null, el = hud.querySelector('#gxJdcL');
    const hasJd = !!(J && sh && sh.id && J.base(sh.id) > 0);
    if (el.hidden === hasJd){ el.hidden = !hasJd; if (hasJd) hud.querySelector('#gxJdc').value = String(J.jdc()); }
    const c = overlay.me; if (!hasJd || c == null || c < 0 || ISWH[c] || expandedChain()) return;
    const ly = J.range(sh.id); if (!ly) return;
    const near = J.inRange(G, c, ly, cynoOk);
    ctx.save(); ctx.strokeStyle = 'rgba(120,170,255,.8)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const i of near){ if (!VIS[i] || !SF[i]) continue; const r = rad(i) + 3; ctx.moveTo(SX[i] + r, SY[i]); ctx.arc(SX[i], SY[i], r, 0, 6.2832); }
    ctx.stroke(); ctx.restore();
  }
  if (window.AtJump) window.AtJump.onChange(() => kick());
  hud.querySelector('#gxJdc').addEventListener('change', e => { if (window.AtJump) window.AtJump.setJdc(e.target.value); });

  /* Couleurs des liaisons vers le k-space : une par trou de ver, bien distinctes */
  const LINK_PAL = ['#2ec4ff', '#c77dff', '#00f5d4', '#f15bb5', '#4d96ff', '#e8ecf5', '#b9a3ff', '#7fd4ff'];   // sans vert, orange ni rouge (réservés aux liaisons k-space)
  function drawHubLinks(hubs){
    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 1;
    for (const c of hubs){
      const start = overlay.idx[c.hubId];
      if (start == null || !SF[start]) continue;
      const drawn = new Set();
      for (const link of c.links){
        if (link.type === 'gate') continue;
        const id = String(link.a) === c.hubId ? link.b : link.a;
        const end = overlay.idx[id];
        if (end == null || end === start || ISWH[end] || !SF[end] || drawn.has(end)) continue;
        drawn.add(end);
        const ax = SX[start], ay = SY[start], bx = SX[end], by = SY[end];
        const dx = bx - ax;
        const rise = Math.max(25, Math.min(115, Math.hypot(dx, by - ay) * 0.24));
        const crest = Math.min(ay, by) - rise;
        // sortie de Thera / Turnur : vert HS, orange LS, rouge 0.0 ; fin de vie : clignote
        const col = secLk((overlay.nodes[c.hubId] || {}).cls, overlay.nodes[id].cls, c.hubId, id) || '#b48cff';
        ctx.globalAlpha = link.eol ? eolBlink() : 1;
        ctx.beginPath(); ctx.moveTo(ax, ay);
        ctx.bezierCurveTo(ax + dx * 0.18, crest, bx - dx * 0.22, crest, bx, by);
        ctx.strokeStyle = 'rgba(2,4,8,.85)'; ctx.lineWidth = 4.5; ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.beginPath(); ctx.arc(bx, by, 4.5, 0, 6.2832); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function badge(x, y, n, col, r){
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(2,4,8,.95)'; ctx.stroke();
    ctx.font = `700 ${Math.round(r * 1.25)}px "IBM Plex Mono",ui-monospace,monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#05070c';
    ctx.fillText(String(n), x, y + 0.5); ctx.textAlign = 'left';
  }
  /* ---------- Cadres des chaînes (comme le cadre ANOIKIS · W-SPACE) ---------- */
  let boxHits = [], linkHits = [];   // linkHits : traits des connexions dans les cases (clic droit → menu de la connexion)
  const NW = 156, NH = 62;   // taille d'un système sur la carte de chaîne (pour reprendre sa disposition)
  function linkStyle(l, na, nb){
    const b = B();
    if (b && b.linkExpired && b.linkExpired(l)) return { col:lkVar('lk-expired', '#e8ecf5'), dash:[7, 6] };   // durée de vie dépassée : supprimée 30 min plus tard
    const sc = secLk(na && na.cls, nb && nb.cls, l.a, l.b);
    return { col: sc || (l.eol ? lkVar('eol', '#c07cff') : l.mass === 'critical' ? lkVar('lk-critical', '#ff5fd7') : l.mass === 'reduced' ? lkVar('lk-reduced', '#38c8ff') : lkVar('lk-fresh', '#8fb0d8')),
             dash: l.type === 'gate' ? [2, 4] : l.mass === 'reduced' ? [9, 5] : l.mass === 'critical' ? [4, 4] : [] };
  }
  /* Vue propre à chaque chaîne du panneau : zoom (k) et décalage (x, y), indépendants de la galaxie */
  const caseView = {};
  const CW = 128, CH = 60;   // carte d'un système dans le panneau (avant zoom) ; W-space : nom, statics, effet, pilotes / signatures
  // Disposition propre à chaque utilisateur : { chaîne: { système: [x, y] } }, gardée dans ce navigateur
  let layoutCache = store.get().layout || {};
  const layoutOv = key => layoutCache[key] || {};
  const saveLayout = () => store.set({ layout:layoutCache });
  const frameLock = {};   // pendant un déplacement, le cadrage de la case ne bouge pas
  const cardZ = key => Math.max(0.75, Math.min(1.6, Math.sqrt(cview(key).k)));
  const cview = key => caseView[key] || (caseView[key] = { k:1, x:0, y:0 });
  let panelScroll = 0, panelMax = 0, cases = [];
  /* Vue agrandie d'une chaîne : presque toute la carte, sorties k-space comprises */
  let expandKey = null;
  const expandedChain = () => expandKey ? panelChains().find(c => c.key === expandKey) || null : null;
  function expandedRect(){
    const wr = wrap.getBoundingClientRect(), hc = wrap.querySelector('.hudctl');
    const bottom = Math.min(hc ? hc.getBoundingClientRect().top - wr.top - 12 : H - 60, trackTop(wr) - 10);
    let top = 34; const ka = wrap.querySelector('#killAlarm');
    if (ka && ka.childElementCount){ const r = ka.getBoundingClientRect(); if (r.height) top = Math.max(top, r.bottom - wr.top + 10); }
    return [16, top, W - 32, Math.max(200, bottom - top)];
  }
  const activeRect = () => expandedChain() ? expandedRect() : panelRect();
  function setExpand(key){
    expandKey = key; hud.classList.toggle('expanded', !!key);
    if (key && key !== MERGE_KEY && !chainSel().has(key)){ showChain(key); renderChainList(); }
    draw();
  }
  const inR = (x, y, r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
  function drawChainEntrances(now, underPanel, rad){
    ctx.save();
    for (const [index, classes] of overlay.entrances){
      if (!VIS[index] || underPanel(index)) continue;
      const count = classes.length;
      const sx = SX[index], sy = SY[index];
      const distance = Math.max(rad(index) + 16, count * 3.2);
      const phase = reduced ? 0.6 : (1 + Math.sin(now / 310 + index * 0.43)) / 2;
      for (let n = 0; n < count; n++){
        const angle = -Math.PI / 4 + n * 2 * Math.PI / count;
        const x = sx + Math.cos(angle) * distance, y = sy + Math.sin(angle) * distance;
        const dot = 4.5 + phase * 2.4, col = CLS_COL[classes[n]] || '#77f9e3';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(x, y);
        ctx.lineWidth = 2;
        ctx.strokeStyle = col;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, dot + 3, 0, 2 * Math.PI);
        ctx.fillStyle = '#0a1922';
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, dot, 0, 2 * Math.PI);
        ctx.fillStyle = col;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* Positions of the W-space systems of a chain in its panel box. The panel shows only the wormholes, but they keep the
     layout of the 2D chain map, where the k-space systems between two holes (exit, gates…) take room: a hole opened
     behind them ended up far from the others. Here each hole is placed from the hole it hangs from (nearest one back
     towards the lead system), at most one step away, in the same direction as on the 2D map. Systems moved by hand
     in the panel (ov) keep their place; the holes behind them follow. */
  function compactJ(c, ov){
    const nodes = overlay.nodes, STEP = 320, MAX = 420;
    const raw = id => { const n = nodes[id] || {}; return [(n.x || 0) + NW / 2, (n.y || 0) + NH / 2]; };
    const adj = {}; c.ids.forEach(id => adj[String(id)] = []);
    for (const l of c.links || []){ const a = String(l.a), b = String(l.b); if (adj[a] && adj[b]){ adj[a].push(b); adj[b].push(a); } }
    const J = c.J.map(String).filter(id => nodes[id]); if (!J.length) return null;
    const root = c.hasMe && J.includes(String(overlay.meId)) ? String(overlay.meId) : J.slice().sort((a, b) => adj[b].length - adj[a].length)[0];
    const out = {}, upJ = { [root]: null }, seen = new Set([root]), q = [root];
    out[root] = ov[root] || raw(root);
    for (let i = 0; i < q.length; i++){
      const u = q[i], back = isJn(nodes[u]) ? u : upJ[u];
      for (const v of adj[u]){
        if (seen.has(v)) continue; seen.add(v); q.push(v); upJ[v] = back;
        if (!isJn(nodes[v]) || back == null) continue;
        if (ov[v]){ out[v] = ov[v]; continue; }
        const [px, py] = raw(back), [vx, vy] = raw(v);
        let dx = vx - px, dy = vy - py; const len = Math.hypot(dx, dy);
        if (len < 1){ dx = STEP; dy = 0; } else if (len > MAX){ dx *= STEP / len; dy *= STEP / len; }
        out[v] = [out[back][0] + dx, out[back][1] + dy];
      }
    }
    for (const id of J) if (!out[id]) out[id] = ov[id] || raw(id);   // not reachable from the lead: unchanged
    return out;
  }
  /* Thera / Turnur : le système en haut, puis ses connexions rangées par groupe (high-sec, low-sec, 0.0, Pochven, W-space),
     chaque groupe en lignes de cartes sous son titre. Positions en pixels, origine en haut à gauche de la zone, largeur w. */
  const HUB_GROUPS = [['HIGH-SEC', 'HS'], ['LOW-SEC', 'LS'], ['NULL-SEC 0.0', 'NS'], ['POCHVEN', 'POCH'], ['WORMHOLES', null]];
  function hubLayout(c, w){
    const nodes = overlay.nodes, cellW = (CW + 8) * 0.8, rowH = (CH + 8) * 0.8, labH = 15;
    const cols = Math.max(1, Math.floor(w / cellW));
    const grp = id => { const n = nodes[id];
      if (isJn(n)) return 4;
      const k = ['HS', 'LS', 'NS', 'POCH'].indexOf(n.cls); if (k >= 0) return k;
      if (n.sec == null) return 2;
      const r = Math.round(n.sec * 10) / 10; return r >= 0.5 ? 0 : r > 0 ? 1 : 2; };
    const groups = HUB_GROUPS.map(() => []);
    for (const id of c.ids) if (id !== c.hubId && nodes[id]) groups[grp(id)].push(id);
    const nm = id => String(nodes[id].name || id);
    groups.forEach((g, k) => g.sort((a, b) => (k === 4 ? String(nodes[a].cls).localeCompare(String(nodes[b].cls)) : 0) || nm(a).localeCompare(nm(b))));
    const pos = { [c.hubId]:[w / 2, rowH / 2 + 2] }, labels = [];
    let y = rowH + 8;
    groups.forEach((g, k) => {
      if (!g.length) return;
      const [t, cls] = HUB_GROUPS[k];
      labels.push({ t:t + ' · ' + g.length, y:y + labH / 2, col:cls ? CLS_COL[cls] : 'rgba(170,190,220,.95)' });
      y += labH;
      g.forEach((id, i) => {
        const r = Math.floor(i / cols), ci = i % cols, rowN = Math.min(cols, g.length - r * cols);
        pos[id] = [(w - rowN * cellW) / 2 + cellW * (ci + 0.5), y + r * rowH + rowH / 2];
      });
      y += Math.ceil(g.length / cols) * rowH + 6;
    });
    return { pos, labels, h:y };
  }
  /* Trou de ver entre deux systèmes k-space : arc violet épais et lumineux, tourbillon « WH » à chaque bout et au milieu (type du trou s'il est connu) */
  function drawKspaceWh(rad, now){
    const list = overlay.kwh || []; if (!list.length) return;
    const ph = reduced ? 0 : (now % 3000) / 3000;
    const vortex = (x, y, r) => {
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 6.2832); ctx.fillStyle = 'rgba(180,140,255,.22)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = '#140d2a'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#b48cff'; ctx.stroke();
      ctx.save(); ctx.translate(x, y); ctx.rotate(ph * 6.2832); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.6; ctx.strokeStyle = '#e2d4ff';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 6.2832); ctx.stroke(); ctx.restore();
    };
    ctx.save();
    for (const { ia, ib, l } of list){
      if (!SF[ia] || !SF[ib]) continue;
      ctx.globalAlpha = l.eol ? eolBlink() : 1;   // fin de vie : clignote
      const ax = SX[ia], ay = SY[ia], bx = SX[ib], by = SY[ib], mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay;
      const cx = mx - dy * 0.22, cy = my + dx * 0.22;
      ctx.setLineDash([]); ctx.lineCap = 'round';
      { const sk = ia => ISWH[ia] ? null : isPoch(ia) ? 'POCH' : secRound(SEC[ia]) >= 0.5 ? 'HS' : secRound(SEC[ia]) > 0 ? 'LS' : 'NS', sc = secLk(sk(ia), sk(ib), IDS[ia], IDS[ib]) || '#b48cff';
        ctx.shadowColor = sc; ctx.shadowBlur = 16; ctx.lineWidth = 6; ctx.strokeStyle = sc; }
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by); ctx.stroke();
      ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = '#efe6ff'; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -ph * 36;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
      vortex(ax, ay, rad(ia) + 9); vortex(bx, by, rad(ib) + 9);
      const qx = 0.25 * ax + 0.5 * cx + 0.25 * bx, qy = 0.25 * ay + 0.5 * cy + 0.25 * by;   // milieu de la courbe
      const txt = 'WH' + (l.wh ? ' ' + l.wh : '');
      ctx.font = font(800, 13); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(txt).width + 18;
      ctx.fillStyle = '#1d1240'; ctx.strokeStyle = '#b48cff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(qx - tw / 2, qy - 11, tw, 22, 11) : ctx.rect(qx - tw / 2, qy - 11, tw, 22); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#efe6ff'; ctx.fillText(txt, qx, qy + 0.5);
    }
    ctx.restore();
  }
  function drawPanel(chains, T, z, room, rad, FC){
    boxHits = []; linkHits = []; cases = [];
    if (!chains.length && !expandKey) return;   // aucune chaîne cochée : panneau W-space masqué
    const nodes = overlay.nodes, now = performance.now();
    const EX = expandedChain(); if (!EX && expandKey) setExpand(null);
    if (EX) chains = [EX];
    const [px, py, pw, ph] = EX ? expandedRect() : panelRect();
    const head = 44, gap = 8, viewTop = py + head, viewH = ph - head - 6;
    // --- mise en page : une case par chaîne ; si elles ne tiennent pas, le panneau défile (Maj + molette)
    const minH = W < 720 ? 120 : 140;
    const hubRings = c => Math.ceil((Math.sqrt(1 + 4 * (c.ids.length - 1) / 3) - 1) / 2);
    const wts = chains.map(c => c.kind === 'hub' ? 1 + Math.min(10, c.ids.length - 1) * 0.3 : 1 + Math.min(8, c.J.length) * 0.45), sum = wts.reduce((a, b) => a + b, 0) || 1;
    const fitAvail = viewH - gap * Math.max(0, chains.length - 1);
    const hs = chains.map((c, i) => {
      const hubHeight = c.kind === 'hub' && !EX ? 56 + hubLayout(c, pw - 36).h : 0;
      return Math.max(minH, fitAvail * wts[i] / sum, hubHeight);
    });
    const total = hs.reduce((a, b) => a + b, 0) + gap * Math.max(0, chains.length - 1);
    panelMax = Math.max(0, total - viewH); panelScroll = Math.max(0, Math.min(panelMax, panelScroll));
    const lay = [];
    let y = viewTop - panelScroll;
    chains.forEach((c, k) => {
      const hc = hs[k], box = [px + 8, y, pw - 16, hc];
      const inner = [box[0] + 10, box[1] + 30, box[2] - 20, box[3] - 30 - 22];
      const vk = EX ? c.key + '#X' : c.key;   // la vue agrandie a son propre zoom
      const radial = c.kind === 'hub';
      const ov = layoutOv(c.key), user = !radial && Object.keys(ov).length > 0;
      const exits = radial ? c.ids.filter(id => id !== c.hubId && nodes[id]) : [];
      const HL = radial ? hubLayout(c, inner[2]) : null;
      const hcx = inner[0] + inner[2] / 2, hcy = inner[1] + inner[3] / 2;
      const compact = !radial && !EX ? (c.parts ? Object.assign({}, ...c.parts.map(p => compactJ(p, ov) || {})) : compactJ(c, ov)) : null;
      const pts = (radial ? [c.hubId, ...exits] : EX ? c.ids : c.J).filter(id => nodes[id]).map(id => {
        const n = nodes[id];
        if (radial){ const [hx, hy] = HL.pos[id]; return { id, n, x:inner[0] + hx - hcx, y:inner[1] + hy - hcy }; }   // relatif au centre de la case
        const [x, y] = ov[id] || (compact && compact[id]) || [(n.x || 0) + NW / 2, (n.y || 0) + NH / 2];
        return { id, n, x, y };
      });
      let fr = frameLock[vk];
      if (!fr){
        const mnx = Math.min(...pts.map(q => q.x)), mxx = Math.max(...pts.map(q => q.x)), mny = Math.min(...pts.map(q => q.y)), mxy = Math.max(...pts.map(q => q.y));
        const bw = mxx - mnx, bh = mxy - mny;
        fr = { mnx, mxx, mny, mxy, s0:Math.min(bw ? Math.max(20, inner[2] - CW - 8) / bw : 1, bh ? Math.max(10, inner[3] - CH - 6) / bh : 1, 0.6) };
      }
      const { mnx, mxx, mny, mxy, s0 } = fr;
      const v = cview(vk), cx = inner[0] + inner[2] / 2, cy = inner[1] + inner[3] / 2;
      const pos = {};
      for (const q of pts) pos[q.id] = radial ? [cx + q.x * v.k + v.x, cy + q.y * v.k + v.y]
        : [cx + ((q.x - (mnx + mxx) / 2) * s0) * v.k + v.x, cy + ((q.y - (mny + mxy) / 2) * s0) * v.k + v.y];
      const visible = box[1] + box[3] > viewTop && box[1] < viewTop + viewH;
      const btns = [['in', '+'], ['out', '−'], ['reset', '⟲'], EX ? ['close', '✕'] : ['expand', '⤢']].map(([id, lbl], b) => ({ id, lbl, r:[box[0] + box[2] - 8 - (4 - b) * 22, box[1] + 6, 19, 18] }));
      // taille des cartes : la plus grande possible sans qu'elles se recouvrent (le zoom de la case les agrandit)
      let zc = cardZ(vk);
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++){
        const dx = Math.abs(pos[pts[a].id][0] - pos[pts[b].id][0]), dy = Math.abs(pos[pts[a].id][1] - pos[pts[b].id][1]);
        zc = Math.min(zc, Math.max(dx / (CW + 6), dy / (CH + 4)));
      }
      zc = Math.max(0.7, zc);
      // si des cartes se touchent encore : on les écarte un peu (sans changer la carte de chaîne d'origine)
      if (!user && !radial && !frameLock[vk]){ const cw = CW * zc + 6, chh = CH * zc + 4;
        for (let it = 0; it < 40; it++){
          let movedAny = false;
          for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++){
            const A = pos[pts[a].id], Bp = pos[pts[b].id], dx = Bp[0] - A[0], dy = Bp[1] - A[1];
            const ox = cw - Math.abs(dx), oy = chh - Math.abs(dy);
            if (ox <= 0 || oy <= 0) continue;
            movedAny = true;
            if (ox / cw < oy / chh){ const s = (dx >= 0 ? 1 : -1) * ox / 2; A[0] -= s; Bp[0] += s; }
            else { const s = (dy >= 0 ? 1 : -1) * oy / 2; A[1] -= s; Bp[1] += s; }
          }
          if (!movedAny) break;
        } }
      // cadrage par défaut : le groupe de cartes reste dans sa case
      // titres des groupes de Thera / Turnur (suivent le zoom et le déplacement de la case)
      const labels = HL ? HL.labels.map(l => ({ ...l, x:cx + (inner[0] + 4 - hcx) * v.k + v.x, y:cy + (inner[1] + l.y - hcy) * v.k + v.y })) : [];
      if (!user && !radial && !frameLock[vk] && v.k === 1 && !v.x && !v.y && pts.length){
        const cw = CW * zc / 2, chh = CH * zc / 2;
        const x0 = Math.min(...pts.map(q => pos[q.id][0])) - cw, x1 = Math.max(...pts.map(q => pos[q.id][0])) + cw;
        const y0 = Math.min(...pts.map(q => pos[q.id][1])) - chh, y1 = Math.max(...pts.map(q => pos[q.id][1])) + chh;
        const sx = x1 - x0 <= inner[2] ? (x0 < inner[0] + 2 ? inner[0] + 2 - x0 : x1 > inner[0] + inner[2] - 2 ? inner[0] + inner[2] - 2 - x1 : 0) : (inner[0] + inner[2] / 2) - (x0 + x1) / 2;   // trop large : centré
        const sy = y1 - y0 <= inner[3] ? (y0 < inner[1] + 2 ? inner[1] + 2 - y0 : y1 > inner[1] + inner[3] - 2 ? inner[1] + inner[3] - 2 - y1 : 0) : 0;
        if (sx || sy) for (const q of pts){ pos[q.id][0] += sx; pos[q.id][1] += sy; }
      }
      lay.push({ c, box, inner, pos, pts, visible, btns, z:zc, labels });
      if (visible) cases.push({ key:vk, ckey:c.key, box, inner, btns, frame:fr, user, radial });
      y += hc + gap;
    });
    const nodeIn = (L, id) => L.pos[id] && inR(L.pos[id][0], L.pos[id][1], L.inner) && L.pos[id][1] >= viewTop && L.pos[id][1] <= viewTop + viewH;

    // --- liens vers les sorties : une couleur et un numéro par trou de ver, repris partout (case, bord, courbe, arrivée)
    const stubs = [], exitMark = {}, later = [];   // étiquettes : dessinées après toutes les courbes
    let num = 0;
    const fewLinks = lay.reduce((s, L) => s + L.c.links.length, 0) <= 8;   // peu de liaisons : toutes les étiquettes sont affichées
    ctx.save(); ctx.lineCap = 'round';
    for (const L of lay){
      if (EX) break;
      const { c, pos } = L, fade = FC && FC !== c ? 0.1 : 1;
      if (c.kind === 'hub') continue;
      const links = c.links;
      // liens à tracer pour cette chaîne (et combien partent de chaque système, pour les décaler)
      const todo = [], perJ = {};
      for (const l of links){
        const a = String(l.a), b = String(l.b);
        let jid, kid;
        if (pos[a] && !pos[b] && !isJn(nodes[b])){ jid = a; kid = b; }
        else if (pos[b] && !pos[a] && !isJn(nodes[a])){ jid = b; kid = a; }
        else continue;
        const ki = overlay.idx[kid]; if (ki == null || ki < 0 || !SF[ki]) continue;
        todo.push({ l, jid, kid, ki }); perJ[jid] = (perJ[jid] || 0) + 1;
      }
      const seenJ = {};
      for (const { l, jid, kid, ki } of todo){
        num++;
        const col = (nodes[kid] && secLk(nodes[kid].cls, nodes[kid].cls)) || LINK_PAL[(num - 1) % LINK_PAL.length];   // sortie : vert HS, orange LS, rouge 0.0
        const jn = nodes[jid], hi = hover >= 0 && chainIndex(jn, jid) === hover, strong = hi || FC === c;
        const ins = nodeIn(L, jid), kk = seenJ[jid] = (seenJ[jid] || 0) + 1, off = (kk - 1 - (perJ[jid] - 1) / 2) * 11 * L.z;
        const yRaw = pos[jid][1];
        const y1 = ins ? yRaw + off : Math.max(Math.max(L.inner[1], viewTop), Math.min(Math.min(L.inner[1] + L.inner[3], viewTop + viewH), yRaw));
        const x1 = ins ? Math.max(L.inner[0], pos[jid][0] - CW * L.z / 2) : L.inner[0];
        if (!L.visible && !ins) continue;
        const x2 = SX[ki], y2 = SY[ki], ex = px - 2, c1x = ex - 90, c2x = x2 + (ex - x2) * 0.35;
        const path = () => { ctx.beginPath(); ctx.moveTo(ex, y1); ctx.bezierCurveTo(c1x, y1, c2x, y2, x2, y2); };
        ctx.globalAlpha = fade * (l.eol ? eolBlink() : 1);   // fin de vie : la courbe clignote
        // gaine sombre : le trait ressort sur les étoiles
        path(); ctx.setLineDash([]); ctx.strokeStyle = 'rgba(2,4,8,.85)'; ctx.lineWidth = strong ? 8 : 6.5; ctx.stroke();
        // trait couleur
        path(); ctx.strokeStyle = col; ctx.lineWidth = strong ? 3.6 : 2.6; ctx.shadowColor = col; ctx.shadowBlur = strong ? 16 : 9; ctx.stroke(); ctx.shadowBlur = 0;
        // flux animé du système W-space vers la sortie
        {
          path(); ctx.setLineDash([5, 13]); ctx.lineDashOffset = reduced ? 0 : -((now / 28) % 18); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = strong ? 2.2 : 1.6; ctx.stroke();
          ctx.setLineDash([]); ctx.lineDashOffset = 0;
        }
        const bz = u => { const m = 1 - u; return [m*m*m*ex + 3*m*m*u*c1x + 3*m*u*u*c2x + u*u*u*x2, m*m*m*y1 + 3*m*m*u*y1 + 3*m*u*u*y2 + u*u*u*y2]; };
        // clic droit sur la courbe vers le système k-space (ou sur son trait dans le panneau) : menu de la connexion
        if (l.id){ let [qx, qy] = [ex, y1]; for (let u = 0.05; u <= 1.001; u += 0.05){ const [rx, ry] = bz(u); linkHits.push({ x1:qx, y1:qy, x2:rx, y2:ry, id:l.id }); qx = rx; qy = ry; }
          linkHits.push({ x1, y1, x2:ex, y2:y1, id:l.id }); }
        const ri = rad(ki) + 7;
        {
          // flèche d'arrivée
          const [ax, ay] = bz(0.92), ang = Math.atan2(y2 - ay, x2 - ax), tx = x2 - Math.cos(ang) * ri, ty = y2 - Math.sin(ang) * ri;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - Math.cos(ang - 0.5) * 12, ty - Math.sin(ang - 0.5) * 12); ctx.lineTo(tx - Math.cos(ang + 0.5) * 12, ty - Math.sin(ang + 0.5) * 12); ctx.closePath();
          ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(2,4,8,.9)'; ctx.stroke();
          // étiquette sur la courbe : numéro + système d'origine + code + état
          const state = l.eol ? 'EOL' : l.mass === 'critical' ? 'critical' : l.mass === 'reduced' ? 'reduced' : '';
          const txt = jn.name + (l.wh ? ' · ' + l.wh : '') + (state ? ' · ' + state : '');
          ctx.font = mono(10.5); setLS(ctx, '0px');
          const tw = ctx.measureText(txt).width + 32;
          // place libre le long de la courbe, en partant du côté du panneau (là où les courbes sont séparées)
          let lx = 0, ly = 0, ok = false;
          let ax0 = 0, ay0 = 0;   // point de la courbe auquel l'étiquette se rattache
          search: for (const dy of [0, -22, 22, -44, 44, -66, 66, -88, 88, -110, 110]) for (const u of [0.22, 0.32, 0.15, 0.42, 0.52, 0.62, 0.72, 0.82]){
            [ax0, ay0] = bz(u); lx = Math.min(ax0, ex - tw / 2 - 6); ly = ay0 + dy;
            if (ly < 14 || ly > H - 14) continue;
            if (room(lx - tw / 2, ly - 10, tw, 20)){ ok = true; break search; }
          }
          if (!ok){ [ax0, ay0] = bz(0.22); lx = Math.min(ax0, ex - tw / 2 - 6); ly = ay0; }
          if (ok || strong || fewLinks){
            if (!ok) room(lx - tw / 2, ly - 10, tw, 20, true);   // forcée : réserve quand même sa place
            later.push({ lx, ly, ax0, ay0, tw, txt, col, num, state, fade });
            if (l.id) linkHits.push({ rect:[lx - tw / 2, ly - 10, tw, 20], id:l.id });   // étiquette de la connexion
          }
          (exitMark[ki] = exitMark[ki] || []).push({ num, col, fade });
        }
        ctx.globalAlpha = 1;
        stubs.push({ x1, y1, ex, col, fade, hi, num, ins });
      }
    }
    // étiquettes des liaisons, au-dessus de toutes les courbes
    for (const { lx, ly, ax0, ay0, tw, txt, col, num, state, fade } of later){
      ctx.globalAlpha = fade; ctx.font = mono(10.5);
      if (Math.abs(ly - ay0) > 12){ ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(Math.max(lx - tw / 2, Math.min(lx + tw / 2, ax0)), ly + (ly > ay0 ? -10 : 10)); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]); }   // trait de rappel
      ctx.fillStyle = 'rgba(4,8,16,.94)'; ctx.fillRect(lx - tw / 2, ly - 10, tw, 20);
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(lx - tw / 2 + 0.5, ly - 9.5, tw - 1, 19);
      badge(lx - tw / 2 + 11, ly, num, col, 8);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = state === 'EOL' ? '#c07cff' : state === 'critical' ? lkVar('lk-critical', '#ff5fd7') : state === 'reduced' ? lkVar('lk-reduced', '#38c8ff') : '#eaf2ff';
      ctx.fillText(txt, lx - tw / 2 + 23, ly + 1);
    }
    ctx.globalAlpha = 1;
    // à l'arrivée : anneau de la couleur du lien + numéro(s)
    for (const ki in exitMark){
      const i = Number(ki), m = exitMark[ki], ri = rad(i);
      m.forEach((q, k) => {
        ctx.globalAlpha = q.fade;
        ctx.beginPath(); ctx.arc(SX[i], SY[i], ri + 6 + k * 4, 0, 6.2832); ctx.strokeStyle = q.col; ctx.lineWidth = 2.4; ctx.stroke();
        badge(SX[i] - ri - 14 - k * 18, SY[i] - ri - 10, q.num, q.col, 8);
      });
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // --- panneau (fixe à l'écran) : le bouton Aa ne cache jamais le texte des cadres de chaînes
    keepOn++;
    try{
    ctx.save();
    ctx.fillStyle = 'rgba(4,8,16,.94)'; ctx.fillRect(px, py, pw, ph);
    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(56,200,255,.45)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    ctx.setLineDash([]); ctx.fillStyle = '#38c8ff'; ctx.fillRect(px, py, 40, 2);
    ctx.font = font(700, 15); setLS(ctx, '.3em'); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgba(56,200,255,.9)';
    ctx.fillText(EX ? 'ANOIKIS · CHAIN VIEW' : 'ANOIKIS · W-SPACE', px + 12, py + 9);
    ctx.font = mono(9.5); setLS(ctx, '0px'); ctx.fillStyle = 'rgba(125,140,166,.95)';
    { const n = chains.length ? `${chains.length} chain${chains.length > 1 ? 's' : ''}` : 'fixed 2D view';
      const opts = chains.length ? [`${n} · click: select · wheel: zoom · drag: move${panelMax ? ' · ⇧wheel: scroll' : ''}`, `${n} · click · wheel · drag${panelMax ? ' · ⇧wheel' : ''}`, n] : [n];
      ctx.fillText(opts.find(o => ctx.measureText(o).width < pw - 24) || n, px + 12, py + 28); }
    setLS(ctx, '0px');
    if (!chains.length){
      ctx.font = mono(11); ctx.fillStyle = 'rgba(125,140,166,.95)'; ctx.textBaseline = 'middle';
      const msg = overlay.chains.length ? ['No chain selected.', 'Tick one or more in “Wormhole chains”.'] : ['No wormhole chain on your map yet.', 'Jump into wormhole space to start one.'];
      msg.forEach((m, k) => ctx.fillText(m, px + 14, py + ph / 2 + k * 16 - 8));
    }
    // zone visible des cases
    ctx.beginPath(); ctx.rect(px + 1, viewTop, pw - 2, viewH); ctx.clip();
    // trait continu du système jusqu'au bord du panneau, puis un « port » aux couleurs du système
    const stubLine = (s, fx, fy, lw) => {
      ctx.globalAlpha = s.fade;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(s.ex, s.y1); ctx.strokeStyle = 'rgba(2,4,8,.85)'; ctx.lineWidth = (s.hi ? 7 : 5.5) * lw; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(s.ex, s.y1); ctx.strokeStyle = s.col; ctx.lineWidth = (s.hi ? 3.4 : 2.4) * lw; ctx.stroke();
    };
    for (const s of stubs) stubLine(s, s.x1, s.y1, 1);
    ctx.globalAlpha = 1; ctx.setLineDash([]);

    for (const L of lay){
      if (!L.visible) continue;
      const { c, box, inner, pos, pts, btns } = L, [bx, by, bw, bh] = box;
      const isF = FC === c, fade = FC && !isF ? 0.35 : 1;   // chaîne sélectionnée (Thera / Turnur aussi) : les cadres des autres s'estompent
      const accent = c.hasMe ? '#38c8ff' : c.kind === 'hub' ? (c.key === 'THERA' ? CLS_COL.THERA : CLS_COL.LS) : '#f2a74b';
      ctx.save(); ctx.globalAlpha = fade;
      ctx.fillStyle = isF ? 'rgba(20,30,50,.96)' : 'rgba(10,17,30,.9)'; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = isF ? accent : 'rgba(44,68,104,.9)'; ctx.lineWidth = isF ? 1.5 : 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      if (isF){ ctx.shadowColor = accent; ctx.shadowBlur = 14; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1); ctx.shadowBlur = 0; }
      ctx.fillStyle = accent; ctx.fillRect(bx, by, 3, bh);
      // titre
      ctx.font = font(700, 14); setLS(ctx, '.22em'); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = accent;
      const title = (c.hasMe ? '★ ' : '') + (c.kind === 'hub' ? c.key : c.parts ? 'ALL CHAINS' : 'CHAIN ' + c.key);
      ctx.fillText(title, bx + 12, by + 8);
      const tw = ctx.measureText(title).width;
      ctx.font = mono(9.5); setLS(ctx, '.04em'); ctx.fillStyle = 'rgba(125,140,166,.95)';
      const info = c.kind === 'hub' ? `${c.J.length - 1} WH · ${c.exits.length} k-space` : c.parts ? `${c.parts.length} chains · ${c.J.length} WH` : `${c.name} · ${c.J.length} WH`;
      if (bx + 22 + tw + ctx.measureText(info).width < btns[0].r[0] - 4) ctx.fillText(info, bx + 22 + tw, by + 11);
      // boutons zoom / zoom arrière / recadrer
      for (const b of btns){
        ctx.fillStyle = 'rgba(3,6,12,.85)'; ctx.fillRect(...b.r); ctx.strokeStyle = 'rgba(56,200,255,.45)'; ctx.lineWidth = 1; ctx.strokeRect(b.r[0] + 0.5, b.r[1] + 0.5, b.r[2] - 1, b.r[3] - 1);
        ctx.font = mono(12); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#38c8ff'; setLS(ctx, '0px');
        keepText(() => ctx.fillText(b.lbl, b.r[0] + b.r[2] / 2, b.r[1] + b.r[3] / 2 + 1));   // boutons : toujours lisibles
      }
      ctx.textAlign = 'left';
      // pied : sorties
      const exAll = c.exits.map(id => (nodes[id] && nodes[id].name) || id), full = exAll.length ? '▲ ' + exAll.join(', ') : 'no k-space exit known';
      ctx.textBaseline = 'bottom'; ctx.font = mono(9.5); setLS(ctx, '.04em'); ctx.fillStyle = 'rgba(242,167,75,.85)';
      let foot = full; while (ctx.measureText(foot).width > bw - 24 && foot.length > 8) foot = foot.slice(0, -2);
      if (foot !== full) foot = foot.slice(0, -1) + '…';
      ctx.fillText(foot, bx + 12, by + bh - 6);
      setLS(ctx, '0px');
      // contenu de la chaîne : découpé à la case, zoomable et déplaçable
      ctx.save(); ctx.beginPath(); ctx.rect(...inner); ctx.clip();
      for (const lb of L.labels){   // Thera / Turnur : titre de chaque groupe
        ctx.font = mono(9); setLS(ctx, '.12em'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = lb.col;
        keepText(() => ctx.fillText(lb.t, lb.x, lb.y));
        ctx.strokeStyle = 'rgba(44,68,104,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(lb.x + ctx.measureText(lb.t).width + 6, lb.y + 0.5); ctx.lineTo(inner[0] + inner[2] - 4, lb.y + 0.5); ctx.stroke();
      }
      setLS(ctx, '0px');
      for (const l of c.links){
        const a = String(l.a), b = String(l.b); if (!pos[a] || !pos[b]) continue;
        if (c.kind === 'hub' && (a === c.hubId || b === c.hubId)) continue;   // Thera / Turnur : les groupes suffisent, pas de traits en étoile
        const st = linkStyle(l, overlay.nodes[a], overlay.nodes[b]);
        ctx.beginPath(); ctx.moveTo(pos[a][0], pos[a][1]); ctx.lineTo(pos[b][0], pos[b][1]);
        const ga0 = ctx.globalAlpha; if (l.eol) ctx.globalAlpha = ga0 * eolBlink();   // fin de vie : clignote
        ctx.strokeStyle = st.col; ctx.setLineDash(st.dash); ctx.lineWidth = 1.8; ctx.stroke(); ctx.globalAlpha = ga0;
        if (l.id) linkHits.push({ x1:pos[a][0], y1:pos[a][1], x2:pos[b][0], y2:pos[b][1], id:l.id, clip:inner.slice() });
      }
      ctx.setLineDash([]);
      const zf = L.z, cw = CW * zf, chh = CH * zf;
      const fit = (txt, maxW) => { if (ctx.measureText(txt).width <= maxW) return txt; while (txt.length > 2 && ctx.measureText(txt + '…').width > maxW) txt = txt.slice(0, -1); return txt + '…'; };
      for (const q of pts){
        const [x, y] = pos[q.id], n = q.n, col = CLS_COL[n.cls] || '#9aa6b8', me = overlay.meId === q.id, hub = c.kind === 'hub' && q.id === c.hubId;
        const sel = selected >= 0 && chainIndex(n, q.id) === selected, hov = hover >= 0 && chainIndex(n, q.id) === hover;
        const rx = x - cw / 2, ry = y - chh / 2;
        // halo « vous »
        if (me){
          const ph2 = reduced ? 0.5 : (now % 1800) / 1800;
          ctx.strokeStyle = `rgba(56,200,255,${0.8 * (1 - ph2)})`; ctx.lineWidth = 2; ctx.strokeRect(rx - 3 - ph2 * 6, ry - 3 - ph2 * 6, cw + 6 + ph2 * 12, chh + 6 + ph2 * 12);
        }
        // carte
        ctx.fillStyle = hov || sel ? 'rgba(22,34,56,.98)' : 'rgba(12,20,36,.97)'; ctx.fillRect(rx, ry, cw, chh);
        ctx.lineWidth = me || sel || hub ? 1.6 : 1; ctx.strokeStyle = me ? '#38c8ff' : sel ? '#ffcf8a' : hub ? '#ffcf8a' : c.exits.includes(q.id) ? exitLk(n.cls) : 'rgba(44,68,104,1)';
        ctx.strokeRect(rx + 0.5, ry + 0.5, cw - 1, chh - 1);
        ctx.fillStyle = col; ctx.fillRect(rx, ry, 4 * zf, chh);   // barre de classe
        // ligne 1 : nom + classe
        const pad = 9 * zf, inW = cw - pad - 6 * zf;
        ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.font = mono(9 * zf); ctx.fillStyle = col;
        const cl = CLS_LBL[n.cls] || n.cls || ''; ctx.fillText(cl, rx + cw - 6 * zf, ry + 11 * zf);
        const clW = ctx.measureText(cl).width;
        ctx.textAlign = 'left'; ctx.font = `700 ${11 * zf}px "IBM Plex Mono",ui-monospace,monospace`; ctx.fillStyle = me ? '#38c8ff' : '#eaf2ff';
        ctx.fillText(fit(n.name, inW - clW - 6 * zf), rx + pad, ry + 11 * zf);
        // ligne 2 : W-space = statics (code → destination, en couleur), ligne 3 = effet du système ; k-space = région + sécurité
        ctx.font = mono(8.5 * zf); ctx.fillStyle = 'rgba(125,140,166,1)';
        const wi = isJn(n) && !hub ? whInfoOf(q.id) : null; let yl3 = 40;
        if (isJn(n) && !hub){
          if (wi && wi.st.length){ let tx = rx + pad; const mx = rx + cw - 6 * zf;
            for (const [code, dest] of wi.st){ if (tx >= mx) break;
              const a = code + '→'; ctx.fillStyle = 'rgba(169,193,224,.95)'; ctx.fillText(a, tx, ry + 24 * zf); tx += ctx.measureText(a).width;
              ctx.fillStyle = destCol(dest); ctx.fillText(dest, tx, ry + 24 * zf); tx += ctx.measureText(dest + ' ').width; } }
          else ctx.fillText(fit(n.region || '', inW), rx + pad, ry + 24 * zf);
          const ei = wi && wi.eff ? (typeof AnoikisEffects !== 'undefined' && AnoikisEffects.info(wi.eff, n.cls)) : null;
          ctx.font = (wi && wi.eff ? '700 ' : '500 ') + `${8.5 * zf}px "IBM Plex Mono",ui-monospace,monospace`;
          ctx.fillStyle = ei ? ei.color : wi && wi.eff ? '#e3edff' : 'rgba(125,140,166,.8)';
          ctx.fillText(fit(ei ? ei.name : wi && wi.eff ? wi.eff : 'No effect', inW), rx + pad, ry + 36 * zf); yl3 = 49;
        } else {
          const l2 = isJn(n) ? (n.region || '') : `${n.region || ''} ${n.sec != null ? (Math.round(n.sec * 10) / 10).toFixed(1) : ''}`.trim();
          ctx.fillText(fit(l2, inW), rx + pad, ry + 24 * zf);
        }
        // ligne 3 : vous / pilotes / liaison Thera-Turnur / signatures
        const pil = overlay.pilots.filter(pp => pp[2] === q.id).map(pp => pp[1]);
        const tags = (c.hubTags[q.id] || []).map(h => '⇄ ' + h).join(' ');
        const sigs = Array.isArray(n.sigs) ? n.sigs.length : (n.sigs ? Object.keys(n.sigs).length : 0);
        let l3 = '', c3 = '#5ad6c6';
        if (me){ l3 = '▼ YOU'; c3 = '#38c8ff'; }
        else if (pil.length){ l3 = '▸ ' + pil.join(', '); }
        else if (tags){ l3 = tags; c3 = '#ffcf8a'; }
        else if (c.exits.includes(q.id)){ l3 = '▲ EXIT · K-SPACE'; c3 = '#f2a74b'; }
        else if (sigs){ l3 = sigs + ' sig'; c3 = 'rgba(169,193,224,.9)'; }
        if (me && tags) l3 += '  ' + tags;
        // joueurs : plus gros et plus vifs
        if (l3){ ctx.font = (me || pil.length) ? `700 ${10 * zf}px "IBM Plex Mono",ui-monospace,monospace` : mono(8.5 * zf); ctx.fillStyle = (!me && pil.length) ? '#5affe0' : c3; const t3 = fit(l3, inW); ctx.fillText(t3, rx + pad, ry + yl3 * zf); }
        if (nodeIn(L, q.id)) boxHits.push({ x, y, w:cw, h:chh, i:chainIndex(n, q.id), key:c.key, id:q.id, ux:q.x, uy:q.y });
      }
      if (c.parts) for (const p of c.parts){
        const top = p.J.map(String).filter(id => pos[id]).sort((a, b) => pos[a][1] - pos[b][1])[0]; if (!top) continue;
        const [tx, ty] = pos[top], txt = (p.hasMe ? '★ ' : '') + p.key;
        ctx.font = font(700, 12); setLS(ctx, '.18em'); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        const w = ctx.measureText(txt).width + 14, yb = ty - chh / 2 - 4;
        ctx.fillStyle = 'rgba(3,6,12,.9)'; ctx.fillRect(tx - w / 2, yb - 16, w, 16);
        ctx.strokeStyle = p.hasMe ? '#38c8ff' : '#f2a74b'; ctx.lineWidth = 1; ctx.strokeRect(tx - w / 2 + 0.5, yb - 15.5, w - 1, 15);
        ctx.fillStyle = p.hasMe ? '#38c8ff' : '#f2a74b'; keepText(() => ctx.fillText(txt, tx, yb - 1));
        setLS(ctx, '0px'); ctx.textAlign = 'left';
      }
      ctx.restore(); ctx.restore();
    }
    for (const s of stubs){ if (s.ins){ ctx.globalAlpha = s.fade; badge(s.x1, s.y1, s.num, s.col, 7.5); ctx.globalAlpha = 1; } }
    ctx.restore(); ctx.save();
    for (const s of stubs){
      if (s.y1 < viewTop || s.y1 > viewTop + viewH) continue;
      ctx.globalAlpha = s.fade;
      badge(s.ex + 2, s.y1, s.num, s.col, s.hi ? 10 : 9);   // port numéroté sur le bord du panneau
      ctx.globalAlpha = 1;
    }
    // indicateur de défilement
    if (panelMax){
      const tr = viewH * viewH / (viewH + panelMax), ty = viewTop + (viewH - tr) * panelScroll / panelMax;
      ctx.fillStyle = 'rgba(56,200,255,.5)'; ctx.fillRect(px + pw - 5, ty, 3, tr);
    }
    ctx.restore();
    } finally{ keepOn--; }

    // --- dans la galaxie : sorties, autres systèmes k-space des chaînes, portails entre eux
    for (const { c } of lay){
      if (EX) break;   // vue agrandie : la galaxie est derrière
      const isF = FC === c, fade = FC && !isF ? 0.12 : 1;
      ctx.save(); ctx.globalAlpha = fade; ctx.setLineDash([2, 4]); ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(169,193,224,.8)';
      for (const l of c.links){
        const a = String(l.a), b = String(l.b); if (isJn(nodes[a]) || isJn(nodes[b])) continue;
        if (c.kind === 'hub' && (a === c.hubId || b === c.hubId) && l.type !== 'gate') continue;
        const ia = overlay.idx[a], ib = overlay.idx[b]; if (!(ia >= 0 && ib >= 0) || !SF[ia] || !SF[ib]) continue;
        ctx.beginPath(); ctx.moveTo(SX[ia], SY[ia]); ctx.lineTo(SX[ib], SY[ib]); ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const id of c.ids){
        if (isJn(nodes[id]) || c.exits.includes(id) || id === c.hubId) continue;   // Turnur garde son icône (losange), comme Thera
        const i = overlay.idx[id]; if (i == null || i < 0 || !SF[i] || !VIS[i]) continue;
        ctx.beginPath(); ctx.arc(SX[i], SY[i], rad(i) + 4, 0, 6.2832); ctx.strokeStyle = 'rgba(242,167,75,.7)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
      ctx.globalAlpha = FC && FC.kind === 'hub' ? 1 : fade;   // Thera / Turnur sélectionné : les sorties (WH d'entrée) des autres chaînes restent affichées
      const eolEnds = new Set(c.links.filter(l => l.eol).flatMap(l => [String(l.a), String(l.b)]));   // sorties dont le trou est en fin de vie : clignotent
      for (const id of c.exits){
        if (id === c.hubId) continue;
        const bk = eolEnds.has(String(id)) ? eolBlink() : 1;
        const i = overlay.idx[id]; if (i == null || i < 0 || !SF[i] || !VIS[i]) continue;
        const sx = SX[i], sy = SY[i], ri = rad(i), n = nodes[id], col = CLS_COL[n.cls] || '#ffcf8a';
        if (isF){
          // chaîne sélectionnée : sorties en surbrillance
          const ph2 = reduced ? 0.4 : (now % 1600) / 1600;
          const ec = exitLk(n.cls);   // sortie : vert HS, orange LS, rouge 0.0
          ctx.beginPath(); ctx.arc(sx, sy, ri + 7 + ph2 * 16, 0, 6.2832); ctx.strokeStyle = ec; ctx.globalAlpha = fade * 0.8 * (1 - ph2); ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = FC && FC.kind === 'hub' ? 1 : fade;
          ctx.beginPath(); ctx.arc(sx, sy, ri + 3, 0, 6.2832); ctx.fillStyle = col; ctx.shadowColor = ec; ctx.shadowBlur = 18; ctx.fill(); ctx.shadowBlur = 0;
          { const ga0 = ctx.globalAlpha; ctx.globalAlpha = ga0 * bk; ctx.beginPath(); ctx.arc(sx, sy, ri + 7, 0, 6.2832); ctx.strokeStyle = ec; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = ga0; }
          const txt = '▲ ' + n.name + '  ' + (CLS_LBL[n.cls] || n.cls || '');
          ctx.font = font(700, 14); setLS(ctx, '.1em'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          const tw = ctx.measureText(txt).width;
          ctx.fillStyle = 'rgba(4,8,16,.88)'; ctx.fillRect(sx + ri + 10, sy - 10, tw + 12, 20);
          ctx.strokeStyle = ec; ctx.lineWidth = 1; ctx.strokeRect(sx + ri + 10.5, sy - 9.5, tw + 11, 19);
          ctx.fillStyle = '#ffcf8a'; ctx.fillText(txt, sx + ri + 16, sy + 1); setLS(ctx, '0px');
          continue;
        }
        { const ga0 = ctx.globalAlpha; ctx.globalAlpha = ga0 * bk; ctx.beginPath(); ctx.arc(sx, sy, ri + 5, 0, 6.2832); ctx.strokeStyle = exitLk(n.cls); ctx.lineWidth = 1.8; ctx.stroke(); ctx.globalAlpha = ga0; }
        if (FC && FC.kind !== 'hub') continue;
        const txt = '▲ ' + n.name;
        ctx.font = font(700, 12); setLS(ctx, '.08em'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const tw = ctx.measureText(txt).width; room(sx + ri + 7, sy + 4, tw + 6, 16);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.92)'; ctx.strokeText(txt, sx + ri + 8, sy + 12);
        ctx.fillStyle = col; ctx.fillText(txt, sx + ri + 8, sy + 12); setLS(ctx, '0px');
      }
      ctx.restore();
    }
  }
  function setFocus(key){
    focusKey = key; renderChainList(); kick(); draw();
  }
  let placedBoxes = [];

  /* ---------- Liste des chaînes (choisir lesquelles afficher) ---------- */
  const chBox = hud.querySelector('#gxChains'), chBody = hud.querySelector('#gxChBody'), chHead = hud.querySelector('#gxChHead');
  function renderChainList(){
    const cs = overlay.chains; chBox.hidden = !cs.length;
    hud.querySelector('#gxChCount').textContent = cs.length ? `(${shownChains().length}/${cs.length})` : '';
    if (!cs.length) return;
    const sel = chainSel(), all = cs.every(c => sel.has(c.key));
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch]));
    const mg = mergeOn();
    chBody.innerHTML = `<div class="gx-merge" role="radiogroup" aria-label="How the W-space panel shows the chains">
        <label title="Every chain on one page (Thera and Turnur keep their own box)"><input type="radio" name="gxMerge" value="1"${mg ? ' checked' : ''}> One page</label>
        <label title="One box per chain: ALPHA, BETA…"><input type="radio" name="gxMerge" value="0"${mg ? '' : ' checked'}> Separate (Alpha, Beta…)</label></div>
      <label class="gx-all"><input type="checkbox" data-all${all ? ' checked' : ''}> Show all chains</label>` + cs.map(c => `
      <div class="gx-row${sel.has(c.key) ? ' on' : ''}${focusKey === c.key ? ' focus' : ''}">
        <label${c.hasMe ? ' title="★ Your followed character is in this chain"' : ''}><input type="checkbox" data-key="${esc(c.key)}"${sel.has(c.key) ? ' checked' : ''}><b>${c.hasMe ? '★ ' : ''}${c.kind === 'hub' ? esc(c.key) : 'CHAIN ' + esc(c.key)}</b>
        <span>${c.kind === 'hub' ? (c.J.length - 1) + ' WH' : esc(c.name) + ' · ' + c.J.length + ' WH'} · ${c.exits.length} exit${c.exits.length > 1 ? 's' : ''}${c.exits.length ? ': ' + esc(c.exits.map(id => overlay.nodes[id].name).slice(0, 3).join(', ')) + (c.exits.length > 3 ? '…' : '') : ''}</span></label>
        <button type="button" class="gx-go" data-go="${esc(c.key)}" title="Select this chain (highlight its exits) and fly to them" aria-label="Fly to ${esc(c.key)}">⌖</button>
      </div>`).join('');
  }
  chBody.addEventListener('change', e => {
    const x = e.target;
    if (x.name === 'gxMerge'){ mergePref = x.value === '1'; store.set({ merge:mergePref }); focusKey = null; if (expandKey) setExpand(null); panelScroll = 0; renderChainList(); draw(); return; }
    if (x.type !== 'checkbox') return;
    const had = shownChains().length > 0;
    const regular = overlay.chains.filter(c => !hubChainKeys.has(c.key));
    const mine = regular.find(c => c.hasMe);
    if (x.hasAttribute('data-all')){
      enabledHubChains.clear();
      if (x.checked) for (const c of overlay.chains) if (hubChainKeys.has(c.key)) enabledHubChains.add(c.key);
      saveChainPrefs(x.checked ? { all:true } : { keys:[], skipMe:mine?.key || null });
    }else if (hubChainKeys.has(x.dataset.key)){
      if (x.checked) enabledHubChains.add(x.dataset.key);
      else enabledHubChains.delete(x.dataset.key);
    }else {
      const s = new Set([...chainSel()].filter(key => !hubChainKeys.has(key)));
      x.checked ? s.add(x.dataset.key) : s.delete(x.dataset.key);
      const all = regular.every(c => s.has(c.key));
      const prev = (chainPrefs() || {}).skipMe || null;
      const skipMe = mine && x.dataset.key === mine.key ? (x.checked ? null : mine.key) : (prev && (!mine || prev === mine.key) ? prev : null);
      saveChainPrefs(all ? { all:true } : { keys:[...s], skipMe });
    }
    renderChainList(); draw();
    if (had !== (shownChains().length > 0) || (x.checked && hubChainKeys.has(x.dataset.key))) flyTo(fitAll());
  });
  chBody.addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    const c = overlay.chains.find(c => c.key === b.dataset.go); if (!c) return;
    showChain(c.key);
    setFocus(c.key);
    if (c.kind === 'hub'){ flyTo(fitAll()); return; }
    const ii = (c.exits.length ? c.exits : c.J).map(id => overlay.idx[id]).filter(i => i >= 0);
    if (!ii.length) return;
    const xs = ii.map(i => X[i]), ys = ii.map(i => Y[i]);
    const span = Math.max(300, Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * 1.4);
    flyTo({ x:(Math.min(...xs) + Math.max(...xs)) / 2, y:(Math.min(...ys) + Math.max(...ys)) / 2 - 80, h:mode3d ? ii.reduce((s, i) => s + HH[i], 0) / ii.length : 0, k:Math.min(kFit * 14, Math.max(kFit * 2, (W * 0.55) / span)) });
  });
  chHead.addEventListener('click', () => {
    const open = chHead.getAttribute('aria-expanded') !== 'true';
    chHead.setAttribute('aria-expanded', String(open)); chBody.hidden = !open; store.set({ chOpen:open });
  });
  { const o = store.get().chOpen; if (o === false || (o == null && wrap.clientWidth < 720)){ chHead.setAttribute('aria-expanded', 'false'); chBody.hidden = true; } }

  // Système le plus proche d'un point de l'écran (fonctionne en plat comme en relief)
  function pick(sx, sy, maxPx){
    for (const h of boxHits) if (h.i >= 0 && Math.abs(h.x - sx) <= h.w / 2 && Math.abs(h.y - sy) <= h.h / 2) return h.i;
    // sous le panneau W-space (ou la chaîne déployée), les systèmes de la galaxie derrière ne réagissent pas au survol ni au clic
    if (shownChains().length || expandKey){ const r = activeRect(); if (r[2] > 0 && sx >= r[0] && sx <= r[0] + r[2] && sy >= r[1] && sy <= r[1] + r[3]) return -1; }
    let best = -1, bd = maxPx * maxPx;
    for (let i = 0; i < N; i++){ if (!VIS[i]) continue; const dx = SX[i] - sx, dy = SY[i] - sy, d = dx * dx + dy * dy; if (d < bd){ bd = d; best = i; } }
    return best;
  }

  /* ---------- Fiche d'un système ---------- */
  const card = hud.querySelector('#gxCard');
  function gateNeighbours(i){ const out = []; const g = G.g; for (let j = 0; j < g.length; j += 2){ if (g[j] === i) out.push(g[j + 1]); else if (g[j + 1] === i) out.push(g[j]); } return out; }
  function showCard(i){
    selected = i; draw();
    if (i < 0){ card.hidden = true; return; }
    const R = REGIONS[REG[i]], b = B(), nodes = (b && b.chain()) || {};
    const inChainId = Object.keys(nodes).find(id => nodes[id] && chainIndex(nodes[id], id) === i);
    const nb = gateNeighbours(i), jb = jbOf(i);
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
    const jbRow = jb.length ? `<dt>Bridge</dt><dd>${jb.map(n => `<button type="button" class="plink" data-gx="${n}">🌉 ${esc(NAMES[n])}</button>`).join(', ')}</dd>` : '';
    card.innerHTML = `
      <div class="gx-ch"><b>${esc(NAMES[i])}</b><span class="gx-sb" style="color:${COL[i]};border-color:${COL[i]}">${esc(secLabel(i))}</span><button type="button" class="gx-x" aria-label="Close">×</button></div>
      <dl class="kv"><dt>Region</dt><dd>${esc(R.name)}</dd><dt>Gates</dt><dd>${R.wh ? 'None (wormhole space)' : nb.length + ' · ' + nb.slice(0, 6).map(n => `<button type="button" class="plink" data-gx="${n}">${esc(NAMES[n])}</button>`).join(', ') + (nb.length > 6 ? '…' : '')}</dd>${jbRow}
      <dt>ID</dt><dd class="mono">${IDS[i]}</dd>${inChainId ? (() => { const ss = (nodes[inChainId].sigs ? (Array.isArray(nodes[inChainId].sigs) ? nodes[inChainId].sigs : Object.values(nodes[inChainId].sigs)) : []).filter(Boolean), w = ss.filter(s => /wormhole|trou de ver/i.test((s.group || '') + ' ' + (s.type || ''))).length;   // signatures relevées sur la carte
        return `<dt>Sigs</dt><dd>${ss.length ? `📡 ${ss.length}${w ? ` · <b>${w} WH</b>` : ''} · ${ss.slice(0, 6).map(s => esc(s.id)).join(', ')}${ss.length > 6 ? '…' : ''}` : '<span class="dim">none recorded</span>'}</dd>`; })() : ''}</dl>${killsHtml(i, 12, true)}
      <div class="row">${R.wh && i !== theraIndex ? '' : '<button type="button" class="small primary" data-act="dest">Set destination</button>'}${inChainId ? '<button type="button" class="small" data-act="chain">Show in chain</button>' : ''}${ISWH[i] ? '' : '<button type="button" class="small" data-act="zoom">Zoom here</button>'}</div>`;
    card.hidden = false;
    card.querySelector('.gx-x').onclick = () => showCard(-1);
    card.querySelectorAll('[data-gx]').forEach(x => x.onclick = () => focusIdx(Number(x.dataset.gx)));
    const act = card.querySelector('[data-act="dest"]'); if (act) act.onclick = () => b && b.dest(String(IDS[i]));
    const ch = card.querySelector('[data-act="chain"]'); if (ch) ch.onclick = () => { setOn(false); setTimeout(() => b && b.focus(inChainId), 60); };
    const zb = card.querySelector('[data-act="zoom"]'); if (zb) zb.onclick = () => flyTo({ x:X[i], y:Y[i], h:mode3d ? HH[i] : 0, k:kFit * 22 });
  }
  function focusIdx(i, k){ if (i < 0 || i == null) return; showCard(i); if (ISWH[i]) return; flyTo({ x:X[i], y:Y[i], h:mode3d ? HH[i] : 0, k:k || Math.max(cam.k, kFit * 14) }); }

  /* ---------- Recherche ---------- */
  const find = hud.querySelector('.gx-find'), fin = hud.querySelector('#gxFind'), dl = hud.querySelector('#gxList');
  fin.addEventListener('input', () => {
    const q = fin.value.trim().toLowerCase(); dl.innerHTML = '';
    if (q.length < 2) return;
    let c = 0; for (let i = 0; i < N && c < 12; i++) if (NAMES[i].toLowerCase().startsWith(q)){ const o = document.createElement('option'); o.value = NAMES[i]; dl.appendChild(o); c++; }
  });
  find.addEventListener('submit', e => {
    e.preventDefault();
    const q = fin.value.trim().toLowerCase(); if (!q) return;
    let i = byName.get(q); if (i == null) for (let j = 0; j < N; j++) if (NAMES[j].toLowerCase().startsWith(q)){ i = j; break; }
    if (i == null){ const R = REGIONS.find(R => R.name.toLowerCase() === q || R.name.toLowerCase().replace(/\s/g, '') === q.replace(/\s/g, ''));
      if (R){ flyTo({ x:R.x, y:R.y, h:mode3d ? R.h : 0, k:kFit * 6 }); return; }
      B() && B().toast(`"${fin.value}" not found in New Eden.`, true); return; }
    focusIdx(i, kFit * 13);
  });

  /* ---------- Route envoyée au jeu (Set dest. / Add waypoint) ----------
     Plus court chemin par les portes (comme le pilote automatique, préférence « Shorter »), depuis le système du pilote
     ou depuis le dernier point de passage. Pilote en W-space : on passe d'abord par les trous de la carte jusqu'à une sortie.
     La galaxie peut être estompée autour de la route (réglage gardé dans ce navigateur). */
  let routeSt = null, dimOn = store.get().routeDim !== false, gAdj = null;
  function gateAdj(){
    if (gAdj) return gAdj;
    gAdj = Array.from({ length:N }, () => []); const g = G.g;
    for (let j = 0; j < g.length; j += 2){ gAdj[g[j]].push(g[j + 1]); gAdj[g[j + 1]].push(g[j]); }
    return gAdj;
  }
  function idxOf(id){
    if (id == null) return -1;
    const i = byId.get(String(id)); if (i != null) return i;
    const b = B(), n = b && b.chain() && b.chain()[id];
    const j = n && n.name ? byName.get(plainName(n).toLowerCase()) ?? byName.get(String(n.name).toLowerCase()) : null;
    return j == null ? -1 : j;
  }
  // jump bridges du perso (seulement si 🌉 JB est allumé et qu'il en a) : liste d'adjacence par index de la galaxie
  function jbAdj(){
    const b = B(), list = !b ? [] : b.routeBridges ? b.routeBridges() : b.jumpBridges ? b.jumpBridges() : [], m = new Map();
    for (const j of list){ const a = byId.get(String(j.a)), c = byId.get(String(j.b)); if (a == null || c == null) continue;
      (m.get(a) || m.set(a, []).get(a)).push(c); (m.get(c) || m.set(c, []).get(c)).push(a); }
    return m;
  }
  function bfsRoute(s, t, useWh, avoid, useJb){   // avoid(i) : système à éviter (sauf le départ et l'arrivée) ; useJb : jump bridges du perso
    const adj = gateAdj(), wh = new Map(), jb = useJb ? jbAdj() : new Map();
    if (useWh){
      const b = B(), L = (b && b.links()) || {};
      for (const l of [...Object.values(L), ...(b?.publicRouteLinks?.() || [])]){ if (!l || l.type === 'gate') continue; const a = idxOf(l.a), c = idxOf(l.b); if (a < 0 || c < 0) continue;
        (wh.get(a) || wh.set(a, []).get(a)).push(c); (wh.get(c) || wh.set(c, []).get(c)).push(a); }
    }
    const prev = new Int32Array(N).fill(-2), viaWh = new Uint8Array(N), viaJb = new Uint8Array(N), q = [s]; prev[s] = -1;
    for (let h = 0; h < q.length; h++){
      const u = q[h]; if (u === t) break;
      for (const v of adj[u]) if (prev[v] === -2 && !(avoid && v !== t && avoid(v))){ prev[v] = u; q.push(v); }
      for (const v of (jb.get(u) || [])) if (prev[v] === -2 && !(avoid && v !== t && avoid(v))){ prev[v] = u; viaJb[v] = 1; q.push(v); }
      for (const v of (wh.get(u) || [])) if (prev[v] === -2 && !(avoid && v !== t && avoid(v))){ prev[v] = u; viaWh[v] = 1; q.push(v); }
    }
    if (prev[t] === -2) return null;
    const path = [], whs = [], jbs = []; for (let v = t; v !== -1; v = prev[v]){ path.push(v); whs.push(viaWh[v]); jbs.push(viaJb[v]); }
    path.reverse(); whs.reverse(); jbs.reverse(); return { path, wh:whs, jb:jbs };
  }
  // Liste envoyée au jeu : seulement les points de passage nécessaires, la destination finale en dernier.
  // Un tronçon est confié au pilote automatique d'EVE (sans point intermédiaire) quand il suit les portes, qu'il est aussi court que possible
  // et qu'aucun autre trajet aussi court ne sort des systèmes permis par le mode (high-sec pour Safer / WH sans LS-NS, sinon tous).
  function compactWaypoints(seq, mode, onRoute){
    const adj = gateAdj(), strict = mode === 'safer' || mode === 'whhs';
    const ok = v => !strict || onRoute.has(v) || (!ISWH[v] && !isPoch(v) && secRound(SEC[v]) >= 0.45);
    const out = []; let a = 0;
    while (a < seq.length - 1){
      const s = seq[a], dist = new Int32Array(N).fill(-1), all = new Float64Array(N), good = new Float64Array(N), q = [s];
      dist[s] = 0; all[s] = 1; good[s] = 1;
      for (let h = 0; h < q.length; h++){ const u = q[h];
        for (const v of adj[u]){
          if (dist[v] === -1){ dist[v] = dist[u] + 1; q.push(v); }
          if (dist[v] === dist[u] + 1){ all[v] += all[u]; if (ok(v)) good[v] += good[u]; }
        } }
      let j = a + 1;
      if (adj[seq[a]].includes(seq[a + 1])){
        while (j + 1 < seq.length && adj[seq[j]].includes(seq[j + 1]) && dist[seq[j + 1]] === j + 1 - a && good[seq[j + 1]] === all[seq[j + 1]]) j++;
      }
      out.push(seq[j]); a = j;
    }
    return out.map(i => IDS[i]);
  }
  async function planDestination(destId, mode){
    const b = B(), t = idxOf(destId);
    const s = idxOf((b?.current() || { id:b?.me() }).id);
    if (t < 0) throw new Error('This system is not on the galaxy map.');
    if (s < 0) throw new Error('Your current system is unknown.');
    if (s === t) throw new Error('You are already in this system.');
    let route;
    if (mode === 'safer' && !b?.demo()){
      if (ISWH[s] || ISWH[t]) throw new Error('Choose With wormholes for travel into or out of wormhole space.');
      const ids = await b.saferRoute(IDS[s], IDS[t]);
      const path = (ids || []).map(idxOf);
      if (path[0] === s && path.at(-1) === t && path.every(i => i >= 0)) route = { path, wh:path.map(() => 0) };
    }else if (mode === 'whhs'){   // trous de ver, sans low-sec ni null-sec (ni Pochven) en k-space
      route = bfsRoute(s, t, true, v => !ISWH[v] && (isPoch(v) || secRound(SEC[v]) < 0.45));
    }else if (mode === 'jb'){   // portes + jump bridges du perso (trous de ver seulement pour sortir de / entrer en W-space)
      route = bfsRoute(s, t, !!(ISWH[s] || ISWH[t]), null, true);
    }else route = bfsRoute(s, t, mode === 'wh');
    if (!route) throw new Error('No route found for this routing mode.');
    if (!route.jb) route.jb = route.path.map(() => 0);
    const firstWh = route.wh.indexOf(1);
    if (mode === 'wh' && firstWh < 0) throw new Error('No known wormhole shortcut for this destination. Choose Shorter or Safer.');
    if (mode === 'jb' && !route.jb.includes(1)) throw new Error('No jump bridge saves jumps to this destination. Choose another mode.');
    // entrée à envoyer au jeu : le premier trou de ver pris depuis le k-space (depuis votre chaîne, on en sort d'abord : ex. vers Thera, l'entrée est la sortie k-space qui y mène)
    let kWh = -1; for (let k = 1; k < route.path.length; k++) if (route.wh[k] && !ISWH[route.path[k - 1]]){ kWh = k; break; }
    const entrance = firstWh < 0 ? null : kWh > 0 ? route.path[kWh - 1] : route.path[firstWh - 1];
    const jumps = route.path.flatMap((i, k) => route.wh[k] ? [NAMES[route.path[k - 1]] + ' → ' + NAMES[i]] : []);
    const wpIdx = firstWh < 0 ? route.path.slice(1)
      : kWh > 0 ? route.path.slice(1, kWh).filter(i => !ISWH[i]) : route.path.slice(1, firstWh);
    const waypoints = wpIdx.length ? compactWaypoints([s, ...wpIdx], mode, new Set(route.path)) : [];
    let gates = 0, whs = 0, jbs = 0, ls = 0, ns = 0;   // résumé pour le choix du mode avant validation
    for (let k = 1; k < route.path.length; k++){ const v = route.path[k]; if (route.wh[k]) whs++; else if (route.jb[k]) jbs++; else gates++; if (ISWH[v]) continue; const sc = secRound(SEC[v]); if (sc <= 0) ns++; else if (sc < 0.45) ls++; }
    const bridges = route.path.flatMap((i, k) => route.jb[k] ? [NAMES[route.path[k - 1]] + ' » ' + NAMES[i]] : []);
    return { ...route, waypoints, jumps, bridges, entranceName:entrance === null ? '' : NAMES[entrance], sum:{ gates, whs, jbs, ls, ns }, names:route.path.map(i => NAMES[i]) };
  }
  function setRoute(destId, add, plan){
    const b = B(); const t = idxOf(destId);
    if (t < 0){ b && b.toast('This system is not on the galaxy map.', true); return; }
    let s = -1;
    if (add && routeSt) s = routeSt.path[routeSt.path.length - 1];
    else { const c = b && (b.current() || (b.me() != null ? { id:String(b.me()) } : null)); s = c ? idxOf(c.id) : -1; }
    if (s < 0){ b && b.toast('Your current system is unknown: the route cannot be drawn on the galaxy.', true); return; }
    if (s === t && !(add && routeSt)){ routeSt = null; renderRouteCard(); draw(); return; }
    const r = plan || bfsRoute(s, t, !!ISWH[s]);
    if (!r){ b && b.toast(`No stargate route to ${NAMES[t]}${ISWH[s] ? ' from your wormhole chain' : ''}.`, true); return; }
    const rjb = r.jb || r.path.map(() => 0);
    if (add && routeSt){ routeSt.jb = routeSt.jb || routeSt.path.map(() => 0); routeSt.path.push(...r.path.slice(1)); routeSt.wh.push(...r.wh.slice(1)); routeSt.jb.push(...rjb.slice(1)); routeSt.wps.push(t); }
    else routeSt = { path:r.path, wh:r.wh, jb:rjb, wps:[t], start:s, jumps:[...(r.jumps || []), ...(r.bridges || []).map(x => '🌉 ' + x)] };
    if (trk.hidden) setTrackHidden(false);   // une nouvelle destination rouvre le widget de route
    renderRouteCard();
    if (!on) setOn(true);
    fitRoute();
  }
  function clearRoute(){ routeSt = null; renderRouteCard(); draw(); }

  /* ---------- Widget « trajet en cours » ----------
     Dès qu'une destination est envoyée au jeu, les systèmes de la route s'affichent à la queue leu leu, en bas de la carte
     (vue chaîne comme vue galaxie). À chaque saut du pilote suivi, la progression avance : systèmes passés cochés,
     système actuel cerclé, barre de progression, nombre de sauts restants. Hors de la route : signalé, la route reste. */
  const trk = document.createElement('section');
  trk.className = 'rt-track'; trk.setAttribute('aria-label', 'Route in progress');
  trk.innerHTML = `<div class="rt-h"><b>▶ ROUTE</b><span class="rt-t"></span><span class="rt-n" role="status"></span>
      <button type="button" class="rt-min" title="Fold or unfold the route" aria-expanded="true">▾</button><button type="button" class="rt-x" title="Close this widget (it opens again with your next destination)" aria-label="Close the route widget">✕</button></div>
    <div class="rt-row"><ol class="rt-list"></ol></div><div class="rt-bar"><i></i></div>
    <div class="rt-empty">No route. Set a destination on a system: its jumps show here and tick off as you travel.</div>`;
  wrap.appendChild(trk);
  const tst = document.createElement('style');
  tst.textContent = `.rt-track{position:absolute;z-index:9;left:12px;right:12px;bottom:14px;
      background:rgba(8,13,24,.94);border:1px solid #3a4a68;border-left:3px solid #ffd36b;border-radius:4px;box-shadow:0 8px 30px rgba(0,0,0,.55);font-family:var(--mono,monospace);color:#dfe6f2}
    .rt-track[hidden]{display:none}
    .rt-h{display:flex;align-items:center;gap:10px;padding:6px 8px 4px 10px;font-size:11.5px;letter-spacing:.04em}
    .rt-h b{color:#ffd36b;letter-spacing:.18em;font-size:11px}.rt-t{color:#e9eef7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .rt-n{margin-left:auto;color:#9fb0cc;white-space:nowrap}.rt-n .off{color:#ff7a6b}.rt-n .done{color:#7be08a}
    .rt-h button{background:none;border:1px solid #2c3b58;color:#8fd8ff;padding:1px 7px;font-size:11px;border-radius:3px;cursor:pointer}
    .rt-row{overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;padding:2px 8px 4px}
    .rt-list{display:flex;list-style:none;margin:0;padding:10px 6px 6px;gap:0;width:max-content}
    .rt-list li{position:relative;display:flex;flex-direction:column;align-items:center;width:78px;flex:none;font-size:10.5px;text-align:center}
    .rt-list li::before{content:'';position:absolute;top:8px;left:-50%;width:100%;height:2px;background:#ffd36b;opacity:.55;z-index:0}
    .rt-list li:first-child::before{display:none}.rt-list li.wh::before{background:none;border-top:2px dashed #c07cff;opacity:.9;height:0}
    .rt-list li.jb::before{background:none;border-top:2px dashed #5fe08a;opacity:.95;height:0}
    .rt-list li.past::before{background:#5d6b86;opacity:.6}.rt-list li.past.jb::before{background:none;border-color:#5d6b86}.rt-list li.past.wh::before{background:none;border-color:#5d6b86}
    .rt-dot{position:relative;z-index:1;width:14px;height:14px;border-radius:50%;border:2px solid #050810;box-shadow:0 0 0 1px #3a4a68}
    .rt-list li.wp .rt-dot{box-shadow:0 0 0 2px #ffd36b}.rt-list li.dest .rt-dot{border-radius:2px;transform:rotate(45deg);box-shadow:0 0 0 2px #ffd36b}
    .rt-nm{margin-top:5px;max-width:74px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#e6ecf6}
    .rt-sc{font-size:9.5px;opacity:.9}
    .rt-list li.past{display:none}.rt-list li.past + li:not(.past)::before{display:none}   /* systèmes passés : retirés, la liste commence au système du pilote */
    .rt-list li.here .rt-dot{box-shadow:0 0 0 2px #38c8ff,0 0 12px 3px rgba(56,200,255,.7);animation:rtP 1.6s ease-in-out infinite}
    .rt-list li.here .rt-nm{color:#38c8ff;font-weight:700}.rt-list li.here::after{content:'YOU';position:absolute;top:-11px;font-size:8.5px;letter-spacing:.14em;color:#38c8ff}
    .rt-list li.next .rt-nm{color:#ffd36b}
    @keyframes rtP{50%{box-shadow:0 0 0 4px #38c8ff,0 0 18px 6px rgba(56,200,255,.35)}}
    @media (prefers-reduced-motion:reduce){.rt-list li.here .rt-dot{animation:none}}
    .rt-bar{height:4px;margin:0 10px 8px;background:#1b253a;border-radius:2px;overflow:hidden}
    .rt-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#38c8ff,#ffd36b);transition:width .6s ease}
    .rt-track.min .rt-row,.rt-track.min .rt-bar{display:none}
    .rt-empty{padding:2px 12px 10px;font-size:11px;color:#8b98b0}.rt-track.has .rt-empty,.rt-track:not(.has) .rt-row,.rt-track:not(.has) .rt-bar}
    .rt-track.min .rt-empty{display:none}.rt-track:not(.has) .rt-t{color:#8b98b0}
    .gx-kdim{display:flex;align-items:center;gap:5px;padding:0 8px;border:1px solid var(--line-hi,#2c3b58);background:rgba(4,8,16,.85);color:#ffd36b;font-family:var(--mono,monospace);font-size:12px;cursor:default}
    .gx-jdc{color:#8fb4ff}.gx-jdc select{background:#0a1222;color:#dbe6f5;border:1px solid var(--line-hi,#2c3b58);font:inherit;font-size:11px;padding:2px 3px}
    .gx-kdim input{width:90px;accent-color:#ffd36b}.gx-kdim output{min-width:34px;color:#9fb0cc;font-size:10.5px}
    #mapwrap .gx-legend{left:var(--rt-l,44px);bottom:calc(14px + var(--rt-h,0px))}`;
  document.head.appendChild(tst);
  let trkKey = '', trkAt = -1, trkOff = false;
  const secTxt = i => ISWH[i] ? (whClass(i) || 'W-space') : isPoch(i) ? 'Pochven' : secRound(SEC[i]).toFixed(1);
  const secCol = i => COL[i];
  function renderTrack(save){
    const bd = B();
    if (save && !(bd && bd.demo())) store.set({ route:routeSt ? { path:routeSt.path, wh:routeSt.wh, jb:routeSt.jb, wps:routeSt.wps, t:Date.now() } : null });   // gardée après un rechargement (pas en démo)
    if (!routeSt){   // pas de route : le widget reste là, vide (repliable)
      trkKey = ''; trk.classList.remove('has');
      trk.querySelector('.rt-t').textContent = 'No route'; trk.querySelector('.rt-n').textContent = '';
      trk.querySelector('.rt-list').innerHTML = ''; placeTrack(); return;
    }
    const P = routeSt.path, key = P.join(',');
    if (key !== trkKey){   // nouvelle route : on reconstruit la liste et le widget se déplie
      trkKey = key; trkAt = 0; trkOff = false;
      trk.classList.add('has'); setTrackMin(false);
      const wps = new Set(routeSt.wps), last = P[P.length - 1];
      trk.querySelector('.rt-list').innerHTML = P.map((i, k) =>
        `<li class="${routeSt.wh[k] ? 'wh' : routeSt.jb?.[k] ? 'jb' : ''}${i === last ? ' dest' : wps.has(i) ? ' wp' : ''}" title="${NAMES[i]} · ${secTxt(i)}${routeSt.wh[k] ? ' · through a wormhole' : routeSt.jb?.[k] ? ' · through a jump bridge' : ''}">
          <span class="rt-dot" style="background:${secCol(i)}"></span><span class="rt-nm">${NAMES[i]}</span><span class="rt-sc" style="color:${secCol(i)}">${secTxt(i)}</span></li>`).join('');
      trk.querySelector('.rt-t').textContent = `${NAMES[P[0]]} → ${NAMES[last]}`;
    }
    placeTrack();
    trackProgress(true);
  }
  function setTrackMin(m){
    trk.classList.toggle('min', m);
    const b = trk.querySelector('.rt-min'); b.textContent = m ? '▴' : '▾'; b.setAttribute('aria-expanded', String(!m));
    store.set({ rtMin:m }); placeTrack();
  }
  /* Largeur : tout le bas de la carte, entre la publicité (si elle déborde sur la carte) et les boutons du bas à droite.
     La légende de la galaxie remonte au-dessus (--rt-h) et le panneau W-space s'arrête au-dessus du widget. */
  // ✕ : ferme le widget (la route reste sur la galaxie) ; il se rouvre à la prochaine destination ou avec ⤢ Fit de la galaxie
  function setTrackHidden(h){ trk.hidden = h; store.set({ rtHide:h }); placeTrack(); }
  function placeTrack(){
    if (trk.hidden){ wrap.style.removeProperty('--rt-h'); wrap.style.removeProperty('--rt-l'); return; }
    const wr = wrap.getBoundingClientRect(); if (!wr.width) return;
    let left = 12, right = wr.width - 12;
    const ad = document.getElementById('adZone');
    if (ad && !ad.hidden){ const r = ad.getBoundingClientRect();
      if (r.width && r.height && r.left < wr.left + wr.width / 2 && r.right > wr.left && r.top < wr.bottom && r.bottom > wr.bottom - 160) left = Math.max(left, r.right - wr.left + 10); }
    const hc = wrap.querySelector('.hudctl');
    if (hc){ const r = hc.getBoundingClientRect(); if (r.width && r.height && r.left > wr.left + wr.width / 2) right = Math.min(right, r.left - wr.left - 10); }
    if (right - left < 260){ left = 12; right = wr.width - 12; }   // trop étroit : toute la largeur
    trk.style.left = left + 'px'; trk.style.right = (wr.width - right) + 'px';
    wrap.style.setProperty('--rt-h', (trk.offsetHeight + 8) + 'px'); wrap.style.setProperty('--rt-l', left + 'px');   // légende de la galaxie : juste au-dessus
  }
  new ResizeObserver(() => placeTrack()).observe(wrap);
  setInterval(() => { if (!document.hidden) placeTrack(); }, 2000);   // la publicité et les boutons du bas peuvent apparaître après coup
  setTrackMin(!!store.get().rtMin);
  trk.hidden = !!store.get().rtHide;
  renderTrack();
  function trackProgress(force){
    if (!routeSt) return;
    const b = B(), c = b && (b.current() || (b.me() != null ? { id:String(b.me()) } : null));
    const P = routeSt.path, i = c ? idxOf(c.id) : -1;
    let at = trkAt, off = false;
    if (i >= 0){
      // la position la plus proche de l'étape actuelle (une route peut repasser par le même système)
      let best = -1; for (let k = 0; k < P.length; k++) if (P[k] === i && (best < 0 || Math.abs(k - trkAt) < Math.abs(best - trkAt))) best = k;
      if (best >= 0) at = best; else off = true;
    }
    if (!force && at === trkAt && off === trkOff) return;
    const arrived = !off && at === P.length - 1 && P.length > 1;
    if (arrived && trkAt !== at && !force && b) b.toast('Arrived: ' + NAMES[P[at]] + '.');
    trkAt = at; trkOff = off;
    const lis = trk.querySelectorAll('.rt-list li');
    lis.forEach((li, k) => { li.classList.toggle('past', k < at); li.classList.toggle('here', k === at && !off); li.classList.toggle('next', k === at + 1 && !off); });
    const total = P.length - 1, left = total - at;
    trk.querySelector('.rt-bar i').style.width = (total ? at / total * 100 : 100) + '%';
    trk.querySelector('.rt-n').innerHTML = off ? `<span class="off">⚠ Off route (${c && c.name ? String(c.name).replace(/[<>&"]/g, '') : 'unknown'})</span> · ${left} jump${left > 1 ? 's' : ''} left`
      : arrived ? '<span class="done">✓ Arrived</span>' : `${at} / ${total} · ${left} jump${left > 1 ? 's' : ''} left`;
    const cur = lis[at]; if (cur){ const row = trk.querySelector('.rt-row'); row.scrollTo({ left:Math.max(0, cur.offsetLeft - row.clientWidth / 2 + cur.offsetWidth / 2), behavior:force ? 'auto' : 'smooth' }); }
  }
  setInterval(() => trackProgress(false), 1000);
  trk.querySelector('.rt-x').addEventListener('click', () => setTrackHidden(true));
  trk.querySelector('.rt-min').addEventListener('click', () => setTrackMin(!trk.classList.contains('min')));
  function routeInfo(){
    const P = routeSt.path; let gates = 0, ls = 0, ns = 0, whs = 0, jbs = 0;
    for (let k = 1; k < P.length; k++){ if (routeSt.wh[k]){ whs++; continue; } if (routeSt.jb?.[k]) jbs++; else gates++; const v = P[k]; if (ISWH[v]) continue; const sc = secRound(SEC[v]); if (sc <= 0) ns++; else if (sc < 0.45) ls++; }
    return { gates, ls, ns, whs, jbs };
  }
  function renderRouteCard(){
    const box = hud.querySelector('#gxRoute');
    renderTrack(true);
    if (!routeSt){ box.hidden = true; return; }
    const P = routeSt.path, inf = routeInfo(), dest = routeSt.wps[routeSt.wps.length - 1];
    box.hidden = false;
    hud.querySelector('#gxRtTxt').textContent = `${NAMES[P[0]]} → ${NAMES[dest]}`;
    const bits = [`${inf.gates} jump${inf.gates > 1 ? 's' : ''}`];
    if (inf.whs) bits.push(`${inf.whs} wormhole jump${inf.whs > 1 ? 's' : ''}`);
    if (inf.jbs) bits.push(`${inf.jbs} jump bridge${inf.jbs > 1 ? 's' : ''}`);
    if (routeSt.wps.length > 1) bits.push(`${routeSt.wps.length - 1} waypoint${routeSt.wps.length > 2 ? 's' : ''}`);
    hud.querySelector('#gxRtSub').innerHTML = bits.join(' · ') + (inf.ls || inf.ns ? ` · <span class="warn">⚠ ${[inf.ls ? inf.ls + ' low-sec' : '', inf.ns ? inf.ns + ' null-sec' : ''].filter(Boolean).join(', ')}</span>` : ' · <span class="ok">high-sec only</span>');
    if (routeSt.jumps?.length) hud.querySelector('#gxRtSub').append(document.createTextNode(' · ' + routeSt.jumps.join(' · ')));
    const d = hud.querySelector('#gxRtDim'); d.setAttribute('aria-pressed', String(dimOn)); d.textContent = dimOn ? '◐ Dim galaxy: on' : '◐ Dim galaxy: off';
  }
  function fitRoute(){
    if (!routeSt) return;
    const P = routeSt.path.filter(i => !ISWH[i] || i === theraIndex); if (!P.length) return;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, hs = 0;
    for (const i of P){ const [px, py, ph] = i === theraIndex ? theraAnchor : [X[i], Y[i], HH[i]];   // Thera : son point fixe
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); hs += ph; }
    const PR = panelRect(), aw = PR[2] && PR[1] < H * 0.4 ? PR[0] : W, ah = PR[2] && PR[1] >= H * 0.4 ? PR[1] : H;
    const bw = Math.max(400, x1 - x0), bh = Math.max(400, y1 - y0);
    const kk = Math.min((aw - 160) / bw, (ah - 200) / bh), cx = (x0 + x1) / 2 + (W / 2 - aw / 2) / kk, cy = (y0 + y1) / 2 + (H / 2 - ah / 2) / kk;
    flyTo(mode3d ? { x:cx, y:cy, h:hs / P.length, k:kk } : { x:cx, y:cy, h:0, k:kk });
  }
  function drawRoute(rad, room, z){
    if (!routeSt) return;
    const P = routeSt.path, now = performance.now();
    if (dimOn){ ctx.fillStyle = 'rgba(2,4,9,.74)'; ctx.fillRect(0, 0, W, H); }
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const seg = (a, b) => { ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); };
    const onMap = i => (!ISWH[i] || i === theraIndex) && SF[i] > 0;   // Thera a un point fixe sur la carte
    const ok = (a, b) => onMap(a) && onMap(b);
    // gaine sombre, trait doré, flux animé vers la destination
    ctx.beginPath(); for (let k = 1; k < P.length; k++) if (!routeSt.wh[k] && !routeSt.jb?.[k] && ok(P[k - 1], P[k])) seg(P[k - 1], P[k]);
    ctx.strokeStyle = 'rgba(2,4,8,.9)'; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 3.2; ctx.shadowColor = '#ffb23f'; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.setLineDash([4, 10]); ctx.lineDashOffset = reduced ? 0 : -((now / 30) % 14); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    ctx.beginPath(); ctx.strokeStyle = '#c07cff'; ctx.lineWidth = 2.4; ctx.setLineDash([5, 5]);
    for (let k = 1; k < P.length; k++) if (routeSt.wh[k] && ok(P[k - 1], P[k])){
      const a = P[k - 1], b = P[k], dx = SX[b] - SX[a], dy = SY[b] - SY[a];
      ctx.moveTo(SX[a], SY[a]); ctx.quadraticCurveTo((SX[a] + SX[b]) / 2 - dy * 0.18, (SY[a] + SY[b]) / 2 + dx * 0.18, SX[b], SY[b]);
    }
    ctx.stroke(); ctx.setLineDash([]);
    // jump bridges : arc vert en tirets
    ctx.beginPath(); ctx.strokeStyle = '#5fe08a'; ctx.lineWidth = 2.8; ctx.setLineDash([7, 5]);
    for (let k = 1; k < P.length; k++) if (routeSt.jb?.[k] && ok(P[k - 1], P[k])){
      const a = P[k - 1], b = P[k], dx = SX[b] - SX[a], dy = SY[b] - SY[a];
      ctx.moveTo(SX[a], SY[a]); ctx.quadraticCurveTo((SX[a] + SX[b]) / 2 + dy * 0.15, (SY[a] + SY[b]) / 2 - dx * 0.15, SX[b], SY[b]);
    }
    ctx.stroke(); ctx.setLineDash([]);
    // systèmes de la route, à leur couleur, par-dessus le voile
    for (let k = 0; k < P.length; k++){
      const i = P[k]; if (!onMap(i)) continue;
      const ri = Math.max(2.6, rad(i) + 1.6);
      ctx.beginPath(); ctx.arc(SX[i], SY[i], ri + 1.6, 0, 6.2832); ctx.fillStyle = 'rgba(2,4,8,.95)'; ctx.fill();
      ctx.beginPath(); ctx.arc(SX[i], SY[i], ri, 0, 6.2832); ctx.fillStyle = COL[i]; ctx.fill();
      if (routeSt.wh[k]){ ctx.beginPath(); ctx.arc(SX[i], SY[i], ri + 6, 0, 6.2832); ctx.strokeStyle = '#c07cff'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); }
    }
    // départ, points de passage et destination : toujours nommés ; les autres systèmes si la place le permet
    const label = (i, txt, col, big) => {
      if (!onMap(i)) return;
      ctx.font = big ? font(700, 14) : mono(10.5); setLS(ctx, big ? '.1em' : '0px'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(txt).width, x = SX[i] + rad(i) + 9, y = SY[i];
      if (!big && !room(x - 2, y - 8, tw + 4, 16)) return;
      if (big){ room(x - 4, y - 11, tw + 12, 22, true); ctx.fillStyle = 'rgba(4,8,16,.9)'; ctx.fillRect(x - 4, y - 11, tw + 12, 22); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.strokeRect(x - 3.5, y - 10.5, tw + 11, 21); }
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.95)'; if (!big) ctx.strokeText(txt, x, y + 1);
      ctx.fillStyle = col; ctx.fillText(txt, x + (big ? 2 : 0), y + 1); setLS(ctx, '0px');
    };
    const firstK = P.findIndex(i => !ISWH[i]);
    if (firstK >= 0) label(P[firstK], (firstK > 0 ? '⇄ ' : '● ') + NAMES[P[firstK]], '#38c8ff', true);
    routeSt.wps.forEach((w, n) => label(w, (n === routeSt.wps.length - 1 ? '◆ ' : '◇ ' + (n + 1) + ' · ') + NAMES[w], '#ffd36b', true));
    if (P.length <= 60) for (const i of P) if (i !== P[firstK] && !routeSt.wps.includes(i)) label(i, NAMES[i] + ' ' + secRound(SEC[i]).toFixed(1), 'rgba(235,240,250,.95)', false);
    ctx.restore();
  }
  hud.querySelector('#gxRtDim').addEventListener('click', () => { dimOn = !dimOn; store.set({ routeDim:dimOn }); renderRouteCard(); draw(); });
  hud.querySelector('#gxRtFit').addEventListener('click', () => { if (trk.hidden) setTrackHidden(false); fitRoute(); });
  hud.querySelector('#gxRtX').addEventListener('click', clearRoute);
  hud.querySelector('#gx3d').addEventListener('click', () => setMode(!mode3d));
  function refreshSystemColours(){
    for (let i = 0; i < N; i++) COL[i] = colorOf(i);
    if (routeSt) renderRouteCard();
    if (selected >= 0 && !card.hidden) showCard(selected);
    tip.hidden = true;
    kick();
  }
  function setGrey(on){
    greyK = !!on;
    const b = hud.querySelector('#gxSec'); b.setAttribute('aria-pressed', String(!greyK)); b.textContent = greyK ? 'GREY' : 'SEC';
    b.title = greyK ? 'K-space systems are grey: click to colour them by security status' : 'K-space systems are coloured by security status: click to make them all grey';
    legend.querySelector('.gx-sec').hidden = greyK;
    store.set({ grey:greyK }); refreshSystemColours();
  }
  hud.querySelector('#gxSec').addEventListener('click', () => setGrey(!greyK));
  if (store.get().grey) setGrey(true);
  function setNoText(on){
    noText = !!on;
    const b = hud.querySelector('#gxTxt'); b.setAttribute('aria-pressed', String(!noText));
    b.style.textDecoration = noText ? 'line-through' : '';
    b.title = noText ? 'Region and system names hidden. Click to show them' : 'Hide all text on the map except player names';
    store.set({ noText }); kick(); draw();
  }
  hud.querySelector('#gxTxt').addEventListener('click', () => setNoText(!noText));
  { const s = hud.querySelector('#gxKDim'), o = hud.querySelector('#gxKDimV');
    const show = () => { s.value = Math.round(kDim * 100); o.textContent = Math.round(kDim * 100) + '%'; };
    s.addEventListener('input', () => { kDim = Math.max(0.1, Math.min(1, s.value / 100)); store.set({ kDim }); show(); draw(); }); show(); }
  if (store.get().noText) setNoText(true);

  /* ---------- Souris, tactile, clavier ---------- */
  const ptrs = new Map(); let drag = null, pinch = null, moved = false;
  /* Clic droit : même menu que la carte de chaîne (système de la chaîne : destination, waypoint, suppression ; connexion : détails, suppression ;
     autre système de la galaxie : destination, waypoint). Un glisser avec le bouton droit (déplacement en 3D) n'ouvre pas de menu. */
  let rDrag = false;
  const segDist = (px, py, s) => { const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / L2)); return Math.hypot(px - s.x1 - t * dx, py - s.y1 - t * dy); };
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (rDrag){ rDrag = false; return; }
    const b = B(); if (!b || !b.nodeMenu) return;
    const x = e.offsetX, y = e.offsetY;
    const h = boxHits.find(h => Math.abs(h.x - x) <= h.w / 2 && Math.abs(h.y - y) <= h.h / 2);
    if (h){ b.nodeMenu(h.id, e.clientX, e.clientY); return; }
    let best = null, bd = 7;
    for (const s of linkHits){
      if (s.rect){ if (inR(x, y, s.rect)){ best = s; bd = 0; } continue; }
      if (s.clip && !inR(x, y, s.clip)) continue;
      const d = segDist(x, y, s); if (d < bd){ bd = d; best = s; }
    }
    // la courbe finit sur l'étoile du système k-space : tout près du trait, la connexion ; sinon l'étoile la plus proche
    const hv = hvHit(x, y); if (hv >= 0){ b.nodeMenu(String(IDS[hv]), e.clientX, e.clientY, NAMES[hv]); return; }   // panneau danger
    const star = inR(x, y, activeRect()) ? -1 : pick(x, y, 6);
    if (best && (bd <= 3 || star < 0)){ b.linkMenu(best.id, e.clientX, e.clientY); return; }
    if (star >= 0){ b.nodeMenu(String(IDS[star]), e.clientX, e.clientY, NAMES[star]); return; }
    if (inR(x, y, activeRect())) return;   // fond du panneau W-space
    const i = pick(x, y, 14);
    if (i >= 0) b.nodeMenu(String(IDS[i]), e.clientX, e.clientY, NAMES[i]);
  });
  let pdrag = null;   // glisser dans une case du panneau W-space
  const caseAt = (x, y) => cases.find(cs => inR(x, y, cs.box)) || null;
  function zoomCase(cs, f, sx, sy){
    const v = cview(cs.key), k2 = Math.max(0.4, Math.min(6, v.k * f)), r = k2 / v.k;
    // le point sous la souris reste en place
    const ccx = cs.inner[0] + cs.inner[2] / 2, ccy = cs.inner[1] + cs.inner[3] / 2;
    v.x = (sx - ccx) - (sx - ccx - v.x) * r; v.y = (sy - ccy) - (sy - ccy - v.y) * r; v.k = k2;
    draw();
  }
  cv.addEventListener('pointerdown', e => {
    rDrag = false;
    if (inR(e.offsetX, e.offsetY, activeRect())){
      if (e.button === 2) return;   // bouton droit sur le panneau : menu seulement (contextmenu)
      cv.setPointerCapture(e.pointerId); moved = false;
      const cs = caseAt(e.offsetX, e.offsetY);
      pdrag = { x:e.offsetX, y:e.offsetY, cs, btn: cs ? cs.btns.find(b => inR(e.offsetX, e.offsetY, b.r)) : null, v: cs ? { ...cview(cs.key) } : null };
      if (cs && !cs.radial && !pdrag.btn){
        const h = boxHits.find(h => h.key === cs.ckey && Math.abs(h.x - e.offsetX) <= h.w / 2 && Math.abs(h.y - e.offsetY) <= h.h / 2);
        if (h && !h.row) pdrag.node = { id:h.id, ux:h.ux, uy:h.uy };
      }
      return;
    }
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); moved = false; anim = null;
    if (ptrs.size === 1) drag = { x:e.offsetX, y:e.offsetY, cx:cam.x, cy:cam.y, yaw:cam.yaw, pitch:cam.pitch, pan:!mode3d || e.shiftKey || e.button === 2, right:e.button === 2 };
    if (ptrs.size === 2){ const [a, b] = [...ptrs.values()]; pinch = { d:Math.hypot(a[0] - b[0], a[1] - b[1]), k:cam.k }; drag = null; }
    cv.classList.add('panning');
  });
  cv.addEventListener('pointermove', e => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pdrag){
      const dx = e.offsetX - pdrag.x, dy = e.offsetY - pdrag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (moved && pdrag.cs && pdrag.node){
        // déplacement d'un système : écran → unités de la carte de chaîne, cadrage figé pendant le geste
        const cs = pdrag.cs; frameLock[cs.key] = cs.frame;
        const k = cs.frame.s0 * cview(cs.key).k || 1;
        // toutes les positions actuelles de la chaîne sont figées à la première prise (le reste ne bouge plus tout seul)
        const L = layoutCache[cs.ckey] = layoutCache[cs.ckey] || {};
        if (!pdrag.frozen){ for (const h of boxHits) if (h.key === cs.ckey && !L[h.id]) L[h.id] = [h.ux, h.uy]; pdrag.frozen = true; }
        L[pdrag.node.id] = [pdrag.node.ux + dx / k, pdrag.node.uy + dy / k];
        cv.style.cursor = 'grabbing'; draw();
      }
      else if (moved && pdrag.cs && !pdrag.btn){ const v = cview(pdrag.cs.key); v.x = pdrag.v.x + dx; v.y = pdrag.v.y + dy; cv.style.cursor = 'grabbing'; draw(); }
      return;
    }
    if (pinch && ptrs.size === 2){
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAround((pinch.k * d / pinch.d) / cam.k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); moved = true; return;
    }
    if (drag){
      const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (drag.pan){
        // écran → monde, en tenant compte de la rotation et de l'inclinaison
        const wx = -dx / cam.k, wy = -dy / (cam.k * Math.max(0.3, Math.sin(cam.pitch)));
        const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
        cam.x = drag.cx + wx * c + wy * s; cam.y = drag.cy - wx * s + wy * c;
      } else {
        cam.yaw = drag.yaw + dx * 0.006;
        cam.pitch = Math.max(-TOP + 0.02, Math.min(TOP - 0.02, drag.pitch - dy * 0.005));   // jusqu'à la vue de dessous
      }
      draw(); tip.hidden = true; return;
    }
    // survol
    let i = pick(e.offsetX, e.offsetY, 12); if (i < 0) i = hvHit(e.offsetX, e.offsetY); if (i < 0) i = cpHit(e.offsetX, e.offsetY);
    if (i !== hover){ hover = i; draw(); }
    if (i >= 0){
      const R = REGIONS[REG[i]];
      tip.innerHTML = `<b>${NAMES[i]}</b> <span style="color:${COL[i]}">${secLabel(i)}</span><br><span>${R.name}</span>` + whHtml(i) + heavyHtml(i) + gankHtml(i) + campHtml(i) + killsHtml(i, 6);
      if(mode3d && sov?.visible()){
        const description=sov.describe(i);
        if(description){
          const line=document.createElement('div');line.textContent=description;line.style.color=sov.color(i);tip.appendChild(line);
        }
      }
      tip.style.left = (e.offsetX + 14) + 'px'; tip.style.top = (e.offsetY + 14) + 'px'; tip.hidden = false; cv.style.cursor = 'pointer';
    } else { tip.hidden = true; cv.style.cursor = ''; }
  });
  const up = e => {
    if (pdrag){
      const P = pdrag; pdrag = null; cv.style.cursor = '';
      if (P.node && P.cs){ delete frameLock[P.cs.key]; if (moved){ saveLayout(); draw(); return; } }
      if (moved || !P.cs) return;
      if (P.btn){
        const v = cview(P.cs.key), ccx = P.cs.inner[0] + P.cs.inner[2] / 2, ccy = P.cs.inner[1] + P.cs.inner[3] / 2;
        if (P.btn.id === 'expand'){ setExpand(P.cs.ckey); return; }
        if (P.btn.id === 'close'){ setExpand(null); return; }
        if (P.btn.id === 'in') zoomCase(P.cs, 1.35, ccx, ccy);
        else if (P.btn.id === 'out') zoomCase(P.cs, 1 / 1.35, ccx, ccy);
        else if (v.k === 1 && !v.x && !v.y && layoutCache[P.cs.ckey]){ delete layoutCache[P.cs.ckey]; saveLayout(); draw(); }
        else { v.k = 1; v.x = 0; v.y = 0; draw(); }
        return;
      }
      const h = boxHits.find(h => h.key === P.cs.ckey && Math.abs(h.x - e.offsetX) <= h.w / 2 && Math.abs(h.y - e.offsetY) <= h.h / 2);
      if (h){ if (h.i >= 0) showCard(h.i); setFocus(P.cs.ckey); return; }
      setFocus(focusKey === P.cs.ckey ? null : P.cs.ckey);   // clic sur la case : sélectionne / désélectionne la chaîne
      return;
    }
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0){
      cv.classList.remove('panning');
      if (drag && drag.right) rDrag = moved;   // clic droit sans glisser : le menu (contextmenu) s'en occupe, pas la fiche
      else if (drag && !moved){ const i = pick(e.offsetX, e.offsetY, 14); showCard(i); if (i < 0 && focusKey) setFocus(null); }
      drag = null;
    }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { if (hover >= 0){ hover = -1; draw(); } tip.hidden = true; });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    if (inR(e.offsetX, e.offsetY, activeRect())){
      const dy = e.deltaY * (e.deltaMode ? 30 : 1), cs = caseAt(e.offsetX, e.offsetY);
      if (e.shiftKey || !cs){ panelScroll += dy; draw(); return; }   // Maj + molette : fait défiler le panneau
      zoomCase(cs, Math.pow(1.0022, -dy), e.offsetX, e.offsetY); return;   // molette : zoom dans la chaîne
    }
    zoomAround(Math.pow(1.0018, -e.deltaY * (e.deltaMode ? 30 : 1)), e.offsetX, e.offsetY);
  }, { passive:false });
  cv.addEventListener('dblclick', e => {
    if (inR(e.offsetX, e.offsetY, activeRect())) return;
    if (flat()){ const [wx, wy] = toWorld(e.offsetX, e.offsetY); flyTo({ x:wx, y:wy, k:cam.k * 2.5 }, 400); return; }
    const i = pick(e.offsetX, e.offsetY, 40); if (i >= 0) flyTo({ x:X[i], y:Y[i], h:HH[i], k:cam.k * 2.5 }, 500); else zoomAround(2, W / 2, H / 2);
  });
  cv.addEventListener('keydown', e => {
    if (mode3d && !e.shiftKey && /^Arrow/.test(e.key)){
      e.preventDefault();
      if (e.key === 'ArrowLeft') cam.yaw -= 0.08; if (e.key === 'ArrowRight') cam.yaw += 0.08;
      if (e.key === 'ArrowUp') cam.pitch = Math.min(TOP - 0.02, cam.pitch + 0.06); if (e.key === 'ArrowDown') cam.pitch = Math.max(-TOP + 0.02, cam.pitch - 0.06);
      draw(); return;
    }
    const step = 80 / cam.k;
    const m = { ArrowLeft:[-step, 0], ArrowRight:[step, 0], ArrowUp:[0, -step], ArrowDown:[0, step] }[e.key];
    if (m){ e.preventDefault(); const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw); cam.x += m[0] * c + m[1] * s; cam.y += -m[0] * s + m[1] * c; draw(); return; }
    if (e.key === '+' || e.key === '='){ zoomAround(1.3, W / 2, H / 2); e.preventDefault(); }
    if (e.key === '-'){ zoomAround(1 / 1.3, W / 2, H / 2); e.preventDefault(); }
    if (e.key === '0' || e.key === 'Home'){ flyTo(fitAll()); e.preventDefault(); }
    if (e.key === '3'){ setMode(!mode3d); e.preventDefault(); }
    if (e.key === 'Escape'){ if (expandKey){ setExpand(null); return; } showCard(-1); if (focusKey) setFocus(null); }
  });

  // Boutons de la barre et du HUD : en vue galaxie ils pilotent la galaxie
  document.addEventListener('click', e => {
    if (!on) return;
    const t = e.target.closest('#zin,#zout,#btnCenter,#btnHere,#btnHome,#btnThera,#btnTurnur');
    if (!t) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const b = B();
    if (t.id === 'zin') zoomAround(1.4, W / 2, H / 2);
    else if (t.id === 'zout') zoomAround(1 / 1.4, W / 2, H / 2);
    else if (t.id === 'btnCenter') { showCard(-1); flyTo(fitAll()); }
    else if (t.id === 'btnHere'){ readOverlay(); if (overlay.me >= 0) focusIdx(overlay.me, kFit * 16); else b && b.toast('Your character\'s location is unknown: log in with EVE.', true); }
    else if (t.id === 'btnHome'){ const h = b && b.home(); const i = h ? (byId.get(String(h.id)) ?? byName.get(String(h.name).toLowerCase())) : null; if (i != null) focusIdx(i, kFit * 16); else b && b.toast('Set your home system in Settings first.', true); }
    else {
      readOverlay();
      const key = t.id === 'btnThera' ? 'THERA' : 'TURNUR', c = overlay.chains.find(c => c.key === key);
      if (c){ showChain(key); renderChainList(); }
      showCard(byName.get(key.toLowerCase()) ?? -1);
      flyTo(fitAll());
    }
  }, true);
  // Changer de vue de chaîne (Plat / 3D) quitte la galaxie
  document.getElementById('btnView')?.addEventListener('click', () => { if (on) setOn(false, true); }, true);

  /* ---------- Taille et activation ---------- */
  function resize(){
    const r = wrap.getBoundingClientRect(); if (!r.width || !r.height) return;
    const first = !W; DPR = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const f = fitAll();
    if (first){
      // arrivée : légèrement plus loin, puis approche de la vue d'ensemble
      Object.assign(cam, f); cam.k = reduced ? f.k : f.k * 0.55;
      if (on && !reduced) flyTo(f, 1100);
    }
    draw();
  }
  new ResizeObserver(resize).observe(wrap);
  /* ---------- Kills en direct : flux temps réel de zKillboard (R2Z2) ----------
     Chaque kill publié sur zKillboard est lu une fois (fichiers numérotés), gardé une heure en mémoire,
     puis filtré à l'affichage selon la portée choisie autour du pilote (systèmes, région ou tout New Eden).
     Les kills dans les systèmes de la carte de chaîne (W-space compris) peuvent toujours être montrés,
     et sont transmis à la carte de chaîne (lueur, alarme). Réglages gardés dans ce navigateur. */
  const LK_URL = 'https://r2z2.zkillboard.com/ephemeral/';
  const LK_KEEP = 6 * 3600000, LK_FRESH = 3 * 60000;   // liste : 6 h gardées en permanence ; carte : chaque kill n'y reste que lkWin() minutes
  const LK_RANGES = [['0', 'System'], ['1', '1 j'], ['2', '2 j'], ['3', '3 j'], ['5', '5 j'], ['10', '10 j'], ['20', '20 j'], ['reg', 'Region'], ['all', 'All']];
  const lkCfg = Object.assign({ on:true, range:'5', chain:true, npc:false, win:10 }, store.get().lk || {});
  const lkWin = () => Math.max(1, Math.min(120, Math.round(Number(lkCfg.win) || 10))) * 60000;   // durée de prise en compte d'un kill (10 min par défaut)
  const lkSave = () => store.set({ lk:lkCfg });
  let LK = [];                                   // { id, sys, i, t, ty, v, npc, hv, cy }
  /* Kills avec un vaisseau à cyno ET des black ops ou capitaux parmi les attaquants (16/12/2026) : panneau danger qui pulse une heure sur le système, partout sur la carte ;
     au survol, les pilotes des vaisseaux à cyno identifiables (force recon, frégate d'expédition) parmi les attaquants.
     Classes des vaisseaux : /roamer/ship-classes.json (T titan, S super, C carrier, D dread, F FAX, B black ops, R force recon, E expédition). */
  const HV_WIN = 3600000, ZK = window.AtZkill;   // flux et classes des vaisseaux : /zkill-feed.js (commun avec Anoikis Roamer)
  let HV_HIT = [];
  const lkSeen = new Set(), typeName = {};
  let lkRun = false, lkErr = '', lkSteps = 0, tnBusy = false, lkUnsub = null, lkUnstat = null, lkUngk = null;
  const lkEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
  /* lecture : /zkill-feed.js (un seul onglet du site lit le flux et le partage aux autres) */
  function lkStart(){
    if (lkRun || !ZK) return;
    lkRun = true;
    lkUnsub = ZK.subscribe(lkAdd);
    // un kill déjà reçu reconnu plus tard comme gank (ganker abattu par CONCORD après coup) ou nouveau ganker abattu
    if (ZK.onGank) lkUngk = ZK.onGank((id, gk) => { const k = LK.find(x => x.id === id); if (k && !k.npc){ k.gk = gk; lkNames([k.ty, ...gk.sh.map(x => x[0]), gk.g]); lkDirty(); } });
    lkUnstat = ZK.onStatus(e => { if (e !== lkErr){ lkErr = e; renderLk(); } });
  }
  function lkStop(){ lkRun = false; if (lkUnsub) lkUnsub(); if (lkUnstat) lkUnstat(); if (lkUngk) lkUngk(); lkUnsub = lkUnstat = lkUngk = null; }
  function lkAdd(j){
    const e = j && j.esi; if (!e || !j.killmail_id || lkSeen.has(j.killmail_id)) return;
    lkSeen.add(j.killmail_id);
    const t = Date.parse(e.killmail_time), now = Date.now();
    if (!(now - t < LK_KEEP)) return;               // kill ancien publié en retard : ignoré
    const i = byId.get(String(e.solar_system_id));
    const k = { id:j.killmail_id, sys:String(e.solar_system_id), i:i == null ? -1 : i, t, ty:e.victim ? e.victim.ship_type_id : 0, v:(j.zkb && j.zkb.totalValue) || 0, npc:!!(j.zkb && j.zkb.npc) };
    // black ops / capitaux parmi les attaquants (types uniques) et pilotes des vaisseaux à cyno
    // vaisseau à cyno ET black ops / capitaux parmi les attaquants (classement de /zkill-feed.js)
    const h = !k.npc && ZK.heavy(e); if (h){ k.hv = h.hv; k.cy = h.cy; lkNames([k.ty, ...k.hv, ...k.cy.flat()]); }
    if (!k.npc && j._gk){ k.gk = j._gk; lkNames([k.ty, ...k.gk.sh.map(x => x[0]), k.gk.g]); }   // kill de gankers (/zkill-feed.js)
    const cp = window.AtCamps && AtCamps.rec(j); if (cp) k.cp = cp;   // kill sur une porte : note de camp (/gate-camps.js, commun avec Anoikis Roamer)
    LK.push(k); lkSteps++;
    if (LK.length > 8000 || lkSteps % 50 === 0) LK = LK.filter(x => now - x.t < LK_KEEP).slice(-8000);
    if (lkSeen.size > 20000) lkSeen.clear();
    // kill dans un système de la carte de chaîne : la carte de chaîne l'affiche aussi (lueur, alarme)
    const b = B(); if (b && b.addKill && !(b.demo && b.demo())){ const nodes = b.chain() || {}; if (nodes[k.sys]) b.addKill(k.sys, { id:k.id, time:t, ty:k.ty }); }
    lkDirty();
  }
  /* Portée : distance en sauts depuis le pilote (portes + jump bridges affichés).
     Pilote en W-space ou position inconnue : depuis les systèmes k-space de la carte de chaîne. */
  let lkDistSig = '', lkDist = null;
  function lkCtx(){
    const b = B(), nodes = (b && b.chain()) || {}, meId = b ? b.me() : null;
    // chaînes wormhole réelles (systèmes W-space + leurs sorties k-space) ; un système k-space resté seul sur la carte n'en fait pas partie
    const chs = buildChains(nodes, (b && b.links && b.links()) || {}, meId).filter(c => c.kind === 'chain');
    const chain = new Set(chs.flatMap(c => [...c.J, ...c.exits].map(String)));
    const mi = idxOf(meId);
    let src = mi >= 0 && !ISWH[mi] ? [mi] : [];
    if (!src.length) for (const c of chs) for (const id of c.exits){ const i = chainIndex(nodes[id], id); if (i >= 0 && !ISWH[i] && !src.includes(i)) src.push(i); }
    const sig = src.join(',') + '|' + JB.length;
    if (sig !== lkDistSig){
      lkDistSig = sig; const d = new Int16Array(N).fill(-1), adj = gateAdj(), q = [];
      const jb = new Map(); for (const j of JB){ (jb.get(j.ia) || jb.set(j.ia, []).get(j.ia)).push(j.ib); (jb.get(j.ib) || jb.set(j.ib, []).get(j.ib)).push(j.ia); }
      for (const s of src){ d[s] = 0; q.push(s); }
      for (let h = 0; h < q.length; h++){ const u = q[h]; if (d[u] >= 40) continue;
        for (const v of adj[u]) if (d[v] < 0){ d[v] = d[u] + 1; q.push(v); }
        for (const v of (jb.get(u) || [])) if (d[v] < 0){ d[v] = d[u] + 1; q.push(v); } }
      lkDist = src.length ? d : null;
    }
    return { chain, dist:lkDist, reg:mi >= 0 ? REG[mi] : (src.length ? REG[src[0]] : -1), mi, wh:mi >= 0 && !!ISWH[mi], fromChain:!(mi >= 0 && !ISWH[mi]) && src.length > 0 };
  }
  function lkMatch(k, c){
    if (k.npc && !lkCfg.npc) return false;
    if (lkCfg.chain && c.chain.has(k.sys)) return true;
    const r = lkCfg.range;
    if (r === 'all') return true;
    if (k.i < 0) return false;
    if (r === 'reg') return c.reg >= 0 && REG[k.i] === c.reg;
    const d = c.dist ? c.dist[k.i] : -1; return d >= 0 && d <= Number(r);
  }
  let lkCache = { t:0, list:[], map:[], ctx:null }, lkDirtyT = 0;
  function lkMatched(){
    const now = Date.now();
    if (now - lkCache.t > 2000){
      const c = lkCtx();
      const all = lkCfg.on ? LK.filter(k => now - k.t < LK_KEEP && lkMatch(k, c)).sort((a, b) => b.t - a.t) : [];
      lkCache = { t:now, ctx:c, list:all, map:all.filter(k => now - k.t < lkWin()) };
    }
    return lkCache.map;   // kills encore affichés sur la carte (durée réglable)
  }
  const lkAll = () => { lkMatched(); return lkCache.list; };   // tous les kills reçus dans la portée (liste permanente)
  const lkFresh = () => lkCfg.on && on && lkMatched().some(k => Date.now() - k.t < LK_FRESH);
  function lkDirty(){ if (lkDirtyT) return; lkDirtyT = setTimeout(() => { lkDirtyT = 0; lkCache.t = 0; renderLk(); kick(); draw(); }, 400); }
  function drawKills(now, underPanel, rad){
    if (!lkCfg.on) return;
    const by = new Map(), wall = Date.now();
    for (const k of lkMatched()){ const i = k.i; if (i < 0 || !VIS[i] || !SF[i] || underPanel(i)) continue;
      const o = by.get(i) || { n:0, t:0 }; o.n++; if (k.t > o.t) o.t = k.t; by.set(i, o); }
    if (!by.size) return;
    ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.globalAlpha = kDim;   // curseur ☀ : les kills (k-space) s'estompent comme les systèmes
    const far = cam.k / kFit < 4;   // vue d'ensemble : simples points rouges, sans croix ni compteur
    for (const [i, o] of by){
      const age = wall - o.t, a = Math.max(0.35, 1 - age / lkWin()), sx = SX[i], sy = SY[i], grow = Math.sqrt(o.n - 1);   // plusieurs kills dans le même système : le point grossit
      if (far){
        if (age < LK_FRESH && !reduced){ const p = (now % 1400) / 1400; ctx.beginPath(); ctx.arc(sx, sy, 3 + grow * 2.6 + p * 14, 0, 6.2832); ctx.strokeStyle = `rgba(255,60,60,${0.9 * (1 - p)})`; ctx.lineWidth = 1.5; ctx.stroke(); }
        ctx.beginPath(); ctx.arc(sx, sy, 2.5 + Math.min(12, grow * 2.6), 0, 6.2832); ctx.fillStyle = `rgba(255,70,70,${a})`; ctx.fill();
        continue;
      }
      const r = rad(i) + 4 + Math.min(20, grow * 4);
      if (age < LK_FRESH && !reduced){ const p = (now % 1400) / 1400; ctx.beginPath(); ctx.arc(sx, sy, r + p * 26, 0, 6.2832); ctx.strokeStyle = `rgba(255,60,60,${0.9 * (1 - p)})`; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.2832); ctx.fillStyle = `rgba(255,40,40,${0.2 * a})`; ctx.fill();
      ctx.strokeStyle = `rgba(255,85,85,${a})`; ctx.lineWidth = 1.6; ctx.stroke();
      const s = r * 0.5; ctx.beginPath(); ctx.moveTo(sx - s, sy - s); ctx.lineTo(sx + s, sy + s); ctx.moveTo(sx + s, sy - s); ctx.lineTo(sx - s, sy + s); ctx.stroke();
      if (o.n > 1){ ctx.font = mono(10.5); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.fillStyle = `rgba(255,130,130,${a})`; ctx.strokeText('×' + o.n, sx + r + 3, sy - r + 2); ctx.fillText('×' + o.n, sx + r + 3, sy - r + 2); }
    }
    ctx.restore();
  }
  /* kills avec black ops ou capitaux de moins d'une heure (sans tenir compte de la portée ni de la durée des kills) */
  const lkHeavy = () => { if (!lkCfg.on) return []; const now = Date.now(); return LK.filter(k => k.hv && k.i >= 0 && now - k.t < HV_WIN); };
  function drawHeavy(now, underPanel, rad){
    HV_HIT = [];
    const by = new Map(); for (const k of lkHeavy()){ const i = k.i; if (!VIS[i] || !SF[i] || underPanel(i)) continue; const o = by.get(i) || { n:0, t:0 }; o.n++; o.t = Math.max(o.t, k.t); by.set(i, o); }
    if (!by.size) return;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const far = cam.k / kFit < 4;
    for (const [i, o] of by){
      const sx = SX[i], sy = SY[i], r = far ? 3 : rad(i), beat = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now / 220 + i);
      const s = (far ? 9 : 12) * (1 + 0.14 * beat), cx = sx, cy = sy - r - s * 0.9 - 4;
      dangerSign(cx, cy, s, beat, o.n);
      HV_HIT.push({ x:cx, y:cy, r:s + 3, i });
    }
    ctx.restore();
  }
  /* Kills de gankers (17/12/2026) : suicide gank en high-sec (étiquette « ganked » de zKillboard, CONCORD parmi les attaquants ou attaquant abattu par CONCORD, /zkill-feed.js).
     Pastille « GANK » rose à gauche du système pendant une heure (GK_WIN), partout sur la carte si les kills en direct sont allumés, « ×N » s'il y en a plusieurs ;
     au survol, la victime, sa valeur, les vaisseaux des gankers, leur groupe et le nombre abattus par CONCORD. */
  const GK_WIN = 3600000;
  const lkGank = () => { if (!lkCfg.on) return []; const now = Date.now(); return LK.filter(k => k.gk && k.i >= 0 && now - k.t < GK_WIN); };
  function drawGanks(now, underPanel, rad){
    const by = new Map(); for (const k of lkGank()){ const i = k.i; if (!VIS[i] || !SF[i] || underPanel(i)) continue; const o = by.get(i) || { n:0, t:0 }; o.n++; o.t = Math.max(o.t, k.t); by.set(i, o); }
    if (!by.size) return;
    ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    const far = cam.k / kFit < 4, wall = Date.now();
    for (const [i, o] of by){
      const sx = SX[i], sy = SY[i], r = far ? 3 : rad(i), fresh = wall - o.t < LK_FRESH && !reduced;
      const txt = 'GANK' + (o.n > 1 ? ' ×' + o.n : ''); ctx.font = mono(far ? 9 : 10.5);
      const w = ctx.measureText(txt).width + 10, h = far ? 13 : 15, cx = sx - r - 6 - w / 2;
      if (fresh){ const p = (now % 1400) / 1400; ctx.beginPath(); ctx.arc(sx, sy, r + 3 + p * 16, 0, 6.2832); ctx.strokeStyle = `rgba(255,79,163,${0.85 * (1 - p)})`; ctx.lineWidth = 1.8; ctx.stroke(); }
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(cx - w / 2, sy - h / 2, w, h, h / 2); else ctx.rect(cx - w / 2, sy - h / 2, w, h);
      ctx.fillStyle = 'rgba(70,6,38,.92)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff4fa3'; ctx.stroke();
      ctx.fillStyle = '#ffd3ea'; ctx.fillText(txt, cx, sy + 0.5);
      HV_HIT.push({ x:cx, y:sy, r:Math.max(h / 2 + 2, Math.min(w / 2, 20)), i });
    }
    ctx.restore();
  }
  function gankHtml(i){
    const ks = lkGank().filter(k => k.i === i).sort((a, b) => b.t - a.t); if (!ks.length) return '';
    const now = Date.now(), nm = id => lkEsc(typeName[id] || '…');
    lkNames(ks.flatMap(k => [k.ty, ...k.gk.sh.map(x => x[0]), k.gk.g]));
    const isk = v => v >= 1e9 ? (v / 1e9).toFixed(1) + ' B' : v >= 1e6 ? Math.round(v / 1e6) + ' M' : Math.round(v / 1e3) + ' k';
    return `<div class="gx-gk"><em>☠ Ganked: ${ks.length} kill${ks.length > 1 ? 's' : ''} by gankers in the last hour</em>` +
      ks.slice(0, 4).map(k => `<div><b>${fmtAgo(now - k.t)}</b> · ${nm(k.ty)}${k.v ? ' · ' + isk(k.v) + ' ISK' : ''}</div>` +
        `<div class="gs">${k.gk.n} ganker${k.gk.n > 1 ? 's' : ''}: <i>${k.gk.sh.map(([t, c]) => nm(t) + (c > 1 ? ' ×' + c : '')).join(', ')}</i>` +
        (k.gk.g ? ` · <b>${nm(k.gk.g)}</b>` : '') + (k.gk.cc ? ` · ${k.gk.cc} killed by CONCORD` : '') + '</div>').join('') + '</div>';
  }
  /* panneau danger : triangle jaune bordé de rouge, « ! » noir, halo rouge qui pulse ; nombre de kills s'il y en a plusieurs */
  function dangerSign(x, y, s, beat, n){
    const h = s * 1.73;
    ctx.beginPath(); ctx.arc(x, y + h * 0.12, s * (1.3 + 0.5 * beat), 0, 6.2832); ctx.fillStyle = `rgba(255,40,30,${0.18 + 0.22 * beat})`; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y - h * 0.55); ctx.lineTo(x + s, y + h * 0.45); ctx.lineTo(x - s, y + h * 0.45); ctx.closePath();
    ctx.fillStyle = '#ffd21f'; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.5, s * 0.2); ctx.strokeStyle = `rgba(255,${40 + 60 * (1 - beat)},30,1)`; ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = mono(Math.round(s * 1.05)); ctx.fillText('!', x, y + h * 0.12);
    if (n > 1){ ctx.font = mono(10.5); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.fillStyle = '#ffd21f'; ctx.textAlign = 'left'; ctx.strokeText('×' + n, x + s + 3, y); ctx.fillText('×' + n, x + s + 3, y); ctx.textAlign = 'center'; }
  }
  const hvHit = (x, y) => { for (let k = HV_HIT.length - 1; k >= 0; k--){ const h = HV_HIT[k]; if (Math.hypot(x - h.x, y - h.y) <= h.r) return h.i; } return -1; };
  /* survol : kills avec black ops ou capitaux du système, vaisseaux lourds, pilotes à cyno identifiables */
  function heavyHtml(i){
    const ks = lkHeavy().filter(k => k.i === i).sort((a, b) => b.t - a.t); if (!ks.length) return '';
    const now = Date.now(), nm = id => lkEsc(typeName[id] || '…');
    lkNames(ks.flatMap(k => [k.ty, ...k.hv, ...(k.cy || []).flat()]));
    const kind = k => { const b = k.hv.some(t => ZK.cls(t) === 'B'), c = k.hv.some(t => ZK.cls(t) !== 'B'); return b && c ? 'Black ops + capitals' : b ? 'Black ops' : 'Capitals'; };
    return `<div class="gx-hv"><em>⚠ Cyno ship with ${ks.every(k => kind(k) === 'Black ops') ? 'black ops' : 'black ops / capitals'} on ${ks.length} kill${ks.length > 1 ? 's' : ''} (last hour)</em>` +
      ks.slice(0, 4).map(k => `<div><b>${fmtAgo(now - k.t)}</b> · ${nm(k.ty)} · <i>${kind(k)}: ${k.hv.map(nm).join(', ')}</i></div>` +
        ((k.cy || []).length ? `<div class="cy">Cyno: ${k.cy.map(([c, t]) => `<b>${nm(c)}</b> <i>(${nm(t)})</i>`).join(', ')}</div>` : '')).join('') + '</div>';
  }
  /* Statics et effet d'un système W-space (pont de la carte, whInfo) ; couleur d'une destination de static */
  const whInfoOf = id => { const b = B(); try{ return b && b.whInfo ? b.whInfo(String(id)) : null; }catch(e){ return null; } };
  const destCol = d => ({ HS:'#53e58c', LS:'#ffa247', NS:'#ff5656' })[d] || CLS_COL[String(d).toUpperCase()] || '#e3edff';
  /* bulle : statics, effet et ses bonus (même tableau que la carte de chaîne 2D) */
  function whHtml(i){
    const id = IDS[i], wi = whInfoOf(id); if (!wi) return '';
    const b = B(), n = b && b.chain && (b.chain() || {})[id], cls = n && n.cls;
    const ei = wi.eff && typeof AnoikisEffects !== 'undefined' ? AnoikisEffects.info(wi.eff, cls) : null;
    const st = wi.st.length ? `<div>Statics: ${wi.st.map(([c, d]) => `<b>${lkEsc(c)}</b>→<b style="color:${destCol(d)}">${lkEsc(d)}</b>`).join(' ')}</div>` : '';
    const ef = ei ? `<div><b style="color:${ei.color}">${lkEsc(ei.heading)}</b></div>` + ei.rows.map(([l, v, bad]) => `<div class="gx-er"><span>${lkEsc(l)}</span><b style="color:${bad ? '#ff958d' : '#62e5bc'}">${v}</b></div>`).join('')
      : wi.eff ? `<div><b>${lkEsc(wi.eff)}</b></div>` : '<div><i>No effect</i></div>';
    return `<div class="gx-wh">${st}${ef}</div>`;
  }
  /* Camps de gate probables (16/12/2026) : note de confiance commune avec Anoikis Roamer (/gate-camps.js) d'après les kills sur une porte
     (mêmes attaquants d'une victime à l'autre, victimes sans lien, durée, proies de voyage, capsules, bulles ; un combat de flotte n'en est pas un).
     Pastille « CAMP » rouge (≥ 55) ou orange (≥ 25) sous le système, avec la note ; au survol, les raisons et la porte (système d'arrivée lu chez EVE). */
  let CP = [], cpAt = 0, CP_HIT = [];
  const SG = (() => { try{ return JSON.parse(localStorage.getItem('roam.sg')) || {}; }catch(e){ return {}; } })(), sgAsk = new Set();   // porte → système d'arrivée (même cache que Roamer)
  function campsNow(){
    if (!lkCfg.on || !window.AtCamps) return [];
    const now = Date.now(); if (now - cpAt < 3000) return CP; cpAt = now;
    CP = AtCamps.find(LK.filter(k => k.cp).map(k => k.cp), { now, sec:id => { const i = byId.get(String(id)); return i == null ? null : Math.round(SEC[i] * 10) / 10; } })
      .map(c => ({ ...c, i:byId.get(String(c.sys)) })).filter(c => c.i != null);
    const need = CP.map(c => c.loc).filter(l => !(l in SG) && !sgAsk.has(l)).slice(0, 8);
    if (need.length){ need.forEach(l => sgAsk.add(l));
      Promise.all(need.map(l => fetch(`https://esi.evetech.net/latest/universe/stargates/${l}/?datasource=tranquility`).then(r => r.ok ? r.json() : null).then(j => { if (j && j.destination) SG[l] = j.destination.system_id; }).catch(() => {})))
        .then(() => { try{ localStorage.setItem('roam.sg', JSON.stringify(SG)); }catch(e){} }); }
    const ids = CP.flatMap(c => [c.grp, ...c.types]).filter(x => x && !typeName[x]); if (ids.length) lkNames(ids);
    return CP;
  }
  function drawCamps(now, underPanel, rad){
    CP_HIT = [];
    const by = new Map(); for (const c of campsNow()){ const i = c.i; if (!VIS[i] || !SF[i] || underPanel(i)) continue; if (!by.has(i) || by.get(i).score < c.score) by.set(i, c); }
    if (!by.size) return;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const far = cam.k / kFit < 4;
    for (const [i, c] of by){
      const r = far ? 3 : rad(i), sx = SX[i], sy = SY[i] + r + (far ? 9 : 12), col = c.lvl === 'camp' ? '255,59,59' : '255,154,59';
      const beat = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now / 300 + i), txt = (c.lvl === 'camp' ? 'CAMP ' : 'CAMP? ') + c.score;
      ctx.font = mono(far ? 9.5 : 10.5); const w = ctx.measureText(txt).width + 10, h = far ? 13 : 15;
      ctx.beginPath(); ctx.arc(SX[i], SY[i], r + 4 + 3 * beat, 0, 6.2832); ctx.strokeStyle = `rgba(${col},${0.5 + 0.4 * beat})`; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = `rgba(${col},.9)`; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(sx - w / 2, sy - h / 2, w, h, 3) : ctx.rect(sx - w / 2, sy - h / 2, w, h); ctx.fill();
      ctx.fillStyle = '#100'; ctx.fillText(txt, sx, sy + 0.5);
      CP_HIT.push({ x:sx, y:sy, w:w / 2 + 2, h:h / 2 + 2, i });
    }
    ctx.restore();
  }
  const cpHit = (x, y) => { for (let k = CP_HIT.length - 1; k >= 0; k--){ const h = CP_HIT[k]; if (Math.abs(x - h.x) <= h.w && Math.abs(y - h.y) <= h.h) return h.i; } return -1; };
  function campHtml(i){
    const cs = campsNow().filter(c => c.i === i); if (!cs.length) return '';
    const now = Date.now(), nm = id => lkEsc(typeName[id] || '…');
    return cs.slice(0, 3).map(c => { const to = SG[c.loc] != null ? byId.get(String(SG[c.loc])) : null;
      return `<div class="gx-cp ${c.lvl}"><em>${c.lvl === 'camp' ? '⛔ Gate camp' : '⚠ Possible gate camp'} ${c.score}/100${to != null ? ' · gate to ' + NAMES[to] : ''} · ${fmtAgo(now - c.last)}${c.bub ? ' · bubbles likely' : ''}</em>` +
        c.why.map(w => `<div>${w[0] ? (w[0] > 0 ? '+' : '') + w[0] + ' · ' : '• '}${lkEsc(w[1])}</div>`).join('') +
        `<div><i>${c.grp ? nm(c.grp) + ' · ' : ''}${c.types.map(nm).join(', ')}</i></div></div>`; }).join('');
  }
  /* Kills d'un système (survol et fiche) : vaisseau, valeur, ancienneté ; liens zKillboard dans la fiche */
  function killsHtml(i, max, links){
    if (!lkCfg.on) return '';
    const ks = lkMatched().filter(k => k.i === i); if (!ks.length) return '';
    lkNames(ks.map(k => k.ty));
    const now = Date.now(), tot = ks.reduce((s, k) => s + k.v, 0);
    const row = k => { const n = lkEsc(typeName[k.ty] || 'Ship'), m = `${fmtIsk(k.v)} · ${fmtAgo(now - k.t)}${k.npc ? ' · NPC' : ''}`;
      return links ? `<a href="https://zkillboard.com/kill/${k.id}/" target="_blank" rel="noopener">${n} <i>${m}</i> ↗</a>` : `<div>${n} <i>${m}</i></div>`; };
    return `<div class="gx-tk"><em>☠ ${ks.length} kill${ks.length > 1 ? 's' : ''} · ${fmtIsk(tot)} ISK · last ${fmtAgo(now - ks[0].t)} ago</em>${ks.slice(0, max).map(row).join('')}${ks.length > max ? `<div><i>+${ks.length - max} more</i></div>` : ''}</div>`;
  }
  /* Menu (même style que « Wormhole chains ») */
  const kHead = hud.querySelector('#gxKHead'), kBody = hud.querySelector('#gxKBody'), kList = hud.querySelector('#gxKList');
  hud.querySelector('#gxKRange').innerHTML = LK_RANGES.map(([v, l]) => `<button type="button" data-r="${v}" aria-pressed="false" title="${v === 'all' ? 'Every kill in New Eden' : v === 'reg' ? 'Kills in your region' : v === '0' ? 'Kills in your system only' : 'Kills up to ' + v + ' jumps from you'}">${l}</button>`).join('');
  const fmtIsk = v => v >= 1e9 ? (v / 1e9).toFixed(v >= 1e10 ? 0 : 1) + 'b' : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + 'm' : Math.round(v / 1e3) + 'k';
  const fmtAgo = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'; };
  const tnWant = new Set();
  async function lkNames(ids){
    for (const t of ids) if (t && !(t in typeName)) tnWant.add(t);
    if (!tnWant.size || tnBusy) return; tnBusy = true;
    const need = [...tnWant].slice(0, 500); need.forEach(t => { tnWant.delete(t); typeName[t] = ''; });
    try{ const r = await fetch('https://esi.evetech.net/latest/universe/names/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(need) });
      if (r.ok) for (const o of await r.json()) typeName[o.id] = o.name; }catch(e){}
    tnBusy = false; renderLk(); if (tnWant.size) setTimeout(() => lkNames([]), 500);
  }
  function renderLk(){
    hud.querySelector('#gxKOn').checked = lkCfg.on;
    hud.querySelector('#gxKChain').checked = lkCfg.chain;
    hud.querySelector('#gxKNpc').checked = lkCfg.npc;
    const wi = hud.querySelector('#gxKWin'); if (document.activeElement !== wi) wi.value = Math.round(lkWin() / 60000);
    hud.querySelectorAll('#gxKRange [data-r]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.r === lkCfg.range)));
    const onMap = lkMatched(), list = lkAll(), c = lkCache.ctx || lkCtx(), now = Date.now();
    hud.querySelector('#gxKCount').textContent = lkCfg.on ? `(${onMap.length} on map · ${list.length})` : '(off)';
    const st = hud.querySelector('#gxKSt');
    const needPos = !['all'].includes(lkCfg.range) && !c.dist && !(lkCfg.range === 'reg' && c.reg >= 0);
    st.textContent = !lkCfg.on ? 'Off.' : lkErr ? lkErr
      : needPos ? 'Your position is unknown: only your chain is shown. Log in with EVE, or pick All.'
      : (c.fromChain ? 'From your chain exits' : c.mi >= 0 ? 'From ' + NAMES[c.mi] : '') + (lkRun ? ' · listening to zKillboard…' : '');
    if (!lkCfg.on){ kList.innerHTML = ''; return; }
    const rows = list.slice(0, 40);
    lkNames(rows.map(k => k.ty));
    kList.innerHTML = rows.length ? rows.map(k => {
      const i = k.i, inCh = c.chain.has(k.sys), d = c.dist && i >= 0 ? c.dist[i] : -1;
      const where = i >= 0 ? NAMES[i] : k.sys, fresh = now - k.t < LK_FRESH;
      const tag = inCh ? '⛓ chain' : (i >= 0 && ISWH[i]) ? (whClass(i) || 'W-space') : d >= 0 ? d + ' j' : (i >= 0 ? REGIONS[REG[i]].name : '');
      const gone = now - k.t >= lkWin();   // plus sur la carte, toujours dans la liste
      return `<div class="gx-row gx-krow${fresh ? ' fresh' : ''}${gone ? ' gone' : ''}">
        <button type="button" class="gx-kgo" data-ki="${i}" title="Show ${lkEsc(where)} on the map"><b>${lkEsc(typeName[k.ty] || 'Ship')}</b>
        <span><i style="color:${i >= 0 ? COL[i] : 'inherit'}">${lkEsc(where)}</i> · ${lkEsc(tag)} · ${fmtAgo(now - k.t)} · ${fmtIsk(k.v)}</span></button>
        <a class="gx-go" href="https://zkillboard.com/kill/${k.id}/" target="_blank" rel="noopener" title="Open on zKillboard" aria-label="Open this kill on zKillboard">↗</a></div>`;
    }).join('') : `<div class="gx-kst">${lkRun ? 'No kill in range yet.' : ''}</div>`;
  }
  kBody.addEventListener('change', e => {
    const x = e.target;
    if (x.id === 'gxKOn'){ lkCfg.on = x.checked; lkCfg.on ? lkStart() : lkStop(); }
    else if (x.id === 'gxKChain') lkCfg.chain = x.checked;
    else if (x.id === 'gxKNpc') lkCfg.npc = x.checked;
    else if (x.id === 'gxKWin'){ const v = Math.round(Number(x.value)); if (!(v >= 1)){ x.value = Math.round(lkWin() / 60000); return; } lkCfg.win = Math.min(120, v); x.value = lkCfg.win; }
    else return;
    lkSave(); lkCache.t = 0; renderLk(); kick(); draw();
  });
  kBody.addEventListener('click', e => {
    const r = e.target.closest('[data-r]');
    if (r){ lkCfg.range = r.dataset.r; lkSave(); lkCache.t = 0; renderLk(); draw(); return; }
    const g = e.target.closest('[data-ki]');
    if (g){ const i = Number(g.dataset.ki); if (i >= 0){ if (!on) setOn(true); focusIdx(i, kFit * 13); } }
  });
  kHead.addEventListener('click', () => {
    const open = kHead.getAttribute('aria-expanded') !== 'true';
    kHead.setAttribute('aria-expanded', String(open)); kBody.hidden = !open; store.set({ kOpen:open });
  });
  { const o = store.get().kOpen; if (o === false || (o == null && wrap.clientWidth < 720)){ kHead.setAttribute('aria-expanded', 'false'); kBody.hidden = true; } }
  setInterval(() => { if (lkCfg.on){ lkCache.t = 0; renderLk(); if (on) draw(); } }, 30000);
  renderLk();
  if (lkCfg.on) lkStart();

  /* ---------- Alarmes intel (widget Intel alarm) : halo rouge clignotant, 2 minutes ---------- */
  const ALERTS = new Map();   // index -> { t, until }
  function addAlert(id, ms){ const i = idxOf(id); if (i < 0) return; const t = Date.now(); ALERTS.set(i, { t, until:t + (ms || 120000) }); kick(); draw(); }
  function drawAlerts(now, underPanel, rad){
    if (!ALERTS.size) return;
    const wall = Date.now();
    ctx.save();
    for (const [i, a] of ALERTS){
      if (wall > a.until){ ALERTS.delete(i); continue; }
      if (!SF[i] || ISWH[i] || underPanel(i)) continue;
      const sx = SX[i], sy = SY[i], ri = rad(i);
      const life = Math.max(0.4, 1 - (wall - a.t) / (a.until - a.t));          // s'atténue doucement jusqu'à la fin
      const blink = reduced ? 1 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now / 160));  // clignotement rapide
      const R = 75 + 30 * blink;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, `rgba(255,40,40,${0.85 * blink * life})`); g.addColorStop(0.35, `rgba(255,25,25,${0.45 * blink * life})`); g.addColorStop(1, 'rgba(255,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(sx, sy, ri + 10 + 7 * blink, 0, 6.2832); ctx.strokeStyle = `rgba(255,70,70,${0.6 + 0.4 * blink})`; ctx.lineWidth = 4; ctx.stroke();
      if (!reduced){ const p = (now % 1200) / 1200; ctx.beginPath(); ctx.arc(sx, sy, ri + 12 + p * 85, 0, 6.2832); ctx.strokeStyle = `rgba(255,60,60,${0.8 * (1 - p) * life})`; ctx.lineWidth = 3; ctx.stroke(); }
      ctx.font = font(700, 16); setLS(ctx, '.12em'); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(3,5,10,.95)';
      ctx.fillStyle = `rgba(255,90,90,${0.7 + 0.3 * blink})`;
      keepText(() => { const s = '⚠ ' + NAMES[i].toUpperCase(); ctx.strokeText(s, sx, sy - ri - 18); ctx.fillText(s, sx, sy - ri - 18); });
      setLS(ctx, '0px');
    }
    ctx.restore();
  }

  let poll = 0;
  function setOn(v, quiet){
    on = v; wrap.classList.toggle('galaxy-on', on);
    hud.hidden = legend.hidden = !on; tip.hidden = true;
    btn.setAttribute('aria-pressed', String(on));
    store.set({ on });
    clearInterval(poll);
    if (on){
      if (SHOW_NEBULA && !neb) buildNebula();
      readOverlay(); readJb(); resize(); kick();
      poll = setInterval(() => { if (!document.hidden && readOverlay()) kick(); }, 1500);
    } else if (!quiet){ const b = B(); if (b) b.render(); }
    if (!on){ cancelAnimationFrame(raf); raf = 0; }
  }
  btn.addEventListener('click', () => setOn(!on));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (on) readOverlay();
    placeTrack();
    kick();
  });
  document.addEventListener('keydown', e => { if (on && e.key === 'Escape' && expandKey && document.activeElement !== cv){ setExpand(null); } });
  // Lecture seule pour les autres widgets (WH Residents) : système sélectionné dans la galaxie, vue active
  window.AnoikisGalaxy = Object.freeze({
    on: () => on,
    selected: () => selected >= 0 ? { id:IDS[selected], name:NAMES[selected] } : null,
    idOf: name => { const i = byName.get(String(name || '').toLowerCase()); return i == null ? null : IDS[i]; },
    nameOf: id => { const i = byId.get(String(id)); return i == null ? null : NAMES[i]; },
    regionOf: id => { const i = byId.get(String(id)); return i == null ? null : REGIONS[REG[i]].name; },
    route: setRoute, planDestination, clearRoute: () => clearRoute(),
    // kills avec vaisseau à cyno et black ops / capitaux (panneau danger) d'un système, pour le menu du clic droit : { id, ago, victim, heavy }
    heavyKills: id => { const i = byId.get(String(id)); if (i == null) return []; const now = Date.now();
      return lkHeavy().filter(k => k.i === i).sort((a, b) => b.t - a.t).map(k => ({ id:k.id, ago:fmtAgo(now - k.t), victim:typeName[k.ty] || 'Ship', heavy:k.hv.map(t => typeName[t] || '…').join(', ') })); },
    // kills de gankers d'un système (dernière heure), pour le menu du clic droit : { id, ago, victim, ships }
    gankKills: id => { const i = byId.get(String(id)); if (i == null) return []; const now = Date.now();
      return lkGank().filter(k => k.i === i).sort((a, b) => b.t - a.t).map(k => ({ id:k.id, ago:fmtAgo(now - k.t), victim:typeName[k.ty] || 'Ship', ships:k.gk.sh.map(([t, c]) => (typeName[t] || '…') + (c > 1 ? ' ×' + c : '')).join(', ') })); },
    // alarme intel : halo rouge clignotant sur le système (2 minutes par défaut)
    alert: (id, ms) => addAlert(id, ms),
    // kills reçus en direct de zKillboard depuis une date (widget Activity) : { sys, t, npc, pod }
    liveKills: since => LK.filter(k => k.t >= (since || 0)).map(k => ({ sys:Number(k.sys), t:k.t, npc:k.npc, pod:k.ty === 670 || k.ty === 33328 })),
    liveOn: () => lkCfg.on,
    // Follow me : la caméra va sur le système du pilote (k-space ; un WH est déjà montré dans le panneau W-space)
    follow: id => { const i = idxOf(id); if (i < 0 || ISWH[i]) return; flyTo({ x:X[i], y:Y[i], h:mode3d ? HH[i] : 0, k:Math.max(cam.k, kFit * 6) }); }
  });
  // Ouverture sur New Eden, en 2D ou 3D selon le dernier choix.
  const saved = store.get();
  // trajet en cours avant un rechargement de la page (moins de 12 h, hors démo) : le widget revient
  setTimeout(() => { const r = store.get().route, b = B();
    if (routeSt || !r || !Array.isArray(r.path) || r.path.length < 2 || Date.now() - (r.t || 0) > 12 * 3600e3 || !b || b.demo()) return;
    if (!r.path.every(i => Number.isInteger(i) && i >= 0 && i < N)) return;
    routeSt = { path:r.path, wh:r.wh || r.path.map(() => 0), jb:r.jb || r.path.map(() => 0), wps:r.wps || [r.path[r.path.length - 1]], start:r.path[0] };
    renderRouteCard(); draw(); }, 2500);
  if (saved.d3){ mode3d = true; const b3 = hud.querySelector('#gx3d'); b3.setAttribute('aria-pressed', 'true'); b3.textContent = '2D'; legend.querySelector('#gxHelp').textContent = 'Drag: rotate · Shift or right-drag: pan · Wheel: zoom'; }
  sov?.set3d(mode3d);
  setOn(true);
})();
