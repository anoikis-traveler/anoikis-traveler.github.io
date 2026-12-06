/* =====================================================================
   ANOIKIS TRAVELER · WIDGET « WH RESIDENTS » (sur la carte principale)
   Reprend la page v2/wh-residents : qui vit dans un trou de ver, d'après
   un an de killmails (fichier residents.json, mis à jour chaque lundi).
   - suit le système sélectionné (carte de chaîne ou galaxie), sinon le vôtre
   - recherche : J-code, id de système, corporation ou alliance
   - « Certify » : même file d'attente que la page V2 (la carte V2 la reprend)
   Les alliances sont lues en direct chez CCP (ESI).
   ===================================================================== */
(function(){
  'use strict';
  const box = document.querySelector('[data-wid="residents"]');
  if (!box) return;
  const $ = s => box.querySelector(s);
  const out = $('#rwOut'), asof = $('#rwAsof'), q = $('#rwQ'), follow = $('#rwFollow'), full = $('#rwFull');
  const ESI = 'https://esi.evetech.net/latest';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const LABEL = ['Recurring', 'Possible', 'Likely'], CLS = ['rec', 'pos', 'lik'];
  // emplacement des données : la carte peut être servie depuis /map/ (site complet) ou depuis la racine (kit)
  const DATA_URLS = ['../v2/wh-residents/data/residents.json', 'v2/wh-residents/data/residents.json', '/v2/wh-residents/data/residents.json'];
  let DATA = null, BASE = '', loading = null, CORPS = null;
  const names = new Map(), corpInfo = new Map(), ally = new Map();
  const G = () => window.AnoikisGalaxy || null, Bg = () => window.AnoikisBridge || null;
  const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

  /* ---------- Données ---------- */
  function loadData(){
    if (DATA) return Promise.resolve(DATA);
    if (loading) return loading;
    asof.textContent = 'Loading residency data…';
    loading = (async () => {
      for (const u of DATA_URLS){
        try{ const r = await fetch(u); if (!r.ok) continue; DATA = await r.json(); BASE = u.replace(/data\/residents\.json$/, ''); break; }catch(e){}
      }
      if (!DATA){ asof.textContent = 'Residency data not found next to this map.'; throw new Error('no data'); }
      CORPS = new Map();
      for (const rows of Object.values(DATA.systems)) for (const x of rows){ const c = CORPS.get(x[0]) || CORPS.set(x[0], { id:x[0], name:x[1], n:0 }).get(x[0]); c.n++; if (x[1] && !c.name) c.name = x[1]; }
      asof.innerHTML = `Killmails ${esc(DATA.span[0])} → ${esc(DATA.span[1])} · updated ${esc(DATA.generated)} · ${fmt(Object.keys(DATA.systems).length)} rated holes`;
      full.href = 'wh-residents/';   // page native v3 (07/12), plus la v2
      if (!document.getElementById('rwCorpList')){ const dl = document.createElement('datalist'); dl.id = 'rwCorpList';
        dl.innerHTML = [...CORPS.values()].filter(c => c.name).sort((a, b) => b.n - a.n).slice(0, 3000).map(c => `<option value="${esc(c.name)}">`).join(''); box.appendChild(dl); }
      return DATA;
    })();
    return loading;
  }
  const post = async (path, body) => { const r = await fetch(ESI + path, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) }); if (!r.ok) throw new Error('ESI ' + r.status); return r.json(); };
  async function nameMany(ids){
    const need = [...new Set(ids)].filter(i => i && !names.has(i));
    for (let i = 0; i < need.length; i += 900){ const part = need.slice(i, i + 900);
      try{ for (const x of await post('/universe/names/', part)) names.set(x.id, x.name); }catch(e){ for (const id of part){ try{ for (const x of await post('/universe/names/', [id])) names.set(x.id, x.name); }catch(_){} } } }
  }
  async function resolveAlliances(ids, redraw){
    const todo = [...new Set(ids)].filter(id => !corpInfo.has(id)); let i = 0;
    await Promise.all(Array.from({ length:6 }, async () => { while (i < todo.length){ const id = todo[i++];
      try{ const r = await fetch(`${ESI}/corporations/${id}/`); if (r.ok){ const j = await r.json(); corpInfo.set(id, { aid:j.alliance_id || 0, ticker:j.ticker }); } else corpInfo.set(id, { gone:true }); }catch(e){ corpInfo.set(id, { off:true }); } } }));
    const aids = [...new Set([...corpInfo.values()].map(c => c.aid).filter(a => a && !ally.has(a)))];
    if (aids.length){ try{ await nameMany(aids); }catch(e){} for (const a of aids) ally.set(a, { name:names.get(a) || 'alliance ' + a }); }
    redraw();
  }
  const corpName = id => (CORPS && CORPS.get(id) && CORPS.get(id).name) || names.get(id) || 'corporation ' + id;
  const sysName = id => (G() && G().nameOf(id)) || names.get(Number(id)) || 'system ' + id;
  const allianceTxt = id => { const c = corpInfo.get(id); if (!c) return '<span class="dim">alliance…</span>'; if (c.off) return '<span class="dim">alliance: offline</span>'; if (c.gone) return '<span class="dim">closed corporation?</span>';
    if (!c.aid) return '<span class="dim">no alliance</span>'; const a = ally.get(c.aid); return `<a href="https://zkillboard.com/alliance/${c.aid}/" target="_blank" rel="noopener">${esc(a ? a.name : 'alliance ' + c.aid)}</a>`; };

  /* ---------- Certification (même file que la page V2) ---------- */
  const KCERT = 'whmap.reg.holders.cert', KHOLD = 'whmap.reg.holders';
  const lj = (k, d) => { try{ const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; }catch(e){ return d; } };
  function isCert(sys, kind, id){
    let v = null; for (const o of lj(KCERT, [])) if (String(o.sys) === String(sys) && o.h.id === id && o.h.kind === kind) v = o.op === 'add';
    if (v !== null) return v;
    const r = lj(KHOLD, {})[String(sys)], hs = !r ? [] : Array.isArray(r.holders) && r.holders.length ? r.holders : r.holder ? [r.holder] : [];
    return hs.some(h => h.id === id && h.kind === kind);
  }
  function setCert(sys, sn, kind, id, name, on){
    const qq = lj(KCERT, []).filter(o => !(String(o.sys) === String(sys) && o.h.id === id && o.h.kind === kind));
    qq.push({ sys:String(sys), sn:sn || '', op:on ? 'add' : 'remove', h:{ id, name, kind }, t:Date.now() });
    try{ localStorage.setItem(KCERT, JSON.stringify(qq)); }catch(e){}
    const b = Bg(); if (b) b.toast(on ? `${name}: certified as resident of ${sn || sys}` : `${name}: certification removed`);
  }

  function certifiedHere(sys){
    const rows = [];
    for (const o of lj(KCERT, [])) if (String(o.sys) === String(sys) && !rows.some(r => r.id === o.h.id && r.kind === o.h.kind)) rows.push(o.h);
    const r = lj(KHOLD, {})[String(sys)], hs = !r ? [] : Array.isArray(r.holders) && r.holders.length ? r.holders : r.holder ? [r.holder] : [];
    for (const x of hs) if (!rows.some(y => y.id === x.id && y.kind === x.kind)) rows.push(x);
    return rows.filter(x => isCert(sys, x.kind, x.id));
  }
  const seenBlock = sys => { const list = certifiedHere(sys);
    return `<div class="rw-seen"><div class="rw-sh">Seen living here <span class="dim">· your own report</span></div>
      ${list.length ? list.map(x => `<div class="rw-si"><span class="bd ok">✓ ${x.kind === 'alliance' ? 'Alliance' : 'Corp'}</span><b>${esc(x.name)}</b><button type="button" class="small" data-undo="${x.kind}|${x.id}" title="Remove">✕</button></div>`).join('') : ''}
      <form class="rw-form rw-add" data-add="${sys}"><input list="rwCorpList" placeholder="Corporation or alliance (name as in EVE)" spellcheck="false" aria-label="Corporation or alliance you saw living here"><button type="submit">Add</button></form></div>`; };
  async function resolveWho(who){
    const low = who.toLowerCase();
    if (CORPS) for (const c of CORPS.values()) if (c.name && c.name.toLowerCase() === low) return { kind:'corporation', id:c.id, name:c.name };
    for (const [aid, a] of ally) if (a.name && a.name.toLowerCase() === low) return { kind:'alliance', id:aid, name:a.name };
    let r; try{ r = await post('/universe/ids/', [who]); }catch(e){ throw new Error('Cannot reach CCP to check this name right now'); }
    const a = (r.alliances || [])[0], c = (r.corporations || [])[0];
    if (a) return { kind:'alliance', ...a }; if (c) return { kind:'corporation', ...c };
    throw new Error('EVE knows no corporation or alliance called “' + who + '” (exact name)');
  }
  function bindSeen(sys, sn, redraw){
    out.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.undo.split('|'); const x = certifiedHere(sys).find(y => y.kind === k && String(y.id) === i); setCert(sys, sn, k, Number(i), x ? x.name : '', false); redraw(); });
    const f = out.querySelector('[data-add]'); if (!f) return;
    f.onsubmit = async e => { e.preventDefault(); const inp = f.querySelector('input'), who = inp.value.trim(); if (!who) return;
      try{ const x = await resolveWho(who); setCert(sys, sn, x.kind, x.id, x.name, true); inp.value = ''; redraw(); }
      catch(err){ const b = Bg(); if (b) b.toast(err.message, true); } };
  }

  /* ---------- Vues ---------- */
  let current = null;   // { kind:'sys'|'corp'|'ally', id, name }
  function showSystem(id, sn){
    current = { kind:'sys', id:Number(id), name:sn };
    const rows = DATA.systems[String(id)] || [], tot = DATA.sysKills[String(id)] || 0;
    const head = `<div class="rw-h"><b>${esc(sn || sysName(id))}</b><span class="rw-links"><a href="https://zkillboard.com/system/${id}/" target="_blank" rel="noopener">zKill</a><a href="https://anoik.is/systems/${esc(sn || '')}" target="_blank" rel="noopener">Anoik.is</a></span></div>`;
    if (!rows.length){
      out.innerHTML = head + `<div class="rw-v ${tot ? 'fair' : 'none'}"><b>${tot ? 'No resident identified' : 'No data on this system'}</b><span>${tot ? `${fmt(tot)} killmails over the year, but no corporation active enough to look like a resident. Probably empty, or very quiet.` : 'Not in the analysis: not a classic wormhole (Thera, Drifter, k-space) or no killmail in a year.'}</span></div>` + seenBlock(id);
      const redraw = () => { if (current && current.kind === 'sys' && current.id === Number(id)) showSystem(id, sn); };
      bindSeen(id, sn || sysName(id), redraw);
      return; }
    const best = Math.max(...rows.map(r => r[10])), base = rows.filter(r => r[10] >= 1), last = (base.length ? base : rows).map(r => r[7]).sort().pop();
    const quiet = dayDiff(last, DATA.span[1]), stale = best >= 1 && quiet > 60;
    const v = stale ? ['fair', `${best === 2 ? 'Was inhabited' : 'Possibly was inhabited'} · silent ${quiet} d`] : best === 2 ? ['good', 'Very probably inhabited'] : best === 1 ? ['fair', 'Possibly inhabited'] : ['fair', 'Visitors, no clear resident'];
    const draw = () => {
      if (!current || current.kind !== 'sys' || current.id !== Number(id)) return;
      const ai = out.querySelector('[data-add] input'), keep = ai ? ai.value : '', foc = ai && document.activeElement === ai;
      out.innerHTML = head + `<div class="rw-v ${v[0]}"><b>${v[1]}</b><span>Last resident activity <b>${esc(last)}</b> · ${quiet <= 0 ? 'last day of the data' : quiet + ' d before the data ends'}${tot ? ` · ${fmt(tot)} killmails` : ''}</span></div>
        <div class="rw-list">${rows.map((r, k) => `
          <details class="rw-c"${k === 0 ? ' open' : ''}>
            <summary><span class="bd ${CLS[r[10]]}">${LABEL[r[10]]}</span><b class="rw-n">${esc(r[1] || corpName(r[0]))}</b><span class="rw-ix" title="Residency index, 0 to 100"><i style="width:${Math.max(4, Math.min(100, r[8]))}%"></i><em>${r[8].toFixed(0)}</em></span></summary>
            <div class="rw-d">
              <div class="rw-al">${allianceTxt(r[0])} · seen <b>${esc(r[7])}</b></div>
              <dl class="kv"><dt>Killmails</dt><dd>${fmt(r[2])}</dd><dt>Pilots</dt><dd>${fmt(r[3])}</dd><dt>Days · months</dt><dd>${r[4]} · ${r[5]}</dd><dt>Evidence</dt><dd>${r[9].toFixed(0)} / 100</dd>${r[11] ? `<dt>With</dt><dd>${esc(r[11])}</dd>` : ''}</dl>
              <div class="row">${certBtn(id, 'corporation', r[0], r[1] || corpName(r[0]))}${(() => { const c = corpInfo.get(r[0]); return c && c.aid ? certBtn(id, 'alliance', c.aid, (ally.get(c.aid) || {}).name || 'alliance ' + c.aid) : ''; })()}<a class="rw-zk" href="https://zkillboard.com/corporation/${r[0]}/" target="_blank" rel="noopener">zKill ↗</a></div>
            </div>
          </details>`).join('')}</div>
        <p class="note">Ratings are evidence from a year of killmails, not proof: a quiet resident leaves no killmail.</p>` + seenBlock(id);
      bindCert(sn || sysName(id), draw); bindSeen(id, sn || sysName(id), draw);
      const ni = out.querySelector('[data-add] input'); if (ni && keep){ ni.value = keep; } if (ni && foc) ni.focus();
    };
    draw(); resolveAlliances(rows.map(r => r[0]), draw);
    nameMany(rows.filter(r => !r[1]).map(r => r[0])).then(draw).catch(() => {});
  }
  const certBtn = (sys, kind, id, name) => { const on = isCert(sys, kind, id);
    return `<button type="button" class="small${on ? ' primary' : ''}" data-cert="${sys}|${kind}|${id}" data-cname="${esc(name)}" title="${on ? 'Certified: click to remove' : 'You know they live here: certify ' + esc(name)}">${on ? '✓ Certified' : 'Certify'}${kind === 'alliance' ? ' alliance' : ''}</button>`; };
  function bindCert(sn, redraw){
    out.querySelectorAll('[data-cert]').forEach(b => b.onclick = e => { e.preventDefault();
      const [sy, k, i] = b.dataset.cert.split('|'); setCert(sy, sn || sysName(sy), k, Number(i), b.dataset.cname, !isCert(sy, k, Number(i))); redraw(); });
  }
  function showWhere(title, sub, list, kindForCert, idForCert, nameForCert){
    const draw = () => {
      out.innerHTML = `<div class="rw-h"><b>${esc(title)}</b><span class="rw-links">${sub}</span></div>
        ${list.length ? `<div class="rw-where">${list.map(({ sy, r }) => `<button type="button" class="rw-w" data-sys="${sy}"><span class="bd ${CLS[r[10]]}">${LABEL[r[10]]}</span><b>${esc(sysName(sy))}</b><em>${r[8].toFixed(0)}</em><small>${esc(r[7])}</small></button>`).join('')}</div>`
          : '<div class="rw-v none"><b>No wormhole found</b><span>No clear presence in a classic wormhole over the last year of killmails.</span></div>'}`;
      out.querySelectorAll('[data-sys]').forEach(b => b.onclick = () => { follow.checked = false; showSystem(Number(b.dataset.sys), sysName(b.dataset.sys)); });
    };
    draw(); nameMany(list.map(x => x.sy)).then(draw).catch(() => {});
  }
  function showCorp(id){
    current = { kind:'corp', id };
    const list = []; for (const [sy, rows] of Object.entries(DATA.systems)) for (const r of rows) if (r[0] === id) list.push({ sy:Number(sy), r });
    list.sort((a, b) => b.r[10] - a.r[10] || b.r[8] - a.r[8]);
    showWhere(corpName(id), `<a href="https://zkillboard.com/corporation/${id}/" target="_blank" rel="noopener">zKill</a>${list.length} hole${list.length > 1 ? 's' : ''}`, list);
  }
  async function showAlliance(aid, an){
    current = { kind:'ally', id:aid };
    out.innerHTML = '<p class="dim">Reading the alliance’s corporations…</p>';
    let ids = []; try{ const r = await fetch(`${ESI}/alliances/${aid}/corporations/`); if (r.ok) ids = await r.json(); }catch(e){}
    const set = new Set(ids), list = [];
    for (const [sy, rows] of Object.entries(DATA.systems)) for (const r of rows) if (set.has(r[0])) list.push({ sy:Number(sy), r });
    list.sort((a, b) => b.r[10] - a.r[10] || b.r[8] - a.r[8]);
    showWhere(an + ' (alliance)', `<a href="https://zkillboard.com/alliance/${aid}/" target="_blank" rel="noopener">zKill</a>${ids.length} corps`, list);
  }
  /* ---------- Liste des WH habités (likely / possible) avec certification directe ---------- */
  let listMin = 2, listTerm = '';
  function wListRows(){
    const rows = [];
    for (const sy in DATA.systems){ const rs = DATA.systems[sy]; let best = 0, top = rs[0]; for (const r of rs) if (r[10] > best){ best = r[10]; top = r; } if (best < listMin) continue; rows.push({ sy:Number(sy), best, top }); }
    rows.sort((a, b) => b.best - a.best || b.top[8] - a.top[8]);
    const t = listTerm.trim().toLowerCase();
    return t ? rows.filter(r => sysName(r.sy).toLowerCase().includes(t) || String(r.top[1] || corpName(r.top[0])).toLowerCase().includes(t)) : rows;
  }
  function showList(){
    current = { kind:'list' };
    const draw = () => {
      if (!current || current.kind !== 'list') return;
      const ai = out.querySelector('.rw-lq'), keep = ai ? ai.value : listTerm, foc = ai && document.activeElement === ai;
      const rows = wListRows(), shown = rows.slice(0, 400);
      out.innerHTML = `<div class="rw-lh"><span class="rw-seg" role="group" aria-label="Rating"><button type="button" data-lm="2"${listMin === 2 ? ' class="on"' : ''}>Likely</button><button type="button" data-lm="1"${listMin === 1 ? ' class="on"' : ''}>+ Poss.</button></span><input class="rw-lq" placeholder="Filter…" spellcheck="false" aria-label="Filter the list" value="${esc(keep)}"></div>
        <div class="rw-llist">${shown.map(r => `<div class="rw-lrow"><a href="#" class="rw-ls" data-sys="${r.sy}" title="Open ${esc(sysName(r.sy))}"><span class="bd ${CLS[r.best]}">${LABEL[r.best]}</span><b>${esc(sysName(r.sy))}</b><small>${esc(r.top[1] || corpName(r.top[0]))}</small></a>${certBtn(r.sy, 'corporation', r.top[0], r.top[1] || corpName(r.top[0]))}</div>`).join('') || '<div class="rw-v none"><b>Nothing matches</b></div>'}</div>
        <p class="note">${rows.length} inhabited hole${rows.length > 1 ? 's' : ''}${rows.length > shown.length ? ` · first ${shown.length}` : ''}. “Certify” validates the top resident; open a hole for the others.</p>`;
      out.querySelectorAll('[data-lm]').forEach(b => b.onclick = () => { listMin = Number(b.dataset.lm); draw(); });
      out.querySelectorAll('[data-sys]').forEach(a => a.onclick = e => { e.preventDefault(); follow.checked = false; showSystem(Number(a.dataset.sys), sysName(a.dataset.sys)); });
      bindCert(null, draw);
      const lq = out.querySelector('.rw-lq'); if (lq){ lq.oninput = () => { listTerm = lq.value; draw(); }; if (foc){ lq.focus(); lq.setSelectionRange(lq.value.length, lq.value.length); } }
      const missN = shown.map(r => r.sy).filter(id => !names.has(id)); if (missN.length) nameMany(missN).then(draw).catch(() => {});
      const missA = [...new Set(shown.map(r => r.top[0]))].filter(id => !corpInfo.has(id)); if (missA.length) resolveAlliances(missA, draw);
    };
    draw();
  }

  async function search(text){
    text = String(text || '').trim(); if (!text) return;
    try{ await loadData(); }catch(e){ return; }
    out.innerHTML = '<p class="dim">Searching…</p>';
    const low = text.toLowerCase();
    const gid = /^j\d{6}$/i.test(text) || /^thera$/i.test(text) ? G() && G().idOf(text) : /^3100\d{4}$/.test(text) ? Number(text) : null;
    if (gid) return showSystem(gid, (G() && G().nameOf(gid)) || text.toUpperCase());
    if (/^j\d{6}$/i.test(text)){
      try{ const r = await post('/universe/ids/', [text.toUpperCase()]), s = (r.systems || [])[0]; if (s){ names.set(s.id, s.name); return showSystem(s.id, s.name); } }catch(e){}
      const demo = Bg() && Object.values(Bg().chain() || {}).some(n => n && String(n.name).toUpperCase() === text.toUpperCase());
      out.innerHTML = demo ? `<div class="rw-v none"><b>Demo system</b><span>${esc(text.toUpperCase())} exists only on the demo map, not in EVE, so nobody can be recorded there. Try a real wormhole, for example J114026.</span></div>`
        : `<div class="rw-v none"><b>Unknown system</b><span>EVE knows no system called ${esc(text.toUpperCase())}, or CCP cannot be reached right now.</span></div>`; return;
    }
    const hits = [...CORPS.values()].filter(c => c.name && c.name.toLowerCase().includes(low)).sort((a, b) => (b.name.toLowerCase() === low) - (a.name.toLowerCase() === low) || b.n - a.n);
    if (!(hits.length && hits[0].name.toLowerCase() === low)){
      try{ const r = await post('/universe/ids/', [text]); if ((r.alliances || [])[0]) return showAlliance(r.alliances[0].id, r.alliances[0].name); }catch(e){}
    }
    if (!hits.length){ out.innerHTML = `<div class="rw-v none"><b>Nothing found</b><span>Type a J-code, a corporation (part of its name) or the exact name of an alliance.</span></div>`; return; }
    if (hits.length === 1 || hits[0].name.toLowerCase() === low) return showCorp(hits[0].id);
    current = { kind:'pick' };
    out.innerHTML = `<div class="rw-h"><b>${hits.length} corporations match</b></div><div class="rw-where">${hits.slice(0, 30).map(c => `<button type="button" class="rw-w" data-corp="${c.id}"><b>${esc(c.name)}</b><em>${c.n}</em><small>holes</small></button>`).join('')}</div>`;
    out.querySelectorAll('[data-corp]').forEach(b => b.onclick = () => showCorp(Number(b.dataset.corp)));
  }

  /* ---------- Suivre la sélection ---------- */
  const isWH = n => n && (/^J\d{6}$/i.test(n.name || '') || /^thera$/i.test(n.name || ''));
  let lastKey = '';
  function target(){
    const g = G(), b = Bg();
    if (g && g.on() && g.selected()) return { id:g.selected().id, name:g.selected().name, from:'galaxy' };
    const s = b && b.selected(); if (s && isWH(s)) return { id:(g && g.idOf(s.name)) || null, name:s.name, from:'selection' };
    const c = b && b.current(); if (c && isWH(c)) return { id:(g && g.idOf(c.name)) || null, name:c.name, from:'you' };
    return null;
  }
  async function tick(){
    if (!follow.checked || box.hidden || box.classList.contains('folded')) return;
    const t = target(), key = t ? t.name : '';
    if (key === lastKey) return; lastKey = key;
    $('#rwSrc').textContent = t ? (t.from === 'you' ? '◉ you' : '◎ sel.') : '';
    $('#rwSrc').title = t ? (t.from === 'you' ? 'Showing the system you are in' : 'Showing the selected system') : '';
    if (!t){ current = null; out.innerHTML = '<div class="rw-v none"><b>Select a wormhole</b><span>Click a J-system on the chain map or in the galaxy, or search above — or see the <a href="#" id="rwShowList">inhabited list</a> to certify residents directly.</span></div>'; const sl = $('#rwShowList'); if (sl) sl.onclick = async ev => { ev.preventDefault(); follow.checked = false; lastKey = ''; try{ await loadData(); showList(); }catch(e){} }; return; }
    try{ await loadData(); }catch(e){ return; }
    if (t.id) showSystem(t.id, t.name); else search(t.name);
  }
  $('#rwForm').addEventListener('submit', e => { e.preventDefault(); follow.checked = false; lastKey = ''; $('#rwSrc').textContent = ''; search(q.value); });
  const listBtn = $('#rwListBtn'); if (listBtn) listBtn.addEventListener('click', async () => { follow.checked = false; lastKey = ''; $('#rwSrc').textContent = ''; try{ await loadData(); showList(); }catch(e){} });
  follow.addEventListener('change', () => { lastKey = '__'; tick(); });
  // se recharge quand le widget est déplié
  new MutationObserver(() => { lastKey = '__'; tick(); }).observe(box, { attributes:true, attributeFilter:['class', 'hidden'] });
  addEventListener('storage', e => { if (e.key !== KCERT || !current) return; if (current.kind === 'sys') showSystem(current.id, current.name); else if (current.kind === 'list') showList(); });
  setInterval(tick, 900);
  tick();
})();
