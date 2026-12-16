/* Anoikis Traveler · Map v3 · map-tracking.js
   Tracking: tick, alts, pilot publishing, nodes and links, hostile exits, follow, asset alerts, jump log.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';


/* =========================================================
   Suivi du personnage
   ========================================================= */
// One poll per tracking session. A late reply cannot update a new character.
let trackingSession=0, pendingTick=null;
function startTracking(){
  stopTracking();
  if (me.current != null) followTo(me.current);
  tick();
  pollTimer = setInterval(tick, (cfg.poll || 5) * 1000);
  $('#pTrack').textContent = `Active, every ${cfg.poll || 5} s`;
}
function stopTracking(){ trackingSession++; pendingTick=null; clearInterval(pollTimer); pollTimer = null; if (!demoMode) $('#pTrack').textContent = 'Stopped'; }
function tick(){
  if (!tok || demoMode) return;
  if (pendingTick) return pendingTick;
  const session=trackingSession, character=tabChar, id=tok.charId;
  const current=()=>session===trackingSession && character===tabChar && tok?.charId===id && !demoMode;
  const task=pollCharacters(current).finally(()=>{ if(pendingTick===task) pendingTick=null; });
  pendingTick=task;
  return task;
}
async function pollCharacters(current){
  try{
    const now = Date.now();
    if (now - lastOnlineCheck > 60000){ const o = await esi(`/characters/${tok.charId}/online/`, true); if(!current()) return; lastOnlineCheck=now; pilot.online = !!o.online; }
    const loc = await esi(`/characters/${tok.charId}/location/`, true);
    if(!current()) return;
    if (now - lastShipCheck > 15000){
      const sh = await esi(`/characters/${tok.charId}/ship/`, true);
      if (!current()) return;
      let typeName = ''; try{ typeName = (await esi(`/universe/types/${sh.ship_type_id}/`)).name; }catch(e){}
      // ESI renvoie parfois le nom du vaisseau sous une forme brute (u'\xb2…') : on l'ignore dans ce cas
      let sn = String(sh.ship_name || '').trim();
      if (/^u['"]|\\x[0-9a-f]{2}/i.test(sn)) sn = '';
      if(!current()) return;
      lastShipCheck=now;
      pilot.ship = sn ? `${sn} (${typeName})` : typeName; pilot.shipType = typeName; pilot.shipTypeId = Number(sh.ship_type_id) || 0;
    }
    if (!current()) return;
    await arriveAt(loc.solar_system_id);
    if (!current()) return;
    await tickAlts(current);
    if (!current()) return;
    publishPilot();
    renderPilot(); renderPilots();
  }catch(e){
    if (!current()) return;
    if (/Login refused/.test(e.message)){ logout(); toast('Session expired, log in again.', true); }
    else toast(e.message, true);
  }
}
async function tickAlts(current=()=>!!tok && !demoMode){
  if (!alts.length || !canMulti()) return;
  const now = Date.now();
  for (const a of alts.slice()){
    if (!current()) return;
    const valid=()=>current() && alts.some(x=>x.charId===a.charId);
    if (!valid()) continue;
    const st = altState[a.charId] = altState[a.charId] || { current:me.alts[a.charId] ?? null, online:false, ship:'', shipType:'', lastOnline:0, lastShip:0 };
    try{
      if (now - st.lastOnline > 60000){ const online = !!(await esiAs(a, `/characters/${a.charId}/online/`)).online; if(!valid()) continue; st.lastOnline=now; st.online=online; }
      const loc = await esiAs(a, `/characters/${a.charId}/location/`);
      if (!valid()) continue;
      if (now - st.lastShip > 15000){
        const sh = await esiAs(a, `/characters/${a.charId}/ship/`);
        if (!valid()) continue;
        let typeName = ''; try{ typeName = (await esi(`/universe/types/${sh.ship_type_id}/`)).name; }catch(e){}
        let sn = String(sh.ship_name || '').trim(); if (/^u['"]|\\x[0-9a-f]{2}/i.test(sn)) sn = '';
        if (!valid()) continue;
        st.lastShip=now;
        st.ship = sn ? `${sn} (${typeName})` : typeName; st.shipType = typeName;
      }
      const id = isAbyss(loc.solar_system_id) ? null : loc.solar_system_id;
      if (id != null && (st.current != id || (!map.nodes[id] && canEdit()))){
        // same rule as arriveAt(): a position not seen during the last minutes (stored from an earlier visit) is not a jump origin
        const prev = st.seen && now - st.seen < LOC_STALE ? st.current : null;
        await moveChar(prev, id, null, a.charName);
        if (!valid()) continue;
        st.current = id; me.alts[a.charId] = id; saveMe();
      }
      if (id != null) st.seen = now;
    }catch(e){
      if (!valid()) continue;
      if (/Login refused/.test(e.message)){ alts = alts.filter(x => x.charId !== a.charId); saveAlts(); toast(`${a.charName}'s session expired: add this character again.`, true); }
    }
  }
}
function myAltsInfo(){
  return alts.map(a => { const st = altState[a.charId] || {}; const cur = st.current ?? me.alts[a.charId] ?? null;
    return { charId:a.charId, name:a.charName, sys:cur, ship:st.shipType || '', shipFull:st.ship || '', online:!!st.online }; });
}
let lastPilotPub = 0;
function publishPilot(force){
  if (!tok || !fb || !shared() || (locked() && lockState !== 'ok')) return;
  const now = Date.now();
  const p = map.pilots[fb.uid];
  const altsObj = {};
  if (canMulti()) for (const a of myAltsInfo()) altsObj[a.charId] = { name:a.name, sys:a.sys != null && map.nodes[a.sys] ? a.sys : null, ship:a.ship, online:a.online };
  const changed = !p || p.sys != me.current || p.ship !== pilot.shipType || p.online !== pilot.online || JSON.stringify(p.alts || {}) !== JSON.stringify(altsObj);
  if (!force && !changed && now - lastPilotPub < 60000) return;
  lastPilotPub = now;
  const rec = { name:tok.charName, sys:me.current != null && map.nodes[me.current] ? me.current : null, ship:pilot.shipType || '', online:pilot.online, t:now };
  if (Object.keys(altsObj).length) rec.alts = altsObj;
  // timestamp written by the Firebase server, not by this PC: a PC clock that is a few minutes off no longer makes a pilot look offline
  setAt(map, ['pilots', fb.uid], JSON.parse(JSON.stringify(rec)));
  remote('PUT', `pilots/${fb.uid}`, { ...rec, t:{ '.sv':'timestamp' } });
  scheduleRender();
}
let srvOffset = 0, streamMode = '';   // Firebase server time minus this PC's time
const srvNow = () => Date.now() + srvOffset;

async function ensureNode(id, nearId, info){
  if (map.nodes[id]) return map.nodes[id];
  const d = info || await systemInfo(id);
  const pos = freeSpot(nearId);
  const n = { id, name:d.name, sec:d.sec, region:d.region, cls:d.cls, stargates:d.stargates || [], x:pos.x, y:pos.y, notes:'', sigs:[] };
  put(`nodes/${id}`, n);
  return map.nodes[id];
}
function freeSpot(nearId){
  const base = map.nodes[nearId];
  const taken = (x, y) => Object.values(map.nodes).some(n => Math.abs(n.x - x) < NW + 20 && Math.abs(n.y - y) < NH + 24);
  if (!base){
    const r = $('#map').getBoundingClientRect(), all = Object.values(map.nodes).filter(n => n && n.x != null);
    // chain map hidden (galaxy view): its view says nothing, so a new group goes under the systems already placed
    let x = Math.round((r.width / 2 - view.x) / view.k - NW / 2), y = Math.round((r.height / 2 - view.y) / view.k - NH / 2);
    if ((!r.width || !r.height) && all.length){ x = Math.min(...all.map(n => n.x)); y = Math.max(...all.map(n => n.y)) + NH + 80; }
    while (taken(x, y)) y += NH + 30;
    return { x, y };
  }
  const dx=NW+148, dy=NH+76;
  const offs=[[dx,0],[dx,dy],[dx,-dy],[0,dy],[0,-dy],[dx,2*dy],[dx,-2*dy],[-dx,0],[-dx,dy],[-dx,-dy],[2*dx,0]];
  for (const [dx, dy] of offs){ if (!taken(base.x + dx, base.y + dy)) return { x:base.x + dx, y:base.y + dy }; }
  let y=base.y+3*dy;
  while(taken(base.x+dx,y)) y+=dy;
  return {x:base.x+dx,y};
}
const linksArr = () => Object.values(map.links).filter(Boolean);
const linkBetween = (a, b) => linksArr().find(l => (l.a == a && l.b == b) || (l.a == b && l.b == a));
function addLink(a, b, gate){
  const id = 'l' + uid();
  const by = tok && !demoMode ? { id:String(tok.charId), name:tok.charName } : null;
  put(`links/${id}`, { id, a, b, type:gate ? 'gate' : 'wh', mass:'fresh', eol:false, size:'?', wh:'', created:Date.now(), passes:[], ...(by ? { by } : {}) });
  if (!gate && by) creditProbe(by);
  if (!gate && liveMode() && shared()) checkHostileExit(slot.mapOwner, b);
  return id;
}

let sovereigntyIntel;
async function sovereignHolder(id){
  if (!sovereigntyIntel || Date.now() >= sovereigntyIntel.expires){
    sovereigntyIntel = { expires:Date.now() + 10 * 60000,
      data:esi('/sovereignty/map/').then(rows => new Map(rows.map(row => [String(row.system_id), row])))
        .catch(() => { sovereigntyIntel.expires = Date.now() + 60000; return new Map(); }) };
  }
  return (await sovereigntyIntel.data).get(String(id));
}
function certifiedResidents(id){
  const sys = String(id);
  const local = store.get('whmap.reg.holders', {})?.[sys];
  const holders = Array.isArray(local?.holders) && local.holders.length ? local.holders : local?.holder ? [local.holder] : [];
  const key = holder => holder.kind + '-' + holder.id;
  const residents = new Map(holders.filter(Boolean).map(holder => [key(holder), holder]));
  for (const entry of store.get('whmap.reg.holders.cert', []) || []){
    if (String(entry?.sys) !== sys || !entry.h) continue;
    const target = key(entry.h);
    if (entry.op === 'add') residents.set(target, entry.h);
    else if (entry.op === 'remove') residents.delete(target);
  }
  return [...residents.values()];
}
async function checkHostileExit(owner, destination){
  const node = map.nodes[destination];
  if (!node || !isRealId(destination)) return;
  try{
    const targets = new Set();
    if (isJ(node.cls)){
      const residents = certifiedResidents(destination);
      for (const holder of residents) targets.add(holder.kind + '-' + holder.id);
      const corporations = residents.filter(holder => holder.kind === 'corporation');
      await Promise.all(corporations.map(async holder => {
        const corporation = await esi('/corporations/' + Number(holder.id) + '/').catch(() => null);
        if (corporation?.alliance_id) targets.add('alliance-' + corporation.alliance_id);
      }));
    }else if (node.cls === 'NS'){
      const holder = await sovereignHolder(destination);
      if (holder?.corporation_id) targets.add('corporation-' + holder.corporation_id);
      if (holder?.alliance_id) targets.add('alliance-' + holder.alliance_id);
    }
    if (!targets.size || slot.mapOwner !== owner || overview) return;
    await liveOpen();
    const response = await liveSend({ op:'checkChainThreat', map:owner, targets:[...targets] });
    if (!response.data.length || slot.mapOwner !== owner || overview) return;
    const box = $('#hostileExitNotice');
    $('#hostileExitText').textContent = node.name + ' · ' + response.data.map(row => row.name).join(', ');
    box.hidden = false;
  }catch(e){}
}

/* Historique des suppressions (menu Access) : qui a retiré quoi, gardé sur les 200 dernières entrées */
function logRemoval(kind, info){
  if (!canEdit()) return;
  const who = tok ? tok.charName : (demoMode ? 'Demo pilot' : 'local user'), whoId = tok ? String(tok.charId) : '';
  put(`dellog/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, { t:Date.now(), who, whoId, kind, ...info });
  const keys = Object.keys(map.dellog || {}).sort((a, b) => (map.dellog[a].t || 0) - (map.dellog[b].t || 0));
  if (keys.length > 200) keys.slice(0, keys.length - 200).forEach(k => put(`dellog/${k}`, null));
}
const linkInfo = l => { const A = map.nodes[l.a], B = map.nodes[l.b]; return { a:A ? A.name : String(l.a), b:B ? B.name : String(l.b), type:l.type || 'wh', wh:l.wh || '', size:l.size || '', age:l.created ? Math.round((Date.now() - l.created) / 60000) : null }; };
/* Classement des probers : 1 point au premier pilote qui ouvre un trou de ver donné sur la carte (nouvelle connexion « wh »).
   Rangé par mois : probe/<AAAA-MM>/<id du personnage> = { name, n, t } */
const probeMonth = (d = new Date()) => d.toISOString().slice(0, 7);
function creditProbe(by){
  if (!canEdit()) return;
  const m = probeMonth(), cur = ((map.probe || {})[m] || {})[by.id] || {};
  put(`probe/${m}/${by.id}`, { name:by.name, n:(Number(cur.n) || 0) + 1, t:Date.now() });
}
/* A position seen more than LOC_STALE ago (page closed, tracking stopped, another character followed, ESI errors) is not a jump origin:
   the pilot may have jumped several times since, so the new system starts its own chain instead of being linked to an old one. */
const LOC_STALE = 5 * 60e3;
function seenNow(){ const t = Date.now(), old = me.seen || 0; me.seen = t; if (t - old > 30e3) saveMe(); }
async function arriveAt(id, info){
  if (id == null || isAbyss(id)) return;
  if (me.current == id && (map.nodes[id] || !canEdit())){ if (!demoMode) seenNow(); return; }
  const fresh = demoMode || (me.seen && Date.now() - me.seen < LOC_STALE);
  const prev = fresh ? me.current : null, character = tabChar, demo = demoMode;
  await moveChar(prev, id, info, tok ? tok.charName : (demoMode ? 'Demo' : ''));
  if (character !== tabChar || demo !== demoMode) return;
  me.current = id; if (!demo) me.seen = Date.now(); saveMe();
  followTo(id);
  // assets within range: on request only (button « 📦 Nearby »), no longer after each wormhole jump
}
/* ---------- Follow me : après chaque saut, la chaîne (2D/3D) et la galaxie se centrent sur le système du pilote suivi ---------- */
const followOn = () => cfg.follow !== false;
let followTimer;
function followTo(id){
  clearTimeout(followTimer);
  if (!followOn() || id == null) return;
  const character = tabChar, demo = demoMode;
  followTimer = setTimeout(() => {
    if (!followOn() || character !== tabChar || demo !== demoMode || String(id) !== String(me.current)) return;
    if (map.nodes[id]) focusSystem(id);
    try{ if (window.AnoikisGalaxy?.on()) window.AnoikisGalaxy.follow(id); }catch(e){}
  }, 250);
}
function renderFollow(){
  $('#btnFollow').checked = followOn();
}
function renderFollowCharacter(characters){
  const select = $('#followCharSel'), name = $('#followWho');
  select.hidden = demoMode || !characters.length;
  name.hidden = !select.hidden;
  name.textContent = demoMode ? 'Demo pilot' : tok?.charName || 'No character';
  // bandeau du haut : le perso pris en compte par cet onglet
  const tp = $('#topPilot');
  if (tp){ const on = !demoMode && !!tok?.charId; tp.hidden = !on;
    if (on){ tp.querySelector('b').textContent = tok.charName || String(tok.charId); const im = tp.querySelector('img'), src = `https://images.evetech.net/characters/${tok.charId}/portrait?size=32`; if (im.getAttribute('src') !== src) im.src = src; } }
  if (select.hidden) return;
  const current = tok ? String(tok.charId) : '';
  const key = JSON.stringify([current, characters]);
  if (select.dataset.key === key) return;
  select.dataset.key = key;
  select.replaceChildren(...characters.map(c => new Option(c.charName, String(c.charId))));
  if (!current) select.prepend(new Option('Choose a character', ''));
  select.value = current;
}
/* ---------- "Assets within range" window, on request (button « 📦 Nearby ») ---------- */
let assetCheckN = 0;
async function assetCheck(sysId, keepOpen){
  const run = ++assetCheckN, range = Math.max(0, Number(cfg.assetRange ?? 5));
  await loadAssets(false);
  const all = {};
  for (const c of assetChars()){ const d = assetData[c.id]; if (!d || !d.bySys) continue; for (const sys in d.bySys) (all[sys] = all[sys] || []).push({ name:d.name, n:d.bySys[sys] }); }
  const systems = Object.keys(all);
  if (!systems.length){ if (keepOpen) showAssetAlert(sysId, range, [], 'none'); return; }
  const res = await pool(systems.map(sys => async () => {
    if (String(sys) === String(sysId)) return { sys, cost:0, legs:[] };
    const r = await reachK(Number(sys)).catch(() => null);
    return r ? { sys, cost:r.cost, legs:r.legs } : null;
  }));
  if (run !== assetCheckN) return;   // a newer jump already started another check
  const near = res.filter(x => x && x.cost <= range).sort((a, b) => a.cost - b.cost).slice(0, 12);
  for (const x of near){ x.who = all[x.sys]; try{ x.info = map.nodes[x.sys] || await systemInfo(x.sys); }catch(e){ x.info = { name:String(x.sys), cls:'?' }; } }
  if (near.length || keepOpen) showAssetAlert(sysId, range, near);
}
function showAssetAlert(sysId, range, near, why){
  const box = $('#assetAlert'), here = nm(sysId);
  box.hidden = false;
  box.innerHTML = `<h4>📦 Assets within ${range} jump${range > 1 ? 's' : ''} of ${esc(here)}<button type="button" class="small x" id="aaClose" aria-label="Close">×</button></h4>
    ${near.length ? `<table>${near.map(x => { const c = CLASS[x.info.cls] || CLASS['?'], items = x.who.reduce((s, w) => s + w.n, 0);
      return `<tr><td><b>${esc(x.info.name)}</b> <span style="color:${c.color}">${esc(c.label)}</span><br><span class="dim">${x.who.map(w => esc(w.name)).join(', ')} · ${items} item${items > 1 ? 's' : ''}</span></td>
        <td class="mono r" style="white-space:nowrap"><b>${x.cost}</b> jump${x.cost > 1 ? 's' : ''}${isK(x.info.cls) ? `<br><button type="button" class="small" data-aadest="${esc(x.sys)}">Set destination</button>` : ''}</td></tr>`; }).join('')}</table>`
      : `<p class="dim" style="margin:0">${why === 'none' ? 'No assets loaded: check the 📦 Assets permissions.' : 'None of your assets within this range.'}</p>`}
    <label class="rng">Range <input type="number" id="aaRange" min="0" max="50" value="${range}"> jumps <span class="dim">(set by you, kept for next time)</span></label>`;
  $('#aaClose').addEventListener('click', () => { box.hidden = true; });
  $('#aaRange').addEventListener('change', e => { cfg.assetRange = Math.max(0, Math.min(50, Number(e.target.value) || 0)); saveCfg(); assetCheck(sysId, true); });
  box.querySelectorAll('[data-aadest]').forEach(b => b.addEventListener('click', () => setDestination(Number(b.dataset.aadest), false)));
}
/* Ajoute le système, la connexion depuis le système précédent et une ligne de journal (si le droit de modifier le permet) */
async function moveChar(prev, id, info, who){
  if (!canEdit()) return;
  // k-space → k-space (Pochven compris) sans porte ni jump bridge : filament, jump drive, mort ou jump clone, pas un trou de ver.
  // Le nouveau système part dans son propre groupe, sans connexion ; un vrai trou k-space → k-space se relie à la main (Ctrl + clic sur les deux systèmes).
  // Décidé d'après les numéros des systèmes (k-space = 30xxxxxx) et les portes du fichier local de la galaxie : une lecture ESI ratée
  // ne peut plus faire passer un filament (ex. DSHR-01H Highsec Ice Storm) pour un trou de ver.
  if (prev != null && prev != id && !info && !demoMode && kSpaceId(prev) && kSpaceId(id)){
    let gate = localGate(prev, id);
    if (gate == null){ try{ const p = map.nodes[prev] || await systemInfo(prev); gate = await gateFrom(p.stargates, id); }catch(e){ gate = false; } }
    if (!gate && !(await jbJump(prev, id))){
      toast(`${who ? who + ': ' : ''}${jumpSysName(prev)} → ${jumpSysName(id)} without a stargate (filament, jump drive, clone…): not taken as a wormhole, not linked. If it was a wormhole, Ctrl + click both systems to link them.`, false, 9000);
      prev = null;
    }
  }
  // saut par un trou de ver depuis un système qui n'est pas sur la carte (W-space, ou k-space vers k-space sans porte entre les deux, ex. HS → HS) :
  // on ajoute aussi ce système, pour que le trou soit relié des deux côtés. Un saut par porte depuis un système absent ne l'ajoute pas.
  if (prev != null && prev != id && !map.nodes[prev] && !demoMode){
    try{
      const d = info || await systemInfo(id), p = await systemInfo(prev);
      if (isJ(d.cls) || isJ(p.cls) || !(await gateFrom(p.stargates, id) || await jbJump(prev, id))) await ensureNode(prev, map.nodes[id] ? id : null, p);
    }catch(e){}
  }
  // no known origin on the map: a new group in a free spot (no longer next to the followed pilot's system, which belongs to another chain)
  await ensureNode(id, map.nodes[prev] ? prev : null, info);
  if (prev != null && map.nodes[prev] && prev != id && !linkBetween(prev, id)){
    // a jump bridge (Ansiblex) is not a wormhole: the connection is drawn like a gate
    const gate = info ? !!info.gate : (await gateConnected(prev, id) || await jbJump(prev, id));
    addLink(prev, id, gate);
  }
  const from = prev != null && map.nodes[prev] ? map.nodes[prev].name : '–';
  put(`log/${Date.now().toString(36)}${Math.random().toString(36).slice(2,5)}`, { t:Date.now(), who, from, to:map.nodes[id].name });
  trimLog();
}
/* k-space (high, low, null, Pochven) = ids 30xxxxxx ; W-space 31xxxxxx ; Abyss 32xxxxxx */
const kSpaceId = x => Number(x) >= 30000000 && Number(x) < 31000000;
/* porte entre a et b d'après galaxy-data.js (null si le fichier n'est pas chargé) */
let localGates = null;
function localGate(a, b){
  const G = window.ANOIKIS_GALAXY; if (!G || !G.g || !G.id) return null;
  if (!localGates){ localGates = new Set(); for (let i = 0; i + 1 < G.g.length; i += 2){ const x = G.id[G.g[i]], y = G.id[G.g[i + 1]]; localGates.add(x + '-' + y); localGates.add(y + '-' + x); } }
  return localGates.has(Number(a) + '-' + Number(b));
}
function jumpSysName(x){
  if (map.nodes[x] && map.nodes[x].name) return map.nodes[x].name;
  const G = window.ANOIKIS_GALAXY, i = G && G.id ? G.id.indexOf(Number(x)) : -1;
  return i >= 0 ? String(G.n).split('|')[i] : String(x);
}
/* true si une des portes (ids ESI) mène au système b */
async function gateFrom(stargates, b){
  for (const sg of stargates || []){
    try{ const g = await esi(`/universe/stargates/${sg}/`); if (g.destination && g.destination.system_id == b) return true; }catch(e){}
  }
  return false;
}
/* true si le saut a → b passe par un jump bridge (Ansiblex) et non par un trou de ver.
   Liste des JB lue pour le perso de l'onglet (ou en démo) : elle seule décide. Sans liste : deux systèmes null-sec k-space
   à 5 années-lumière au plus (portée d'un Ansiblex) sans porte entre eux = jump bridge. */
const JB_LY = 9.4607e15;
async function jbJump(a, b){
  const same = j => (j.a == a && j.b == b) || (j.a == b && j.b == a);
  const list = demoMode ? demoJbList() : jbOwn();
  if (list.some(same)) return true;
  if (demoMode || list.length) return false;
  try{
    const [x, y] = await Promise.all([systemInfo(a), systemInfo(b)]);
    if (x.cls !== 'NS' || y.cls !== 'NS') return false;
    const [p, q] = await Promise.all([esi(`/universe/systems/${a}/`), esi(`/universe/systems/${b}/`)]);
    if (!p.position || !q.position) return false;
    const d = Math.hypot(p.position.x - q.position.x, p.position.y - q.position.y, p.position.z - q.position.z) / JB_LY;
    return d <= 5.05;
  }catch(e){ return false; }
}
function trimLog(){
  const keys = Object.keys(map.log).sort((a, b) => (map.log[a].t || 0) - (map.log[b].t || 0));
  if (keys.length > 80) keys.slice(0, keys.length - 80).forEach(k => put(`log/${k}`, null));
}
