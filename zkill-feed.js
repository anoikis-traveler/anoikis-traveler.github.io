/* Flux zKillboard en direct (R2Z2), commun à la galaxie de la v3, à Anoikis Roamer et à Anoikis Kill Map (16/12/2026).
   - Un seul onglet du site lit le flux (le « meneur », de préférence un onglet visible) et envoie chaque kill aux autres onglets
     (BroadcastChannel « at-zkill ») : deux pages ouvertes ne font plus deux fois les mêmes requêtes. Un onglet qui arrive reçoit
     les derniers kills déjà lus (RECENT). Le numéro du prochain kill est partagé (localStorage at.zk.seq) : pas de trou au changement de meneur.
   - Classement des attaquants (roamer/ship-classes.json) : black ops et capitaux (B C D F S T), vaisseaux à cyno identifiables (R force recon, E expédition).
   API : AtZkill.subscribe(fn) → fn(kill R2Z2) pour chaque kill, rend la fonction de désabonnement ; AtZkill.onStatus(fn) → fn(texte d'erreur ou '') ;
         AtZkill.pump() (page cachée : à appeler par une horloge fiable) ; AtZkill.ready (promesse : classes chargées) ; AtZkill.cls(type) ;
         AtZkill.heavy(esi) → { hv:[types lourds], cy:[[perso, vaisseau]] } si un vaisseau à cyno ET un black ops / capital sont parmi les attaquants, sinon null.
   Kills de gankers (17/12/2026) : kill en high-sec dont les attaquants se font abattre par CONCORD (suicide gank). Reconnu par l'étiquette « ganked » de zKillboard,
   par CONCORD (corporation 1000125) parmi les attaquants avec des joueurs, ou par un attaquant tué par CONCORD dans le même système à 5 min près (GK_PAIR), dans un sens ou dans l'autre.
   Chaque kill reçu porte alors j._gk = { n: joueurs attaquants, sh: [[vaisseau, nombre]] (4 au plus), g: alliance ou corporation principale, cc: gankers abattus par CONCORD vus } ;
   AtZkill.onGank(fn) → fn(killmail_id, gk) quand un kill déjà reçu est reconnu plus tard (ou que cc augmente). */
(function(){
  if (window.AtZkill) return;
  const URL0 = 'https://r2z2.zkillboard.com/ephemeral/', ID = Math.random().toString(36).slice(2), LKEY = 'at.zk.lead', SKEY = 'at.zk.seq';
  const HV = /[BCDFST]/, CY = /[RE]/, SC = new Map();
  const ready = fetch('/roamer/ship-classes.json?v=1').then(r => r.ok ? r.json() : null)
    .then(j => { if (j && j.c) for (const [c, ids] of Object.entries(j.c)) for (const id of ids) SC.set(id, c); }).catch(() => {});
  const cls = t => SC.get(t) || '';
  function heavy(e){
    const hv = new Set(), cy = [];
    for (const a of (e && e.attackers) || []){ const c = SC.get(a.ship_type_id); if (!c) continue;
      if (HV.test(c)) hv.add(a.ship_type_id); else if (CY.test(c) && a.character_id && cy.length < 8) cy.push([a.character_id, a.ship_type_id]); }
    return hv.size && cy.length ? { hv:[...hv].slice(0, 6), cy } : null;
  }
  /* gankers : kills high-sec de joueurs récents (pour l'appariement) et pertes face à CONCORD, par système */
  const CONCORD = 1000125, GK_PAIR = 5 * 60000, HSK = new Map(), CCL = new Map(), gkFns = new Set();
  const hsOf = j => ((j.zkb && j.zkb.labels) || []).includes('loc:highsec');
  const keep = (m, sys, o, now) => { const a = (m.get(sys) || []).filter(x => Math.abs(now - x.t) < 2 * GK_PAIR); a.push(o); m.set(sys, a); if (m.size > 400) m.delete(m.keys().next().value); };
  function gkInfo(e){
    const pl = (e.attackers || []).filter(a => a.character_id), sh = new Map(), gr = new Map();
    for (const a of pl){ if (a.ship_type_id) sh.set(a.ship_type_id, (sh.get(a.ship_type_id) || 0) + 1); const g = a.alliance_id || a.corporation_id; if (g) gr.set(g, (gr.get(g) || 0) + 1); }
    return { n:pl.length, sh:[...sh].sort((a, b) => b[1] - a[1]).slice(0, 4), g:[...gr].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || 0, cc:0 };
  }
  function gank(j){
    const e = j.esi, sys = e.solar_system_id, t = Date.parse(e.killmail_time), v = e.victim || {}, at = e.attackers || [];
    if (!hsOf(j)) return;
    const concAll = at.length && at.every(a => a.corporation_id === CONCORD || !a.character_id);
    if (concAll && at.some(a => a.corporation_id === CONCORD) && v.character_id){   // un ganker abattu par CONCORD
      keep(CCL, sys, { t, ch:v.character_id }, t);
      for (const k of HSK.get(sys) || []) if (Math.abs(k.t - t) < GK_PAIR && k.ch.has(v.character_id)){
        if (!k.gk) k.gk = gkInfo(k.e); k.gk.cc++; const gk = { ...k.gk }; gkFns.forEach(f => { try{ f(k.id, gk); }catch(x){} }); }
      return;
    }
    if (!at.some(a => a.character_id)) return;
    const ch = new Set(at.map(a => a.character_id).filter(Boolean));
    const cc = (CCL.get(sys) || []).filter(x => Math.abs(x.t - t) < GK_PAIR && ch.has(x.ch)).length;
    const lab = ((j.zkb && j.zkb.labels) || []).includes('ganked'), conc = at.some(a => a.corporation_id === CONCORD);
    const rec = { id:j.killmail_id, t, ch, e, gk:null };
    if (lab || conc || cc){ rec.gk = gkInfo(e); rec.gk.cc = cc; j._gk = { ...rec.gk }; }
    keep(HSK, sys, rec, t);
  }
  const subs = new Set(), stat = new Set(), RECENT = [], seen = new Set();
  let err = '', seq = 0, latest = 0, checked = 0, busy = false, next = 0, timer = 0;
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('at-zkill') : null;
  const ls = { get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
  function deliver(j){
    const id = j && j.killmail_id; if (!id || seen.has(id)) return; seen.add(id); if (seen.size > 20000) seen.clear();
    try{ if (j.esi) gank(j); }catch(e){}
    RECENT.push(j); if (RECENT.length > 300) RECENT.splice(0, RECENT.length - 300);
    ready.then(() => subs.forEach(f => { try{ f(j); }catch(e){} }));
  }
  function setErr(e){ if (e === err) return; err = e; stat.forEach(f => { try{ f(err); }catch(x){} }); }
  /* meneur : le premier onglet abonné ; un onglet visible remplace un meneur caché ; un meneur silencieux depuis 8 s est remplacé */
  function lead(){
    if (!subs.size) return false;
    const now = Date.now(), L = ls.get(LKEY), vis = document.visibilityState === 'visible';
    if (!L || L.id === ID || now - L.t > 8000 || (vis && !L.vis && now - L.t > 1500)){ ls.set(LKEY, { id:ID, t:now, vis }); return true; }
    return false;
  }
  const isLead = () => { const L = ls.get(LKEY); return !!L && L.id === ID; };
  async function seqNow(){ const r = await fetch(URL0 + 'sequence.json', { cache:'no-store' }); if (!r.ok) throw r; return (await r.json()).sequence | 0; }
  async function step(){
    if (busy || !lead()) return; busy = true;
    let wait = 30000;
    try{
      const s = ls.get(SKEY); if (s && s > seq) seq = s;
      if (!seq || Date.now() - checked > 120000){ latest = await seqNow(); checked = Date.now(); if (!seq || latest - seq > 1500) seq = Math.max(1, latest - 80); wait = 400; }
      let r, k = 0;
      // en retard (onglet rouvert, page cachée) : 4 fichiers à la fois toutes les 0,6 s (~7 par seconde ; 8 toutes les 0,12 s déclenchait la limite de R2Z2), livrés dans l'ordre, jusqu'au premier absent (17/12/2026 ; un par un, le rattrapage prenait plus de 10 min)
      if (latest - seq > 20){
        const n = Math.min(4, latest - seq), got = await Promise.all(Array.from({ length:n }, (_, i) =>
          fetch(URL0 + (seq + i) + '.json', { cache:'no-store' }).then(x => x.ok ? x.json() : null).catch(() => null)));
        let ok = 0; for (const j of got){ if (!j || !j.killmail_id) break; seq++; ok++; deliver(j); if (bc) bc.postMessage({ k:'kill', j }); }
        if (ok){ ls.set(SKEY, seq); setErr(''); busy = false; next = Date.now() + 600; schedule(600); return; }
      }
      do { r = await fetch(URL0 + seq + '.json', { cache:'no-store' });
        if (r.ok){ const j = await r.json(); seq++; ls.set(SKEY, seq); deliver(j); if (bc) bc.postMessage({ k:'kill', j }); } }
      while (r.ok && document.hidden && ++k < 10);
      if (r.ok) wait = 400;
      else if (r.status === 404){ if (latest > seq) { seq++; ls.set(SKEY, seq); } wait = 3000; }
      else throw r;
      setErr('');
    }catch(e){
      const lim = e && (e.status === 429 || e.status === 403), ra = e && e.headers && e.headers.get && e.headers.get('Retry-After');
      wait = Math.max(lim ? 120000 : 30000, ra && /^\d+$/.test(ra) ? ra * 1000 : 0);
      setErr(lim ? 'zKillboard is limiting requests, retrying later…' : 'zKillboard unreachable, retrying…');
    }
    busy = false; next = Date.now() + wait; schedule(wait);
  }
  function schedule(ms){ clearTimeout(timer); if (subs.size) timer = setTimeout(tick, ms); }
  function tick(){ if (!subs.size) return; if (lead()){ if (Date.now() >= next) step(); else schedule(next - Date.now()); } else schedule(2000); }
  if (bc) bc.onmessage = ev => {
    const m = ev.data || {};
    if (m.k === 'kill') deliver(m.j);
    else if (m.k === 'hello' && isLead() && RECENT.length) bc.postMessage({ k:'backlog', to:m.from, list:RECENT.slice(-200) });
    else if (m.k === 'backlog' && m.to === ID) m.list.forEach(deliver);
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && subs.size) tick(); });
  addEventListener('pagehide', () => { if (isLead()) ls.set(LKEY, null); });
  window.AtZkill = Object.freeze({
    subscribe(fn){
      subs.add(fn); RECENT.forEach(j => ready.then(() => { if (subs.has(fn)) fn(j); }));
      if (subs.size === 1){ if (bc) bc.postMessage({ k:'hello', from:ID }); tick(); }
      return () => { subs.delete(fn); if (!subs.size){ clearTimeout(timer); if (isLead()) ls.set(LKEY, null); } };
    },
    onGank(fn){ gkFns.add(fn); return () => gkFns.delete(fn); },
    onStatus(fn){ stat.add(fn); fn(err); return () => stat.delete(fn); },
    pump(){ if (subs.size && !busy && Date.now() >= next) tick(); },
    status: () => err, ready, cls, heavy
  });
})();
