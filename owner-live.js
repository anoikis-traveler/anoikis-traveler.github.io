/* Compteurs du propriétaire du site (18-19/12/2026) : Kill Map, carte Traveler (v3) et Anoikis Roamer.
   Rien du tout sans la clé de l'appli Dons dans ce navigateur (localStorage killmap.owner, collée une fois sur /killmap/#owner) : aucune requête.
   Avec la clé, toutes les 30 s sur anoikis-live /map-requests (clé vérifiée par le serveur comme pour l'appli Dons) :
   - action « presence » : Traveler N, Roamer N (pilotes connectés), Kill Map N (pages ouvertes) ;
   - action « arrivals » : chaque visite comptée sur le site = message, petit son, notification du bureau ; 👁 = arrivées pas encore vues
     (killmap.ownSeen, remis à 0 en ouvrant la liste). Une arrivée n'est annoncée que par un seul onglet (killmap.ownAlerted).
   Placement : <script src="/owner-live.js?v=N" data-after="#sel"> (après cet élément) ou data-prepend="#sel" (au début). Textes en français : lui seul les voit.
   Ce navigateur ne compte plus ses propres visites (at.nocount). Clé refusée (401) = alertes coupées et clé oubliée. */
(function(){
  'use strict';
  if (window.top !== window || window.__ownerLive) return; window.__ownerLive = true;
  const SCRIPT = document.currentScript, ls = {
    get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } },
    set(k, v){ try{ localStorage.setItem(k, v); }catch(e){} },
    del(k){ try{ localStorage.removeItem(k); }catch(e){} } };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const OWN = { key:ls.get('killmap.owner') || '', since:0, url:null, list:[], n:0, busy:false, timer:0, seen:Number(ls.get('killmap.ownSeen')) || 0, grey:0, live:null, err:'', ok:0 };
  const APPN = { traveler:'Traveler', roamer:'Roamer', killmap:'Kill Map', kmtuto:'Tuto Kill Map' };
  const ownCount = () => { OWN.n = OWN.list.filter(a => a.t > OWN.seen).length; };
  let AC = null, el = null, box = null;

  const css = document.createElement('style');
  css.textContent = `
#ownLive{display:inline-flex;gap:4px;align-items:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
#ownLive[hidden]{display:none}
#ownLive button{all:unset;box-sizing:border-box;cursor:pointer;padding:1px 7px;border:1px solid #7cc4ff;border-radius:999px;font:600 11px/16px ui-monospace,Consolas,monospace;background:rgba(124,196,255,.12);color:#7cc4ff;white-space:nowrap}
#ownLive .olv{background:rgba(69,227,138,.1);border-color:rgba(69,227,138,.55);color:#cfe;font-weight:500}
#ownLive .olv b{color:#45e38a}
#ownLive .olv i{display:inline-block;width:6px;height:6px;border-radius:50%;background:#45e38a;margin-right:4px;vertical-align:1px}
@media(max-width:900px){#ownLive button{font-size:10px;padding:1px 5px}}
#ownBox{position:fixed;top:48px;right:12px;z-index:100000;width:280px;max-height:60vh;overflow:auto;background:rgba(9,12,18,.98);border:1px solid #33405a;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.55);font:12px system-ui,-apple-system,"Segoe UI",sans-serif;color:#dfe6f3;padding:0 10px 10px;text-align:left}
#ownBox[hidden]{display:none}
#ownBox .oh{position:sticky;top:0;display:flex;align-items:center;padding:8px 0;background:rgba(9,12,18,.98);border-bottom:1px solid #2a3346;margin-bottom:4px}
#ownBox .oh b{flex:1}#ownBox .ox{cursor:pointer;color:#8a96ab;padding:0 4px}
#ownBox .or{display:flex;gap:8px;align-items:baseline;padding:4px 0;border-bottom:1px solid rgba(42,51,70,.5)}
#ownBox .or span{font:500 11px ui-monospace,Consolas,monospace;color:#8a96ab}#ownBox .or small{margin-left:auto;color:#8a96ab}
#ownBox .hint{color:#8a96ab;margin:6px 0;line-height:1.4}
#ownBox .ooff{width:100%;margin-top:4px;padding:5px;background:#151b27;border:1px solid #33405a;border-radius:6px;color:#dfe6f3;cursor:pointer}
#ownAsk{position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font:13px system-ui,-apple-system,"Segoe UI",sans-serif;color:#dfe6f3}
#ownAsk .ob{width:min(420px,calc(100vw - 30px));background:#0d1119;border:1px solid #33405a;border-radius:10px;padding:16px;box-shadow:0 14px 40px rgba(0,0,0,.6)}
#ownAsk h3{margin:0 0 8px;font-size:15px}#ownAsk p{color:#8a96ab;font-size:12.5px;margin:0 0 10px}
#ownAsk input{width:100%;box-sizing:border-box;padding:6px 8px;background:#151b27;border:1px solid #33405a;border-radius:6px;color:#dfe6f3}
#ownAsk .oe{margin:8px 0 0;color:#f2c94b;min-height:1em}
#ownAsk .oa{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}
#ownAsk button{padding:5px 12px;background:#151b27;border:1px solid #33405a;border-radius:6px;color:#dfe6f3;cursor:pointer}#ownAsk .ook{border-color:#7cc4ff;color:#7cc4ff}
#ownToast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100002;background:#0d1119;border:1px solid #45e38a;color:#dfe6f3;padding:8px 14px;border-radius:8px;font:13px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.5);transition:opacity .3s}
#ownToast.bad{border-color:#ff6b6b}`;
  document.head.appendChild(css);

  let toastT = 0;
  function toast(msg, bad){
    let t = document.getElementById('ownToast'); if (!t){ t = document.createElement('div'); t.id = 'ownToast'; document.body.appendChild(t); }
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.opacity = '1'; clearTimeout(toastT); toastT = setTimeout(() => { t.style.opacity = '0'; }, 6000);
  }
  async function ownUrl(){ if (OWN.url) return OWN.url; const c = await (await fetch('/site.json', { cache:'no-store' })).json(); return (OWN.url = c.live.replace(/\/+$/, '') + '/map-requests'); }
  async function ask(key, since, action = 'arrivals'){
    const r = await fetch(await ownUrl(), { method:'POST', headers:{ Authorization:'Bearer ' + key, 'Content-Type':'application/json' }, body:JSON.stringify(action === 'arrivals' ? { action, since } : { action }) });
    if (r.status === 401) throw Object.assign(new Error('Clé refusée'), { bad:true });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Serveur ' + r.status);
    return r.json();
  }
  function beep(){
    try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime;
      o.type = 'sine'; o.frequency.setValueAtTime(520, t0); o.frequency.exponentialRampToValueAtTime(1040, t0 + 0.18);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + 0.5); }catch(e){}
  }
  addEventListener('pointerdown', () => { try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); }catch(e){} }, { once:true, capture:true });
  const txt = a => (APPN[a.app] || a.app) + ' · ' + (a.first ? 'première venue' : 'déjà venu');
  function arrive(a){
    OWN.list.unshift(a); if (OWN.list.length > 30) OWN.list.length = 30; ownCount();
    // un seul onglet annonce une arrivée (Kill Map, carte et Roamer ouverts ensemble)
    if (a.t <= (Number(ls.get('killmap.ownAlerted')) || 0)) return;
    ls.set('killmap.ownAlerted', String(a.t));
    toast('👤 Nouveau visiteur sur ' + txt(a)); beep();
    if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || !document.hasFocus())){
      try{ const n = new Notification('Anoikis · nouveau visiteur', { body:txt(a), tag:'kmown', renotify:true }); n.onclick = () => { focus(); n.close(); }; }catch(e){} }
  }
  async function poll(){
    if (!OWN.key || OWN.busy) return; OWN.busy = true;
    try{ const d = await ask(OWN.key, OWN.since || 1);
      if (!OWN.since){   // départ : les arrivées des 2 derniers jours vont dans la liste, sans message ni son
        OWN.list = (d.list || []).slice().reverse().slice(0, 30); OWN.since = Math.max(d.now - 5000, ...(d.list || []).map(a => a.t));
        if (!OWN.seen){ OWN.seen = d.now; ls.set('killmap.ownSeen', String(d.now)); }
        ownCount();
      }
      else for (const a of d.list || []){ OWN.since = Math.max(OWN.since, a.t); arrive(a); }
      OWN.err = ''; OWN.ok = Date.now();
      try{ const p = await ask(OWN.key, 0, 'presence'); if (p && Array.isArray(p.traveler)) OWN.live = p; }catch(e){}
    }catch(e){ if (e.bad){ off(); toast('Clé refusée : alertes d\'arrivée coupées.', true); } else OWN.err = e.message; }
    OWN.busy = false; ui();
  }
  function start(){ clearInterval(OWN.timer); OWN.since = 0; mount(); poll(); OWN.timer = setInterval(poll, 30000); ls.set('at.nocount', '1'); ui(); }
  function off(){ clearInterval(OWN.timer); OWN.key = ''; ls.del('killmap.owner'); ui(); }
  addEventListener('storage', e => {   // clé collée ou oubliée dans un autre onglet, liste vue ailleurs
    if (e.key === 'killmap.owner'){ OWN.key = e.newValue || ''; if (OWN.key) start(); else off(); }
    if (e.key === 'killmap.ownSeen'){ OWN.seen = Number(e.newValue) || 0; ownCount(); ui(); }
  });

  function mount(){
    if (el) return;
    el = document.createElement('span'); el.id = 'ownLive'; el.hidden = true; el.setAttribute('data-noi18n', '');
    const after = SCRIPT && SCRIPT.dataset.after && document.querySelector(SCRIPT.dataset.after),
      pre = SCRIPT && SCRIPT.dataset.prepend && document.querySelector(SCRIPT.dataset.prepend),
      before = SCRIPT && SCRIPT.dataset.before && document.querySelector(SCRIPT.dataset.before);
    if (after) after.after(el); else if (before) before.before(el); else if (pre) pre.prepend(el);
    else { el.style.cssText = 'position:fixed;top:6px;right:12px;z-index:100000'; document.body.appendChild(el); }
    box = document.createElement('div'); box.id = 'ownBox'; box.hidden = true; box.setAttribute('data-noi18n', ''); document.body.appendChild(box);
    el.addEventListener('click', ev => { if (!ev.target.closest('button')) return; box.hidden = !box.hidden; if (box.hidden) return;
      const r = el.getBoundingClientRect(); box.style.top = Math.max(8, r.bottom + 6) + 'px';
      OWN.grey = OWN.seen; list();   // les nouvelles restent vives pendant cette lecture
      OWN.seen = Math.max(OWN.seen, OWN.list.length ? OWN.list[0].t : 0, OWN.since || 0); ls.set('killmap.ownSeen', String(OWN.seen));
      ownCount(); ui(); });
    box.addEventListener('click', ev => { if (ev.target.closest('.ox')){ OWN.grey = OWN.seen; box.hidden = true; }
      else if (ev.target.closest('.ooff') && confirm('Couper les alertes d\'arrivée et oublier la clé dans ce navigateur ?')) off(); });
  }
  function ui(){
    if (!el) return;
    el.hidden = !OWN.key; if (!OWN.key){ box.hidden = true; return; }
    const L = OWN.live, km = L && L.killmap ? L.killmap.open || 0 : 0;
    const pill = (lab, n, tip) => `<button type="button" class="olv" title="${tip}"><i></i>${lab} <b>${n}</b></button>`;
    el.innerHTML = (L ? pill('Traveler', L.traveler.length, 'Traveler en direct : pilotes connectés' + (L.traveler.length ? ' · ' + esc(L.traveler.join(', ')) : ''))
      + pill('Roamer', L.roamer.length, 'Roamer en direct : pilotes connectés' + (L.roamer.length ? ' · ' + esc(L.roamer.join(', ')) : ''))
      + pill('Kill Map', km, 'Kill Map en direct : pages ouvertes (une page fermée peut rester comptée 7 min)') : '')
      + `<button type="button" title="Alertes d'arrivée (toi seul) : arrivées pas encore vues (remis à 0 en ouvrant la liste)${OWN.err ? ' · ' + esc(OWN.err) : ''}">👁 ${OWN.n}${OWN.err ? ' ⚠' : ''}</button>`;
    if (!box.hidden) list();
  }
  function list(){
    const hm = tt => { const d = new Date(tt), h = d.toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' }); return new Date().toDateString() === d.toDateString() ? h : d.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit' }) + ' ' + h; };
    const L = OWN.live, li = (n, a) => `<div class="or"><span>${n}</span><b>${a}</b></div>`;
    box.innerHTML = `<div class="oh"><b>En direct</b><span class="ox">✕</span></div>`
      + (L ? li(L.traveler.length, 'Traveler · pilotes connectés') + (L.traveler.length ? `<p class="hint">${L.traveler.map(esc).join(', ')}</p>` : '')
        + li(L.roamer.length, 'Roamer · pilotes connectés') + (L.roamer.length ? `<p class="hint">${L.roamer.map(esc).join(', ')}</p>` : '')
        + li(L.killmap ? L.killmap.open : 0, 'Kill Map · pages ouvertes') : '<p class="hint">Lecture en cours…</p>')
      + `<div class="oh" style="margin-top:8px"><b>Arrivées sur le site</b></div>`
      + (OWN.list.length ? OWN.list.map(a => `<div class="or"${a.t <= OWN.grey ? ' style="opacity:.55"' : ''}><span>${hm(a.t)}</span><b>${esc(APPN[a.app] || a.app)}</b><small>${a.first ? 'première venue' : 'déjà venu'}</small></div>`).join('') : '<p class="hint">Aucune arrivée enregistrée par le serveur ces 2 derniers jours.</p>')
      + `<p class="hint">En gris : arrivées déjà vues. 👁 compte les nouvelles, même après un rechargement, et revient à 0 quand tu ouvres cette liste. Vérifié toutes les 30 s${OWN.ok ? ', dernière fois à ' + new Date(OWN.ok).toLocaleTimeString('fr-FR') : ''}. Visible seulement dans ce navigateur.${OWN.err ? '<br>⚠ ' + esc(OWN.err) : ''}</p><button type="button" class="ooff">Couper et oublier la clé</button>`;
  }
  // activation : #owner sur une page qui charge ce script → coller la clé de l'appli Dons
  function prompt(){
    const m = document.createElement('div'); m.id = 'ownAsk'; m.setAttribute('data-noi18n', '');
    m.innerHTML = `<div class="ob"><h3>Alertes d'arrivée · propriétaire</h3><p>Colle la clé de l'appli Dons (onglet En direct › Copier la clé). Elle reste dans ce navigateur.</p>
      <input type="password" autocomplete="off" spellcheck="false" placeholder="Clé de l'appli Dons"><p class="oe"></p><div class="oa"><button type="button" class="ocan">Annuler</button><button type="button" class="ook">Activer</button></div></div>`;
    document.body.appendChild(m); const inp = m.querySelector('input'); inp.focus();
    const close = () => { m.remove(); history.replaceState(null, '', location.pathname + location.search); };
    m.querySelector('.ocan').onclick = close;
    const ok = async () => { const k = inp.value.trim(); if (!k) return; m.querySelector('.oe').textContent = 'Vérification…';
      try{ await ask(k, Date.now()); OWN.key = k; ls.set('killmap.owner', k);
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
        try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); }catch(e){}
        close(); start(); toast('Alertes d\'arrivée activées : toi seul les reçois, dans ce navigateur.'); }
      catch(e){ m.querySelector('.oe').textContent = e.bad ? 'Clé refusée.' : 'Erreur : ' + e.message; } };
    m.querySelector('.ook').onclick = ok; inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') ok(); });
  }
  function boot(){
    if (location.hash === '#owner') prompt();
    addEventListener('hashchange', () => { if (location.hash === '#owner' && !document.getElementById('ownAsk')) prompt(); });
    if (OWN.key) start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
