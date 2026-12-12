/* Portée de saut (jump drive) du vaisseau du pilote : sphère à l'échelle réelle sur les cartes 3D (galaxie de la v3, Anoikis Roamer).
   - Portée de base lue chez EVE (ESI public /universe/types/{id}/, attribut 867 jumpDriveRange, 861 canJump), gardée dans localStorage `at.jumpBase`.
     Vaisseaux concernés : tout ce qui a un jump drive (carriers, dreads, lancers, FAX, supers, titans, jump freighters, Rorqual, black ops…).
   - Portée = base × (1 + 20 % × niveau de Jump Drive Calibration) ; niveau choisi dans la page, gardé dans `at.jdc` (0-5, 'off' = sphère cachée), V par défaut.
   - Unités des données de la carte (galaxy-data.js) : 1 unité = 1e14 m, donc 1 al = 94,607 unités. La hauteur des systèmes est accentuée (×VEX) sur les cartes,
     mais la sphère reste une vraie sphère (seul son centre suit le relief) : un système peut donc paraître dedans ou dehors en hauteur ;
     les anneaux (inRange(), distance réelle) disent ce qui est vraiment à portée. */
(function(){
  'use strict';
  const LY = 9.4607e15 / 1e14;                       // unités de la carte par année-lumière
  const ESI_T = 'https://esi.evetech.net/latest/universe/types/';
  const get = (k, d) => { try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } };
  const put = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
  const BASE = get('at.jumpBase', {}), busy = new Set(), subs = [];
  const tell = () => subs.forEach(f => { try{ f(); }catch(e){} });

  /* portée de base (al) d'un type de vaisseau : nombre (0 = pas de jump drive), ou null pendant la lecture */
  function base(typeId){
    typeId = Number(typeId); if (!(typeId > 0)) return 0;
    if (typeId in BASE) return BASE[typeId];
    if (!busy.has(typeId)){
      busy.add(typeId);
      fetch(ESI_T + typeId + '/?language=en').then(r => r.ok ? r.json() : null).then(j => {
        if (!j) return;
        const at = id => ((j.dogma_attributes || []).find(a => a.attribute_id === id) || {}).value || 0;
        BASE[typeId] = at(861) && at(867) > 0 ? at(867) : 0; put('at.jumpBase', BASE); tell();
      }).catch(() => {}).finally(() => setTimeout(() => busy.delete(typeId), 60000));
    }
    return null;
  }
  const jdc = () => { const v = get('at.jdc', 5); return v === 'off' ? 'off' : Math.max(0, Math.min(5, Number(v) || 0)); };
  const setJdc = v => { put('at.jdc', v === 'off' ? 'off' : Math.max(0, Math.min(5, Number(v) || 0))); tell(); };
  /* portée en al pour ce vaisseau (0 = rien à dessiner : pas de jump drive, sphère coupée, ou encore inconnue) */
  const range = typeId => { const b = base(typeId), l = jdc(); return b && l !== 'off' ? b * (1 + 0.2 * l) : 0; };
  const PAD = 1.03;   // sphère dessinée 3 % plus grande : un système juste en bordure (à portée) reste dedans à l'écran
  const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V'];

  /* systèmes à portée : distance réelle (sans l'accentuation de la hauteur) ≤ r al ; ok(i) filtre (cyno possible…) */
  let memo = { key:'', list:[] };
  function inRange(G, i0, ly, ok){
    const key = i0 + ':' + ly; if (memo.key === key) return memo.list;
    const r2 = (ly * LY) ** 2, x = G.x[i0], y = G.y[i0], h = G.h ? G.h[i0] : 0, list = [];
    for (let i = 0; i < G.x.length; i++){ if (i === i0) continue; const dx = G.x[i] - x, dy = G.y[i] - y, dh = (G.h ? G.h[i] : 0) - h; if (dx * dx + dy * dy + dh * dh <= r2 && (!ok || ok(i))) list.push(i); }
    memo = { key, list }; return list;
  }

  function hull(pts){
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts){ while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let k = pts.length - 1; k >= 0; k--){ const p = pts[k]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  /* dessine la sphère. o = { P(x, y, h) → [sx, sy, visible] (h = hauteur brute des données, P applique l'accentuation),
     x, y, h : centre ; ly : rayon ; flat : vue 2D (seulement le disque) ; col : 'r,g,b' ; lines : [titre, détail] ; pulse : 0-1 } */
  function draw(ctx, o){
    const R = o.ly * LY * PAD, col = o.col || '120,170,255', pts = [];
    const pt = (lat, lon) => { const c = Math.cos(lat); return o.P(o.x + R * c * Math.cos(lon), o.y + R * c * Math.sin(lon), o.h + R * Math.sin(lat)); };
    const step = Math.PI / 12;
    for (let la = -6; la <= 6; la++) for (let lo = 0; lo < 24; lo++){ const p = pt(la * step, lo * step); if (p[2]) pts.push([p[0], p[1]]); }
    if (pts.length < 6) return;
    const H = hull(pts);
    ctx.save();
    // enveloppe : voile léger + bord net
    ctx.beginPath(); H.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
    ctx.fillStyle = `rgba(${col},.06)`; ctx.fill();
    ctx.strokeStyle = `rgba(${col},${0.55 + 0.25 * (o.pulse || 0)})`; ctx.lineWidth = 1.6; ctx.stroke();
    // parallèles et méridiens (en 3D) ; en 2D seulement l'équateur
    const ring = f => { ctx.beginPath(); let first = true; for (let s = 0; s <= 72; s++){ const p = f(s / 72 * 2 * Math.PI); if (!p[2]){ first = true; continue; } first ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); first = false; } ctx.stroke(); };
    ctx.lineWidth = 1;
    if (!o.flat){
      ctx.strokeStyle = `rgba(${col},.16)`;
      for (const la of [-60, -30, 30, 60]) ring(t => pt(la * Math.PI / 180, t));
      for (let m = 0; m < 6; m++) ring(t => pt(t, m * Math.PI / 6));
    }
    ctx.strokeStyle = `rgba(${col},.4)`; ctx.setLineDash([5, 4]); ring(t => pt(0, t)); ctx.setLineDash([]);
    // étiquette au-dessus de la sphère
    if (o.lines && o.lines.length){
      let top = H[0]; for (const p of H) if (p[1] < top[1]) top = p;
      const c = o.P(o.x, o.y, o.h), x = c[2] ? c[0] : top[0];
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)';
      o.lines.forEach((t, k) => { const y = top[1] - 6 - (o.lines.length - 1 - k) * 15;
        ctx.font = (k ? '600 11px ' : '700 12px ') + '"IBM Plex Sans",system-ui,sans-serif'; ctx.fillStyle = k ? `rgba(${col},.85)` : `rgb(${col})`;
        ctx.strokeText(t, x, y); ctx.fillText(t, x, y); });
    }
    ctx.restore();
  }

  window.AtJump = { LY, base, range, jdc, setJdc, inRange, draw, roman:l => l === 'off' ? 'off' : ROMAN[l], onChange:f => subs.push(f) };
})();
