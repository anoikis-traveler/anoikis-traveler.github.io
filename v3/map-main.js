/* Anoikis Traveler · Map v3 · map-main.js
   Start-up code of the map: state, event wiring and init, in the original order.
   Loaded last: the functions it calls live in the map-*.js files loaded before it (one shared global scope). */
'use strict';

/* Demo-only link (…/?demo): plays the demo, nothing can be logged in, configured or saved */
const DEMO_ONLY = /[?&]demo\b/.test(location.search);
if (DEMO_ONLY){ store.set = () => {}; store.del = () => {}; }
/* La carte vit dans /v3/. La connexion EVE revient à la racine du site (l'adresse déclarée chez EVE),
   qui renvoie ici les ?code=… dont le state commence par « m3 ». appUrl = cette page, pour la barre d'adresse. */
const appUrl = location.origin + location.pathname.replace(/index\.html$/, '');
const callbackUrl = appUrl.replace(/v3\/$/, '');

let cfg = Object.assign({ clientId:'', poll:5, home:null, ships:[], view:'vol', cloud:{ worker:'', db:'', apiKey:'' } }, DEMO_ONLY ? {} : store.get(K.cfg, {}));
if (!cfg.cloud) cfg.cloud = { worker:'', db:'', apiKey:'' };
(function migrateOld(){   // ancienne version : un seul personnage pour tout le navigateur
  const old = store.get(K.tok, null);
  if (!old || !old.charId) return;
  const id = old.charId;
  if (!store.get(CK.tok + id, null)) store.set(CK.tok + id, old);
  const f = store.get(K.fb, null); if (f) store.set(CK.fb + id, f);
  const m = store.get(K.me, null); if (m) store.set(CK.me + id, m);
  const a = store.get(K.alts, null); if (a) store.set(CK.alts + id, a);
  const c = store.get(K.cfg, {}); if (c && c.mapOwner) store.set(CK.slot + id, { mapOwner:c.mapOwner });
  [K.tok, K.fb, K.me, K.alts].forEach(k => store.del(k));
  store.set('whmap.lastChar', id);
})();
let tabChar = Number(sess.get('whmap.tabChar')) || null;
if (!tabChar || !store.get(CK.tok + tabChar, null)){ const last = store.get('whmap.lastChar', null); tabChar = last && store.get(CK.tok + last, null) ? last : null; }
if (tabChar) sess.set('whmap.tabChar', String(tabChar));
let tok = tabChar && !DEMO_ONLY ? store.get(CK.tok + tabChar, null) : null;
let me = (tabChar && store.get(CK.me + tabChar, null)) || { current:null };
if (!me.alts) me.alts = {};
let alts = (!DEMO_ONLY && tabChar && store.get(CK.alts + tabChar, null)) || [];   // personnages supplémentaires de ce personnage
/* Carte affichée : retenue par onglet (sessionStorage), pour garder deux cartes ouvertes côte à côte.
   ?map=eve-123 ouvre directement cette carte dans l'onglet (boutons « ↗ » du panneau Access). */
const directMapRequest = /^eve-\d+$/.test(new URLSearchParams(location.search).get('map') || '');
(function tabMapFromUrl(){
  const q = new URLSearchParams(location.search), m = q.get('map');
  if (!m) return;
  if (/^eve-\d+$/.test(m)) sess.set('whmap.tabMap', JSON.stringify({ c:tabChar || null, m }));
  q.delete('map'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
})();
let slot = tabChar ? loadSlot(tabChar) : { mapOwner:'' };
/* Carte au lancement (Access › Map at start) : 'global' = vue globale, sinon cette carte, pour tout perso qui y a accès (lockResolve() vérifie,
   sinon il ouvre sa propre carte). Dans un nouvel onglet seulement : un onglet déjà ouvert garde la carte choisie (sessionStorage whmap.tabMap). */
const startMap = DEMO_ONLY || directMapRequest ? '' : (store.get(START_MAP_KEY, '') || '');
const tabKeepsMap = (() => { try{ const t = JSON.parse(sess.get('whmap.tabMap') || 'null'); return !!(t && t.m && (!t.c || t.c === tabChar)); }catch(e){ return false; } })();   // même perso, même onglet
if (startMap && startMap !== 'global' && !tabKeepsMap) slot.mapOwner = startMap;
delete cfg.mapOwner;
let map = emptyMap();
// galaxy-data.js arrive après ce script : à la fin du chargement, on corrige aussi la carte déjà affichée
addEventListener('load', () => { let ch = false; for (const id in map.nodes){ const n = map.nodes[id], r = n && regionEn(id); if (r && n.region !== r){ n.region = r; ch = true; } } if (ch) renderAll(); });
for (const kind of Object.keys(alarmDurationKeys)){
  try{
    const saved = localStorage.getItem(alarmDurationKeys[kind])
      ?? (kind === 'intel' ? localStorage.getItem('anoikis.alarmToastSeconds') : null);
    if (saved !== null && saved.trim()) updateAlarmSeconds(kind, Number(saved));
  }catch(e){}
}
let fb = tok ? store.get(CK.fb + tok.charId, null) : null;   // jeton Firebase du personnage de cet onglet
let overview = null, overviewUid = '', overviewChoice = directMapRequest || (startMap && startMap !== 'global') ? 'single' : 'global';

if (/[?&]debug\b/.test(location.search)) window.__wh = { get map(){ return map; }, put:(...a) => put(...a), fit:(...a) => fitRoute(...a) };
$('#globalChainOwner').addEventListener('change', event => {
  if (!overview) return;
  overview.selected = event.target.value;
  redrawOverview(overview, true);
});
$('#globalChainToggle').addEventListener('click', async () => {
  overviewChoice = overview ? 'single' : 'global';
  await connectShared();
  renderAll(); center();
});
const gateStore = store.get('whmap.gates', {});
const HUB_IDS = [HUB.thera.id, HUB.turnur.id];
document.addEventListener('click', e => { const b = e.target.closest('#probeCard [data-pper]'); if (b){ probePer = b.dataset.pper; probeKey = ''; renderProbers(); } });
/* ---------- Assets of your characters (this browser only, never shared) ---------- */
let assetsOn = cfg.showAssets === true;
const stationSys = store.get('whmap.stations', {}), structSys = store.get('whmap.structs', {});   // Ansiblex Jump Bridge
let jbOn = cfg.showJb === true, jbBusy = false, jbTryAt = 0;   // jbTryAt: last read started from Set destination (at most one a minute)
let jbData = store.get('whmap.jb', null);

const requestDialog = $('#mapRequestDialog'), requestForm = $('#mapRequestForm');
const requestStatus = $('#mapRequestStatus');
document.addEventListener('click', event => { if (event.target.closest('[data-map-request]')) openMapRequest(); });
$('#mapRequestClose').addEventListener('click', closeMapRequest);
requestDialog.addEventListener('keydown', event => { if (event.key === 'Escape') closeMapRequest(); });
$('#mapRequestRefresh').addEventListener('click', refreshMapRequest);
$('#mapRequestLogin').addEventListener('click', () => { sess.set('whmap.requestOpen', '1'); login(); });
$('#mapRequestOpenMap').addEventListener('click', async () => {
  closeMapRequest();
  overviewChoice = 'single';
  slot.mapOwner = fb.uid;
  saveCfg();
  await connectShared(); renderAll(); center();
});
requestForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = requestForm.querySelector('button[type=submit]');
  const fields = Object.fromEntries(new FormData(requestForm));
  button.disabled = true;
  try{
    await liveOpen();
    const reply = await liveSend({ op:'submitMapRequest', ...fields });
    showMapRequest(reply.data);
  }catch(e){ requestStatus.textContent = e.message; }
  finally{ button.disabled = false; }
});
addEventListener('pointerdown', ev => { if (nodeMenuEl && !nodeMenuEl.contains(ev.target)) closeNodeMenu(); }, true);
addEventListener('keydown', ev => { if (ev.key === 'Escape') closeNodeMenu(); });
addEventListener('blur', closeNodeMenu);
$('#hostileExitClose').addEventListener('click', () => { $('#hostileExitNotice').hidden = true; });
setInterval(sweepExpired, 30e3);
const piStore = DEMO_ONLY ? {
  get: (key, fallback) => piDemoState.get(key) ?? fallback,
  set: (key, value) => piDemoState.set(key, value),
  del: key => piDemoState.delete(key)
} : store;
window.addEventListener('resize', () => {
  for (const note of document.querySelectorAll('#postits .pi-moved')) placePostit(note, note.offsetLeft, note.offsetTop);
});
$('#postitDlg').querySelectorAll('[name="piKind"]').forEach(r => r.addEventListener('change', updatePostitEditor));
$('#ntPostit').addEventListener('click', () => openPostit());
$('#piClose').addEventListener('click', () => $('#postitDlg').classList.remove('open'));
$('#postitDlg').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('open'); });
$('#postitDlg').addEventListener('keydown', e => { if (e.key === 'Escape') $('#postitDlg').classList.remove('open'); });
$('#piSave').addEventListener('click', () => changePostit(false));
$('#piDel').addEventListener('click', () => changePostit(true));
window.addEventListener('storage', e => {
  if ([PI_KEY,PI_NOTES,PI_SEEN,PI_FOLDED].includes(e.key)) renderPostits();
});
(() => {
  const vs = $('#vol'); let vd = null;
  // vue 3D : même menu que la 2D. Le système passe avant la connexion (les traits de connexion peuvent être dessinés par-dessus)
  vs.addEventListener('contextmenu', ev => {
    const under = document.elementsFromPoint ? document.elementsFromPoint(ev.clientX, ev.clientY) : [ev.target];
    const g = under.map(x => x.closest && x.closest('.vnode')).find(Boolean);
    const lk = !g && under.find(x => x.dataset && x.dataset.link);
    if (!g && !lk) return;
    ev.preventDefault(); ev.stopPropagation();
    if (g) nodeMenu(g.dataset.node, ev.clientX, ev.clientY); else linkMenu(lk.dataset.link, ev.clientX, ev.clientY);
  });
  vs.addEventListener('pointerdown', ev => {
    if (ev.button === 2) return;   // bouton droit : pas de rotation ni de désélection, il ouvre le menu
    let g = ev.target.closest && ev.target.closest('.vnode');
    if (!g && document.elementsFromPoint) g = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest && x.closest('.vnode')).find(Boolean) || null;
    const linkId = !g && ev.target.dataset && ev.target.dataset.link;
    if (linkId){ showLinkDetails(linkId); return; }
    vd = { sx:ev.clientX, sy:ev.clientY, yaw:vcam.yaw, pitch:vcam.pitch, px:vcam.px, py:vcam.py, pan:ev.shiftKey, multi:ev.ctrlKey || ev.shiftKey || ev.metaKey, node:g ? g.dataset.node : null, moved:false };
    vs.classList.add('panning'); try{ vs.setPointerCapture(ev.pointerId); }catch(e){}
  });
  vs.addEventListener('pointermove', ev => {
    if (!vd) return;
    const dx = ev.clientX - vd.sx, dy = ev.clientY - vd.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) vd.moved = true;
    if (!vd.moved) return;
    if (vd.pan){ vcam.px = vd.px + dx; vcam.py = vd.py + dy; }
    else { vcam.yaw = vd.yaw + dx * 0.008; vcam.pitch = Math.min(1.45, Math.max(0.25, vd.pitch - dy * 0.006)); }
    renderVolume();
  });
  vs.addEventListener('pointerup', () => {
    if (!vd) return;
    if (!vd.moved){ if (vd.node) clickSystem(vd.node, vd.multi); else { sel = null; linkPick = false; render(); } }
    vd = null; vs.classList.remove('panning');
  });
  vs.addEventListener('wheel', ev => {   // zoom vers le pointeur : le décalage px / py garde le point visé sous la souris
    ev.preventDefault();
    const b = vs.getBoundingClientRect(), mx = ev.clientX - b.left - b.width / 2, my = ev.clientY - b.top - b.height / 2;
    const k0 = vcam.k; vcam.k = Math.min(3, Math.max(0.3, vcam.k * (ev.deltaY < 0 ? 1.12 : 1 / 1.12))); const r = vcam.k / k0;
    vcam.px = mx - (mx - vcam.px) * r; vcam.py = my - (my - vcam.py) * r; renderVolume();
  }, { passive:false });
  window.addEventListener('resize', () => { if (cfg.view === 'vol') renderVolume(); });
})();
const svg = $('#map');
svg.addEventListener('pointerdown', ev => {
  if (drag || ev.button === 2) return;   // bouton droit : laissé au menu (contextmenu)
  if (ev.target.dataset && ev.target.dataset.link){ showLinkDetails(ev.target.dataset.link); return; }
  drag = { pan:true, sx:ev.clientX, sy:ev.clientY, ox:view.x, oy:view.y, moved:false };
  svg.classList.add('panning'); try{ svg.setPointerCapture(ev.pointerId); }catch(e){}
});
let flatDragFrame=0;
function flushFlatDrag(){
  flatDragFrame=0;
  if (drag && drag.n && drag.moved) render();
}
svg.addEventListener('pointermove', ev => {
  if (!drag) return;
  const dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  if (drag.pan){ view.x = drag.ox + dx; view.y = drag.oy + dy; applyView(); }
  else if (drag.moved){ drag.n.x = Math.round(drag.ox + dx / view.k); drag.n.y = Math.round(drag.oy + dy / view.k); if (!flatDragFrame) flatDragFrame=requestAnimationFrame(flushFlatDrag); }
});
svg.addEventListener('pointerup', () => {
  if(flatDragFrame){ cancelAnimationFrame(flatDragFrame); flushFlatDrag(); }
  if (!drag) return;
  if (drag.pan){ if (!drag.moved){ sel = null; render(); } }
  else if (drag.moved) patch(`nodes/${drag.n.id}`, { x:drag.n.x, y:drag.n.y });
  else clickSystem(drag.n.id, drag.multi);
  drag = null; svg.classList.remove('panning');
});
svg.addEventListener('wheel', ev => { ev.preventDefault(); zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, ev.offsetX, ev.offsetY); }, { passive:false });
/* Le widget Signatures peut s'ouvrir vers le haut, par-dessus la carte */
const sigWidget = $('#sigWidget');
$('#sigBig').addEventListener('click', () => {
  const wide = sigWidget.classList.toggle('window-wide');
  $('#sigBig').setAttribute('aria-pressed', String(wide));
});
// la répartition par système reste toujours affichée ; la liste des pilotes à cocher se replie
$('#flPickToggle').addEventListener('click', () => { fleetPickOpen = !fleetPickOpen; $('#flPick').hidden = !fleetPickOpen; $('#flPickToggle').setAttribute('aria-expanded', String(fleetPickOpen)); });
$('#flShowOff').addEventListener('change', () => renderPilots());
$('#flAll').addEventListener('click', () => { const s = fleetSet(); $('#flList').querySelectorAll('input[data-fk]').forEach(c => s.add(c.dataset.fk)); saveFleet(s); renderPilots(); });
$('#flNone').addEventListener('click', () => { saveFleet(new Set()); renderPilots(); });
$('#addForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const name = $('#addName').value.trim(); if (!name) return;
  try{
    const s = await resolveSystem(name);
    if (!s){ toast(`System "${name}" not found.`, true); return; }
    const near = sel && sel.kind === 'node' ? sel.id : me.current;
    await ensureNode(s.id, map.nodes[near] ? near : null);
    if (sel && sel.kind === 'node' && sel.id != s.id && !linkBetween(sel.id, s.id)) addLink(sel.id, s.id, await gateConnected(sel.id, s.id));
    select('node', s.id); $('#addName').value = '';
  }catch(e){ toast(e.message, true); }
});
$('#btnDemo').addEventListener('click', startDemo);
$('#btnThera').addEventListener('click', () => gotoHub('thera'));
$('#btnAssets').addEventListener('click', toggleAssets);
$('#btnNearAssets').addEventListener('click', () => {
  if (!tok || demoMode){ toast('Log in with EVE to see your assets.', true); return; }
  const sid = sel && sel.kind === 'node' && map.nodes[sel.id] ? sel.id : me.current;
  if (sid == null){ toast('Select a system, or log in so your location is known.', true); return; }
  toast('Looking for your assets nearby…'); assetCheck(sid, true);
});
$('#btnHubs').addEventListener('click', () => showHubs(!cfg.showHubs));
$('#btnHubs').setAttribute('aria-pressed', String(!!cfg.showHubs));
renderAssetsBtn();
setInterval(() => { if (assetsOn && tok) loadAssets(false); }, 10 * 60e3);
setTimeout(() => { if (assetsOn && tok) loadAssets(false); }, 4000);
$('#btnFollow').addEventListener('change', event => {
  cfg.follow = event.target.checked;
  saveCfg();
  followTo(me.current);
});
$('#followCharSel').addEventListener('change', event => followChar(event.target.value));
$('#topPilot').addEventListener('click', () => { const s = $('#followCharSel'); if (!s.hidden){ s.focus(); try{ s.showPicker(); }catch(e){} } });
renderFollow();
$('#btnHere').addEventListener('click', () => { if (me.current != null && map.nodes[me.current]) focusSystem(me.current); else toast('Your character\'s location is unknown: log in with EVE.', true); });
$('#btnHome').addEventListener('click', () => { if (!cfg.home){ openSetup(); $('#homeName').focus(); toast('Enter your home system, then Save.'); return; } gotoSystem(cfg.home.id, cfg.home.name); });
$('#btnExit').addEventListener('click', () => clickMark('exit'));
$('#btnExitSet').addEventListener('click', () => markHere('exit'));
$('#btnEnter').addEventListener('click', () => clickMark('enter'));
$('#btnEnterSet').addEventListener('click', () => markHere('enter'));
$('#btnTurnur').addEventListener('click', () => gotoHub('turnur'));
document.querySelectorAll('#hubCard [data-htab]').forEach(b => b.addEventListener('click', () => { hubTab = b.dataset.htab; hubOpen = null; renderHubCard(); }));
$('#btnArrange').addEventListener('click',arrangeChain);
$('#btnCenter').addEventListener('click', () => { if (cfg.view === 'vol'){ vcam = { yaw:-0.5, pitch:0.95, k:1, px:0, py:0 }; renderVolume(); } else center(); });
$('#btnView').addEventListener('click', () => { cfg.view = cfg.view === 'vol' ? 'flat' : 'vol'; saveCfg(); render(); if (cfg.view !== 'vol') center(); });
$('#zin').addEventListener('click', () => { if (cfg.view === 'vol'){ vcam.k = Math.min(3, vcam.k * 1.2); renderVolume(); return; } const r = svg.getBoundingClientRect(); zoomAt(1.2, r.width / 2, r.height / 2); });
$('#zout').addEventListener('click', () => { if (cfg.view === 'vol'){ vcam.k = Math.max(0.3, vcam.k / 1.2); renderVolume(); return; } const r = svg.getBoundingClientRect(); zoomAt(1 / 1.2, r.width / 2, r.height / 2); });
setInterval(syncWipeButtons, 1500);
$('#btnClear').addEventListener('click', () => {
  const b = $('#btnClear');
  if (!wipeGuard()) return;
  if (b.dataset.confirm){
    logRemoval('clear', { systems:Object.keys(map.nodes).length, links:linksArr().length });
    put('nodes', null); put('links', null); put('log', null); put('exit', null); put('enter', null);
    me.current = null; saveMe(); sel = null; lastSelKey = '';
    b.textContent = 'Clear map'; delete b.dataset.confirm; return;
  }
  b.textContent = shared() ? 'Clear for the whole corp?' : 'Confirm?'; b.dataset.confirm = '1';
  setTimeout(() => { b.textContent = 'Clear map'; delete b.dataset.confirm; }, 3500);
});
if ($('#btnExport')) $('#btnExport').addEventListener('click', () => {
  const data = { nodes:map.nodes, links:map.links };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type:'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'wh-map-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
if ($('#btnImport')) $('#btnImport').addEventListener('click', () => { if (wipeGuard()) $('#fileImport').click(); });
$('#fileImport').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try{
    const m = normalize(JSON.parse(await f.text()));
    if (!Object.keys(m.nodes).length) throw 0;
    put('nodes', m.nodes); put('links', m.links);
    sel = null; center(); toast('Map imported');
  }catch(err){ toast('This file is not a valid map.', true); }
  e.target.value = '';
});
$('#btnLogin').addEventListener('click', () => tok ? logout() : login());
$('#btnAddAlt').addEventListener('click', () => login(true));
(function(){
  const t = $('#mpToggle'), list = $('#mpList');
  const apply = open => { t.setAttribute('aria-expanded', String(open)); list.hidden = !open; $('#mpOffWrap').style.display = open ? '' : 'none'; $('#mapPilots').classList.toggle('folded', !open); };   // replié : tout le widget (persos, autres persos) se ferme
  apply(store.get('whmap.mpOpen', true));
  t.addEventListener('click', () => { const open = t.getAttribute('aria-expanded') !== 'true'; apply(open); store.set('whmap.mpOpen', open); });
  const t2 = $('#mpOffToggle'), off = $('#mpOff');
  const apply2 = open => { t2.setAttribute('aria-expanded', String(open)); off.hidden = !open; };
  apply2(store.get('whmap.mpOffOpen', false));
  t2.addEventListener('click', () => { const open = t2.getAttribute('aria-expanded') !== 'true'; apply2(open); store.set('whmap.mpOffOpen', open); });
})();
$('#charSel').addEventListener('change', async e => {
  const v = e.target.value;
  if (v === 'new'){ login(); return; }
  followChar(v);
});
$('#btnSetup').addEventListener('click', openSetup);
$('#btnCopyDonor').addEventListener('click', () => copyText('Sava Yesh', 'Name copied: Sava Yesh'));
$('#btnLock').addEventListener('click', () => {
  if (!fb || !cloudReady()){ toast('Log in with EVE (secure sharing active) first.', true); return; }
  const j = { clientId:cfg.clientId, worker:cfg.cloud.worker, db:cfg.cloud.db, apiKey:cfg.cloud.apiKey, owner:fb.uid, ownerName:fb.name };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type:'application/json' })); a.download = 'site.json'; a.click();
  toast('site.json downloaded: upload it to GitHub next to index.html, then publish the locked rules in Firebase.');
});
$('#btnLockRules').addEventListener('click', () => { if (!fb){ toast('Log in with EVE first.', true); return; } copyText(lockedRules(fb.uid), 'Locked rules copied: paste them in Firebase → Realtime Database → Rules, then Publish.'); });
$('#liveFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try{
    const data = JSON.parse(await f.text());
    const n = Object.keys((data && data.maps) || {}).length, o = Object.keys((data && data.owners) || {}).length;
    if (!n && !o){ toast('This file has no maps: export the whole database from Firebase.', true); return; }
    if (!confirm(`Copy ${n} map(s) and ${o} map owner(s) to the live server? Data already there under the same names is replaced.`)) return;
    await liveOpen();
    const r = await liveSend({ op:'import', data });
    toast(`Import done: ${r.rows} records on the live server.`);
  }catch(x){ toast('Import failed: ' + x.message, true); }
});
$('#lockLogin').addEventListener('click', () => { if (lockState === 'noaccess'){ logout(); } login(); });
$('#closeSetup').addEventListener('click', closeSetup);
$('#saveSetup').addEventListener('click', async () => {
  cfg.clientId = $('#clientId').value.trim(); cfg.poll = Number($('#pollSel').value) || 5;
  const hn = $('#homeName').value.trim();
  if (!hn) cfg.home = null;
  else if (!cfg.home || cfg.home.name.toLowerCase() !== hn.toLowerCase()){
    try{ const s = await resolveSystem(hn); if (s) cfg.home = { id:s.id, name:s.name }; else toast(`System "${hn}" not found.`, true); }catch(e){ toast(e.message, true); }
  }
  const nc = { worker:normUrl($('#cWorker').value), db:normUrl($('#cDb').value), apiKey:$('#cKey').value.trim() };
  if (nc.db && !/^https:\/\/[^/]+\.(firebasedatabase\.app|firebaseio\.com)$/.test(nc.db)){ toast('The Firebase address must end with firebasedatabase.app.', true); return; }
  const changed = JSON.stringify(nc) !== JSON.stringify(cfg.cloud);
  cfg.cloud = nc;
  if (changed){ fb = null; vaultChars().forEach(c => store.del(CK.fb + c.charId)); slot.mapOwner = ''; }
  saveCfg(); closeSetup(); toast('Settings saved'); renderExits();
  if (tok && !demoMode) startTracking();
  if (changed && cloudReady() && tok){
    try{ await cloudLogin(); toast('Secure sharing enabled.'); }catch(e){ toast(e.message, true); }
  }
  if (changed) connectShared();
});
if ($('#btnCopyRules')) $('#btnCopyRules').addEventListener('click', () => copyText($('#rulesText').textContent, 'Rules copied'));
if ($('#btnCopyWorker')) $('#btnCopyWorker').addEventListener('click', () => copyText($('#workerCode').textContent, 'Server code copied'));
$('#btnNewMap').addEventListener('click', () => {
  const s = $('#newMapChar'), u = s.value; if (!u || s.disabled) return;
  createMapFor(u, s.options[s.selectedIndex].textContent);
});
const chainSharing = document.createElement('section');
chainSharing.className = 'box';
chainSharing.hidden = true;
$('#aclBox').after(chainSharing);

const chainStandings = document.createElement('section');
chainStandings.className = 'box';
chainStandings.hidden = true;
chainSharing.after(chainStandings);

$('#btnAccess').addEventListener('click', openAccess);
$('#btnDelMap').addEventListener('click', deleteMyMap);
$('#mapTitleForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const v = $('#mapTitle').value.replace(/\s+/g, ' ').trim().slice(0, 40);
  put('title', v || null);
  if (shared()) setSync('on', liveLabel());
  toast(v ? `Map renamed "${v}".` : 'Map name removed.');
  openAccess();
});
$('#ownForm').addEventListener('submit', ev => { ev.preventDefault(); const n = $('#ownName').value.trim(); if (n) addOwner(n, Math.max(1, Math.min(50, Number($('#ownMax').value) || 10))); });
$('#closeAccess').addEventListener('click', () => $('#access').classList.remove('open'));
$('#delLogKind').addEventListener('change', renderDelLog); $('#delLogWho').addEventListener('input', renderDelLog);
$('#btnCopyCfg').addEventListener('click', () => copyText($('#cfgLink').value, 'Link copied'));
$('#mapSel').addEventListener('change', async e => {
  overviewChoice = 'single';
  slot.mapOwner = e.target.value; saveCfg(); sel = null; lastSelKey = '';
  await connectShared(); renderAll(); center(); openAccess();
});
$('#startMapSel').addEventListener('change', e => {
  const v = e.target.value;
  if (v) store.set(START_MAP_KEY, v); else store.del(START_MAP_KEY);
  const o = e.target.selectedOptions[0];
  toast(v ? `At start: ${o ? o.textContent : v}, for all the characters of this browser.` : 'At start: each character opens the last map it used.');
});
$('#aclForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const name = $('#aclName').value.trim(); if (!name) return;
  try{
    const r = await fetch(ESI + '/universe/ids/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify([name]) });
    const j = r.ok ? await r.json() : {};
    const c = j.characters && j.characters[0];
    if (!c){ toast(`Character "${name}" not found. Check the exact in-game spelling.`, true); return; }
    const uid = 'eve-' + c.id;
    if (uid === accOwner()){ toast('That character owns this map: it already has access.', true); return; }
    const rec = { name:c.name, role:$('#aclRole').value, t:Date.now() };
    const lim = aclLimit();
    if (lim){
      // limited map (other corps): each invited character takes one of the numbered places, checked by the database
      const cur = await fbReq('GET', `maps/${accOwner()}/acl/${uid}`).catch(() => null);
      if (cur && cur.slot){ rec.slot = cur.slot; }
      else {
        const slots = await fbReq('GET', `maps/${accOwner()}/slots`).catch(() => null) || {};
        let n = 0; for (let k = 1; k <= lim; k++) if (!slots[k]){ n = k; break; }
        if (!n){ toast(`Your map is limited to ${lim + 1} characters (you + ${lim}). Remove someone first.`, true); return; }
        rec.slot = n;
      }
      await fbReq('PATCH', `maps/${accOwner()}`, { [`acl/${uid}`]:rec, [`slots/${rec.slot}`]:uid });
    } else await fbReq('PUT', `maps/${accOwner()}/acl/${uid}`, rec);
    await fbReq('PUT', `access/${uid}/${accOwner()}`, { name:accOwner() === fb.uid ? fb.name : (SITE_LOCK.ownerName || fb.name), t:Date.now() });
    $('#aclName').value = ''; toast(`${c.name} now has access to your map.`); loadAcl();
  }catch(e){ toast('Add refused: ' + (e.status ? 'check the Firebase rules.' : e.message), true); }
});

/* Carte locale : garde les onglets synchronisés entre eux */
window.addEventListener('storage', e => {
  if (shared() || demoMode || e.key !== K.map || !e.newValue) return;
  try{ map = normalize(JSON.parse(e.newValue)); scheduleRender(); }catch(err){}
});

/* Aide */
$('#btnHelp').addEventListener('click', () => $('#help').classList.add('open'));
$('#closeHelp').addEventListener('click', () => $('#help').classList.remove('open'));
$('#help').addEventListener('click', event => { if (event.target.closest('#btnDemo')) $('#help').classList.remove('open'); });
document.querySelectorAll('#help [role=tab]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#help [role=tab]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('#help .tabpane').forEach(p => p.hidden = p.id !== b.dataset.tab);
}));
document.addEventListener('keydown', e => { if (e.key === 'Escape'){ closeSetup(); $('#help').classList.remove('open'); $('#access').classList.remove('open'); if (linkPick){ linkPick = false; lastSelKey = ''; renderSel(); } } });

/* =========================================================
   Démarrage
   ========================================================= */
(async () => {
  $('#appVersion').textContent = 'v' + APP_VERSION; $('#appVersion').title = `Version ${APP_VERSION} of ${APP_DATE}`;
  if (DEMO_ONLY){
    // view-only demo: no login, no settings, no access management, no own map
    document.body.classList.add('demo-only'); fillGetMap();
    ['#btnLogin', '#btnSetup', '#btnAccess', '#btnClear', '#addForm', '#altsBox', '#btnAddAlt'].forEach(q => { const e = $(q); if (e) e.hidden = true; });
    const cs = $('#charSel'); if (cs) cs.closest('label').hidden = true;
    document.querySelectorAll('#help [data-tab]').forEach(t => { if (t.dataset.tab !== 'h-use') t.hidden = true; });
    const bd = $('#btnDemo'); bd.replaceWith(bd.cloneNode(true)); $('#btnDemo').textContent = 'Replay demo';
    $('#btnDemo').addEventListener('click', () => { if (demoMode) stopDemo(); startDemo(); });
    renderAll(); loadWhData();
    setInterval(() => { if (!drag) render(); renderPilots(); renderKillAlarms(); }, 30000);
    startDemo(); $('#btnDemo').textContent = 'Replay demo';
    setSync('', 'Preview · demo');
    return;
  }
  await loadSiteLock();
  if (!SITE_LOCK) handleConfigLink(); else if (/#config=/.test(location.hash)) history.replaceState(null, '', appUrl);
  if (new URLSearchParams(location.search).has('request-map')) sess.set('whmap.requestOpen', '1');
  await handleCallback();
  if (tok && cloudReady() && (!fb || fb.uid !== 'eve-' + tok.charId)){
    try{ await cloudLogin(); }catch(e){ toast(e.message, true); }
  }
  map = locked() && !(tok && fb) ? emptyMap() : normalize(store.get(cacheKey(), null));
  await connectShared();
  renderAll(); center(); renderLock();
  if (sess.get('whmap.requestOpen') === '1') openMapRequest();
  try{ localStorage.removeItem('whmap.data2'); }catch(e){}   // old copy of the wormhole data (now whmap.data3)
  loadWhData(); loadActivity();
  setInterval(() => { loadActivity(); if (!drag) render(); renderPilots(); renderKillAlarms(); }, 30000);
  setTimeout(pollKills, 4000); setInterval(pollKills, 2 * 60000);
  loadHubs(); setInterval(loadHubs, 5 * 60000);
  if (location.protocol === 'file:') toast('Demo mode works anywhere. For EVE login, open the map from its online address (see Help).', true);
  if (tok && cfg.clientId) startTracking();
  else if (!cfg.clientId && location.protocol !== 'file:') openSetup();
  if (tok && (jbOn || jbAllowed(tok))) setTimeout(() => loadJumpBridges(false), 3000);   // with the permission, bridges are read even with 🌉 JB off (Set destination « Via jump bridges »)
  // bridges read while the Set destination window is open: its modes are drawn again
  addEventListener('anoikis:jb', () => { if (!jbBusy && destinationDialog?.open && destinationTarget != null) chooseDestination(destinationTarget); });
})();
/* Passerelle en lecture seule pour la vue galaxie (galaxy.js) */
window.AnoikisBridge = Object.freeze({
  chain: () => map.nodes, links: () => map.links, me: () => me.current,
  // vaisseau du perso de l'onglet (sphère de portée de saut de la galaxie, jump-range.js)
  myShip: () => demoMode ? null : { id:pilot.shipTypeId || 0, name:pilot.shipType || '' },
  saferRoute: saferDestinationRoute,
  publicRouteLinks: () => HUB_IDS.flatMap(id => hubConns(id).map(c => ({ a:id, b:c.sys }))),
  overviewScope: () => overview ? overview.selected || 'all' : null,
  // pilots with the map open (others and their tracked characters) + your own tracked characters; you are drawn apart ("YOU")
  pilots: () => {
    const o = {};
    for (const p of activePilots()) if (p.live && p.sys != null) o[p.id] = { name:p.name, sys:p.sys };
    if (tok && canMulti()) for (const a of myAltsInfo()) if (a.sys != null) o['alt' + a.charId] = { name:a.name, sys:a.sys };
    return o;
  },
  follow: () => followOn(), home: () => cfg.home, focus: id => { if (cfg.view !== 'vol') center(); focusSystem(id); }, dest: id => setDestination(id),
  toast: (m, e) => toast(m, e), alarmToast, alarmSeconds: kind => alarmDurations[kind], saveAlarmSeconds, render: () => { render(); if (cfg.view !== 'vol') center(); },
  selected: () => (sel && sel.kind === 'node' && map.nodes[sel.id]) ? { id:String(sel.id), name:map.nodes[sel.id].name, cls:map.nodes[sel.id].cls } : null,
  current: () => (me.current && map.nodes[me.current]) ? { id:String(me.current), name:map.nodes[me.current].name, cls:map.nodes[me.current].cls } : null,
  chainNames: () => map.chainNames || null,
  // statics (code, destination) et effet d'un système W-space (cartes du panneau W-space et bulle de la galaxie)
  whInfo: id => { const ws = whData.systems[id], eff = (ws && ws.eff) || (typeof AnoikisEffects !== 'undefined' && AnoikisEffects.lookup(id)) || null;
    return ws || eff ? { st:((ws && ws.st) || []).map(s => [s, destTxt(typeInfo(s))]), eff } : null; },
  // clic droit dans la vue galaxie : mêmes menus que la carte de chaîne
  nodeMenu: (id, x, y, name) => nodeMenu(id, x, y, name), linkMenu: (id, x, y) => linkMenu(id, x, y),
  linkExpired: l => !!linkExpired(l),
  saveChainNames: obj => { if (canEdit()) put('chainNames', obj); },
  demo: () => !!demoMode,
  chars: () => [tok, ...alts].filter(Boolean).map(x => ({ id:String(x.charId), name:x.charName, assets:hasScope(x, AS_SCOPE), loc:hasScope(x, SCOPES.split(' ')[0]), wp:hasScope(x, WP_SCOPE), st:hasScope(x, ST_SCOPE) })),
  esi: async (charId, path, method) => {
    let x; if (tok && String(tok.charId) === String(charId)){ await ensureToken(); x = tok; }
    else { x = alts.find(a => String(a.charId) === String(charId)); if (!x) throw new Error('Character not logged in'); await ensureAltToken(x); }
    const r = await fetch(ESI + path, { method:method || 'GET', headers:{ Accept:'application/json', Authorization:'Bearer ' + x.access_token }, cache:'no-store' });
    if (!r.ok) throw new Error((r.status === 401 || r.status === 403 ? 'Refused by CCP' : 'ESI') + ' (' + r.status + ')');
    return r;
  },
  // même chose sans lever d'erreur : la réponse brute (statut et en-têtes, ex. accès refusé à une structure : 403)
  esiRaw: async (charId, path) => {
    let x; if (tok && String(tok.charId) === String(charId)){ await ensureToken(); x = tok; }
    else { x = alts.find(a => String(a.charId) === String(charId)); if (!x) throw new Error('Character not logged in'); await ensureAltToken(x); }
    return fetch(ESI + path, { headers:{ Accept:'application/json', Authorization:'Bearer ' + x.access_token }, cache:'no-store' });
  },
  jumpBridges: () => jbList().map(j => ({ ...j })),
  routeBridges: () => jbRouteList().map(j => ({ ...j })),
  jbState: () => ({ on:jbOn, busy:jbBusy, n:jbList().length, t:jbData ? jbData.t : 0, by:jbData ? jbData.charName : '' }),
  toggleJb: () => toggleJb(), reloadJb: () => loadJumpBridges(true), renderJb: () => renderJbBtn(),
  loginAssets: asAlt => login(asAlt === true, true),
  // kill reçu en direct de zKillboard (galaxy.js) dans un système de la carte : lueur et alarme de la carte de chaîne
  addKill: (sys, k) => {
    if (demoMode || !map.nodes[sys] || !k || !k.id) return;
    const l = killFeed[sys] || (killFeed[sys] = []);
    if (l.some(x => x.id === k.id)) return;
    const e = { id:k.id, time:k.time, ship:'' }; l.push(e); l.sort((a, b) => b.time - a.time);
    kmCache[k.id] = kmCache[k.id] || { time:k.time, ship:'' };
    if (k.ty) esi(`/universe/types/${k.ty}/`).then(t => { e.ship = kmCache[k.id].ship = t.name || ''; scheduleRender(); }).catch(() => {});
    scheduleRender(); renderKillAlarms();
  }
});
