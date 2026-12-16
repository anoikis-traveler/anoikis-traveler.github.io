/* Flux zKillboard en direct (R2Z2), commun à la galaxie de la v3 et à Anoikis Roamer (16/12/2026).
   - Un seul onglet du site lit le flux (le « meneur », de préférence un onglet visible) et envoie chaque kill aux autres onglets
     (BroadcastChannel « at-zkill ») : deux pages ouvertes ne font plus deux fois les mêmes requêtes. Un onglet qui arrive reçoit
     les derniers kills déjà lus (RECENT). Le numéro du prochain kill est partagé (localStorage at.zk.seq) : pas de trou au changement de meneur.
   - Classement des attaquants (roamer/ship-classes.json) : black ops et capitaux (B C D F S T), vaisseaux à cyno identifiables (R force recon, E expédition).
   API : AtZkill.subscribe(fn) → fn(kill R2Z2) pour chaque kill, rend la fonction de désabonnement ; AtZkill.onStatus(fn) → fn(texte d'erreur ou '') ;
         AtZkill.pump() (page cachée : à appeler par une horloge fiable) ; AtZkill.ready (promesse : classes chargées) ; AtZkill.cls(type) ;
         AtZkill.heavy(esi) → { hv:[types lourds], cy:[[perso, vaisseau]] } si un vaisseau à cyno ET un black ops / capital sont parmi les attaquants, sinon null. */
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
  const subs = new Set(), stat = new Set(), RECENT = [], seen = new Set();
  let err = '', seq = 0, latest = 0, checked = 0, busy = false, next = 0, timer = 0;
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('at-zkill') : null;
  const ls = { get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }, set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
  function deliver(j){
    const id = j && j.killmail_id; if (!id || seen.has(id)) return; seen.add(id); if (seen.size > 20000) seen.clear();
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
    onStatus(fn){ stat.add(fn); fn(err); return () => stat.delete(fn); },
    pump(){ if (subs.size && !busy && Date.now() >= next) tick(); },
    status: () => err, ready, cls, heavy
  });
})();
