/* Anoikis Traveler · Map v3 · map-dest.js
   Set destination, route modes, right-click menus, delete system or connection.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

let destinationDialog, destinationTarget, destinationBusy = false;
function chooseDestination(id){
  if (destinationBusy) return;
  if (!tok && !demoMode){ toast('Log in with EVE first.', true); return; }
  if (!destinationDialog){
    destinationDialog = document.createElement('dialog');
    destinationDialog.className = 'destination-dialog';
    destinationDialog.setAttribute('aria-labelledby', 'destinationTitle');
    // 1. choisir le mode (aperçu du trajet pour chacun), 2. valider : rien n'est envoyé au jeu avant « Set destination »
    destinationDialog.innerHTML = '<form method="dialog" class="mbox"><h2 id="destinationTitle">Set destination</h2><p id="destinationSystem"></p>'
      + '<fieldset class="dd-modes" aria-label="Route mode"></fieldset><p class="dd-prev" id="ddPrev" role="status"></p>'
      + '<div class="row"><button class="primary" value="go" id="ddGo">Set destination</button><button value="cancel">Cancel</button></div>'
      + '<p class="note">Wormhole routes set the in-game waypoint to the next entrance. Cross the wormhole manually.</p></form>';
    destinationDialog.querySelector('.dd-modes').addEventListener('change', e => { const r = e.target.closest('input[name="ddMode"]'); if (!r) return; cfg.routeMode = r.value; saveCfg(); previewDestination(); });
    destinationDialog.addEventListener('close', () => {
      const mode = destinationDialog.querySelector('input[name="ddMode"]:checked')?.value;
      if (destinationDialog.returnValue === 'go' && destModes().some(m => m[0] === mode)) setDestination(destinationTarget, false, mode);
    });
    document.body.append(destinationDialog);
  }
  destinationTarget = id;
  if (tok && !demoMode && !jbBusy && jbAllowed(tok) && Date.now() - jbTryAt > 60e3 && !(jbData && jbData.char === tok.charId && Date.now() - jbData.t < 24 * 3600e3)){ jbTryAt = Date.now(); loadJumpBridges(false); }   // bridges not read yet for this character (or older than a day): the dialog is redrawn once they are
  destinationDialog.querySelector('#destinationSystem').textContent = (map.nodes[id] && map.nodes[id].name) || window.AnoikisGalaxy?.nameOf(id) || nm(id);
  const modes = destModes();   // avec des jump bridges : « Via jump bridges » en plus, les autres modes n'en prennent pas
  destinationDialog.querySelector('.dd-modes').innerHTML = modes.map(([v, t, d]) => `<label><input type="radio" name="ddMode" value="${v}"><b>${t}</b><small>${d}</small></label>`).join('');
  let mode = modes.some(m => m[0] === cfg.routeMode) ? cfg.routeMode : 'shorter';
  const toWh = String(id) === String(HUB.thera.id) || (map.nodes[id] && isJ(map.nodes[id].cls));
  if (toWh && mode !== 'wh' && mode !== 'whhs') mode = 'wh';   // Thera / W-space : seuls les modes avec trous de ver y mènent
  destinationDialog.querySelector(`input[name="ddMode"][value="${mode}"]`).checked = true;
  destinationDialog.returnValue = '';
  if (!destinationDialog.open) destinationDialog.showModal();
  previewDestination();
}
const DEST_MODES = [
  ['shorter', 'Shorter', 'Fewest stargate jumps, like the in-game autopilot.'],
  ['safer', 'Safer', 'Stays in high-sec whenever it can (EVE "safer" route).'],
  ['wh', 'With wormholes', 'Uses the wormholes of your map, Thera and Turnur when they save jumps.'],
  ['whhs', 'Wormholes, no low-sec', 'Wormholes allowed, but never through low-sec or null-sec systems.']
];
/* Le perso a des jump bridges (permission JB accordée, ou 🌉 JB allumé, et lus via EVE) : mode « Via jump bridges » juste après Shorter ; les autres modes restent sans JB (et le disent) */
const JB_MODE = ['jb', 'Via jump bridges', 'Fewest jumps using your Ansiblex jump bridges as well as stargates.'];
function destModes(){
  if (!jbRouteList().length) return DEST_MODES;
  const m = DEST_MODES.map(([v, t, d]) => [v, t, d + ' No jump bridge.']);
  m.splice(1, 0, JB_MODE); return m;
}
/* Clic droit sur un système de la carte de chaîne : Set destination avec le mode choisi (aperçu du trajet pour chaque mode), ou point de passage */
/* Suppression d'un système (et de ses connexions) ou d'une connexion : boutons des fiches et menus du clic droit */
function deleteNode(id){
  const n = map.nodes[id]; if (!n || !canEdit()) return;
  const gone = linksArr().filter(l => l.a == n.id || l.b == n.id);
  logRemoval('system', { sys:n.name, cls:n.cls || '', links:gone.map(l => { const o = map.nodes[l.a == n.id ? l.b : l.a]; return o ? o.name : '?'; }) });
  gone.forEach(l => put(`links/${l.id}`, null));
  put(`nodes/${n.id}`, null);
  if (me.current == n.id){ me.current = null; saveMe(); }
  sel = null; lastSelKey = '';
}
/* Vue globale (lecture seule) : « Delete » ouvre la carte qui contient ce système / cette connexion, puis supprime dès que ses données sont là */
function overviewOwnerOfLink(id){
  if (!overview) return '';
  if (overview.selected && overview.maps.get(overview.selected)?.links?.[id]) return overview.selected;
  for (const [o, m] of overview.maps) if (m && m.links && m.links[id]) return o;
  return '';
}
async function openMapThen(owner, ready, act, needEdit = true){
  toast(needEdit ? 'Opening the map to make the change…' : 'Opening the map…');
  overviewChoice = 'single'; slot.mapOwner = owner; saveCfg(); sel = null; lastSelKey = '';
  await connectShared(); renderAll(); center();
  const t0 = Date.now();
  while (Date.now() - t0 < 30e3){
    if (!overview && $('#syncState').classList.contains('on') && ready()){
      if (needEdit && !canEdit()){ toast('Not deleted: read only. The owner of this map has not given this character the right to edit it.', true); return; }
      act(); return;
    }
    await new Promise(r => setTimeout(r, 400));
  }
  toast('The map took too long to open: try again.', true);
}
// « Delete » d'un menu : possible si la carte se modifie, ou en vue globale (ouvre la carte d'abord). Sinon la raison est écrite dans le menu.
function delState(owner){ return canEdit() ? { ok:true, why:'' } : overview && owner ? { ok:true, why:'opens the map first' } : { ok:false, why:overview ? 'Global view is read only' : 'read only on this map' }; }
function deleteLink(id){
  const l = map.links[id]; if (!l || !canEdit()) return;
  logRemoval('link', linkInfo(l)); put(`links/${l.id}`, null); sel = null; lastSelKey = '';
  // seuls les systèmes restés sans connexion partent : le reste de la chaîne garde ses connexions
  pruneIfAlone(l.a); pruneIfAlone(l.b);
}
/* Clic droit sur une connexion : détails ou suppression */
function linkMenu(id, x, y){
  closeNodeMenu();
  const l = map.links[id]; if (!l) return;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  const owner = overviewOwnerOfLink(id), ds = delState(owner);
  const m = nodeMenuEl = document.createElement('div'); m.className = 'node-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="nm-h">${esc(nm(l.a))} ↔ ${esc(nm(l.b))}<small>${l.type === 'gate' ? 'Stargate' : esc(l.wh || 'Wormhole')}</small></div>`
    + `<button type="button" role="menuitem" data-show><b>Details</b><span>mass, size, life</span></button>`
    + `<hr><button type="button" role="menuitem" class="nm-del" data-del${ds.ok ? '' : ' disabled'}><b>Delete connection</b><span>${esc(ds.why)}</span></button>`;
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  m.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b || b.disabled) return;
    closeNodeMenu();
    if (b.hasAttribute('data-del')){ if (!canEdit() && overview && owner) openMapThen(owner, () => !!map.links[id], () => deleteLink(id)).catch(e => toast(e.message, true)); else deleteLink(id); }
    else if (overview && owner) openMapThen(owner, () => !!map.links[id], () => showLinkDetails(id), false).catch(e => toast(e.message, true));
    else if (overview) toast('Details open on the map itself: click “Single map”.');
    else showLinkDetails(id);
  });
  m.querySelector('button')?.focus();
}
/* Fiche d'une connexion : la sélectionne et ouvre la fenêtre « Selected system » du dock (fermée par défaut, la fiche y est dessinée) */
function showLinkDetails(id){
  if (!map.links[id]) return;
  select('link', id);
  setTimeout(() => {
    const b = document.querySelector('#toolMenu [data-window="selection"], #dockSupport [data-window="selection"]');
    if (b && !b.disabled && b.getAttribute('aria-expanded') !== 'true') b.click();
  }, 0);
}let nodeMenuEl = null, nodeMenuSeq = 0;
function closeNodeMenu(){ if (nodeMenuEl){ nodeMenuEl.remove(); nodeMenuEl = null; } }
function nodeMenu(id, x, y, name){
  closeNodeMenu();
  const inChain = !!map.nodes[id], n = map.nodes[id] || (name ? { id, name } : null); if (!n) return;   // système hors chaîne (vue galaxie) : sans « Delete system »
  const owner = overviewOwnerOf(id), ds = delState(owner);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  const m = nodeMenuEl = document.createElement('div'); m.className = 'node-menu'; m.setAttribute('role', 'menu');
  const modes = destModes(), cur = modes.some(d => d[0] === cfg.routeMode) ? cfg.routeMode : 'shorter';
  // kills avec vaisseau à cyno et black ops / capitaux dans ce système (panneau danger de la galaxie) : chacun s'ouvre sur zKillboard
  const hk = window.AnoikisGalaxy && window.AnoikisGalaxy.heavyKills ? window.AnoikisGalaxy.heavyKills(id).slice(0, 8) : [];
  // kills de gankers (suicide gank en high-sec, dernière heure) : chacun s'ouvre sur zKillboard
  const gk = window.AnoikisGalaxy && window.AnoikisGalaxy.gankKills ? window.AnoikisGalaxy.gankKills(id).slice(0, 8) : [];
  m.innerHTML = `<div class="nm-h">${esc(n.name)}<small>Set destination</small></div>`
    + (hk.length ? `<div class="nm-cap nm-hv">⚠ Kills with cyno + black ops / capitals</div>` + hk.map(k => `<button type="button" role="menuitem" class="nm-hvk" data-kill="${Number(k.id)}"><b>${esc(k.victim)} ↗</b><span>${esc(k.ago)} · ${esc(k.heavy)}</span></button>`).join('') + '<hr>' : '')
    + (gk.length ? `<div class="nm-cap nm-gk">☠ Ganked (last hour)</div>` + gk.map(k => `<button type="button" role="menuitem" class="nm-gkk" data-kill="${Number(k.id)}"><b>${esc(k.victim)} ↗</b><span>${esc(k.ago)} · ${esc(k.ships)}</span></button>`).join('') + '<hr>' : '')
    + `<div class="nm-cap">Pick a route: it is sent to EVE at once</div>`
    + modes.map(([v, t, d]) => `<button type="button" role="menuitem" class="nm-mode${v === cur ? ' cur' : ''}${v === 'jb' ? ' nm-jb' : ''}" data-mode="${v}" title="${esc(d)}"><b>${v === 'jb' ? '🌉 ' : ''}${esc(t)}</b><span data-prev="${v}">…</span></button>`).join('')
    + `<hr><button type="button" role="menuitem" data-wp><b>Add waypoint</b><span>end of the in-game route</span></button>`
    + (inChain ? `<hr><button type="button" role="menuitem" class="nm-del" data-del${ds.ok ? '' : ' disabled'}><b>Delete system</b><span>${esc(ds.why || 'and its connections')}</span></button>` : '');
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  m.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    closeNodeMenu();
    if (b.hasAttribute('data-kill')){ window.open('https://zkillboard.com/kill/' + Number(b.dataset.kill) + '/', '_blank', 'noopener'); return; }
    if (b.hasAttribute('data-del')){ if (!canEdit() && overview && owner) openMapThen(owner, () => !!map.nodes[id], () => deleteNode(id)).catch(e => toast(e.message, true)); else deleteNode(id); }
    else if (b.hasAttribute('data-wp')) setDestination(id, true);
    else { cfg.routeMode = b.dataset.mode; saveCfg(); setDestination(id, false, b.dataset.mode); }
  });
  m.querySelector('button.cur, button:not([data-del]):not([data-kill])')?.focus();   // jamais le focus sur « Delete system »
  // aperçu : nombre de sauts et risque de chaque mode
  const seq = ++nodeMenuSeq;
  for (const [v] of modes){
    const s = m.querySelector(`[data-prev="${v}"]`);
    Promise.resolve().then(() => window.AnoikisGalaxy.planDestination(id, v)).then(plan => {
      if (seq !== nodeMenuSeq || !s.isConnected) return;
      const q = plan.sum, risk = [q.ls ? q.ls + ' LS' : '', q.ns ? q.ns + ' NS' : ''].filter(Boolean).join(' ');
      s.innerHTML = `${q.gates} j${q.jbs ? ' · ' + q.jbs + ' JB' : ''}${q.whs ? ' · ' + q.whs + ' WH' : ''}` + (risk ? ` · <i class="warn">⚠ ${risk}</i>` : ' · <i class="ok">HS</i>');
    }).catch(e => { if (seq === nodeMenuSeq && s.isConnected){ s.textContent = 'no route'; s.closest('button').disabled = true; } });
  }
}
let previewSeq = 0;
async function previewDestination(){
  const box = destinationDialog.querySelector('#ddPrev'), go = destinationDialog.querySelector('#ddGo');
  const mode = destinationDialog.querySelector('input[name="ddMode"]:checked')?.value, seq = ++previewSeq;
  box.textContent = 'Working out the route…'; go.disabled = false;
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  try{
    const plan = await window.AnoikisGalaxy.planDestination(destinationTarget, mode);
    if (seq !== previewSeq) return;
    const s = plan.sum, bits = [`${s.gates} jump${s.gates === 1 ? '' : 's'}`];
    if (s.jbs) bits.push(`${s.jbs} jump bridge${s.jbs === 1 ? '' : 's'}`);
    if (s.whs) bits.push(`${s.whs} wormhole jump${s.whs === 1 ? '' : 's'}`);
    const risk = [s.ls ? s.ls + ' low-sec' : '', s.ns ? s.ns + ' null-sec' : ''].filter(Boolean).join(', ');
    const via = plan.names.length > 8 ? [...plan.names.slice(0, 4), '…', ...plan.names.slice(-3)] : plan.names;
    box.innerHTML = bits.join(' · ') + (risk ? ` · <span class="warn">⚠ ${risk}</span>` : ' · <span class="ok">high-sec only</span>') + '<br>' + esc(via.join(' → '))
      + (plan.bridges?.length ? '<br>🌉 Take the bridge' + (plan.bridges.length > 1 ? 's' : '') + ': ' + esc(plan.bridges.join(' · ')) : '')
      + (plan.entranceName ? '<br>Waypoint sent to EVE: ' + esc(plan.entranceName) + ', then cross the wormhole.'
        : '<br>Sent to EVE: ' + (plan.waypoints.length > 1 ? (plan.waypoints.length - 1) + ' waypoint' + (plan.waypoints.length > 2 ? 's' : '') + ' to keep this route, then the destination.' : 'the destination only.'));
  }catch(e){
    if (seq !== previewSeq) return;
    box.innerHTML = '<span class="err">' + esc(e.message || e) + '</span>'; go.disabled = true;
  }
}
async function setDestination(id, add, mode){
  if (!add && !mode){ chooseDestination(id); return; }
  if (destinationBusy) return;
  const n = map.nodes[id], name = (n && n.name) || window.AnoikisGalaxy?.nameOf(id) || nm(id);
  if (!tok && !demoMode){ toast('Log in with EVE first.', true); return; }
  if (tok && !isRealId(id)){ toast('This system cannot be sent to the game.', true); return; }
  if (tok && !hasScope(tok, WP_SCOPE)){
    // Never loop: if we already went to CCP for this and still have no permission, the app on developers.eveonline.com lacks the scope
    let tried = 0; try{ tried = Number(localStorage.getItem('whmap.wpTried') || 0); }catch(e){}
    if (Date.now() - tried < 15 * 60e3){ wpHelp(); return; }
    try{ localStorage.setItem('whmap.wpTried', String(Date.now())); sessionStorage.setItem('whmap.pendDest', JSON.stringify({ id, add:!!add, mode, t:Date.now() })); }catch(e){}
    toast('One-time step: CCP will ask you to allow "Set destination". Redirecting…');
    setTimeout(() => login(false, true), 1500); return;
  }
  try{ localStorage.removeItem('whmap.wpTried'); }catch(e){}
  destinationBusy = true;
  let sent = 0;
  try{
    const galaxy = window.AnoikisGalaxy;
    if (mode && !galaxy?.planDestination) throw new Error('Reload the map to enable destination routing.');
    const plan = mode ? await galaxy.planDestination(id, mode) : null;
    const showRoute = () => galaxy?.route(id, !!add, plan);
    if (!tok){ showRoute(); toast('Demo: route to ' + name + ' shown on the galaxy.'); return; }
    const waypoints = plan?.waypoints || [id];
    if (waypoints.length){
      await ensureToken();
      for (const waypoint of waypoints){
        const q = new URLSearchParams({ add_to_beginning:'false', clear_other_waypoints:String(!add && sent === 0), destination_id:String(waypoint) });
        const r = await fetch(`${ESI}/ui/autopilot/waypoint/?${q}`, { method:'POST', headers:{ Authorization:'Bearer ' + tok.access_token } });
        if (r.status === 401 || r.status === 403){ cfg.wpOk = false; saveCfg(); throw new Error('CCP refused the waypoint. Log in again to allow Set destination.'); }
        if (!r.ok) throw new Error('EVE waypoint request failed (HTTP ' + r.status + ').');
        sent++;
      }
    }
    showRoute();
    if ((mode === 'wh' || mode === 'whhs') && plan.entranceName !== undefined && (plan.jumps || []).length) toast(waypoints.length ? 'Waypoint set to ' + plan.entranceName + '. Cross the wormhole there.' : 'You are at the wormhole entrance. Cross it manually.');
    else toast((add ? 'Waypoint added in game: ' : 'Destination set in game: ') + name + ' (' + tok.charName + ').'
      + (!add && waypoints.length > 1 ? ' ' + (waypoints.length - 1) + ' waypoint' + (waypoints.length > 2 ? 's' : '') + ' before it, to keep this route.' : '')
      + (plan?.bridges?.length ? ' Take the jump bridge' + (plan.bridges.length > 1 ? 's' : '') + ': ' + plan.bridges.join(' · ') + '.' : ''));
  }catch(e){ toast(e.message + (sent ? ' Waypoints sent before the error: ' + sent + '.' : ''), true); }
  finally{ destinationBusy = false; }
}
