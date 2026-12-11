/* Anoikis Traveler · Map v3 · map-sigs.js
   Signatures panel and import.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

let sigKey = '';
const SIG_GROUPS = ['Wormhole', 'Combat Site', 'Data Site', 'Relic Site', 'Gas Site', 'Ore Site'];
// États de « Show info » sur un trou de ver (durée de vie, masse)
const SIG_LIFE = [['', '?'], ['fresh', '> 1 day'], ['decay', '< 1 day'], ['eol', '< 4 h · EOL'], ['dying', '< 1 h']];
const SIG_LIFE_H = { fresh:null, decay:24, eol:4, dying:1 };
const SIG_SIZE = [['', '?'], ['S', 'S · frigate'], ['M', 'M · cruiser, BC'], ['L', 'L · battleship'], ['XL', 'XL · capital']];
const SIG_MASS = [['', '?'], ['fresh', 'Stable > 50%'], ['reduced', 'Reduced < 50%'], ['critical', 'Critical < 10%']];
// temps restant au plus, compté depuis la saisie
function sigLifeLeft(s){ const d = sigDeadline(s); if (d == null) return ''; const left = (d - Date.now()) / 60000; return left > 0 ? (SIG_LIFE_H[s.life] ? 'max ' + fmtDur(left) : '') : 'expired · removed in ' + fmtDur(Math.max(0, left + LINK_GRACE / 60000)); }
/* Fin de vie d'une signature de trou de ver : durée choisie (Life) depuis sa saisie ; sinon (> 1 day ou ?) le plus long trou du catalogue (48 h)
   depuis la dernière fois qu'elle a été vue au scanner ou saisie. Les autres sites ne sont jamais supprimés seuls. */
const sigIsWh = s => /wormhole|trou de ver|wurmloch|agujero de gusano/i.test((s.group || '') + ' ' + (s.type || ''));
function sigDeadline(s){
  if (!s || !sigIsWh(s)) return null;
  const h = SIG_LIFE_H[s.life];
  if (h && s.lifeT) return s.lifeT + h * 3600e3;
  const t0 = Math.max(Number(s.t) || 0, Number(s.lifeT) || 0);
  return t0 ? t0 + maxWhLife() * 3600e3 : null;
}
/* Durée de vie d'une connexion (fiche de la connexion ou signature) : < 4 h et < 1 h cochent aussi EOL */
function linkLifePatch(l, v, at){
  const t = Number(at) || Date.now(), upd = { life:v || '', lifeT:v ? t : null };
  if (v === 'eol' || v === 'dying'){ upd.eol = true; upd.eolAt = l.eol && l.eolAt ? Math.min(l.eolAt, t) : t; }
  return upd;
}
/* La connexion qui correspond à une signature de trou de ver du système n : déjà liée, sinon celle vers le système écrit dans « Leads to »,
   sinon le même code de trou, sinon la seule connexion WH du système quand il n'a qu'une signature de trou. null = on ne sait pas. */
function sigLink(n, s){
  const id = String(n.id), key = id + '/' + s.id;
  const ls = linksArr().filter(l => l.type !== 'gate' && l.src !== 'eve-scout' && (String(l.a) === id || String(l.b) === id));
  if (!ls.length) return null;
  const tied = ls.find(l => l.sig === key); if (tied) return tied;
  const free = ls.filter(l => !l.sig || !String(l.sig).startsWith(id + '/'));
  const other = l => map.nodes[String(l.a) === id ? l.b : l.a];
  const note = String(s.note || '').trim().toLowerCase();
  if (note){ const m = free.filter(l => { const o = other(l); return o && o.name && note.includes(String(o.name).toLowerCase()); }); if (m.length === 1) return m[0]; }
  const code = String(s.type || '').trim().toUpperCase();
  if (code && code !== 'K162'){ const m = free.filter(l => l.wh === code); if (m.length === 1) return m[0]; }
  if (free.length === 1 && arr(n.sigs).filter(sigIsWh).length === 1) return free[0];
  return null;
}
/* Reporte la durée de vie d'une signature sur sa connexion (pour que la connexion parte aussi à la fin de sa vie) */
function sigLifeToLink(n, s){
  if (!sigIsWh(s) || !canEdit()) return;
  const l = sigLink(n, s), short = !!SIG_LIFE_H[s.life];
  if (!l){ if (short) sigSay(n.id, 'Life saved on the signature only: write where it leads (Leads to) so the map knows which connection it is.'); return; }
  if ((l.life || '') === (s.life || '') && l.sig === n.id + '/' + s.id) return;
  patch(`links/${l.id}`, Object.assign(linkLifePatch(l, s.life, s.lifeT), { sig:n.id + '/' + s.id }));
  lastSelKey = '';
  const o = map.nodes[String(l.a) === String(n.id) ? l.b : l.a];
  if (short) sigSay(n.id, `Life also set on the connection ${n.name} ↔ ${o ? o.name : '?'}.`);
}
/* Appelée par sweepExpired() : retire les signatures expirées depuis plus de LINK_GRACE */
function sweepSigs(){
  const now = Date.now();
  for (const id in map.nodes){
    const n = map.nodes[id], ss = arr(n && n.sigs); if (!ss.length) continue;
    const keep = ss.filter(s => { const d = sigDeadline(s); return d == null || now < d + LINK_GRACE; });
    if (keep.length !== ss.length){ put(`nodes/${id}/sigs`, keep); sigKey = ''; }
  }
}
/* Le panneau reste sur le système où l'on travaille (collage, saisie) au lieu de suivre le pilote qui saute ; brouillon du collage gardé */
let sigPin = null, sigDraft = { id:null, text:'' };
/* Résultat du dernier import, affiché dans le panneau (un toast peut être remplacé aussitôt par une alarme) */
let sigMsg = null;
/* Vue globale (lecture seule) : Import ouvre la carte qui contient ce système, puis importe dès qu'elle est chargée */
let sigAfterOpen = null;
function overviewOwnerOf(id){
  if (!overview) return '';
  if (overview.selected && overview.maps.get(overview.selected)?.nodes?.[id]) return overview.selected;
  for (const [o, m] of overview.maps) if (m && m.nodes && m.nodes[id]) return o;
  return '';
}
function overviewOwnerName(o){ const r = overview && overview.rows.find(x => x.owner === o); return r ? (r.title ? r.name + ' · ' + r.title : r.name) : '?'; }
async function openMapForSigs(id, text, replace){
  const o = overviewOwnerOf(id); if (!o) return false;
  sigAfterOpen = { id, text, replace, t:Date.now() };
  sigSay(id, `Opening the map “${overviewOwnerName(o)}” to save the signatures…`);
  overviewChoice = 'single'; slot.mapOwner = o; saveCfg(); sel = null; lastSelKey = '';
  await connectShared(); renderAll(); center();
  return true;
}
function sigSay(id, text, err){ sigMsg = { id, text, err:!!err, t:Date.now() }; const p = $('#sgMsg'); if (p){ p.textContent = text; p.className = err ? 'badline' : 'note'; p.hidden = false; } toast(text, err); }
function renderSigs(){
  const box = $('#sigBody'); if (!box) return;
  if (sigAfterOpen){
    const p = sigAfterOpen;
    if (Date.now() - p.t > 90e3){ sigAfterOpen = null; sigSay(p.id, 'The map took too long to open: paste the scanner again and click Import.', true); }
    // on attend les données du serveur (pas seulement le cache local) avant d'écrire
    else if (!overview && map.nodes[p.id] && $('#syncState').classList.contains('on')){
      sigAfterOpen = null; sigPin = { id:p.id, t:Date.now() };
      if (!canEdit()) sigSay(p.id, 'Not saved: read only. The owner of this map has not given this character the right to edit it.', true);
      else {
        const res = importSigs(arr(map.nodes[p.id].sigs), p.text, p.replace);
        if (res.count){ put(`nodes/${p.id}/sigs`, res.list); sigDraft = { id:null, text:'' }; sigKey = ''; sigSay(p.id, `${res.count} signature(s) imported in ${map.nodes[p.id].name}` + (res.removed ? `, ${res.removed} removed` : '') + '.'); }
      }
    }
  }
  if (sigPin && (!map.nodes[sigPin.id] || Date.now() - sigPin.t > 15 * 60e3)) sigPin = null;
  const sid = sigPin ? sigPin.id : sel && sel.kind === 'node' && map.nodes[sel.id] ? sel.id : (me.current != null && map.nodes[me.current] ? me.current : null);
  const n = sid != null ? map.nodes[sid] : null;
  const key = n ? n.id + ':' + JSON.stringify(n.sigs || []) + ':' + (sid === me.current) + ':' + !!sigPin + ':' + canEdit() : '';
  if (key === sigKey) return;
  if (box.contains(document.activeElement) && /TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName) && sigKey.split(':')[0] === (n ? String(n.id) : '')) return;
  sigKey = key;
  $('#sigMeta').textContent = n ? `${n.name} · ${(n.sigs || []).length}` : '';
  if (!n){ box.innerHTML = '<span class="empty">Select a system on the map, or log in to follow your own.</span>'; return; }
  const c = CLASS[n.cls] || CLASS['?'], sigs = n.sigs || [], wh = s => /wormhole|trou de ver/i.test(s.group + ' ' + s.type);
  const nw = sigs.filter(wh).length;
  box.innerHTML = `
    <div class="sg-h"><b>${esc(n.name)}</b><span class="badge" style="background:${c.color}">${esc(c.label)}</span><span class="dim">${sigPin ? 'kept while you work on it' : sel && sel.kind === 'node' ? 'selected' : 'your system'}</span>${sigPin ? '<button type="button" class="small" id="sgUnpin" title="Show the selected system or yours again">Release</button>' : ''}
      <span class="sg-n">${sigs.length} sig${sigs.length > 1 ? 's' : ''}${nw ? ` · <b>${nw} WH</b>` : ''}</span></div>
    ${canEdit() ? '' : overview ? (overviewOwnerOf(n.id) ? `<p class="note">Global view is read only: Import opens the map “${esc(overviewOwnerName(overviewOwnerOf(n.id)))}” and saves the signatures there.</p>` : `<p class="badline">Global view is read only: open the map (Single map) to save signatures.</p>`) : `<p class="badline">Read only: you cannot save signatures on this map.</p>`}
    <div class="sg-in">
      <textarea id="sgPaste" placeholder="In-game scanner: Ctrl+A, Ctrl+C, then paste here" aria-label="Paste the probe scanner results"></textarea>
      <div class="sg-act"><button type="button" class="primary" id="sgAdd">Import</button>
        <label title="Remove the saved signatures that are not in the pasted list"><input type="checkbox" id="sgReplace" checked> Remove gone</label>
        <button type="button" class="small" id="sgClear"${sigs.length ? '' : ' disabled'}>Clear all</button></div>
      ${(() => { const m = sigMsg && sigMsg.id === n.id && Date.now() - sigMsg.t < 60e3 ? sigMsg : null; return `<p id="sgMsg" role="status" class="${m && m.err ? 'badline' : 'note'}"${m ? '' : ' hidden'}>${m ? esc(m.text) : ''}</p>`; })()}
    </div>
    ${sigs.length ? `<table class="sg-t"><thead><tr><th>ID</th><th>Group</th><th>Type / hole code</th><th title="Time left, from Show info on the wormhole">Life</th><th title="Mass left, from Show info on the wormhole">Mass</th><th title="Largest ship that fits">Size</th><th>Leads to · note</th><th class="r">%</th><th></th></tr></thead><tbody>${sigs.map((s, i) => {
      const g = s.group || '', opts = SIG_GROUPS.includes(g) || !g ? SIG_GROUPS : [g, ...SIG_GROUPS];
      return `<tr class="${wh(s) ? 'wh' : ''}" data-si="${i}"><td class="id mono">${esc(s.id)}</td>
        <td class="gx"><select data-sf="group" aria-label="Group of ${esc(s.id)}"><option value="">?</option>${opts.map(o => `<option${o === g ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></td>
        <td class="tx"><input data-sf="type" value="${esc(s.type || '')}" list="${wh(s) ? 'sgWhCodes' : ''}" placeholder="${wh(s) ? 'e.g. H296, K162' : 'site name'}" aria-label="Type of ${esc(s.id)}"></td>
        <td class="lx">${wh(s) ? `<select data-sf="life" aria-label="Time left on ${esc(s.id)}" title="${s.lifeT ? 'Set ' + fmtDur((Date.now() - s.lifeT) / 60000) + ' ago' : 'Time left (Show info on the wormhole)'}">${SIG_LIFE.map(([v, l]) => `<option value="${v}"${(s.life || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>${(() => { const a = sigLifeLeft(s); return a ? `<div class="age">${a}</div>` : ''; })()}` : ''}</td>
        <td class="mx">${wh(s) ? `<select data-sf="mass" aria-label="Mass left on ${esc(s.id)}">${SIG_MASS.map(([v, l]) => `<option value="${v}"${(s.mass || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>` : ''}</td>
        <td class="zx">${wh(s) ? `<select data-sf="size" aria-label="Largest ship through ${esc(s.id)}">${SIG_SIZE.map(([v, l]) => `<option value="${v}"${(s.size || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>` : ''}</td>
        <td class="dx"><input data-sf="note" value="${esc(s.note || '')}" placeholder="${wh(s) ? 'e.g. Jita, C5, EOL…' : 'note'}" aria-label="Where ${esc(s.id)} leads, or a note"></td>
        <td class="mono r">${esc(s.strength || '')}${s.t ? `<div class="age" title="Last scanned">${fmtDur((Date.now() - s.t) / 60000)}</div>` : ''}</td>
        <td class="del"><button type="button" class="small" data-sdel="${i}" title="Remove ${esc(s.id)}" aria-label="Remove ${esc(s.id)}">✕</button></td></tr>`; }).join('')}</tbody></table>
      <datalist id="sgWhCodes"><option value="K162">${Object.keys(whData.types || {}).sort().map(c => `<option value="${esc(c)}">${esc(destTxt(whData.types[c]))}</option>`).join('')}</datalist>` : '<span class="empty">No signatures saved for this system.</span>'}`;
  // une modification enregistre la liste entière (même chemin que l'import)
  const saveSig = (i, f, v) => { if (!canEdit()){ readOnlyToast(); return; } const list = (n.sigs || []).map(x => Object.assign({}, x)); if (!list[i]) return; list[i][f] = v; if (f === 'life') list[i].lifeT = v ? Date.now() : null; put(`nodes/${n.id}/sigs`, list);
    if (f === 'life' || (/note|type/.test(f) && list[i].life)) sigLifeToLink(map.nodes[n.id] || n, list[i]); };
  box.querySelectorAll('tr[data-si]').forEach(tr => {
    const i = Number(tr.dataset.si);
    tr.querySelectorAll('[data-sf]').forEach(el => el.addEventListener('change', () => { saveSig(i, el.dataset.sf, el.value.trim()); if (/group|life|mass|size/.test(el.dataset.sf)) sigKey = ''; }));
    tr.querySelectorAll('input[data-sf]').forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') el.blur(); }));
  });
  box.querySelectorAll('[data-sdel]').forEach(b => b.addEventListener('click', () => { if (!canEdit()){ readOnlyToast(); return; } const list = (n.sigs || []).filter((_, j) => j !== Number(b.dataset.sdel)); put(`nodes/${n.id}/sigs`, list); sigKey = ''; }));
  // Le clic ne retire pas le curseur de la zone de collage : sinon le panneau peut être reconstruit entre l'appui et le relâchement, et le clic est perdu
  $('#sgAdd').addEventListener('mousedown', e => e.preventDefault());
  $('#sgAdd').addEventListener('click', () => {
    try{
      const cur = map.nodes[n.id] || n, text = $('#sgPaste').value || (sigDraft.id === n.id ? sigDraft.text : '');
      if (!text.trim()){ sigSay(n.id, 'Paste the probe scanner first (in game: Ctrl+A, Ctrl+C in the scanner window).', true); return; }
      const res = importSigs(arr(cur.sigs), text, $('#sgReplace').checked);
      if (!res.count){ sigSay(n.id, 'No signature recognised in the pasted text (expected lines like ABC-123, Cosmic Signature, Wormhole…).', true); return; }
      if (overview && overviewOwnerOf(n.id)){ openMapForSigs(n.id, text, $('#sgReplace').checked).catch(e => sigSay(n.id, 'Could not open the map: ' + (e && e.message || e), true)); return; }
      if (!canEdit()){ sigSay(n.id, overview ? 'Not saved: the Global view is read only. Open the map itself to import.' : locked() && lockState !== 'ok' ? 'Not saved: the map is still connecting, try again in a moment.' : 'Not saved: read only. The owner of this map has not given this character the right to edit it.', true); return; }
      put(`nodes/${n.id}/sigs`, res.list); sigKey = ''; lastSelKey = ''; sigDraft = { id:null, text:'' };
      sigSay(n.id, `${res.count} signature(s) imported in ${n.name}` + (res.removed ? `, ${res.removed} removed` : '') + '.');
    }catch(e){ console.error(e); sigSay(n.id, 'Import failed: ' + (e && e.message || e), true); }
  });
  const ta = $('#sgPaste'); if (sigDraft.id === n.id) ta.value = sigDraft.text;
  const pin = () => { sigPin = { id:n.id, t:Date.now() }; };
  ta.addEventListener('input', () => { sigDraft = { id:n.id, text:ta.value }; pin(); });
  box.onfocusin = pin;   // une seule fois par rendu (le cadre reste le même)
  $('#sgUnpin')?.addEventListener('click', () => { sigPin = null; sigKey = ''; renderSigs(); });
  ta.addEventListener('paste', () => { pin(); setTimeout(() => { sigDraft = { id:n.id, text:ta.value }; $('#sgAdd').click(); }, 0); });
  $('#sgClear').addEventListener('click', () => { put(`nodes/${n.id}/sigs`, []); sigKey = ''; lastSelKey = ''; });
 
}

function importSigs(existing, text, replace){
  const list = existing.map(s => Object.assign({}, s));
  const seen = new Set(); let count = 0;
  for (const raw of String(text).replace(/ /g, ' ').split(/\r\n|\r|\n/)){
    const line = raw.trim(); if (!line) continue;
    // colonnes séparées par des tabulations (scanner d'EVE) ou, à défaut, par 2 espaces ou plus
    const p = (line.includes('\t') ? line.split('\t') : line.split(/\s{2,}/)).map(s => s.trim());
    const m = /^([A-Za-z]{3})-?(\d{3})$/.exec(p[0] || '') || (p.length === 1 && /^([A-Za-z]{3})-(\d{3})\b/.exec(line));
    if (!m) continue;
    p[0] = m[1].toUpperCase() + '-' + m[2];
    const s = { id:p[0], group:p[2] || '', type:/unstable wormhole|trou de ver instable|instabiles wurmloch|agujero de gusano inestable/i.test(p[3] || '') ? '' : (p[3] || ''), strength:p[4] || '' };   // « Unstable Wormhole » n'apprend rien : la case reste libre pour le code du trou
    seen.add(s.id);
    const i = list.findIndex(x => x.id === s.id);
    if (i >= 0){ const o = list[i]; list[i] = Object.assign({}, o, { group:s.group || o.group, type:s.type || o.type, strength:s.strength || o.strength, t:Date.now() }); }
    else list.push(Object.assign(s, { t:Date.now() }));
    count++;
  }
  let removed = 0, out = list;
  if (replace && count){ out = list.filter(s => seen.has(s.id)); removed = list.length - out.length; }
  out.sort((a, b) => a.id.localeCompare(b.id));
  return { list:out, count, removed };
}
