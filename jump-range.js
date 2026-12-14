/* Jump drive range from ESI in light years. JDC defaults to V. Off disables halos. */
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

  /* systèmes à portée : distance réelle (sans l'accentuation de la hauteur) ≤ r al ; ok(i) filtre (cyno possible…) */
  let memo = { key:'', list:[] };
  function inRange(G, i0, ly, ok){
    const key = i0 + ':' + ly; if (memo.key === key) return memo.list;
    const r2 = (ly * LY) ** 2, x = G.x[i0], y = G.y[i0], h = G.h ? G.h[i0] : 0, list = [];
    for (let i = 0; i < G.x.length; i++){ if (i === i0) continue; const dx = G.x[i] - x, dy = G.y[i] - y, dh = (G.h ? G.h[i] : 0) - h; if (dx * dx + dy * dy + dh * dh <= r2 && (!ok || ok(i))) list.push(i); }
    memo = { key, list }; return list;
  }

  window.AtJump = { LY, base, range, jdc, setJdc, inRange, onChange:f => subs.push(f) };
})();
