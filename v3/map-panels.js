/* Anoikis Traveler · Map v3 · map-panels.js
   Side panels: system, pair, connection, exits, pilot, fleet, pilots, log.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

function renderNodePanel(box){
  const n = map.nodes[sel.id]; if (!n){ sel = null; renderSel(); return; }
  const c = CLASS[n.cls] || CLASS['?'];
  const ws = whData.systems[n.id];
  const k = activity.kills[n.id], j = activity.jumps[n.id];
  const z = zkill[n.id];
  const sigRowsUnused = (n.sigs || []).map(s => `<tr class="${/wormhole|trou de ver/i.test(s.group + ' ' + s.type) ? 'wh' : ''}"><td class="id">${esc(s.id)}</td><td>${esc(s.group || '–')}</td><td>${esc(s.type || '')}</td><td class="mono r">${esc(s.strength || '')}</td></tr>`).join('');
  let staticsHtml = '';
  if (isJ(n.cls)){
    if (ws && ws.st.length) staticsHtml = ws.st.map(s => { const t = typeInfo(s); return `<span class="chip" title="${t ? esc(`Total mass ${fmtMkg(t.total)}, per jump ${fmtMkg(t.jump)}, lifetime ${t.life} h`) : ''}">${esc(s)} → ${esc(destTxt(t))}</span>`; }).join(' ');
    else staticsHtml = whData.loaded ? '<span class="dim">None known</span>' : (whData.error ? '<span class="dim">Data unavailable</span>' : '<span class="dim">Loading…</span>');
  }
  box.innerHTML = `
    <div class="row"><span class="big">${esc(n.name)}</span><span class="badge" style="background:${c.color}">${esc(c.label)}</span></div>
    ${routeHtml(n)}
    ${(n.sigs || []).length ? (() => { const ss = n.sigs, w = ss.filter(s => /wormhole|trou de ver/i.test(s.group + ' ' + s.type)).length; return `<div class="sg-badge">📡 ${ss.length} signature${ss.length > 1 ? 's' : ''} recorded${w ? ` · <b>${w} wormhole${w > 1 ? 's' : ''}</b>` : ''}</div>`; })() : '<div class="sg-badge none">📡 No signature recorded</div>'}
    <dl class="kv">
      <dt>Region</dt><dd>${esc(n.region)}</dd>
      ${isJ(n.cls) ? '' : `<dt>Security</dt><dd class="mono">${displaySecurity(n.sec).toFixed(1)}</dd>`}
      ${isJ(n.cls) ? `<dt>Statics</dt><dd class="row" style="gap:4px">${staticsHtml}</dd>` : ''}
      ${ws && ws.eff ? `<dt>Effect</dt><dd><b>${esc(ws.eff)}</b><br><span class="dim">${esc(EFFECTS[ws.eff] || '')}</span></dd>` : ''}
      <dt>Activity</dt><dd>${k ? `${k.ship_kills} ship(s), ${k.pod_kills} pod(s), ${k.npc_kills} NPCs killed` : 'No kills'} <span class="dim">(last hour)</span>${j != null ? `<br>${fmtInt(j)} jump(s) in the last hour` : ''}
        ${isRealId(n.id) ? `<br>zKillboard 24 h: ${z && z.n != null ? `<b>${z.n}${z.n >= 200 ? '+' : ''}</b> kill(s)` : '<span class="dim">–</span>'} · <a href="https://zkillboard.com/system/${n.id}/" target="_blank" rel="noopener">view</a>` : ''}</dd>
    </dl>
    ${(() => { const ks = (killFeed[n.id] || []); if (!ks.length) return ''; const st = killState(n.id); const now = Date.now();
      return `<div class="${st === 'alarm' ? 'kbanner' : 'routebox'}" style="${st === 'alarm' ? 'cursor:default;animation:none' : 'border-left-color:var(--bad)'}">${st === 'alarm' ? '⚠ Alarm: repeated kills' : 'Kills in the last hour'}</div>
      <div class="klist">${ks.slice(0, 8).map(k => `<a href="https://zkillboard.com/kill/${k.id}/" target="_blank" rel="noopener"><span class="ago">${fmtDur((now - k.time) / 60000)} ago</span><span>${esc(k.ship || 'unknown ship')}</span></a>`).join('')}</div>`; })()}
    <label class="f">My notes · private, never shared (residents, structures, dangers…)<textarea id="nNotes">${esc(sysNote(n.id))}</textarea></label>
    <h3>Signatures</h3>
    ${(() => { const ss = n.sigs || [], isW = s => /wormhole|trou de ver/i.test(s.group + ' ' + s.type); if (!ss.length) return '<p class="note">No signature recorded for this system. Paste the probe scanner in the <b>Signatures</b> panel.</p>';
      return `<table class="sg-mini">${ss.map(s => `<tr class="${isW(s) ? 'wh' : ''}"><td class="mono">${esc(s.id)}</td><td>${esc(s.group || '?')}</td><td>${esc(s.type || '')}</td><td class="dim">${esc(s.note || '')}</td></tr>`).join('')}</table><p class="note"><button type="button" class="small" id="nSigs">Open in Signatures</button></p>`; })()}
    ${(() => { const as = assetsAt(n.id); return as.length ? `<h3>Your assets here</h3><div class="row" style="gap:6px">${as.map(a => `<span class="chip">📦 ${esc(a.name)} · ${a.n} item${a.n > 1 ? 's' : ''}</span>`).join('')}</div>` : ''; })()}
    <h3>Autopilot (in game)</h3>
    <div class="row">${String(n.id) === String(HUB.thera.id) ? `<button type="button" class="primary" id="nDest"${tok || demoMode ? '' : ' disabled title="Log in with EVE first"'}>Set destination</button><span class="note">With wormholes: the waypoint goes to the nearest Thera entrance.</span>`
      : isJ(n.cls) || !isRealId(n.id)
      ? '<span class="note">Wormhole systems cannot be an in-game destination (the autopilot only follows stargates).</span>'
      : `<button type="button" class="primary" id="nDest"${tok || demoMode ? '' : ' disabled title="Log in with EVE first"'}>Set destination</button><button type="button" class="small" id="nWp"${tok || demoMode ? '' : ' disabled'}>Add waypoint</button>`}</div>
    <h3>Entry / exit</h3>
    <div class="row">${['enter', 'exit'].map(k => isMark(k, n.id)
      ? `<span class="exitbtn set${k === 'enter' ? ' enter' : ''}" style="padding:5px 10px;border:1px solid;border-radius:3px">Current ${MARKS[k].label}</span><button type="button" class="small" data-markclear="${k}">Remove ${MARKS[k].label}</button>`
      : `<button type="button" class="exitbtn${k === 'enter' ? ' enter' : ''}" data-markset="${k}">Set as ${MARKS[k].label}</button>`).join('')}</div>
    <h3>Link to another system</h3>
    ${linkPick ? `<div class="box res"><b>Now click the 2nd system</b> on the map.<br><span class="dim">Esc to cancel.</span></div>` : ''}
    <div class="row"><button type="button" id="nPick"${linkPick ? ' disabled' : ''}>Select a 2nd system</button><span class="note">or Ctrl + click the other system</span></div>
    <div class="row"><button type="button" class="danger" id="nDel">Remove this system</button></div>`;
  const bD = $('#nDest'), bW = $('#nWp');
  if (bD) bD.addEventListener('click', () => setDestination(n.id, false));
  if (bW) bW.addEventListener('click', () => setDestination(n.id, true));
  box.querySelectorAll('[data-markset]').forEach(b => b.addEventListener('click', () => setMark(b.dataset.markset, n.id)));
  box.querySelectorAll('[data-markclear]').forEach(b => b.addEventListener('click', () => clearMark(b.dataset.markclear)));
  $('#nPick').addEventListener('click', () => { linkPick = true; lastSelKey = ''; renderSel(); toast('Click the 2nd system on the map.'); });
  let nt = null;
  $('#nNotes').addEventListener('input', e => { const v = e.target.value; clearTimeout(nt); nt = setTimeout(() => setSysNote(n.id, v), 400); });
  $('#nDel').addEventListener('click', () => deleteNode(n.id));
  $('#nSigs')?.addEventListener('click', () => { const b = document.querySelector('[data-window="sig"],[data-window="sigs"],[data-window="signatures"]'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); sigKey = ''; renderSigs(); });
}
function renderPairPanel(box){
  const a = map.nodes[sel.id], b = map.nodes[sel.second];
  if (!a || !b){ sel = a ? { kind:'node', id:a.id } : null; renderSel(); return; }
  const ex = linkBetween(a.id, b.id);
  const ca = CLASS[a.cls] || CLASS['?'], cb = CLASS[b.cls] || CLASS['?'];
  const bothK = !isJ(a.cls) && !isJ(b.cls);
  box.innerHTML = `
    <div class="note">2 systems selected</div>
    <div class="row" style="gap:6px"><span class="big" style="font-size:1.5rem">${esc(a.name)}</span><span class="badge" style="background:${ca.color}">${esc(ca.label)}</span>
      <span class="dim">↔</span><span class="big" style="font-size:1.5rem">${esc(b.name)}</span><span class="badge" style="background:${cb.color}">${esc(cb.label)}</span></div>
    ${ex ? `<div class="box res">These two systems are already linked (${ex.type === 'gate' ? 'stargate' : 'wormhole'}).</div>
      <div class="row"><button type="button" class="primary" id="pView">Show the connection</button><button type="button" id="pCancel">Cancel selection</button></div>`
    : `<label class="f">Connection type<select id="pType">
        <option value="auto">${bothK ? 'Detect automatically' : 'Wormhole'}</option>
        <option value="wh">Wormhole</option><option value="gate">Stargate</option></select></label>
      <div class="row"><button type="button" class="primary" id="pLink">Link these two systems</button><button type="button" id="pCancel">Cancel selection</button></div>
      <p class="note">Tip: Ctrl + click a system to add it to the selection.</p>`}`;
  $('#pCancel').addEventListener('click', () => select('node', a.id));
  if (ex){ $('#pView').addEventListener('click', () => select('link', ex.id)); return; }
  $('#pLink').addEventListener('click', async () => {
    if (!canEdit()){ readOnlyToast(); return; }
    const btn = $('#pLink'); btn.disabled = true; btn.textContent = 'Linking…';
    const t = $('#pType').value;
    const gate = t === 'gate' ? true : t === 'wh' ? false : (bothK ? await gateConnected(a.id, b.id) : false);
    const id = addLink(a.id, b.id, gate);
    toast(`${a.name} and ${b.name} are linked${gate ? ' (stargate)' : ''}.`);
    select('link', id);
  });
}
function renderLinkPanel(box){
  const l = map.links[sel.id]; if (!l){ sel = null; renderSel(); return; }
  const a = map.nodes[l.a], b = map.nodes[l.b];
  const ageMin = l.created ? (Date.now() - l.created) / 60000 : null;
  const t = typeInfo(l.wh);
  const types = Object.keys(whData.types).sort();
  const li = lifeInfo(l);
  const est = massEstimate(l);
  const ships = cfg.ships && cfg.ships.length ? cfg.ships : [{ name:'My ship', cold:'', hot:'' }];
  const passRows = (l.passes || []).slice(-8).reverse().map(p => `<tr><td>${esc(p.who || '?')}</td><td>${esc(p.ship || '')}</td><td class="mono r">${fmtMkg(p.mass)}</td><td class="mono">${p.hot ? 'hot' : 'cold'}</td></tr>`).join('');
  box.innerHTML = `
    <div class="big" style="font-size:1.5rem">${esc(a ? a.name : '?')} ↔ ${esc(b ? b.name : '?')}</div>
    ${li && li.expired ? `<div class="badline"><b>Expired</b>: its life (as entered) is over. Removed automatically in ${fmtDur(Math.max(0, li.left / 60000))}, with the systems left without any connection. Untick EOL or change the life left or the hole code if it is still up.</div>` : ''}
    ${ageMin != null ? `<div class="dim">Found ${fmtDur(ageMin)} ago${li && li.remain != null && !li.expired ? ` · <b style="color:${li.eol ? 'var(--eol)' : 'var(--text)'}">${li.eol ? 'closes in under ' + fmtDur(li.remain) : 'at most ' + fmtDur(li.remain) + ' of life left'}</b>` : ''}</div>` : ''}
    <div class="grid2">
      <label class="f">Type<select id="lType"><option value="wh">Wormhole</option><option value="gate">Stargate</option></select></label>
      <label class="f">Hole code
        ${types.length ? `<select id="lWh"><option value="">Unknown / K162</option>${types.map(c => { const ti = whData.types[c]; return `<option value="${esc(c)}">${esc(c)} → ${esc(destTxt(ti))}</option>`; }).join('')}</select>` : `<input id="lWh" placeholder="e.g. H296" class="mono">`}
      </label>
      <label class="f">Mass<select id="lMass"><option value="fresh">Stable (over 50%)</option><option value="reduced">Reduced (under 50%)</option><option value="critical">Critical (under 10%)</option></select></label>
      <label class="f">Max size<select id="lSize"><option value="?">Unknown</option><option value="S">S: frigates, destroyers</option><option value="M">M: up to battlecruisers</option><option value="L">L: battleships</option><option value="XL">XL: capitals</option></select></label>
    </div>
    ${l.type !== 'gate' ? `<div class="grid2"><label class="f">Life left (Show info)<select id="lLife" title="${l.lifeT ? 'Set ' + fmtDur((Date.now() - l.lifeT) / 60000) + ' ago' : 'What Show info on the wormhole says'}">${SIG_LIFE.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label></div>` : ''}
    <label class="row" style="font-size:13px"><input type="checkbox" id="lEol"> End of life (EOL, under 4 h)</label>
    ${t ? `<div class="box res">Leads to <b>${esc(destTxt(t))}</b> · total mass <b>${fmtMkg(t.total)}</b> (±10%) · per jump <b>${fmtMkg(t.jump)}</b> · lifetime <b>${t.life} h</b>${t.regen ? ` · regenerates ${fmtMkg(t.regen)}/day` : ''}</div>` : ''}
    ${l.type !== 'gate' ? `
    <h3>Mass and hole closing</h3>
    ${est ? `<div class="box res">Estimated mass left: <b>${fmtMkg(est.lo)}</b> to <b>${fmtMkg(est.hi)}</b><br>Already passed (logged): ${fmtMkg(est.used)}</div>` : `<p class="note">Pick the hole code to estimate the remaining mass.</p>`}
    <div class="grid2">
      <label class="f">Ship<select id="rShip">${ships.map((s, i) => `<option value="${i}">${esc(s.name || 'Ship ' + (i + 1))}</option>`).join('')}<option value="new">+ New ship…</option></select></label>
      <label class="f">Name<input id="rName" value=""></label>
      <label class="f">Cold mass (kg)<input id="rCold" class="mono" inputmode="numeric" placeholder="e.g. 100,000,000"></label>
      <label class="f">Hot mass (kg, prop mod on)<input id="rHot" class="mono" inputmode="numeric" placeholder="e.g. 150,000,000"></label>
    </div>
    <p class="note">Read the mass in game: right-click the ship, Show Info, Attributes tab. An active MWD or AB adds mass.</p>
    <div class="row"><button type="button" class="small" id="rSave">Save this ship</button><button type="button" class="small" id="rDelShip">Delete</button></div>
    <div class="box res" id="rOut"></div>
    <div class="row"><button type="button" id="pCold">Add a cold pass</button><button type="button" id="pHot">Add a hot pass</button>${(l.passes || []).length ? '<button type="button" class="small" id="pUndo">Undo last</button>' : ''}</div>
    ${passRows ? `<table><thead><tr><th>Pilot</th><th>Ship</th><th class="r">Mass</th><th>Mode</th></tr></thead><tbody>${passRows}</tbody></table>` : ''}
    ` : ''}
    <div class="row"><button type="button" class="danger" id="lDel">Delete connection</button></div>`;
  $('#lType').value = l.type; $('#lMass').value = l.mass; $('#lSize').value = l.size || '?'; $('#lEol').checked = !!l.eol;
  const whEl = $('#lWh'); whEl.value = l.wh || '';
  $('#lType').addEventListener('change', e => { put(`links/${l.id}/type`, e.target.value); lastSelKey = ''; });
  $('#lMass').addEventListener('change', e => { put(`links/${l.id}/mass`, e.target.value); lastSelKey = ''; });
  $('#lSize').addEventListener('change', e => put(`links/${l.id}/size`, e.target.value));
  whEl.addEventListener('change', e => {
    const code = e.target.value.trim().toUpperCase(); const ti = typeInfo(code);
    const upd = { wh:code };
    if (ti && ti.jump && (!l.size || l.size === '?')) upd.size = ti.jump <= 5e6 ? 'S' : ti.jump <= 62e6 ? 'M' : ti.jump <= 375e6 ? 'L' : 'XL';
    patch(`links/${l.id}`, upd); lastSelKey = '';
  });
  $('#lEol').addEventListener('change', e => {
    const on = e.target.checked, upd = { eol:on, eolAt:on ? Date.now() : null };
    if (!on && (l.life === 'eol' || l.life === 'dying')){ upd.life = ''; upd.lifeT = null; }
    patch(`links/${l.id}`, upd); lastSelKey = '';
  });
  const lifeEl = $('#lLife');
  if (lifeEl){
    lifeEl.value = l.life || '';
    lifeEl.addEventListener('change', e => { patch(`links/${l.id}`, linkLifePatch(l, e.target.value)); lastSelKey = ''; });
  }
  $('#lDel').addEventListener('click', () => deleteLink(l.id));
  if (l.type === 'gate') return;

  const shipSel = $('#rShip');
  if (shipDraft && shipSel.querySelector(`option[value="${shipDraft.idx}"]`)) shipSel.value = shipDraft.idx;
  const keepDraft = () => { shipDraft = { idx:shipSel.value, name:$('#rName').value, cold:$('#rCold').value, hot:$('#rHot').value }; };
  const loadShip = (useDraft) => {
    if (useDraft === true && shipDraft){ $('#rName').value = shipDraft.name; $('#rCold').value = shipDraft.cold; $('#rHot').value = shipDraft.hot; calc(); return; }
    const v = shipSel.value; const s = v === 'new' ? { name:'', cold:'', hot:'' } : (ships[Number(v)] || {});
    $('#rName').value = s.name || ''; $('#rCold').value = s.cold ? fmtInt(s.cold) : ''; $('#rHot').value = s.hot ? fmtInt(s.hot) : '';
    keepDraft(); calc();
  };
  const calc = () => {
    const cold = parseKg($('#rCold').value), hot = parseKg($('#rHot').value) || cold;
    const out = $('#rOut');
    if (!cold){ out.innerHTML = 'Enter your ship mass to calculate passes.'; return; }
    const lines = [];
    const tj = t && t.jump;
    if (tj && hot > tj) lines.push(`<span class="badline">Hot, this ship exceeds the max mass per jump (${fmtMkg(tj)}): it cannot jump with its prop mod on.</span>`);
    if (tj && cold > tj) lines.push(`<span class="badline">Even cold, this ship is too heavy for this hole.</span>`);
    if (est){
      const rt = hot + cold;
      const minRT = Math.ceil(est.lo / (2 * hot)), maxRT = Math.ceil(est.hi / (2 * hot));
      lines.push(`Hot round trips to close: <b>${minRT}</b> to <b>${maxRT}</b>`);
      lines.push(`One hot jump + cold return uses <b>${fmtMkg(rt)}</b>`);
      if (est.hi <= hot) lines.push(`<span class="warnline">A single hot pass may close the hole: if you jump, you may get stuck on the other side.</span>`);
      else if (est.lo <= rt) lines.push(`<span class="warnline">The next round trip may close the hole: go hot, come back cold, and check its state before returning.</span>`);
    } else lines.push('Pick the hole code to calculate the number of passes.');
    out.innerHTML = lines.join('<br>');
  };
  shipSel.addEventListener('change', loadShip);
  ['#rCold', '#rHot', '#rName'].forEach(s => $(s).addEventListener('input', () => { keepDraft(); calc(); }));
  $('#rSave').addEventListener('click', () => {
    const s = { name:$('#rName').value.trim() || 'Ship', cold:parseKg($('#rCold').value), hot:parseKg($('#rHot').value) || parseKg($('#rCold').value) };
    if (!s.cold){ toast('Enter at least the cold mass.', true); return; }
    cfg.ships = (cfg.ships || []).slice();
    const v = shipSel.value; if (v === 'new' || !cfg.ships[Number(v)]) cfg.ships.push(s); else cfg.ships[Number(v)] = s;
    if (v === 'new') shipDraft = null; else keepDraft();
    saveCfg(); lastSelKey = ''; renderSel(); toast('Ship saved in this browser');
  });
  $('#rDelShip').addEventListener('click', () => { const v = Number(shipSel.value); if (cfg.ships && cfg.ships[v]){ cfg.ships.splice(v, 1); shipDraft = null; saveCfg(); lastSelKey = ''; renderSel(); } });
  const addPass = hotMode => {
    const cold = parseKg($('#rCold').value), hot = parseKg($('#rHot').value) || cold;
    const mass = hotMode ? hot : cold;
    if (!mass){ toast('Enter the ship mass.', true); return; }
    const passes = (l.passes || []).concat([{ who:tok ? tok.charName : 'Moi', ship:$('#rName').value.trim(), mass, hot:hotMode, t:Date.now() }]);
    put(`links/${l.id}/passes`, passes); lastSelKey = '';
  };
  $('#pCold').addEventListener('click', () => addPass(false));
  $('#pHot').addEventListener('click', () => addPass(true));
  const undo = $('#pUndo'); if (undo) undo.addEventListener('click', () => { put(`links/${l.id}/passes`, (l.passes || []).slice(0, -1)); lastSelKey = ''; });
  loadShip(true);
}

/* =========================================================
   Sorties vers le k-space et itinéraires
   ========================================================= */
let exitsResult = {};
let shipDraft = null;
function renderExits(){
  const box = $('#exitsBody'); if (!box) return;
  const exits = Object.values(map.nodes).filter(n => n && isK(n.cls) && isRealId(n.id));
  if (!exits.length){ box.className = 'empty'; box.innerHTML = demoMode ? 'Routes are not calculated in demo mode.' : 'No k-space system on the map.'; return; }
  box.className = '';
  const dests = HUBS.concat(cfg.home ? [cfg.home] : []);
  const rows = exits.map(n => `<tr><td><b>${esc(n.name)}</b></td>${dests.map(d => { const v = exitsResult[n.id + '>' + d.id]; return `<td class="mono r">${v === undefined ? '·' : v === null ? '?' : v}</td>`; }).join('')}</tr>`).join('');
  box.innerHTML = `<div style="overflow-x:auto"><table><thead><tr><th>Exit</th>${dests.map(d => `<th class="r">${esc(d.name)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="row"><button type="button" class="small" id="btnRoutes">Calculate jumps</button><span class="note">Shortest route, by stargates.</span></div>`;
  $('#btnRoutes').addEventListener('click', async () => {
    const b = $('#btnRoutes'); b.disabled = true; b.textContent = 'Calculating…';
    for (const n of exits) for (const d of dests){ exitsResult[n.id + '>' + d.id] = await routeJumps(n.id, d.id); }
    renderExits();
  });
}

/* =========================================================
   Pilote, pilotes de la corpo, journal
   ========================================================= */
function renderPilot(){
  const ph = $('#portrait');
  if (tok){
    $('#pName').textContent = tok.charName;
    if (!ph.querySelector('img')) ph.innerHTML = `<img alt="" src="https://images.evetech.net/characters/${tok.charId}/portrait?size=64">`;
    $('#btnLogin').textContent = 'Log out'; $('#btnLogin').classList.remove('primary');
  } else {
    if (!demoMode) $('#pName').textContent = 'Not logged in';
    ph.innerHTML = '';
    $('#btnLogin').textContent = 'EVE login'; $('#btnLogin').classList.add('primary');
  }
  $('#pStatus').innerHTML = tok || demoMode ? `<span class="dot ${pilot.online ? 'on' : 'dead'}"></span><span style="color:var(${pilot.online ? '--ok' : '--bad'})">${pilot.online ? 'In game' : 'Offline'}</span>` : '<span class="dot"></span>Not logged in';
  const cur = map.nodes[me.current];
  $('#pSys').innerHTML = cur ? `<b>${esc(cur.name)}</b> <span class="dim">${esc((CLASS[cur.cls] || CLASS['?']).label)}</span>` : '–';
  $('#pShip').textContent = pilot.ship || '–';
  // Choix du personnage de cet onglet
  const vc = vaultChars();
  renderFollowCharacter(vc);
  $('#charSwitch').hidden = demoMode || (!vc.length);
  if (!$('#charSwitch').hidden){
    const cs = $('#charSel');
    const wanted = (tok ? String(tok.charId) : '') + '|' + vc.map(c => c.charId).join(',');
    if (cs.dataset.k !== wanted){
      cs.dataset.k = wanted;
      cs.innerHTML = (tok ? '' : '<option value="">Choose…</option>') + vc.map(c => `<option value="${c.charId}">${esc(c.charName)}</option>`).join('') + '<option value="new">+ Log in another character in this tab…</option>';
      cs.value = tok ? String(tok.charId) : '';
    }
  }
  // Autres personnages
  const box = $('#altsBox');
  box.hidden = !tok || demoMode;
  const allowed = !box.hidden && canMulti();
  $('#btnAddAlt').hidden = !allowed;
  if (box.hidden) return;
  $('#altsNote').textContent = allowed
    ? 'On the CCP page, pick the other character. If it is on another EVE account, first log out of the first account on the CCP page ("Log out").'
    : 'The owner of this map has not allowed you to track several characters.';
  const list = myAltsInfo();
  $('#altsList').innerHTML = list.length ? list.map(a => { const n = map.nodes[a.sys]; return `<div class="prow${allowed && a.online ? '' : ' off'}">
      <span class="dot ${allowed && a.online ? 'on' : 'dead'}"></span><b>${esc(a.name)}</b>
      <button type="button" class="small" data-rmalt="${a.charId}" title="Stop tracking this character">Remove</button>
      <span class="ship">${allowed ? (n ? esc(n.name) : 'location unknown') + (a.shipFull ? ' · ' + esc(a.shipFull) : '') : 'tracking disabled on this map'}</span></div>`; }).join('')
    : '<span class="empty">None yet.</span>';
  $('#altsList').querySelectorAll('[data-rmalt]').forEach(b => b.addEventListener('click', () => {
    const id = Number(b.dataset.rmalt);
    alts = alts.filter(a => a.charId !== id); saveAlts(); delete altState[id]; delete me.alts[id]; saveMe();
    publishPilot(true); renderAll();
  }));
}
/* ---------- Fleet : on coche les pilotes de la flotte parmi ceux de la carte, puis on les voit groupés par système avec leur vaisseau.
   Choix gardé dans ce navigateur (localStorage anoikis.fleet, par carte) : rien n'est écrit sur la carte partagée. ---------- */
const FLEET_KEY = 'anoikis.fleet';
const fleetMapKey = () => demoMode ? 'demo' : (slot && slot.mapOwner) || 'local';
const fleetKeyOf = p => p.id === 'me' ? (tok ? 'eve-' + tok.charId : 'demo-me') : p.alt && /^alt/.test(p.id) ? 'eve-' + p.alt : (/(\d+)$/.exec(String(p.id)) ? 'eve-' + /(\d+)$/.exec(String(p.id))[1] : String(p.id));
function fleetSet(){ try{ return new Set((JSON.parse(localStorage.getItem(FLEET_KEY) || '{}')[fleetMapKey()]) || []); }catch(e){ return new Set(); } }
function saveFleet(set){ try{ const all = JSON.parse(localStorage.getItem(FLEET_KEY) || '{}'); all[fleetMapKey()] = [...set]; localStorage.setItem(FLEET_KEY, JSON.stringify(all)); }catch(e){} }
let fleetPickOpen = true;
function renderFleet(list){
  const card = $('#fleetCard'); if (!card) return;
  const fleet = fleetSet(), showOff = $('#flShowOff').checked;
  const pilots = list.map(p => ({ ...p, fk:fleetKeyOf(p) }));
  const inFleet = pilots.filter(p => fleet.has(p.fk));
  $('#flCount').textContent = `(${inFleet.length} in fleet)`; $('#flPickCount').textContent = `(${pilots.filter(p => p.live).length})`;
  const sysName = id => id != null && map.nodes[id] ? map.nodes[id].name : '';
  const shown = pilots.filter(p => p.live || showOff || fleet.has(p.fk));
  $('#flList').innerHTML = shown.length ? shown.map(p => `<label class="fl-row${p.live ? '' : ' off'}">
      <input type="checkbox" data-fk="${esc(p.fk)}"${fleet.has(p.fk) ? ' checked' : ''}>
      <span class="dot ${p.live ? 'on' : 'dead'}"></span><b>${esc(p.name)}</b>
      <span class="fl-ship">${p.ship ? esc(p.ship) : '<i>ship unknown</i>'}</span>
      <span class="fl-sys">${esc(sysName(p.sys) || 'off map')}</span></label>`).join('')
    : '<span class="empty">No pilot on the map right now.</span>';
  $('#flList').querySelectorAll('input[data-fk]').forEach(c => c.addEventListener('change', () => {
    const s = fleetSet(); c.checked ? s.add(c.dataset.fk) : s.delete(c.dataset.fk); saveFleet(s); renderPilots();
  }));
  // vue : la flotte rangée par système (le vôtre d'abord, puis les plus nombreux), vaisseaux en premier
  const groups = new Map();
  for (const p of inFleet){ const k = p.sys != null && map.nodes[p.sys] ? String(p.sys) : ''; (groups.get(k) || groups.set(k, []).get(k)).push(p); }
  const order = [...groups.keys()].sort((a, b) => (b === String(me.current)) - (a === String(me.current)) || (!a) - (!b) || groups.get(b).length - groups.get(a).length || sysName(a).localeCompare(sysName(b)));
  $('#flView').innerHTML = inFleet.length ? order.map(k => {
    const ps = groups.get(k), n = k ? map.nodes[k] : null;
    const cls = n ? (n.cls || '') : '', sec = n && n.sec != null && !/^C\d|THERA|DRIFT/.test(cls) ? ' ' + displaySecurity(n.sec).toFixed(1) : cls && /^C\d|THERA|DRIFT/.test(cls) ? ' ' + cls : '';
    return `<div class="fl-grp"><button type="button" class="fl-gh" ${n ? `data-sys="${esc(k)}"` : 'disabled'} title="${n ? 'Center the map on ' + esc(n.name) : 'Not on the map'}">
        <b>${n ? esc(n.name) : 'Off map / unknown'}</b><span class="fl-sec">${esc(sec)}</span>${k === String(me.current) ? '<span class="fl-you">YOU</span>' : ''}<span class="fl-n">${ps.length}</span></button>
      <div class="fl-ps">${ps.sort((a, b) => String(a.name).localeCompare(String(b.name))).map(p => `<div class="fl-p${p.live ? '' : ' off'}" title="${esc(p.name)} · ${p.ship ? esc(p.ship) : 'ship unknown'}${p.ingame ? ' · in game' : ' · not in game'}"><i class="fl-g${p.ingame ? ' on' : ''}"></i><span class="fl-nm">${esc(p.name)}</span></div>`).join('')}</div>
    </div>`; }).join('') : '<span class="empty">Nobody in the fleet yet: tick pilots below.</span>';
  $('#flView').querySelectorAll('.fl-gh[data-sys]').forEach(b => b.addEventListener('click', () => focusSystem(b.dataset.sys)));
}
function renderPilots(){
  // Vos personnages en premier, puis les autres pilotes par nom ; en jeu (vert) en haut, déconnectés (rouge) dans la rubrique repliable
  const list = [];
  // your own characters are tracked by this open map, so they are always "on the map"
  if (tok || demoMode) list.push({ id:'me', name:(tok ? tok.charName : 'Demo pilot') + ' (you)', sys:me.current, ship:pilot.shipType || pilot.ship, live:true, ingame:!!pilot.online, self:true });
  if (tok && canMulti()) for (const a of myAltsInfo()) list.push({ id:'alt' + a.charId, alt:String(a.charId), name:a.name + ' (you)', sys:a.sys, ship:a.ship, live:true, ingame:!!a.online, self:true });
  // un personnage connecté dans ce navigateur (onglet ou suivi ailleurs) : cliquer son nom le fait suivre ici
  const vault = new Set(vaultChars().map(c => String(c.charId)));
  activePilots().sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach(p => { const m = /(\d+)$/.exec(String(p.id)); if (m && vault.has(m[1])) p.alt = m[1]; list.push(p); });
  const others = list.filter(p => !p.self).length;
  const on = list.filter(p => p.live), off = list.filter(p => !p.live);
  $('#mapPilots').hidden = !(shared() || demoMode || others || tok);
  $('#mpCount').textContent = list.length ? `(${on.length}/${list.length})` : '';
  const row = (p, full) => {
    const n = p.sys != null ? map.nodes[p.sys] : null;
    return `<div class="prow">
      <span class="dot ${p.live ? 'on' : 'dead'}" title="${p.live ? 'Map open' : esc(p.why || 'Map not open')}"></span>
      <span class="pname">${p.alt ? `<button type="button" class="plink live" data-follow-char="${esc(p.alt)}" title="${(p.ingame ? 'In game' : 'Not in game') + ' · Follow this character (the map switches to it)'}">${esc(p.name)}</button>` : `<button type="button" class="plink ${p.live ? 'live' : 'dead'}" data-sys="${n ? esc(p.sys) : ''}" ${n ? '' : 'disabled'} title="${(p.live ? 'Map open' : esc(p.why || 'Map not open')) + (p.ingame ? ' · in game' : ' · not in game') + ' · ' + (p.id === 'me' ? 'Followed now · ' : '') + (n ? 'Center the map on ' + esc(n.name) : 'Not on the map')}">${esc(p.name)}</button>`}${p.ingame ? '<span class="evebadge" title="Connected in EVE">EVE</span>' : ''}</span>
      <span class="where">${n ? esc(n.name) : 'off map'}</span>
      ${full && p.ship ? `<span class="ship">${esc(p.ship)}</span>` : ''}
    </div>`;
  };
  $('#mpList').innerHTML = on.length ? on.map(p => row(p, true)).join('') : '<span class="empty" style="padding:4px 6px">Nobody has the map open.</span>';
  $('#mpOffWrap').hidden = !off.length;
  $('#mpOffCount').textContent = `(${off.length})`;
  $('#mpOff').innerHTML = off.map(p => row(p, false)).join('');
  for (const box of [$('#mpList'), $('#mpOff')])
    box.querySelectorAll('.plink[data-sys]:not([disabled])').forEach(b => b.addEventListener('click', () => focusSystem(b.dataset.sys)));
  // un de tes autres personnages : le suivre (même chose que le choix du personnage en haut du widget)
  for (const box of [$('#mpList'), $('#mpOff')])
    box.querySelectorAll('.plink[data-follow-char]').forEach(b => b.addEventListener('click', () => followChar(b.dataset.followChar)));
  renderFleet(list);
}
/* Centre la carte sur un système (vue à plat ou en volume) et le sélectionne */
function focusSystem(id){
  const n = map.nodes[id]; if (!n) return;
  if (!cfg.showHubs && hubHidden().has(String(id))) showHubs(true);
  sel = { kind:'node', id:n.id }; lastSelKey = '';
  if (cfg.view === 'vol'){
    renderVolume();
    const g = [...document.querySelectorAll('#vol .vnode')].find(x => String(x.dataset.node) === String(n.id));
    const c = g && g.querySelector('circle:not(.halo)');
    if (c){
      const r = $('#vol').getBoundingClientRect();
      vcam.px += r.width / 2 - Number(c.getAttribute('cx'));
      vcam.py += r.height / 2 - Number(c.getAttribute('cy'));
    }
  } else {
    const r = svg.getBoundingClientRect();
    view.x = r.width / 2 - (n.x + NW / 2) * view.k;
    view.y = r.height / 2 - (n.y + NH / 2) * view.k;
  }
  loadZkill(n.id); render();
  flashSystem(n.id);
}
function flashSystem(id){
  const target = cfg.view === 'vol'
    ? [...document.querySelectorAll('#vol .vnode')].find(x => String(x.dataset.node) === String(id))
    : [...document.querySelectorAll('#nodes .node')].find(x => x.getAttribute('aria-label') === 'System ' + (map.nodes[id] || {}).name);
  if (!target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  target.animate([{ opacity:1 }, { opacity:.35 }, { opacity:1 }, { opacity:.35 }, { opacity:1 }], { duration:900, easing:'ease-in-out' });
}
function renderLog(){
  const box = $('#log');
  const entries = Object.values(map.log).filter(Boolean).sort((a, b) => b.t - a.t).slice(0, 50);
  const sum = $('#hmSum-log'); if (sum) sum.innerHTML = entries.length ? `${esc(entries[0].from)} → <b>${esc(entries[0].to)}</b>` : 'no jumps';
  if (!entries.length){ box.innerHTML = '<span class="empty">No jumps yet.</span>'; return; }
  box.innerHTML = entries.map(e => `<div><span class="dim">${new Date(e.t).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' })}</span> ${e.who ? `<span class="dim">${esc(e.who)} :</span> ` : ''}${esc(e.from)} → <b>${esc(e.to)}</b></div>`).join('');
}

/* =========================================================
   Barre d'outils
   ========================================================= */
async function resolveSystem(name){
  const r = await fetch(ESI + '/universe/ids/', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify([name]) });
  if (!r.ok) throw new Error('Search failed (' + r.status + ')');
  const j = await r.json();
  return j.systems && j.systems[0];
}
