/* Anoikis Traveler · Map v3 · map-access.js
   Setup, share, Access (owners, ACL, chain sharing, standings), map wipe and delete, live stats.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

/* « Clear map » et « Import » remplacent toute la carte : réservés au propriétaire du site et à ses personnages */
const siteOwnerChar = () => SITE_LOCK ? [tok, ...alts].filter(Boolean).find(c => 'eve-' + c.charId === SITE_LOCK.owner) || null : null;
const canWipe = () => !SITE_LOCK || !!siteOwnerChar();
function wipeGuard(){
  if (!canWipe()){ toast('Only the site owner can clear or replace the whole map.', true); return false; }
  const o = siteOwnerChar();
  if (o && String(o.charId) !== String(tok && tok.charId)){ toast(`Switch this tab to ${o.charName} to clear or replace the map.`, true); return false; }
  return true;
}
/* Carte au lancement (anoikis.startMap, pour tous les persos de ce navigateur) : '' = la dernière carte de chaque perso,
   'global' = la vue globale (persos du propriétaire du site), sinon l'identifiant du propriétaire de la carte. Appliqué dans map-main.js. */
function fillStartMap(mapSel){
  const s = $('#startMapSel'); if (!s) return;
  const cur = store.get(START_MAP_KEY, '') || '';
  const opts = [['', 'Last map used by each character'], ...(isSiteChar() ? [['global', 'Global view (all my maps, read only)']] : []),
    ...[...mapSel.options].map(o => [o.value, o.textContent])];
  if (cur && !opts.some(o => o[0] === cur)) opts.push([cur, 'Map chosen before (not available to this character)']);
  s.innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  s.value = cur;
}
function syncWipeButtons(){ ['#btnClear', '#btnImport'].forEach(q => { const e = $(q); if (e && !DEMO_ONLY && !demoMode) e.hidden = !canWipe(); }); }
function followChar(v){
  if (!v || (tok && String(tok.charId) === String(v))) return;
  sess.set('whmap.tabChar', String(v)); store.set('whmap.lastChar', Number(v));
  location.reload();
}

/* =========================================================
   Réglages et partage
   ========================================================= */
function cfgLink(){
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ w:cfg.cloud.worker, d:cfg.cloud.db, k:cfg.cloud.apiKey, cid:cfg.clientId })));
  return appUrl + '#config=' + payload;
}
function refreshShareUi(){
  $('#shareState').textContent = !cloudReady() ? 'Local map: only visible in this browser.'
    : (fb ? `Secure sharing active, logged in as ${fb.name}.` : 'Sharing configured: log in with EVE to enable it.');
}
function openSetup(){ if (DEMO_ONLY) return;
  // owner only: lock the site, and later re-copy the database rules after an update
  const isSiteOwner = SITE_LOCK ? isSiteChar() : !!(fb && cloudReady());
  $('#lockBox').hidden = !isSiteOwner;
  $('#lockTitle').textContent = SITE_LOCK ? '🔒 Site locked: database rules' : '🔒 Lock this site to my map';
  $('#btnLock').hidden = !!SITE_LOCK;
  if (streamMode === 'legacy') $('#lockTitle').textContent += ' · update needed (3 connections per tab)';
  const lm = liveMode();
  $('#liveBox').hidden = !lm; $('#btnLockRules').hidden = lm; $('#lockBox ol').hidden = lm;
  if (lm) $('#lockTitle').textContent = '🔒 Site locked · live server';
  $('#cbUrl').textContent = callbackUrl; $('#clientId').value = cfg.clientId || ''; $('#pollSel').value = String(cfg.poll || 5);
  $('#cWorker').value = cfg.cloud.worker || ''; $('#cDb').value = cfg.cloud.db || ''; $('#cKey').value = cfg.cloud.apiKey || '';
  $('#homeName').value = cfg.home ? cfg.home.name : '';
  refreshShareUi(); $('#setup').classList.add('open'); $('#clientId').focus();
}
function closeSetup(){ $('#setup').classList.remove('open'); }
function normUrl(v){ v = (v || '').trim().replace(/\/+$/, ''); if (v && !/^https?:\/\//.test(v)) v = 'https://' + v; return v; }
async function copyText(t, msg){ try{ await navigator.clipboard.writeText(t); toast(msg); }catch(e){ toast('Copy failed: select the text and press Ctrl+C.', true); } }
function handleConfigLink(){
  const m = /#config=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', appUrl);
  try{
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((m[1].length + 3) % 4)), c => c.charCodeAt(0))));
    if (!j.w || !j.d || !j.k) throw 0;
    cfg.cloud = { worker:j.w, db:j.d, apiKey:j.k }; if (j.cid) cfg.clientId = j.cid;
    fb = null; vaultChars().forEach(c => { store.del(CK.fb + c.charId); store.del(CK.slot + c.charId); }); slot.mapOwner = ''; saveCfg();
    toast('Map configured. Log in with EVE: if the owner has allowed you, their map will appear in "Access".');
  }catch(e){ toast('Invalid setup link.', true); }
}

/* ---------- Panneau Accès ---------- */
/* Personnages du propriétaire du site (identifiants EVE, comme STATS_VIEWERS du serveur anoikis-live) :
   tous ont le panneau Access complet et les droits de propriétaire sur la carte du site (vérifiés par le serveur, isStaff). */
const SITE_CHARS = ['eve-1199302756' /* cloporte */, 'eve-95517185' /* Sava Yesh */, 'eve-205216311' /* Calimeroombrageux */, 'eve-1578396053' /* le bourdon */];
const isSiteChar = () => !!(SITE_LOCK && fb && (fb.uid === SITE_LOCK.owner || SITE_CHARS.includes(fb.uid)));
const SITE_CHAR_NAMES = { 'eve-1199302756':'cloporte', 'eve-95517185':'Sava Yesh', 'eve-205216311':'Calimeroombrageux', 'eve-1578396053':'le bourdon' };
/* Tous mes personnages : ceux du propriétaire du site + ceux connectés dans ce navigateur */
function myChars(){
  const m = new Map(SITE_CHARS.map(u => [u, SITE_CHAR_NAMES[u] || u]));
  vaultChars().forEach(c => m.set('eve-' + c.charId, c.charName || m.get('eve-' + c.charId) || String(c.charId)));
  if (fb) m.set(fb.uid, fb.name || m.get(fb.uid));
  return m;
}
/* Nouvelle carte : chaque perso peut posséder sa propre carte (owners/<uid>), en plus de la carte du site */
async function renderNewMap(){
  const box = $('#newMapBox'); box.hidden = !isSiteChar(); if (box.hidden) return;
  const chars = myChars(), st = new Map();
  let all = null; try{ all = fb.uid === SITE_LOCK.owner ? (await fbReq('GET', 'owners') || {}) : null; }catch(e){}
  await Promise.all([...chars.keys()].map(async u => {
    if (u === SITE_LOCK.owner){ st.set(u, 'site'); return; }
    if (all) { st.set(u, all[u] ? 'has' : 'none'); return; }
    if (u === fb.uid){ st.set(u, isMapOwner ? 'has' : 'none'); return; }
    try{ st.set(u, (await fbReq('GET', `owners/${u}`)) ? 'has' : 'none'); }catch(e){ st.set(u, 'none'); }
  }));
  const free = [...chars].filter(([u]) => st.get(u) === 'none');
  const sel = $('#newMapChar');
  sel.innerHTML = free.map(([u, n]) => `<option value="${esc(u)}"${u === fb.uid ? ' selected' : ''}>${esc(n)}</option>`).join('');
  sel.disabled = $('#btnNewMap').disabled = !free.length;
  if (!free.length) sel.innerHTML = '<option>All your characters already have a map</option>';
  const have = [...chars].filter(([u]) => st.get(u) !== 'none');
  const canDrop = u => fb.uid === SITE_LOCK.owner && st.get(u) === 'has';
  $('#newMapList').innerHTML = have.length ? 'Maps already created: ' + have.map(([u, n]) => `<b>${esc(n)}</b>${st.get(u) === 'site' ? ' (site map)' : ''}${canDrop(u) ? ` <button type="button" class="small danger" data-mapdrop="${esc(u)}" data-n="${esc(n)}" title="Delete ${esc(n)}'s map">✕</button>` : ''}`).join(' · ') : '';
  $('#newMapList').querySelectorAll('[data-mapdrop]').forEach(b => b.addEventListener('click', async () => {
    const u = b.dataset.mapdrop, n = b.dataset.n;
    if (!confirm(`Delete ${n}'s map?\n\nIts systems and connections are erased. This cannot be undone.`)) return;
    await fbReq('DELETE', `maps/${u}/data`).catch(() => {});
    try{ await fbReq('DELETE', `owners/${u}`); toast(`${n}'s map is deleted.`); }catch(e){ toast('Delete refused by the server.', true); }
    renderNewMap().catch(() => {});
  }));
}
async function createMapFor(u, name){
  const id = String(u).replace(/^eve-/, '');
  let corp = '';
  try{ const ch = await esi(`/characters/${id}/`); corp = (await esi(`/corporations/${ch.corporation_id}/`)).name || ''; }catch(e){}
  const rec = { name, corp, max:50, t:Date.now() };
  try{ await fbReq('PUT', `owners/${u}`, rec); }
  catch(e){ toast(`The server refused: open Access with ${SITE_LOCK.ownerName || 'the site owner'} to create ${name}'s map.`, true); return; }
  if (u === fb.uid){
    myOwnerRec = rec; isMapOwner = true;
    overviewChoice = 'single';
    slot.mapOwner = fb.uid; saveCfg(); sel = null; lastSelKey = '';
    await connectShared(); renderAll(); center();
    toast(`Your new map is open: ${name}'s map. Your other characters have access to it.`);
  } else toast(`${name}'s map is created. Open the site with ${name} once and choose "My map (${name})" in Access: your other characters then get access to it.`);
  openAccess();
}
/* Sur sa propre carte, un perso du propriétaire donne l'accès à tous ses autres persos */
async function shareWithMyChars(){
  const o = fb.uid, names = myChars();
  const max = Math.max(2, Number((myOwnerRec || {}).max) || 10);
  for (const u of new Set([SITE_LOCK.owner, ...SITE_CHARS])){
    if (!u || u === o) continue;
    try{
      if (await fbReq('GET', `maps/${o}/acl/${u}`).catch(() => null)) continue;
      const slots = await fbReq('GET', `maps/${o}/slots`).catch(() => null) || {};
      let n = 0; for (let k = 1; k <= max - 1; k++) if (!slots[k]){ n = k; break; }
      if (!n) break;
      await fbReq('PATCH', `maps/${o}`, { [`acl/${u}`]:{ name:names.get(u) || u, role:'edit', multi:true, slot:n, t:Date.now() }, [`slots/${n}`]:u });
      await fbReq('PUT', `access/${u}/${o}`, { name:fb.name, t:Date.now() });
    }catch(e){}
  }
}
/* Carte gérée dans le panneau : la sienne, ou celle du site quand un perso du propriétaire l'affiche */
const accOwner = () => (isSiteChar() && slot.mapOwner === SITE_LOCK.owner) ? SITE_LOCK.owner : fb.uid;
const aclLimit = () => SITE_LOCK && fb && accOwner() !== SITE_LOCK.owner && myOwnerRec ? 99999 : 0;   // site gratuit : pas de limite (le serveur accepte jusqu'à FREE_MAX = 100000)
async function loadOwners(){
  const box = $('#ownList');
  try{
    const o = await fbReq('GET', 'owners') || {};
    const ids = Object.keys(o).filter(u => !SITE_CHARS.includes(u)).sort((a, b) => String(o[a].name).localeCompare(String(o[b].name)));
    if (!ids.length){ box.innerHTML = '<span class="empty">No other corporation has its own map yet.</span>'; return; }
    box.innerHTML = `<table><thead><tr><th>Map owner</th><th>Corporation</th><th></th></tr></thead><tbody>${ids.map(u => `
      <tr><td><b>${esc(o[u].name)}</b></td><td>${esc(o[u].corp || '–')}</td>
      <td class="r"><button type="button" class="small" data-odel="${esc(u)}" title="They can no longer create or use their own map; its content stays">Remove</button> <button type="button" class="small danger" data-owipe="${esc(u)}" data-n="${esc(o[u].name)}" title="Erase this map, its content and every player's access">Delete map</button></td></tr>`).join('')}</tbody></table>`;
    box.querySelectorAll('[data-omax]').forEach(x => x.addEventListener('change', async () => {
      const v = Math.max(1, Math.min(50, Number(x.value) || 3));
      try{ await fbReq('PUT', `owners/${x.dataset.omax}/max`, v); toast('Limit updated'); }catch(e){ toast('Change refused: ' + e.message, true); }
    }));
    box.querySelectorAll('[data-odel]').forEach(x => x.addEventListener('click', async () => {
      try{ await fbReq('DELETE', `owners/${x.dataset.odel}`); toast('This player can no longer use their own map.'); loadOwners(); }catch(e){ toast('Removal refused by the database.', true); }
    }));
    box.querySelectorAll('[data-owipe]').forEach(x => x.addEventListener('click', async () => {
      const u = x.dataset.owipe, n = x.dataset.n;
      if (!confirm(`Delete ${n}'s map?

All its systems, connections, signatures and notes are erased, every player loses access, and ${n} can no longer use a map. This cannot be undone.`)) return;
      x.disabled = true; toast(`Deleting ${n}'s map…`);
      try{
        const r = await wipeMap(u);
        store.del('whmap.cache.' + u);
        if (r.emptied && r.gone) toast(`${n}'s map is deleted.`);
        else if (r.emptied) toast(`${n}'s map is emptied, but the server refused to remove ${n} from the list.`, true);
        else toast(`The server refused to delete ${n}'s map: the live server must allow the site owner to delete other maps.`, true);
      }catch(e){ toast('Delete interrupted: ' + e.message, true); }
      loadOwners();
    }));
  }catch(e){ box.innerHTML = '<span class="badline">Cannot read the list: publish the locked rules in Firebase (Settings → 🔒).</span>'; }
}
async function addOwner(name, max){
  const r = await fetch(ESI + '/universe/ids/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify([name]) });
  const j = r.ok ? await r.json() : {}, c = j.characters && j.characters[0];
  if (!c){ toast(`Character "${name}" not found. Check the exact in-game spelling.`, true); return; }
  if ('eve-' + c.id === fb.uid){ toast('You already own your map.', true); return; }
  let corp = '';
  try{ const ch = await esi(`/characters/${c.id}/`); corp = (await esi(`/corporations/${ch.corporation_id}/`)).name || ''; }catch(e){}
  try{ await fbReq('PUT', `owners/eve-${c.id}`, { name:c.name, corp, max, t:Date.now() }); toast(`${c.name}${corp ? ' (' + corp + ')' : ''} can now create their own map.`); $('#ownName').value = ''; loadOwners(); }
  catch(e){ toast('Refused by the database: publish the locked rules first (Settings → 🔒).', true); }
}
async function openAccess(){
  if (!fb){ toast('Log in with EVE first.', true); return; }
  $('#access').classList.add('open');
  $('#access > .mbox').scrollTop = 0;
  const sel = $('#mapSel');
  sel.innerHTML = !SITE_LOCK || isMapOwner ? `<option value="${esc(fb.uid)}">My map (${esc(fb.name)})</option>` : '';
  try{
    const acc = await fbReq('GET', `access/${fb.uid}`) || {};
    if (isSiteChar() && fb.uid !== SITE_LOCK.owner && !acc[SITE_LOCK.owner]) acc[SITE_LOCK.owner] = { name:SITE_LOCK.ownerName || 'Site' };
    for (const owner in acc) sel.insertAdjacentHTML('beforeend', `<option value="${esc(owner)}">${esc(acc[owner] && acc[owner].name || owner)}'s map</option>`);
  }catch(e){}
  sel.value = slot.mapOwner || fb.uid;
  // noms donnés aux cartes par leur propriétaire (maps/<o>/data/title)
  await Promise.all([...sel.options].map(async o => {
    const t = o.value === sel.value ? map.title : await fbReq('GET', `maps/${o.value}/data/title`).catch(() => '');
    if (t && typeof t === 'string') o.textContent = `${t} · ${o.textContent.replace(/'s map$/, '')}`;
  }));
  fillStartMap(sel);
  const mine = sel.value === fb.uid || (isSiteChar() && sel.value === SITE_LOCK.owner);
  $('#mapTitleForm').hidden = !(mine && myRole === 'owner');
  $('#btnDelMap').hidden = !(SITE_LOCK && sel.value === fb.uid && fb.uid !== SITE_LOCK.owner && isMapOwner);   // la carte du site ne se supprime pas
  if (document.activeElement !== $('#mapTitle')) $('#mapTitle').value = map.title || '';
  $('#aclBox').hidden = !mine;
  renderChainSharing(sel.value);
  renderChainStandings(sel.value);
  const lim = aclLimit();
  renderNewTab(sel);
  renderNewMap().catch(() => {});
  $('#mapRoleNote').textContent = mine ? (sel.value === fb.uid ? 'You own this map.' : 'Site map: you manage it with all your characters.') + ' No limit on characters.' : (myRole === 'edit' ? 'You can edit this map.' : 'You have read-only access to this map.');
  $('#ownersBox').hidden = !isSiteChar();
  $('#liveStatsBox').hidden = !(liveMode() && isSiteChar()); if (!$('#liveStatsBox').hidden) loadLiveStats();
  $('#cfgLinkBox').hidden = !!SITE_LOCK;
  if (mine){ $('#cfgLink').value = cfgLink(); loadAcl(); }
  if (!$('#ownersBox').hidden) loadOwners();
  $('#delLogBox').hidden = !mine; if (mine) renderDelLog();
}
/* Boutons « ↗ » : ouvrir une autre carte dans un nouvel onglet (personnages du propriétaire du site, ou site non verrouillé) */
function renderNewTab(sel){
  const box = $('#newTabBox'), allowed = !SITE_LOCK || isSiteChar();
  const cur = slot.mapOwner || (fb && fb.uid), opts = [...sel.options].filter(o => o.value && o.value !== cur);
  box.hidden = !allowed || !opts.length;
  if (box.hidden) return;
  $('#newTabList').innerHTML = opts.map(o => `<button type="button" class="small" data-newtab="${esc(o.value)}">↗ ${esc(o.textContent)}</button>`).join('');
  $('#newTabList').querySelectorAll('[data-newtab]').forEach(b => b.addEventListener('click', () => {
    const u = new URL(location.origin + location.pathname); u.searchParams.set('map', b.dataset.newtab);
    window.open(u.toString(), '_blank');
  }));
}
async function loadAcl(){
  const box = $('#aclList');
  try{
    const acl = await fbReq('GET', `maps/${accOwner()}/acl`) || {};
    const ids = Object.keys(acl).sort((a, b) => String(acl[a].name).localeCompare(String(acl[b].name)));
    if (!ids.length){ box.innerHTML = '<span class="empty">Nobody else has access to your map yet.</span>'; return; }
    box.innerHTML = `<table><thead><tr><th>Character</th><th>Right</th><th title="Can track several of their characters at once">Multi-char</th><th></th></tr></thead><tbody>${ids.map(u => `
      <tr><td><b>${esc(acl[u].name)}</b></td>
      <td><select data-role="${esc(u)}" aria-label="${esc(acl[u].name)}'s right"><option value="edit"${acl[u].role === 'edit' ? ' selected' : ''}>Can edit</option><option value="view"${acl[u].role !== 'edit' ? ' selected' : ''}>Read only</option></select></td>
      <td><input type="checkbox" data-multi="${esc(u)}" aria-label="${esc(acl[u].name)} can track several characters"${acl[u].multi === true ? ' checked' : ''}></td>
      <td class="r"><button type="button" class="small danger" data-del="${esc(u)}">Remove</button></td></tr>`).join('')}</tbody></table>`;
    box.querySelectorAll('[data-role]').forEach(x => x.addEventListener('change', async () => {
      try{ await fbReq('PUT', `maps/${accOwner()}/acl/${x.dataset.role}/role`, x.value); toast('Right updated'); }catch(e){ toast('Change refused by the database.', true); }
    }));
    box.querySelectorAll('[data-multi]').forEach(x => x.addEventListener('change', async () => {
      try{ await fbReq('PUT', `maps/${accOwner()}/acl/${x.dataset.multi}/multi`, x.checked ? true : null); toast(x.checked ? 'Multi-char allowed' : 'Multi-char removed'); }
      catch(e){ x.checked = !x.checked; toast('Change refused by the database.', true); }
    }));
    box.querySelectorAll('[data-del]').forEach(x => x.addEventListener('click', async () => {
      const u = x.dataset.del;
      try{ const cur = await fbReq('GET', `maps/${accOwner()}/acl/${u}`).catch(() => null); await fbReq('DELETE', `maps/${accOwner()}/acl/${u}`); if (cur && cur.slot) await fbReq('DELETE', `maps/${accOwner()}/slots/${cur.slot}`).catch(() => {}); await fbReq('DELETE', `access/${u}/${accOwner()}`); await fbReq('DELETE', `maps/${accOwner()}/pilots/${u}`).catch(() => {}); toast('Access removed'); loadAcl(); }
      catch(e){ toast('Removal refused by the database.', true); }
    }));
  }catch(e){ box.innerHTML = '<span class="badline">Cannot read the list: check the Firebase rules (Help).</span>'; }
}
const readerTypes = { character:'Character', corporation:'Corporation', alliance:'Alliance' };
function renderChainSharing(owner){
  const sections = [];
  if (liveMode() && owner === fb.uid && isMapOwner) sections.push([owner, 'Share this chain', 'mapReaders/' + owner]);
  chainSharing.hidden = !sections.length;
  chainSharing.replaceChildren();
  for (const [mapOwner, title, path] of sections){
    const panel = document.createElement('div');
    panel.innerHTML = `<h3>${title}</h3>
      <form class="row"><label>Type <select name="type">${Object.entries(readerTypes)
        .map(([type, label]) => `<option value="${type}">${label}</option>`).join('')}</select></label>
      <label>EVE name <input name="name" required maxlength="120" autocomplete="off"></label>
      <button type="submit">Search</button></form>
      <div class="row"></div><div role="status"></div><ul></ul>`;
    chainSharing.append(panel);
    const form = panel.querySelector('form'), results = form.nextElementSibling;
    const status = results.nextElementSibling, list = panel.querySelector('ul');
    const render = entries => {
      list.replaceChildren();
      for (const [key, name] of Object.entries(entries || {}).sort((a, b) => a[1].localeCompare(b[1]))){
        const [type, target] = key.split('-');
        const row = document.createElement('li');
        row.append(`${name} (${readerTypes[type]}) `);
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = 'Revoke';
        button.onclick = () => update(button, { type, target, remove:true });
        row.append(button); list.append(row);
      }
    };
    async function update(button, fields){
      button.disabled = true;
      status.textContent = '';
      try{
        await liveOpen();
        const response = await liveSend({ op:'shareChain', map:mapOwner, ...fields });
        render(response.data); results.replaceChildren();
        status.textContent = fields.remove ? 'Access revoked.' : 'Read access granted.';
      }catch(e){ status.textContent = e.message; }
      finally{ button.disabled = false; }
    }
    form.addEventListener('input', () => { results.replaceChildren(); });
    form.onsubmit = async ev => {
      ev.preventDefault();
      const type = form.elements.type.value, name = form.elements.name.value.trim();
      if (!name) return;
      const submit = form.querySelector('button');
      submit.disabled = true; results.replaceChildren(); status.textContent = 'Searching EVE…';
      try{
        const matches = await searchMapIdentity(name, type);
        if (type !== form.elements.type.value || name !== form.elements.name.value.trim()) { status.textContent = ''; return; }
        status.textContent = matches.length ? 'Select an entry to grant read access.' : 'No match. Enter the full EVE name.';
        for (const match of matches){
          const button = document.createElement('button');
          button.type = 'button'; button.textContent = 'Grant access to ' + match.name;
          button.onclick = () => update(button, { type, target:String(match.id), name:match.name });
          results.append(button);
        }
      }catch(e){ status.textContent = e.message; }
      finally{ submit.disabled = false; }
    };
    panel.hidden = true;
    fbReq('GET', path).then(entries => { render(entries); panel.hidden = false; }).catch(() => {});
  }
}
async function renderChainStandings(owner){
  const uid = fb?.uid;
  chainStandings.hidden = true;
  chainStandings.replaceChildren();
  if (!liveMode() || owner !== uid || !isMapOwner) return;
  const panel = document.createElement('div');
  chainStandings.append(panel);
  const levels = { blue:'Blue · friendly', neutral:'Neutral', red:'Red · hostile' };
  const levelOptions = Object.entries(levels).map(([id,label]) => '<option value="' + id + '">' + label + '</option>').join('');
  panel.innerHTML = `<h3>Map standings</h3>
    <p class="note">Standings apply to this map.</p>
    <div class="row"><label><input type="checkbox" name="alerts"> Alert on hostile wormhole exits</label>
    <label><input type="checkbox" name="blueAccess"> Let blue pilots read this chain</label></div>
    <form class="row">
      <label>Type <select name="type">${Object.entries(readerTypes).map(([id,label]) => '<option value="' + id + '">' + label + '</option>').join('')}</select></label>
      <label>EVE name <input name="name" required maxlength="120" autocomplete="off"></label>
      <label>Standing <select name="standing">${levelOptions}</select></label>
      <button type="submit">Search</button>
    </form>
    <div class="row" data-results></div><div role="status"></div><ul></ul>`;
  const form = panel.querySelector('form'), status = panel.querySelector('[role=status]');
  const results = panel.querySelector('[data-results]'), list = panel.querySelector('ul');
  const settings = [...panel.querySelectorAll('input[type=checkbox]')];
  let rules, saving = false;
  const active = () => panel.parentElement === chainStandings && fb?.uid === uid;
  const choices = () => { results.replaceChildren(); status.textContent = ''; };
  const render = data => {
    rules = data;
    for (const input of settings) input.checked = !!rules[input.name];
    list.replaceChildren();
    for (const [key, entry] of Object.entries(rules.entries).sort((a,b) => a[1].name.localeCompare(b[1].name))){
      const [type,target] = key.split('-');
      const row = document.createElement('li');
      row.append(entry.name + ' · ' + readerTypes[type] + ' ');
      const select = document.createElement('select');
      select.innerHTML = levelOptions;
      select.value = entry.standing;
      select.setAttribute('aria-label', 'Standing for ' + entry.name);
      select.onchange = () => save({ action:'set', type, target, name:entry.name, standing:select.value });
      const remove = document.createElement('button');
      remove.type = 'button'; remove.textContent = 'Remove';
      remove.onclick = () => save({ action:'remove', type, target });
      row.append(select, remove); list.append(row);
    }
  };
  async function save(change){
    if (!active() || saving) return;
    saving = true;
    const controls = [...panel.querySelectorAll('button, input, select')];
    for (const el of controls) el.disabled = true;
    try{
      await liveOpen();
      if (!active()) return;
      const response = await liveSend({ op:'chainStandings', ...change });
      render(response.data); choices(); status.textContent = 'Standings saved.';
    }catch(e){ render(rules); status.textContent = e.message; }
    finally{
      saving = false;
      for (const el of panel.querySelectorAll('button, input, select')) el.disabled = false;
    }
  }
  for (const input of settings) input.onchange = () => save({ action:'settings', setting:input.name, enabled:input.checked });
  form.addEventListener('input', choices);
  form.onsubmit = async ev => {
    ev.preventDefault();
    const type = form.elements.type.value, name = form.elements.name.value.trim(), standing = form.elements.standing.value;
    if (!name) return;
    choices(); status.textContent = 'Searching EVE…';
    try{
      const data = await searchMapIdentity(name, type);
      if (!active() || name !== form.elements.name.value.trim() || type !== form.elements.type.value || standing !== form.elements.standing.value) return;
      status.textContent = data.length ? 'Select an entry to save its standing.' : 'No match. Enter the full EVE name.';
      for (const match of data){
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = match.name;
        button.onclick = () => save({ action:'set', type, target:String(match.id), name:match.name, standing });
        results.append(button);
      }
    }catch(e){ status.textContent = e.message; }
  };
  try{
    await liveOpen();
    if (!active()) return;
    const result = await liveSend({ op:'chainStandings' });
    if (active()){ render(result.data); chainStandings.hidden = false; }
  }catch(e){}
}
async function searchMapIdentity(name, type){
  const response = await fetch(ESI + '/universe/ids/', {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify([name])
  });
  if (!response.ok) throw new Error('EVE search unavailable (' + response.status + ')');
  const data = await response.json();
  return data[{ character:'characters', corporation:'corporations', alliance:'alliances' }[type]] || [];
}
/* Efface une carte : accès de tous les joueurs, places, contenu, puis le droit d'avoir une carte (owners/<o>).
   Sert à son propriétaire (deleteMyMap) et aux persos du propriétaire du site (Access › Other corporations). */
async function wipeMap(o){
  const del = p => fbReq('DELETE', p).catch(() => null);
  const acl = await fbReq('GET', `maps/${o}/acl`).catch(() => null) || {};
  for (const u of Object.keys(acl)){ await del(`access/${u}/${o}`); await del(`maps/${o}/pilots/${u}`); await del(`maps/${o}/acl/${u}`); }
  const slots = await fbReq('GET', `maps/${o}/slots`).catch(() => null) || {};
  for (const k of Object.keys(slots)) await del(`maps/${o}/slots/${k}`);
  // contenu : d'un coup si le serveur l'accepte, sinon élément par élément
  const wiped = await fbReq('DELETE', `maps/${o}/data`).then(() => true, () => false);
  if (!wiped){
    const d = await fbReq('GET', `maps/${o}/data`).catch(() => null) || {};
    for (const k of Object.keys(d)){
      if (['nodes', 'links', 'log'].includes(k) && d[k] && typeof d[k] === 'object'){
        const p = {}; Object.keys(d[k]).forEach(id => p[id] = null);
        if (Object.keys(p).length) await fbReq('PATCH', `maps/${o}/data/${k}`, p).catch(() => {});
      } else await del(`maps/${o}/data/${k}`);
    }
  }
  await del(`maps/${o}/pilots/${o}`); await del(`maps/${o}/ownerName`);
  const pil = await fbReq('GET', `maps/${o}/pilots`).catch(() => null) || {};
  for (const u of Object.keys(pil)) await del(`maps/${o}/pilots/${u}`);
  const gone = await fbReq('DELETE', `owners/${o}`).then(() => true, () => false);
  // vérification : la carte est-elle vraiment vide ?
  const left = await fbReq('GET', `maps/${o}/data/nodes`).then(v => !!(v && Object.keys(v).length), () => null);
  return { gone, emptied:left === false };
}
/* Suppression de sa propre carte (pas celle du site) : accès de tous les joueurs, contenu, puis la carte elle-même */
async function deleteMyMap(){
  const o = fb.uid, label = map.title || `${fb.name}'s map`;
  if (o !== slot.mapOwner || o === SITE_LOCK.owner) return;
  if (!confirm(`Delete "${label}"?\n\nAll its systems, connections and notes are erased, and every player loses access. This cannot be undone.`)) return;
  try{
    toast('Deleting the map…');
    const { gone } = await wipeMap(o);
    store.del('whmap.cache.' + o);
    if (gone){ isMapOwner = false; myOwnerRec = null; }
    slot.mapOwner = isSiteChar() ? SITE_LOCK.owner : ''; saveCfg(); sel = null; lastSelKey = '';
    await connectShared(); renderAll(); center();
    toast(gone ? `"${label}" is deleted.` : `"${label}" is emptied and closed to everyone. To remove it from your list too, ${SITE_LOCK.ownerName || 'the site owner'} clicks ✕ next to it in Access → Create a new map.`);
    openAccess();
  }catch(e){ toast('Delete interrupted: ' + e.message, true); }
}
function renderDelLog(){
  const box = $('#delLog'); if (!box || $('#delLogBox').hidden) return;
  const k = $('#delLogKind').value, w = $('#delLogWho').value.trim().toLowerCase();
  const isJ = s => /^J\d{6}$/i.test(String(s || '')) || /^th[eé]ra$/i.test(String(s || ''));
  const rows = Object.values(map.dellog || {}).filter(Boolean).sort((a, b) => b.t - a.t).filter(e =>
    (!k || (k === 'wh' ? (e.kind === 'link' ? e.type !== 'gate' : e.kind === 'system' && isJ(e.sys)) : e.kind === k)) && (!w || String(e.who || '').toLowerCase().includes(w)));
  const when = t => { const d = new Date(t); return d.toLocaleDateString('en-GB', { day:'2-digit', month:'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' }); };
  const what = e => e.kind === 'link' ? `${e.type === 'gate' ? 'Stargate' : 'Wormhole'} <b>${esc(e.a)}</b> ↔ <b>${esc(e.b)}</b>${e.wh ? ` <span class="dim">${esc(e.wh)}</span>` : ''}${e.age != null ? ` <span class="dim">· open ${fmtDur(e.age)}</span>` : ''}`
    : e.kind === 'system' ? `System <b>${esc(e.sys)}</b>${e.links && e.links.length ? ` <span class="dim">with its link${e.links.length > 1 ? 's' : ''} to ${esc(e.links.join(', '))}</span>` : ''}`
    : `<b class="bad">Whole map cleared</b> <span class="dim">(${e.systems} systems, ${e.links} connections)</span>`;
  box.innerHTML = rows.length ? `<table class="htable dl-t"><tbody>${rows.slice(0, 200).map(e => `<tr><td class="mono dim" style="white-space:nowrap">${when(e.t)}</td><td><b>${esc(e.who || '?')}</b></td><td>${what(e)}</td></tr>`).join('')}</tbody></table>`
    : '<span class="empty">Nothing removed yet' + (k || w ? ' with this filter' : '') + '.</span>';
}
/* Compteur du serveur en direct (propriétaire du site) */
let liveStatsT = null;
async function loadLiveStats(){
  clearTimeout(liveStatsT);
  const box = $('#liveStats');
  if (!$('#access').classList.contains('open') || $('#liveStatsBox').hidden) return;
  try{
    await liveOpen();
    const s = (await liveSend({ op:'stats' })).data, pk = s.peak || {};
    const at = t => t ? new Date(t).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' }) : '';
    box.innerHTML = `<div class="ls-tiles"><div><b>${s.players}</b><span>players online</span></div><div><b>${s.maps.length}</b><span>maps open</span></div><div><b>${s.sockets}</b><span>connections</span></div><div><b>${pk.n || 0}</b><span>peak today${pk.t ? ' · ' + at(pk.t) : ''}</span></div></div>
      ${pk.prev ? `<p class="note">Peak on ${esc(pk.prev.day)}: ${pk.prev.n} connections.</p>` : ''}
      ${s.maps.length ? `<table><thead><tr><th>Map</th><th class="r">Players</th><th class="r">Tabs</th></tr></thead><tbody>${s.maps.map(m => `<tr><td>${esc(m.name || m.owner)}</td><td class="r mono">${m.players}</td><td class="r mono">${m.tabs}</td></tr>`).join('')}</tbody></table>` : '<span class="empty">No map open right now.</span>'}
      ${s.anon ? `<p class="note">${s.anon} connection(s) not logged in yet.</p>` : ''}
      <p class="note">Updated ${at(s.now)}.</p>`;
  }catch(e){ box.innerHTML = `<span class="empty">${e.status === 403 ? 'Only the site owner can see this. Update the live server (new version in 2-serveur-carte-github-prive).' : 'Live server unreachable: ' + esc(e.message)}</span>`; }
  liveStatsT = setTimeout(loadLiveStats, 15000);
}
function activePilotsMap(){ const o = {}; for (const [k, p] of Object.entries(map.pilots || {})) if (p && p.online !== false) o[k] = p; return o; }
