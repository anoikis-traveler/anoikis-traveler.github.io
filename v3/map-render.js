/* Anoikis Traveler · Map v3 · map-render.js
   Connection lifetime, drawing (2D and 3D), drag/zoom, selection, path finding.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';
/* Couleur de sécurité d'une liaison (vert / orange / rouge ne servent qu'à ça) :
   k-space ↔ k-space : la plus basse des deux (HS↔HS vert, LS↔HS/LS orange, 0.0 ou Pochven ↔ tout rouge) ;
   sortie W-space ↔ k-space (Thera compris) : sécurité de la sortie ; Turnur ↔ k-space : sécurité de la sortie aussi (comme Thera). */
const LINK_SEC = { HS:0, LS:1, NS:2, POCH:2 }, TURNUR_ID = '30002086';
const linkSec = l => {
  let x = LINK_SEC[map.nodes[l.a]?.cls], y = LINK_SEC[map.nodes[l.b]?.cls];
  if (String(l.a) === TURNUR_ID && y != null) x = null;
  if (String(l.b) === TURNUR_ID && x != null) y = null;
  return x == null && y == null ? '' : ' s-' + ['hs', 'ls', 'ns'][Math.max(x ?? -1, y ?? -1)];
};


/* =========================================================
   Calculs : fin de vie et masse
   ========================================================= */
/* Fin de vie d'une connexion d'après ce qui est renseigné (EOL coché, code du trou, EVE-Scout) ; null = inconnue, jamais supprimée seule.
   Une fois dépassée : affichage « EXPIRED » pendant LINK_GRACE, puis suppression automatique (sweepExpired). */
const LINK_GRACE = 30 * 60e3;
function linkDeadline(l){
  if (!l || l.type === 'gate') return null;
  if (l.src === 'eve-scout') return l.expires || null;
  const d = [], t = typeInfo(l.wh);
  if (l.eol && l.eolAt) d.push(l.eolAt + 4 * 3600e3);
  // durée lue dans Show info (< 1 day, < 4 h, < 1 h), saisie sur la connexion ou reportée depuis sa signature
  const lh = SIG_LIFE_H[l.life]; if (lh && l.lifeT) d.push(l.lifeT + lh * 3600e3);
  if (t && t.life && l.created) d.push(l.created + t.life * 3600e3);
  // sans durée connue (K162, code inconnu) : aucun trou de ver ne vit plus longtemps que le plus long type du catalogue (48 h)
  if (!d.length && l.created){ const mx = maxWhLife(); if (mx) d.push(l.created + mx * 3600e3); }
  return d.length ? Math.min(...d) : null;
}
let maxWhLifeH = 0;
function maxWhLife(){
  if (!maxWhLifeH){ for (const c in whData.types || {}){ const h = Number(whData.types[c] && whData.types[c].life) || 0; if (h > maxWhLifeH && h <= 72) maxWhLifeH = h; } }
  return maxWhLifeH || 48;
}
function linkExpired(l){ const d = linkDeadline(l); return d != null && Date.now() >= d ? { since:Date.now() - d, left:d + LINK_GRACE - Date.now() } : null; }
/* Un système qui n'a plus aucune connexion quitte la carte (sauf Thera / Turnur et un système où se trouve un pilote) */
function pruneIfAlone(id){
  const n = map.nodes[id]; if (!n || HUB_IDS.includes(Number(id))) return;
  if (linksArr().some(x => String(x.a) === String(id) || String(x.b) === String(id))) return;
  if (String(id) === String(me.current) || activePilots().some(p => p.live && String(p.sys) === String(id))) return;
  put(`nodes/${id}`, null);
  if (sel && sel.kind === 'node' && String(sel.id) === String(id)){ sel = null; lastSelKey = ''; }
}
/* Vue globale (persos du propriétaire du site, lecture seule) : les connexions expirées des cartes affichées sont aussi retirées,
   directement sur chaque carte ; une écriture refusée par le serveur est réessayée au plus toutes les 10 min, sans message. */
const ovSweepTried = new Map();
function sweepOverview(){
  if (!overview || demoMode || !isSiteChar()) return;
  const now = Date.now();
  for (const [o, m] of overview.maps){
    for (const id in (m && m.links) || {}){
      const l = m.links[id]; if (!l || l.src === 'eve-scout') continue;
      const ex = linkExpired(l); if (!ex || ex.left > 0) continue;
      const k = o + '/' + id; if (now - (ovSweepTried.get(k) || 0) < 10 * 60e3) continue;
      ovSweepTried.set(k, now);
      ovDropLink(o, m, l).catch(() => {});
    }
  }
}
async function ovDropLink(o, m, l){
  const base = `maps/${o}/data`, A = m.nodes && m.nodes[l.a], B = m.nodes && m.nodes[l.b];
  await fbReq('DELETE', `${base}/links/${l.id}`);
  fbReq('PUT', `${base}/dellog/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, { t:Date.now(), who:'Expired (automatic)', whoId:'', kind:'link',
    a:A ? A.name : String(l.a), b:B ? B.name : String(l.b), type:l.type || 'wh', wh:l.wh || '', size:l.size || '', age:l.created ? Math.round((Date.now() - l.created) / 60000) : null }).catch(() => {});
  if (m.links) delete m.links[l.id];
  const pilotAt = sid => Object.values(m.pilots || {}).some(p => p && Date.now() - (p.t || 0) < 3 * 60000 && (String(p.sys) === sid || Object.values(p.alts || {}).some(a => a && String(a.sys) === sid)));
  for (const nid of [String(l.a), String(l.b)]){
    if (!m.nodes || !m.nodes[nid] || HUB_IDS.includes(Number(nid))) continue;
    if (Object.values(m.links || {}).some(x => x && (String(x.a) === nid || String(x.b) === nid)) || pilotAt(nid)) continue;
    await fbReq('DELETE', `${base}/nodes/${nid}`).catch(() => {});
  }
  if (overview) queueOverviewRefresh(overview, o);
}
function sweepExpired(){
  if (overview){ sweepOverview(); return; }
  if (!canEdit() || demoMode) return;
  if (shared() && !$('#syncState').classList.contains('on')) return;   // données du serveur pas encore là
  for (const l of linksArr()){
    if (l.src === 'eve-scout') continue;   // gérées par syncHubLinks
    const ex = linkExpired(l); if (!ex || ex.left > 0) continue;
    if (!map.links[l.id]) continue;
    logRemoval('link', { ...linkInfo(l), who:'Expired (automatic)', whoId:'' });
    put(`links/${l.id}`, null);
    if (sel && sel.kind === 'link' && sel.id === l.id){ sel = null; lastSelKey = ''; }
    pruneIfAlone(l.a); pruneIfAlone(l.b);
  }
  sweepSigs();
}
function lifeInfo(l){
  const ex = linkExpired(l);
  if (ex) return { label:'EXPIRED · removed in ' + fmtDur(Math.max(0, ex.left / 60000)), remain:0, eol:true, expired:true, left:ex.left };
  const now = Date.now(), t = typeInfo(l.wh);
  const ageMin = l.created ? (now - l.created) / 60000 : null;
  if (l.src === 'eve-scout' && l.expires){
    const remain = (l.expires - now) / 60000;
    return { label:(remain < 240 ? 'EOL ' : '') + '≤ ' + fmtDur(remain), remain, eol:remain < 240 };
  }
  const lh = SIG_LIFE_H[l.life], lifeLeft = lh && l.lifeT ? (l.lifeT + lh * 3600e3 - now) / 60000 : null;
  if (l.eol){
    const since = l.eolAt || now;
    const remain = Math.min(240 - (now - since) / 60000, lifeLeft == null ? Infinity : lifeLeft);
    return { label:'EOL ≤ ' + fmtDur(remain), remain, eol:true };
  }
  if (lifeLeft != null){
    const remain = t && t.life && ageMin != null ? Math.min(lifeLeft, t.life * 60 - ageMin) : lifeLeft;
    return { label:'≤ ' + fmtDur(remain), remain, eol:false };
  }
  if (t && t.life && ageMin != null){
    const remain = t.life * 60 - ageMin;
    return { label:'≤ ' + fmtDur(remain), remain, eol:false };
  }
  return ageMin != null ? { label:'âge ' + fmtDur(ageMin), remain:null, eol:false } : null;
}
function massEstimate(l){
  const t = typeInfo(l.wh);
  if (!t || !t.total) return null;
  const used = (l.passes || []).reduce((s, p) => s + (Number(p.mass) || 0), 0);
  const tMin = t.total * 0.9, tMax = t.total * 1.1;
  let lo = tMin - used, hi = tMax - used;
  const st = { fresh:[0.5, 1], reduced:[0.1, 0.5], critical:[0, 0.1] }[l.mass] || [0, 1];
  const sLo = st[0] * tMin, sHi = st[1] * tMax;
  let a = Math.max(lo, sLo), b = Math.min(hi, sHi);
  if (a > b){ a = sLo; b = sHi; }
  return { total:t.total, jump:t.jump, used, lo:Math.max(0, a), hi:Math.max(0, b) };
}

/* =========================================================
   Rendu de la carte
   ========================================================= */
const svgNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, parent){ const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function applyView(){ $('#vp').setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`); }
function activePilots(){
  const now = srvNow(), out = [];
  // Vos propres personnages (principal + suivis) ne doivent apparaître qu'une fois : dans votre liste
  const mine = new Set([tok && tok.charId, ...(canMulti() ? alts.map(a => a.charId) : [])].filter(Boolean).map(String));
  const seen = new Set(mine);
  // les personnages qui publient eux-mêmes leur position passent avant ceux suivis par un autre onglet
  for (const id in map.pilots){ const m = /^eve-(\d+)$/.exec(id); if (m && !mine.has(m[1]) && map.pilots[id]) seen.add(m[1]); }
  for (const id in map.pilots){
    const p = map.pilots[id]; if (!p) continue;
    if (fb && String(id) === String(fb.uid)) continue;
    const m = /^eve-(\d+)$/.exec(id);
    if (m && mine.has(m[1])) continue;
    const age = now - (p.t || 0);
    if (age > 24 * 3600e3 && !demoMode) continue;             // au-delà de 24 h on n'affiche plus
    const fresh = demoMode || age < 3 * 60000;                // onglet fermé depuis plus de 3 min = déconnecté
    // green = map open (news less than 3 min old) · EVE logo = character connected in the game
    const why = fresh ? '' : `Map not open (last news ${fmtDur(age / 60000)} ago)`;
    out.push(Object.assign({ id }, p, { alts:undefined, live:fresh, ingame:!!p.online && fresh, why }));
    if (p.alts) for (const k in p.alts){ const a = p.alts[k]; if (!a || seen.has(String(k))) continue; seen.add(String(k)); if (a) out.push({ id:id + '-' + k, name:a.name, sys:a.sys, ship:a.ship, online:!!a.online, live:fresh, ingame:!!a.online && fresh, t:p.t, altOf:p.name, why }); }
  }
  return out;
}
function mineAt(sysId){
  const names = [];
  // Sur la carte, seuls les personnages en jeu sont affichés (les déconnectés restent dans le panneau de gauche)
  if (me.current != null && String(me.current) === String(sysId) && (tok || demoMode)) names.push({ name:tok ? tok.charName : 'You', live:true });
  if (canMulti()) for (const a of myAltsInfo()) if (a.sys != null && String(a.sys) === String(sysId)) names.push({ name:a.name, live:true });
  return names;
}
/* Écrit des noms de pilotes colorés (vert = en jeu, rouge = déconnecté) dans un <text> SVG */
function whoSpans(textEl, items, prefix){
  if (prefix){ const t = document.createElementNS(svgNS, 'tspan'); t.textContent = prefix; textEl.appendChild(t); }
  items.forEach((it, i) => {
    if (i){ const sep = document.createElementNS(svgNS, 'tspan'); sep.textContent = ', '; textEl.appendChild(sep); }
    const t = document.createElementNS(svgNS, 'tspan'); t.setAttribute('class', it.live ? 'live' : 'dead'); t.textContent = it.name; textEl.appendChild(t);
  });
}
function renderAll(){ renderPostits(); renderNav(); render(); renderLog(); renderProbers(); if ($('#access').classList.contains('open')) renderDelLog(); renderPilot(); renderPilots(); renderExits(); renderKillAlarms(); renderHubCard(); clearTimeout(hubSyncT); hubSyncT = setTimeout(syncHubLinks, 1500); }
// Breadth-first spanning forest. Count leaf slots bottom-up so cousins never share a row.
function chainLayout(ids,links,root){
  const adj=new Map(ids.map(id=>[id,[]])), visited=new Set(), result=new Map();
  for(const l of links){
    const a=String(l.a), b=String(l.b);
    if(adj.has(a)&&adj.has(b)){ adj.get(a).push(b); adj.get(b).push(a); }
  }
  let row=0;
  for(const id of [String(root),...ids]){
    if(!adj.has(id)||visited.has(id)) continue;
    const queue=[{id,depth:0,children:[],row}];
    visited.add(id);
    for(const node of queue){
      for(const next of adj.get(node.id)){
        if(visited.has(next)) continue;
        visited.add(next);
        const child={id:next,depth:node.depth+1,children:[]};
        node.children.push(child); queue.push(child);
      }
    }
    for(let i=queue.length-1;i>=0;i--){
      const node=queue[i];
      node.slots=node.children.reduce((sum,c)=>sum+c.slots,0)||1;
    }
    for(const node of queue){
      let start=node.row;
      for(const child of node.children){child.row=start; start+=child.slots;}
      result.set(node.id,{x:node.depth*(NW+148),y:(node.row+(node.slots-1)/2)*(NH+76)});
    }
    row+=queue[0].slots+1;
  }
  return result;
}
function arrangeChain(){
  if(cfg.view==='vol'||!svg.getBoundingClientRect().width||overview) return toast('Open the 2D chain map to arrange systems.');
  if(!canEdit()) return readOnlyToast();
  const hidden=hubHidden(), ids=Object.keys(map.nodes).filter(id=>map.nodes[id]&&!hidden.has(id));
  if(ids.length<2) return toast('Add at least two systems to the map.');
  const root=sel?.kind==='node'?sel.id:me.current;
  const positions=chainLayout(ids,linksArr(),root);
  const changes=[...positions].filter(([id,p])=>map.nodes[id].x!==p.x||map.nodes[id].y!==p.y);
  if(changes.length && shared() && !confirm('Rearrange '+changes.length+' systems for everyone on this shared map?')) return;
  for(const [id,p] of changes) patch('nodes/'+id,p);
  render(); fitRoute({ids});
}
function cardStatics(parent,subtitle){
  const text=el('text',{x:14,y:66,class:'sub'},parent);
  const tokens=subtitle.split(/\b(HS|LS|NS|C13|C[1-6]|Thera|Drifter)\b/g);
  tokens.forEach((value,i)=>{
    if(!value) return;
    if(i%2===0) text.appendChild(document.createTextNode(value));
    else {
      const color=({HS:'#53e58c',LS:'#ffa247',NS:'#ff5656'})[value] || CLASS[value.toUpperCase()]?.color || 'var(--text)';
      const part=el('tspan',{fill:color},text);
      part.textContent=value==='NS'?'0.0':value;
    }
  });
  if(subtitle.length>30){ text.setAttribute('textLength',NW-28); text.setAttribute('lengthAdjust','spacingAndGlyphs'); }
}
// Keep SVG groups by stable ID. A removed system or connection releases its listeners.
const flatNodes = new Map(), flatLinks = new Map();
function finishFlatLayer(cache, seen, parents){
  for (const [id,entry] of cache) if (!seen.has(id)){
    for (const group of entry.groups) group.remove();
    cache.delete(id);
  }
  // Restore stacking order only when the data order actually changed.
  parents.forEach((parent,index)=>{
    let next=parent.firstElementChild;
    for (const id of seen){
      const group=cache.get(id).groups[index];
      if (group!==next) parent.insertBefore(group,next);
      next=group.nextElementSibling;
    }
  });
}
let flatPreview;
function render(){
  const vol = cfg.view === 'vol';
  $('#map').toggleAttribute('hidden', vol); $('#vol').toggleAttribute('hidden', !vol); $('#volHint').hidden = !vol;
  $('#btnView').textContent = vol ? 'Flat view' : '3D view';
  $('#btnView').setAttribute('aria-pressed', String(vol));
  if (vol){ renderVolume(); renderSel(); return; }
  const gl = $('#links'), gn = $('#nodes'), glab = $('#labels');
  const route = currentRoute();
  const seenNodes=new Set(), seenLinks=new Set(), links=linksArr();
  if (flatPreview){ flatPreview.remove(); flatPreview=null; }
  const pairSeen = {}, pairCount = {};
  for (const l of links){ const k = [String(l.a), String(l.b)].sort().join('|'); pairCount[k] = (pairCount[k] || 0) + 1; }
  const focusIds = new Set(sel && sel.kind === 'node' ? [sel.id, sel.second].filter(x => x != null && !HUB_IDS.includes(Number(x))).map(String) : []);
  const hidden = hubHidden();
  for (const l of links){
    const a = map.nodes[l.a], b = map.nodes[l.b];
    if (!a || !b || hidden.has(String(l.a)) || hidden.has(String(l.b))) continue;
    const pk = [String(l.a), String(l.b)].sort().join('|');
    if (pairSeen[pk] && !(sel && sel.kind === 'link' && sel.id === l.id)) continue;   // same two systems: draw once
    pairSeen[pk] = true;
    const x1 = a.x + NW/2, y1 = a.y + NH/2, x2 = b.x + NW/2, y2 = b.y + NH/2;
    const isSel = sel && sel.kind === 'link' && sel.id === l.id;
    const pl = isPairLink(l), onr = !!(route && route.links.includes(l.id));
    const expired=!!linkExpired(l);
    const cls = 'link ' + (l.type === 'gate' ? 'gate' : (l.eol ? 'eol ' : '') + l.mass) + (expired ? ' expired' : '') + (isSel ? ' sel' : '') + (pl ? ' pairlink' : '') + (onr ? ' onroute' : '') + linkSec(l);
    // trou de ver direct entre deux systèmes k-space (ex. HS → HS) : liaison en courbe
    const kk = l.type !== 'gate' && l.src !== 'eve-scout' && !isJ(a.cls) && !isJ(b.cls);
    const mx=(x1+x2)/2, my=(y1+y2)/2;
    const wide=Math.abs(x2-x1)>=NW+40 || Math.abs(y2-y1)<NH+30;
    const sx=x1+(wide?Math.sign(x2-x1)*NW/2:0), ex=x2-(wide?Math.sign(x2-x1)*NW/2:0);
    const sy=y1+(wide?0:Math.sign(y2-y1)*NH/2), ey=y2-(wide?0:Math.sign(y2-y1)*NH/2);
    const d=wide?`M${sx} ${sy} C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`:`M${sx} ${sy} C${sx} ${my} ${ex} ${my} ${ex} ${ey}`;
    const shape=(attrs,parent)=>el('path',{d,...attrs},parent);
    const scoutQuiet = l.src === 'eve-scout' && !isSel && !onr && !pl && !focusIds.has(String(l.a)) && !focusIds.has(String(l.b));
    const li = l.type !== 'gate' || l.src === 'eve-scout' ? lifeInfo(l) : null;
    const title = l.src === 'eve-scout' ? [nm(l.a) + ' ↔ ' + nm(l.b), l.wh, l.size, li && li.label, l.sigs].filter(Boolean).join(' · ') : '';
    let lines=[];
    if (l.type !== 'gate' && !scoutQuiet){
      const l1 = [], l2 = [];
      if (pairCount[pk] > 1) l1.push('×' + pairCount[pk]);

      if (l.size && l.size !== '?') l1.push(l.size);
      if (li && (li.eol || li.remain != null)) l1.push(li.label);
      const me_ = massEstimate(l); if (me_ && me_.used) l2.push('reste ≈' + fmtMkg((me_.lo + me_.hi) / 2));
      lines = [l1.join(' · '), l2.join(' · ')].filter(Boolean);
    }
    const key=JSON.stringify([x1,y1,x2,y2,cls,l.wh,l.mass,kk,scoutQuiet,title,lines,l.src,l.a,l.eol]);
    seenLinks.add(l.id);
    const old=flatLinks.get(l.id);
    if (old && old.key===key && old.groups[0].parentNode===gl) continue;
    if (old) for (const group of old.groups) group.remove();
    const strokes=el('g',{},gl), labels=el('g',{},glab);
    flatLinks.set(l.id,{key,groups:[strokes,labels]});
    if (onr) shape({ class:'routeglow', 'stroke-width':12 }, strokes);
    shape({ class:cls + (kk ? ' kk' : '') }, strokes);
    const hit = shape({ class:'link-hit' }, strokes);
    hit.dataset.link = l.id;
    hit.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); linkMenu(l.id, ev.clientX, ev.clientY); });   // clic droit : menu de la connexion
    if (title) el('title', {}, hit).textContent=title;
    // The connection code also opens link details.
    if (l.type !== 'gate' && !scoutQuiet){
      const wg = el('g', { class:'whmark' + (expired ? ' expired' : l.eol ? ' eol' : '') + (pl ? ' pairlink' : '') + (onr ? ' onroute' : ''), transform:`translate(${mx} ${my})` }, labels);
      const code=l.wh||'WH', width=Math.max(48,code.length*8+16);
      const color=expired?'var(--lk-expired)':l.eol?'var(--eol)':l.mass==='reduced'?'#ffb258':l.mass==='critical'?'var(--lk-critical)':'#8fb0d8';
      const badge=el('rect',{x:-width/2,y:-11,width,height:22,rx:6,fill:'#121e2c',stroke:color,'pointer-events':'all'},wg);
      badge.dataset.link=l.id;
      badge.addEventListener('contextmenu',ev=>{ev.preventDefault();ev.stopPropagation();linkMenu(l.id,ev.clientX,ev.clientY);});
      const wt=el('text',{y:4,'text-anchor':'middle',fill:color,'font-size':12,'font-family':'var(--mono)','pointer-events':'none'},wg);
      wt.textContent=code;
    }
    if (l.type !== 'gate' && !scoutQuiet){

      lines.forEach((txt, i) => {
        const t = el('text', { x:mx, y:my-17 - (lines.length - 1 - i) * 12, 'text-anchor':'middle', class:'lt' + (pl ? ' pairlink' : '') + (onr ? ' onroute' : ''), fill:expired ? 'var(--lk-expired)' : l.eol ? 'var(--eol)' : '#a9c1e0' }, labels);
        t.textContent = txt;
      });
    }
  }
  const pilotsBySys = {};
  for (const p of activePilots()){ if (p.live) (pilotsBySys[p.sys] = pilotsBySys[p.sys] || []).push({ name:p.name, live:true }); }
  const whEnds = new Set(), eolEnds = new Set();
  for (const l of links) if (l.type !== 'gate' && l.src !== 'eve-scout'){ whEnds.add(String(l.a)); whEnds.add(String(l.b)); if (l.eol && !linkExpired(l)){ eolEnds.add(String(l.a)); eolEnds.add(String(l.b)); } }
  for (const id in map.nodes){
    const n = map.nodes[id]; if (!n || hidden.has(String(id))) continue;
    const c = CLASS[n.cls] || CLASS['?'];
    const mine = mineAt(n.id), here = mine.length > 0;
    const ksF = killState(n.id);
    const nodeClass='node' + (here ? ' here' : '') + (ksF === 'alarm' ? ' alarm' : '') + (isSelNode(n.id) ? ' sel' : '') + (pairMode() && isSelNode(n.id) ? ' pair' : '') + (route && route.ids.includes(String(n.id)) ? ' onpath' : '');
    const transform=`translate(${n.x} ${n.y})`;
    const assets=assetsAt(n.id);
    const ws = whData.systems[n.id];
    let subtitle;
    if (HUB_IDS.includes(Number(n.id))) subtitle = `${hubConns(Number(n.id)).length} connections`;
    else if (isJ(n.cls) && ws && ws.st.length) subtitle = ws.st.map(s => `${s}→${destTxt(typeInfo(s))}`).join(' ');
    else subtitle = isJ(n.cls) ? n.region : `Security ${displaySecurity(n.sec).toFixed(1)}`;
    const line3 = [];
    const sigs = n.sigs || [];
    if (sigs.length){ const w = sigs.filter(s => /wormhole|trou de ver/i.test(s.group + ' ' + s.type)).length; line3.push(`${sigs.length} sig${w ? ` (${w} WH)` : ''}`); }
    else line3.push('0 sig');
    const k = activity.kills[n.id];
    const effect2D = ws ? ws.eff : typeof AnoikisEffects !== 'undefined' && AnoikisEffects.lookup(n.id);
    const key=JSON.stringify([n.id,n.name,n.cls,c.color,c.label,ksF,assets.map(a=>[a.name,a.n]),
      whEnds.has(String(n.id)),eolEnds.has(String(n.id)),isMark('enter',n.id),isMark('exit',n.id),
      subtitle,line3,effect2D,k?.ship_kills,k?.pod_kills,mine,pilotsBySys[n.id],document.documentElement.lang]);
    seenNodes.add(id);
    const old=flatNodes.get(id);
    if (old && old.key===key && old.groups[0].parentNode===gn){
      const g=old.groups[0];
      if(g.getAttribute('class')!==nodeClass) g.setAttribute('class',nodeClass);
      if(g.getAttribute('transform')!==transform) g.setAttribute('transform',transform);
      continue;
    }
    if(old) old.groups[0].remove();
    const g=el('g',{class:nodeClass,transform,tabindex:'0',role:'button','aria-label':`System ${n.name}`},gn);
    flatNodes.set(id,{key,groups:[g]});
    if (ksF) el('rect', { x:-9, y:-9, width:NW + 18, height:NH + 18, rx:11, class:'killaura ' + ksF }, g);
    if (here) el('rect', { x:-4, y:-4, width:NW + 8, height:NH + 8, rx:7, class:'halo' }, g);
    el('rect', { width:NW, height:NH, rx:8, class:'box' }, g);
    el('rect', { width:5, height:NH, rx:2, fill:c.color }, g);
    const nm = el('text', { x:14, y:24, class:'nm' }, g); nm.textContent = n.name;
    const cl = el('text', { x:NW - 14, y:24, 'text-anchor':'end', class:'cls', fill:c.color }, g); cl.textContent = n.cls==='NS'?'0.0':c.label;
    { const as = assets; if (as.length){ const tot = as.reduce((s, a) => s + a.n, 0); const lbl = '📦 ' + tot; const w = 14 + lbl.length * 6.6;
        const ag = el('g', { class:'assetbadge', transform:`translate(${NW - w + 6} -11)` }, g); const tt0 = el('title', {}, ag); tt0.textContent = 'Your assets here: ' + as.map(a => `${a.name} (${a.n})`).join(', ');
        el('rect', { width:w, height:17, rx:8 }, ag); const at = el('text', { x:w / 2, y:12.5, 'text-anchor':'middle' }, ag); at.textContent = lbl; } }
    // système k-space relié par un trou de ver : boule « WH » sur le coin gauche du système
    if (!isJ(n.cls) && !HUB_IDS.includes(Number(n.id)) && whEnds.has(String(n.id))){
      const wb = el('g', { class:'whmark whball' + (eolEnds.has(String(n.id)) ? ' eol' : ''), transform:'translate(-2 -2)' }, g); const tw0 = el('title', {}, wb); tw0.textContent = 'Wormhole in this system';
      el('circle', { r:20, class:'whm-glow' }, wb); el('circle', { r:15, class:'whm-ring' }, wb); el('circle', { r:9, class:'whm-core' }, wb);
      const bt = el('text', { y:4, 'text-anchor':'middle', class:'whm-t' }, wb); bt.textContent = 'WH';
    }
    { let tx = NW - 4; for (const kind of ['exit', 'enter']) if (isMark(kind, n.id)){ const w = kind === 'enter' ? 54 : 46; tx -= w + 14; const tp = el('g', { transform:`translate(${tx} ${NH - 6})` }, g); const tg = el('g', { class:'exittag mkpulse ' + kind }, tp); el('rect', { width:w, height:18, rx:4 }, tg); const tt = el('text', { x:w / 2, y:13, 'text-anchor':'middle' }, tg); tt.textContent = MARKS[kind].label; } }
    cardStatics(g,subtitle);
    el('line',{x1:14,x2:NW-14,y1:76,y2:76,stroke:'var(--line)'},g);
    const t3 = el('text', { x:14, y:94, class:'sub' }, g); t3.textContent = line3.join(' · ');
    if (effect2D && typeof AnoikisEffects !== 'undefined') whCard2D(g,n,effect2D,t3);
    else el('text',{x:14,y:46,class:'sub'},g).textContent=isJ(n.cls)?(ws?'No effect':'—'):(n.region||'');
    if (k && (k.ship_kills || k.pod_kills)){ const e = el('text', { x:NW - 14, y:46, 'text-anchor':'end', class:'act' }, g); e.textContent = `☠ ${k.ship_kills + k.pod_kills}/h`; }
    const pilotCount=mine.length+(pilotsBySys[n.id]?.length||0);
    if(pilotCount) el('text',{x:NW-14,y:94,'text-anchor':'end',class:'crew'},g).textContent='● '+pilotCount+(pilotCount===1?' pilot':' pilots');
    let labelY = -10;
    if (here){ const w = el('text', { x:NW/2, y:labelY, 'text-anchor':'middle', class:'who' }, g); whoSpans(w, mine, '▼ '); labelY -= 18; }
    if (pilotsBySys[n.id]){ const w = el('text', { x:NW/2, y:labelY, 'text-anchor':'middle', class:'who' }, g); whoSpans(w, pilotsBySys[n.id]); }
    g.addEventListener('pointerdown', ev => { if (ev.button === 2){ ev.stopPropagation(); return; } if (map.nodes[id]) startDrag(ev, map.nodes[id]); });
    g.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); nodeMenu(n.id, ev.clientX, ev.clientY); });   // clic droit : Set destination selon le mode
    g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); select('node', n.id); } });
  }
  finishFlatLayer(flatNodes,seenNodes,[gn]);
  finishFlatLayer(flatLinks,seenLinks,[gl,glab]);
  // Deux systèmes sélectionnés : estompe le reste et montre la future connexion
  const pm = pairMode();
  svg.classList.toggle('focus', pm);
  svg.classList.toggle('route', !!route && !pm);
  if (pm && !linkBetween(sel.id, sel.second)){
    const a = map.nodes[sel.id], b = map.nodes[sel.second];
    flatPreview=el('line', { x1:a.x + NW/2, y1:a.y + NH/2, x2:b.x + NW/2, y2:b.y + NH/2, class:'preview' }, gl);
  }
  applyView();
  renderSel();
}

/* =========================================================
   Vue en volume : les chaînes partent en relief depuis un système racine
   (disposition libre, sans les vraies positions)
   ========================================================= */
let vcam = { yaw:-0.5, pitch:0.95, k:1, px:0, py:0 };
const VR = 170, VH = 80, VF = 1600;
let vfit = 1;
function volLayout(){
  const hiddenV = hubHidden();
  const ids = Object.keys(map.nodes).filter(id => map.nodes[id] && !hiddenV.has(String(id)));
  const adj = {}; ids.forEach(id => adj[id] = []);
  for (const l of linksArr()){ const a = String(l.a), b = String(l.b); if (adj[a] && adj[b]){ adj[a].push(b); adj[b].push(a); } }
  const seen = new Set(), comps = [];
  const byPriority = ids.slice().sort((a, b) => {
    const score = id => (String(me.current) === id ? 1000 : 0) + (HUB_IDS.includes(Number(id)) ? 500 : 0) + (isK(map.nodes[id].cls) ? 100 : 0) + adj[id].length;
    return score(b) - score(a);
  });
  for (const root of byPriority){
    if (seen.has(root)) continue;
    const depth = { [root]:0 }, kids = {}, order = [root]; seen.add(root);
    for (let i = 0; i < order.length; i++){
      const u = order[i]; kids[u] = [];
      for (const v of adj[u].slice().sort()) if (!seen.has(v)){ seen.add(v); depth[v] = depth[u] + 1; kids[u].push(v); order.push(v); }
    }
    const leaves = {};
    const countLeaves = u => leaves[u] = kids[u].length ? kids[u].reduce((s, v) => s + countLeaves(v), 0) : 1;
    countLeaves(root);
    const pos = {};
    // Thera / Turnur exits are spread in height (4 levels) and in two rings, so a big star stays readable
    const place = (u, a0, a1, lift) => {
      const d = depth[u], mid = (a0 + a1) / 2;
      const rr = d * VR + (lift ? lift.r : 0);
      pos[u] = { x:Math.cos(mid) * rr, z:Math.sin(mid) * rr, y:d * VH + (lift ? lift.y : 0), d };
      let a = a0;
      const hubKids = HUB_IDS.includes(Number(u)) && kids[u].length > 3;
      kids[u].forEach((v, k) => {
        const span = (a1 - a0) * leaves[v] / leaves[u];
        const l = hubKids ? { y:VH * ((k % 4) * 0.9 - 0.9), r:(k % 2) * VR * 0.45 } : lift;
        place(v, a, a + span, l); a += span;
      });
    };
    place(root, 0, Math.PI * 2, null);
    const maxD = Math.max(...Object.values(depth));
    comps.push({ root, pos, maxD });
  }
  // Thera / Turnur groups that your chain has not reached are set well apart, after the main chain
  const hubOut = {};
  for (const h of HUB_IDS) if (map.nodes[h]) hubOut[h] = !hubState(h).inChain;
  // Thera's group far on the LEFT, Turnur's far on the RIGHT
  comps.forEach(c => {
    c.apart = HUB_IDS.some(h => hubOut[h] && c.pos[String(h)]);
    c.side = !c.apart ? 1 : (hubOut[HUB.thera.id] && c.pos[String(HUB.thera.id)] ? 0 : 2);
  });
  comps.sort((a, b) => a.side - b.side);
  let offset = 0; const all = {};
  comps.forEach(c => { c.rad = Math.max(1, c.maxD) * VR; });
  const mainSpan = comps.filter(c => c.side === 1).reduce((s, c) => s + 2 * c.rad, 0);
  const hubGap = Math.max(VR * 22, mainSpan * 0.8 + VR * 12);   // far, and further for a big chain
  comps.forEach((c, i) => {
    if (i > 0) offset += comps[i - 1].rad + c.rad + (c.side !== comps[i - 1].side ? hubGap : VR * 0.6);
    c.cx = offset;
    for (const id in c.pos){ const p = c.pos[id]; all[id] = { x:p.x + offset, y:p.y, z:p.z, d:p.d }; }
  });
  const mainC = comps.filter(c => !c.apart).length ? comps.filter(c => !c.apart) : comps;
  const last = mainC[mainC.length - 1];
  const shift = comps.length ? ((mainC[0].cx - mainC[0].rad) + (last.cx + last.rad)) / 2 : 0;
  for (const id in all) all[id].x -= shift;
  comps.forEach(c => c.cx -= shift);
  return { pos:all, comps };
}
function project(p0){
  const pv = vcam.piv || { x:0, y:0, z:0 };
  const p = { x:p0.x - pv.x, y:p0.y - pv.y, z:p0.z - pv.z };   // rotate around the pivot (selected system)
  const cy = Math.cos(vcam.yaw), sy = Math.sin(vcam.yaw);
  const x1 = p.x * cy - p.z * sy, z1 = p.x * sy + p.z * cy;
  const cp = Math.cos(vcam.pitch), sp = Math.sin(vcam.pitch);
  const scrY = z1 * sp - p.y * cp;
  const depth = z1 * cp + p.y * sp;
  const s = VF / (VF - depth);
  const r = $('#vol').getBoundingClientRect();
  const k = vcam.k * vfit;
  return { x:r.width / 2 + vcam.px + x1 * s * k, y:r.height / 2 + vcam.py + scrY * s * k, s:s * k, depth };
}
function volGradients(){
  const defs = $('#volDefs'); if (defs.childNodes.length) return;
  for (const key in CLASS){
    const g = el('radialGradient', { id:'vg-' + key.replace('?', 'U'), cx:'35%', cy:'30%', r:'70%' }, defs);
    el('stop', { offset:'0%', style:'stop-color:#ffffff;stop-opacity:.95' }, g);
    el('stop', { offset:'35%', style:`stop-color:${CLASS[key].color}` }, g);
    el('stop', { offset:'100%', style:'stop-color:#05070d' }, g);
  }
}
function renderVolume(){
  volGradients();
  const scene = $('#volScene'); scene.innerHTML = '';
  const { pos, comps } = volLayout();
  const ids = Object.keys(pos);
  if (!ids.length){
    const r = $('#vol').getBoundingClientRect();
    const t = el('text', { x:r.width / 2, y:r.height / 2, 'text-anchor':'middle', fill:'var(--dim)', 'font-size':14 }, scene);
    t.textContent = 'The map is empty: jump into a system or add one.';
    return;
  }
  // Cadrage automatique : toute la carte tient dans la vue
  let ext = VR;
  const fitC = comps.some(c => !c.apart) ? comps.filter(c => !c.apart) : comps;
  for (const c of fitC){ ext = Math.max(ext, Math.abs(c.cx) + c.rad); for (const id in c.pos){ const q = pos[id]; ext = Math.max(ext, Math.hypot(q.x, q.z) + q.y * 0.5); } }
  const box = $('#vol').getBoundingClientRect();
  vfit = Math.min(1.6, Math.min(box.width * 0.47, box.height * 0.55) / ext);
  // Rotation centre = selected system (no jump: the view is shifted so the new pivot stays where it is on screen)
  const selPiv = sel && sel.kind === 'node' && pos[String(sel.id)] ? String(sel.id) : null;
  if (selPiv && selPiv !== vcam.pivId){
    const before = project(pos[selPiv]);
    vcam.pivId = selPiv; vcam.piv = { ...pos[selPiv] };
    vcam.px = before.x - box.width / 2; vcam.py = before.y - box.height / 2;
  } else if (vcam.pivId && pos[vcam.pivId]) vcam.piv = { ...pos[vcam.pivId] };
  else if (vcam.pivId){ vcam.pivId = null; vcam.piv = null; }
  // Anneaux au sol : un par niveau de chaîne
  for (const c of comps){
    for (let d = 1; d <= c.maxD; d++){
      const pts = [];
      for (let i = 0; i <= 72; i++){ const a = i / 72 * Math.PI * 2; const q = project({ x:c.cx + Math.cos(a) * d * VR, y:0, z:Math.sin(a) * d * VR }); pts.push(q.x.toFixed(1) + ',' + q.y.toFixed(1)); }
      el('polyline', { points:pts.join(' '), class:'ring' }, scene);
    }
  }
  const P = {}; for (const id of ids){ P[id] = project(pos[id]); P[id].floor = project({ x:pos[id].x, y:0, z:pos[id].z }); }
  // Ombres et tiges (toujours derrière)
  for (const id of ids){
    const p = P[id], f = p.floor, rad = 12 * f.s;
    el('ellipse', { cx:f.x, cy:f.y, rx:rad, ry:rad * Math.sin(vcam.pitch) * 0.6, class:'shadow' }, scene);
    if (pos[id].y > 0) el('line', { x1:f.x, y1:f.y, x2:p.x, y2:p.y, class:'stem' }, scene);
  }
  // Deux systèmes sélectionnés : estompe le reste
  const pmV = pairMode();
  $('#vol').classList.toggle('focus', pmV);
  const routeV = currentRoute();
  $('#vol').classList.toggle('route', !!routeV && !pmV);
  // Liens et systèmes triés du plus loin au plus proche
  const items = [];
  for (const l of linksArr()){
    const a = P[String(l.a)], b = P[String(l.b)]; if (!a || !b) continue;
    items.push({ kind:'link', l, a, b, depth:(a.depth + b.depth) / 2 - 1 });
  }
  for (const id of ids) items.push({ kind:'node', id, p:P[id], depth:P[id].depth });
  items.sort((u, v) => u.depth - v.depth);
  const pilotsBySys = {};
  for (const p of activePilots()) if (p.live) (pilotsBySys[p.sys] = pilotsBySys[p.sys] || []).push({ name:p.name, live:true });
  for (const it of items){
    if (it.kind === 'link'){
      const l = it.l, w = Math.max(1.2, 3 * (it.a.s + it.b.s) / 2);
      const isSel = sel && sel.kind === 'link' && sel.id === l.id;
      const pl = isPairLink(l), onr = !!(routeV && routeV.links.includes(l.id));
      const cls = 'link ' + (l.type === 'gate' ? 'gate' : (l.eol ? 'eol ' : '') + l.mass) + (linkExpired(l) ? ' expired' : '') + (isSel ? ' sel' : '') + (pl ? ' pairlink' : '') + (onr ? ' onroute' : '') + linkSec(l);
      if (onr) el('line', { x1:it.a.x, y1:it.a.y, x2:it.b.x, y2:it.b.y, class:'routeglow', 'stroke-width':(w * 4).toFixed(1) }, scene);
      el('line', { x1:it.a.x, y1:it.a.y, x2:it.b.x, y2:it.b.y, class:cls, style:`stroke-width:${w.toFixed(2)}px` }, scene);
      const hit = el('line', { x1:it.a.x, y1:it.a.y, x2:it.b.x, y2:it.b.y, class:'link-hit' }, scene); hit.dataset.link = l.id;
      if (l.type !== 'gate' && (l.wh || l.eol || linkExpired(l)) && (l.src !== 'eve-scout' || isSel || onr)){
        const li = lifeInfo(l);
        const t = el('text', { x:(it.a.x + it.b.x) / 2, y:(it.a.y + it.b.y) / 2 - 6, 'text-anchor':'middle', class:'lt' + (pl ? ' pairlink' : '') + (onr ? ' onroute' : ''), fill:li && li.expired ? 'var(--lk-expired)' : l.eol ? 'var(--eol)' : '#a9c1e0' }, scene);
        t.textContent = [l.wh, li && (l.eol || li.expired) ? li.label : ''].filter(Boolean).join(' · ');
      }
      continue;
    }
    const n = map.nodes[it.id], p = it.p, c = CLASS[n.cls] || CLASS['?'];
    const rad = Math.max(6, 15 * p.s);
    const onp = !!(routeV && routeV.ids.includes(String(it.id)));
    const g = el('g', { class:'vnode' + (pairMode() && isSelNode(it.id) ? ' pair' : '') + (onp ? ' onpath' : ''), tabindex:'0', role:'button', 'aria-label':`System ${n.name}` }, scene);
    g.dataset.node = it.id;
    const mineV = mineAt(it.id);
    if (mineV.length) el('circle', { cx:p.x, cy:p.y, r:rad + 5, class:'halo' }, g);
    const ksV = killState(it.id);
    if (ksV) el('circle', { cx:p.x, cy:p.y, r:rad + 10, class:'killaura ' + ksV }, g);
    el('circle', { cx:p.x, cy:p.y, r:rad, fill:`url(#vg-${(n.cls in CLASS ? n.cls : '?').replace('?', 'U')})` }, g);
    if (onp && !isSelNode(it.id)) el('circle', { cx:p.x, cy:p.y, r:rad + 3, class:'pathring' }, g);
    if (isSelNode(it.id)) el('circle', { cx:p.x, cy:p.y, r:rad + 3, class:'vsel' }, g);
    const fs = Math.max(10, Math.min(20, 14 * p.s));
    { const as = assetsAt(it.id); if (as.length){ const at = el('text', { x:p.x + rad + 4, y:p.y - rad * 0.3, class:'vasset', 'font-size':Math.max(10, fs * 0.75) }, g); at.textContent = '📦 ' + as.reduce((s, a) => s + a.n, 0); } }
    const t = el('text', { x:p.x, y:p.y + rad + fs + 2, 'text-anchor':'middle', class:'vname', 'font-size':fs }, g); t.textContent = n.name;
    const ws = whData.systems[n.id];
    const sub = [c.label]; if (ws && ws.st && ws.st.length) sub.push(ws.st.join(' ')); if (ws && ws.eff) sub.push(ws.eff.replace(' Star', ''));
    const t2 = el('text', { x:p.x, y:p.y + rad + fs * 2 + 2, 'text-anchor':'middle', class:'vcls', 'font-size':Math.max(9, fs * 0.62), fill:c.color }, g); t2.textContent = sub.join(' · ');
    { const marks = ['enter', 'exit'].filter(k => isMark(k, it.id)); const mfs = Math.max(13, fs * 1.05);
      marks.forEach((k, mi) => { const mt = el('text', { x:p.x, y:p.y + rad + fs * 2 + 4 + mfs * (1.25 + mi * 1.25), 'text-anchor':'middle', class:'vmark mkpulse ' + k, 'font-size':mfs }, g); mt.textContent = MARKS[k].label; }); }
    if (mineV.length || pilotsBySys[it.id]){
      const w = el('text', { x:p.x, y:p.y - rad - 8, 'text-anchor':'middle', class:'who', 'font-size':14 }, g);
      if (mineV.length) whoSpans(w, mineV, '▼ ');
      if (pilotsBySys[it.id]){ if (mineV.length){ const sp = document.createElementNS(svgNS, 'tspan'); sp.textContent = ' · '; w.appendChild(sp); } whoSpans(w, pilotsBySys[it.id]); }
    }
    g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); select('node', it.id); } });
  }
  if (pmV && !linkBetween(sel.id, sel.second) && P[String(sel.id)] && P[String(sel.second)]){
    const a = P[String(sel.id)], b = P[String(sel.second)];
    scene.insertBefore(el('line', { x1:a.x, y1:a.y, x2:b.x, y2:b.y, class:'preview' }), scene.querySelector('.vnode.pair'));
  }
}
/* =========================================================
   Interactions carte
   ========================================================= */
let drag = null;
function startDrag(ev, n){
  ev.stopPropagation();
  drag = { n, sx:ev.clientX, sy:ev.clientY, ox:n.x, oy:n.y, moved:false, multi:ev.ctrlKey || ev.shiftKey || ev.metaKey };
  try{ svg.setPointerCapture(ev.pointerId); }catch(e){}
}
function zoomAt(f, cx, cy){
  const k = Math.min(2.5, Math.max(overview ? Math.min(view.k, 0.02) : 0.3, view.k * f));
  view.x = cx - (cx - view.x) * (k / view.k); view.y = cy - (cy - view.y) * (k / view.k); view.k = k; applyView();
}
function center(){
  if (overview){ fitOverview(); return; }
  const ns = Object.values(map.nodes).filter(Boolean); const r = svg.getBoundingClientRect();
  if (!ns.length){ view = { x:0, y:0, k:1 }; applyView(); return; }
  const target = map.nodes[me.current] || ns[0];
  view.k = 1; view.x = r.width / 2 - (target.x + NW / 2); view.y = r.height / 2 - (target.y + NH / 2); applyView();
}

/* =========================================================
   Panneau de sélection
   ========================================================= */
let linkPick = false;   // en attente du clic sur le 2e système
function select(kind, id){ sel = { kind, id }; linkPick = false; if (kind === 'node') loadZkill(id); render(); }
/* Clic sur un système : Ctrl/Maj + clic (ou le bouton « Sélectionner un 2e système ») ajoute un 2e système à la sélection */
function clickSystem(id, multi){
  sigPin = null;   // un clic sur un système : le panneau Signatures le suit de nouveau
  if ((multi || linkPick) && sel && sel.kind === 'node' && String(sel.id) !== String(id) && map.nodes[sel.id]){
    sel = { kind:'node', id:sel.id, second:id }; linkPick = false; lastSelKey = ''; render(); return;
  }
  select('node', id);
  centerOnSel(id);
}
/* Clicked system goes to the centre of the view; zoom is chosen so the path from your character still fits around it */
function centerOnSel(id){
  const n = map.nodes[id]; if (!n) return;
  const r = currentRoute();
  if (cfg.view === 'vol'){
    if (r && r.ids.length > 1) fitRoute(r);
    renderVolume();
    const g = [...document.querySelectorAll('#vol .vnode')].find(x => String(x.dataset.node) === String(id));
    const c = g && g.querySelector('circle:not(.halo)');
    if (c){ const b = $('#vol').getBoundingClientRect(); vcam.px += b.width / 2 - Number(c.getAttribute('cx')); vcam.py += b.height / 2 - Number(c.getAttribute('cy')); renderVolume(); }
    return;
  }
  const b = svg.getBoundingClientRect(), cx = n.x + NW / 2, cy = n.y + NH / 2;
  if (r && r.ids.length > 1){
    let dx = NW, dy = NH;
    for (const pid of r.ids){ const m = map.nodes[pid]; if (!m) continue; dx = Math.max(dx, Math.abs(m.x + NW / 2 - cx) + NW / 2 + 40); dy = Math.max(dy, Math.abs(m.y + NH / 2 - cy) + NH / 2 + 40); }
    view.k = Math.min(1.4, Math.max(0.3, Math.min(b.width / 2 / dx, b.height / 2 / dy)));
  }
  view.x = b.width / 2 - cx * view.k; view.y = b.height / 2 - cy * view.k;
  applyView();
}
/* Chemin le plus court sur les connexions de la carte (BFS) */
function findPath(from, to, avoid){
  if (from == null || to == null || !map.nodes[from] || !map.nodes[to]) return null;
  from = String(from); to = String(to);
  if (from === to) return { ids:[from], links:[] };
  const adj = {};
  for (const l of linksArr()){ const a = String(l.a), b = String(l.b); if (!map.nodes[a] || !map.nodes[b]) continue; if (avoid && (avoid.has(a) || avoid.has(b))) continue; (adj[a] = adj[a] || []).push([b, l.id]); (adj[b] = adj[b] || []).push([a, l.id]); }
  const prev = { [from]:null }, q = [from];
  while (q.length){
    const u = q.shift(); if (u === to) break;
    for (const [v, lid] of adj[u] || []) if (!(v in prev)){ prev[v] = [u, lid]; q.push(v); }
  }
  if (!(to in prev)) return { ids:[], links:[], none:true };
  const ids = [to], links = [];
  for (let c = to; prev[c]; c = prev[c][0]){ links.push(prev[c][1]); ids.push(prev[c][0]); }
  return { ids:ids.reverse(), links:links.reverse() };
}
function currentRoute(){
  if (!sel || sel.kind !== 'node' || sel.second != null) return null;
  const r = findPath(me.current, sel.id);
  return r && r.ids.length > 1 ? r : null;
}
/* Cadre tout le chemin à l'écran, une seule fois (ensuite on zoome librement) */
function fitRoute(r){
  if (!r || r.ids.length < 2) return;
  if (cfg.view === 'vol'){
    for (let pass = 0; pass < 3; pass++){
      renderVolume();
      const pts = r.ids.map(id => [...document.querySelectorAll('#vol .vnode')].find(x => String(x.dataset.node) === String(id))).filter(Boolean)
        .map(g => { const c = g.querySelector('circle:not(.halo)'); return [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]; });
      if (!pts.length) return;
      const box = $('#vol').getBoundingClientRect();
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const f = Math.min((box.width - 220) / Math.max(1, maxX - minX), (box.height - 200) / Math.max(1, maxY - minY));
      if (pass < 2) vcam.k = Math.min(3, Math.max(0.3, vcam.k * Math.min(f, 2.5)));
      vcam.px += box.width / 2 - (minX + maxX) / 2; vcam.py += box.height / 2 - (minY + maxY) / 2;
    }
    renderVolume();
  } else {
    const ns = r.ids.map(id => map.nodes[id]).filter(Boolean);
    const minX = Math.min(...ns.map(n => n.x)) - 50, maxX = Math.max(...ns.map(n => n.x + NW)) + 50;
    const minY = Math.min(...ns.map(n => n.y)) - 50, maxY = Math.max(...ns.map(n => n.y + NH)) + 40;
    const box = svg.getBoundingClientRect();
    const k = Math.min(1.4, Math.max(0.3, Math.min(box.width / (maxX - minX), box.height / (maxY - minY))));
    view.k = k; view.x = box.width / 2 - (minX + maxX) / 2 * k; view.y = box.height / 2 - (minY + maxY) / 2 * k;
    applyView();
  }
}
const pairMode = () => !!(sel && sel.kind === 'node' && sel.second != null && map.nodes[sel.id] && map.nodes[sel.second]);
const isPairLink = l => pairMode() && ((String(l.a) === String(sel.id) && String(l.b) === String(sel.second)) || (String(l.b) === String(sel.id) && String(l.a) === String(sel.second)));
const isSelNode = id => sel && sel.kind === 'node' && (String(sel.id) === String(id) || (sel.second != null && String(sel.second) === String(id)));
let lastSelKey = '';
function renderSel(){
  renderSigs();
  const box = $('#selBody'), sw = $('#selWidget'); if (sw) sw.hidden = !sel;
  if (!sel){ lastSelKey = ''; box.className = 'empty'; box.innerHTML = 'Click a system or a connection on the map.'; return; }
  // Ne pas reconstruire le panneau si l'utilisateur est en train d'écrire dedans
  const key = sel.kind + ':' + sel.id + ':' + (sel.second ?? '') + ':' + linkPick;
  if (key === lastSelKey && box.contains(document.activeElement) && /TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName)) return;
  lastSelKey = key;
  box.className = '';
  if (sel.kind === 'node' && sel.second != null) renderPairPanel(box); else if (sel.kind === 'node') renderNodePanel(box); else renderLinkPanel(box);
}
function routeHtml(n){
  const who = tok ? tok.charName : (demoMode ? 'you' : '');
  if (me.current == null || !map.nodes[me.current] || !who) return '';
  if (String(me.current) === String(n.id)) return `<div class="routebox"><b>${esc(who)}</b> is in this system.</div>`;
  const r = findPath(me.current, n.id);
  if (!r || r.none) return `<div class="routebox">No known route on the map from <b>${esc(map.nodes[me.current].name)}</b>.</div>`;
  const jumps = r.ids.length - 1;
  return `<div class="routebox">From <b>${esc(who)}</b>: <b>${jumps} jump${jumps > 1 ? 's' : ''}</b><br>${r.ids.map(id => esc(map.nodes[id].name)).join(' → ')}</div>`;
}

const whCard2D = (() => {
  let tip, owner;
  function hide(){
    if (tip) tip.remove();
    owner = null;
  }
  function show(g, heading, color, rows){
    if (owner === g) return;
    if (!tip){
      tip = document.createElement('div');
      tip.setAttribute('role','tooltip');
      tip.style.cssText = 'position:fixed;z-index:100000;pointer-events:none;background:#091425fa;color:#e3edff;border:1px solid #38516d;border-radius:8px;padding:12px 14px;box-shadow:0 6px 24px #0009;font:13px/1.45 system-ui;max-width:calc(100vw - 16px);box-sizing:border-box';
      window.addEventListener('blur',hide);
      window.addEventListener('resize',hide);
      document.addEventListener('keydown',e=>{ if(e.key==='Escape') hide(); });
      document.addEventListener('pointerdown',hide,true);
      document.addEventListener('wheel',hide,{passive:true,capture:true});
      new MutationObserver(()=>{ if(owner && !owner.isConnected) hide(); }).observe(g.ownerSVGElement,{childList:true,subtree:true});
    }
    owner = g;
    tip.replaceChildren();
    const title = document.createElement('strong');
    title.style.color = color;
    title.textContent = heading;
    tip.append(title);
    for(const [label,value,bad] of rows){
      const row = document.createElement('div'), stat = document.createElement('b');
      row.style.cssText='display:flex;justify-content:space-between;gap:18px;margin-top:5px';
      row.textContent=label;
      stat.style.cssText='font-variant-numeric:tabular-nums;color:'+(bad?'#ff958d':'#62e5bc');
      stat.textContent=value;
      row.append(stat);
      tip.append(row);
    }
    document.body.append(tip);
    const r=g.querySelector('.box').getBoundingClientRect(), w=tip.offsetWidth,h=tip.offsetHeight;
    const x=r.right+w+20<=innerWidth?r.right+12:r.left-w-12;
    tip.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';
    tip.style.top=Math.max(8,Math.min(r.top+(r.height-h)/2,innerHeight-h-8))+'px';
  }
  return function(g,n,eff,t3){
    const data=AnoikisEffects.info(eff,n.cls);
    const label=el('text',{x:14,y:46,class:'eff'},g);
    label.textContent=data?data.name:eff;
    if(!data) return;
    const {color,rows}=data;
    label.style.fill=color;
    label.style.fontWeight='bold';
    const heading=n.name+' · '+data.heading;
    g.setAttribute('aria-label',heading+', '+rows.map(r=>r[0]+' '+r[1]).join(', '));
    const open=()=>show(g,heading,color,rows);
    const close=()=>{if(owner===g) hide();};
    g.addEventListener('pointerenter',e=>{if(!e.buttons && e.pointerType!=='touch') open();});
    g.addEventListener('pointerleave',close);
    g.addEventListener('focus',()=>{if(g.matches(':focus-visible')) open();});
    g.addEventListener('blur',close);
  };
})();
