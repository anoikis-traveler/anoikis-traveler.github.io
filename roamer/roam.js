/* Anoikis Roamer (/roamer/) · carte 3D en direct d'une fleet, page autonome (sans le menu d'Anoikis Traveler)
   Carte 3D en direct d'une fleet en roaming :
   - le chef de fleet (fleet boss) lit ESI /fleets/{id}/members/ (actualisé par EVE toutes les 5 s) : système, vaisseau, rôle de chaque membre ;
     ESI ne donne la liste des membres qu'au chef de fleet ; sinon, la page montre les persos connectés sur le site (/characters/{id}/location/) ;
   - autour de la fleet (ou d'un membre), les systèmes à N sauts par les portes (réglable), en 3D avec la vraie position des systèmes
     (galaxy-data.js, SDE de CCP) ; rotation, zoom, déplacement à la souris ;
   - traces des déplacements (gardées 3 h dans ce navigateur), kills et sauts de la dernière heure (ESI, actualisés toutes les 10 min).
   Les jetons EVE sont ceux de la carte v3 (localStorage whmap.tok.<id>) ; connexion : state "rm" (la racine du site renvoie ici).
   ?sample : une fleet d'exemple qui se déplace, sans connexion. */
(function(){
'use strict';
const G = window.ANOIKIS_GALAXY;
const ESI = 'https://esi.evetech.net/latest', SSO = 'https://login.eveonline.com/v2/oauth';
const MAP_SCOPES = ['esi-location.read_location.v1', 'esi-location.read_online.v1', 'esi-location.read_ship_type.v1'];
const FLEET_SCOPE = 'esi-fleets.read_fleet.v1', WP_SCOPE = 'esi-ui.write_waypoint.v1';
const SAMPLE = new URLSearchParams(location.search).has('sample');
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
                set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
const cfg = Object.assign({ who:'', jumps:5, around:'self', names:true, kills:true, trails:true, follow:true, live:true, liveMin:15, liveNpc:false, share:true, view:'3d', destMode:'auto', routeMode:'shorter', color:'sec', stat:'npc', hooks:true, hookAll:false, hookOff:[], tt:true, destTo:'fleet', camps:true, drops:true, thrSound:true, thrNotif:false }, store.get('roam.cfg', {}));
if (!cfg.selfV){ cfg.around = 'self'; cfg.selfV = 1; }   // 11/12/2026 : la carte se centre d'abord sur l'utilisateur (perso choisi)
const saveCfg = () => store.set('roam.cfg', cfg);
// Don en ISK à Sava Yesh (facultatif, ne donne aucun accès en plus) : petit encadré sous le bouton de l'en-tête
(() => {
  const b = document.getElementById('bDon'), p = document.getElementById('donP'); if (!b || !p) return;
  b.onclick = e => { e.stopPropagation(); p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); };
  p.onclick = e => e.stopPropagation();
  document.addEventListener('click', () => { p.hidden = true; b.setAttribute('aria-expanded', 'false'); });
  document.getElementById('bDonCopy').onclick = () => {
    const done = () => toast('Name copied: Sava Yesh');
    (navigator.clipboard ? navigator.clipboard.writeText('Sava Yesh') : Promise.reject()).then(done, () => { const t = document.createElement('textarea'); t.value = 'Sava Yesh'; document.body.append(t); t.select(); try{ document.execCommand('copy'); done(); }catch(e){} t.remove(); });
  };
})();
let toastT = 0;
function toast(msg, bad){ const t = $('#toast'); t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4500); }

/* ---------- New Eden : systèmes et portes ---------- */
const N = G.id.length, IDS = G.id, NAMES = G.n.split('|'), SEC = G.sec, REG = G.r, REGN = G.regions, VEX = 1.5;
const IDX = new Map(); for (let i = 0; i < N; i++) IDX.set(IDS[i], i);
const ADJ = Array.from({ length:N }, () => []);
for (let k = 0; k < G.g.length; k += 2){ const a = G.g[k], b = G.g[k + 1]; ADJ[a].push(b); ADJ[b].push(a); }
const isWh = i => !!REGN[REG[i]][3];
const regName = i => REGN[REG[i]][0];
// 0.0 (null-sec) en rouge vif (choix du propriétaire, 13/12/2026), puis les couleurs d'EVE
const SEC_COL = ['#ff2020','#722020','#bb1116','#ce440f','#dc6d07','#f3fd82','#71e554','#60dba3','#4ecef8','#399aeb','#2c75e1'];
const secRound = s => (s > 0 && s < 0.05) ? 0.1 : Math.round(s * 10) / 10;
const secTxt = i => isWh(i) ? 'WH' : secRound(SEC[i]).toFixed(1).replace('-0.0', '0.0');
const colorOf = i => { if (isWh(i)) return '#7c74e8'; if (regName(i) === 'Pochven') return '#d65a9a'; const s = secRound(SEC[i]); return SEC_COL[s <= 0 ? 0 : Math.min(10, Math.round(s * 10))]; };
/* couleur des systèmes (cfg.color) : 'sec' = statut de sécurité comme dans EVE, 'grey' = tous gris,
   'act' = activité de la dernière heure (cfg.stat, ESI system_kills / system_jumps) : du bleu (peu) au rouge (beaucoup), échelle log,
   le maximum étant celui des systèmes affichés autour de la fleet (tout New Eden pour le fond) ; gris foncé = rien */
const STATS = { npc:a => a.npc, ship:a => a.ship, pod:a => a.pod, kills:a => a.ship + a.pod, jumps:a => a.jumps };
const STAT_NAME = { npc:'NPC kills', ship:'Ships killed', pod:'Pods killed', kills:'Ships and pods killed', jumps:'Jumps' };
const GREY = '#8a94a8', ACT_NONE = '#3a4254';
const RAMP = [[45,80,170], [40,170,215], [100,210,120], [245,215,70], [245,135,40], [235,50,50]];
const rampCol = t => { t = Math.max(0, Math.min(1, Math.round(t * 16) / 16)) * (RAMP.length - 1); const k = Math.min(RAMP.length - 2, Math.floor(t)), f = t - k, a = RAMP[k], b = RAMP[k + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`; };
const statOf = i => { const a = ACT.get(IDS[i]); return a ? (STATS[cfg.stat] || STATS.npc)(a) : 0; };
const sysColor = (i, mx) => { if (cfg.color === 'grey') return GREY; if (cfg.color !== 'act') return colorOf(i); const v = statOf(i); return v > 0 ? rampCol(Math.log1p(v) / Math.log1p(Math.max(1, mx))) : ACT_NONE; };
let visMax = 1;
/* rayon d'un système : plus gros dans la zone en surbrillance autour de la fleet */
const sysR = (i, p) => VIS.has(i) ? Math.max(3.5, 6 * p.f) : Math.max(2, 3.6 * p.f);
const secClass = i => isWh(i) ? 'wh' : SEC[i] >= 0.45 ? 'hs' : SEC[i] > 0 ? 'ls' : 'ns';
/* systèmes à n sauts au plus des départs (Map index → sauts) */
const nbrs = a => { const w = WHA.get(a); return w ? ADJ[a].concat(w) : ADJ[a]; };   // portes + passages par wormhole de la fleet
function ball(starts, n){
  const dist = new Map(); let fr = [];
  for (const s of starts) if (s != null && !dist.has(s)){ dist.set(s, 0); fr.push(s); }
  for (let d = 1; d <= n && fr.length; d++){ const nx = []; for (const a of fr) for (const b of nbrs(a)) if (!dist.has(b)){ dist.set(b, d); nx.push(b); } fr = nx; }
  return dist;
}

/* ---------- Connexion EVE (jetons partagés avec la carte v3) ---------- */
const jwt = t => { try{ return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }catch(e){ return {}; } };
const scopesOf = t => { const s = jwt((t && t.access_token) || '').scp || []; return Array.isArray(s) ? s : [s]; };
let CID = null;
async function clientId(){ if (CID) return CID; try{ const r = await fetch('/site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); CID = j.clientId; } }catch(e){} return CID; }
// Roamer sign-out leaves the shared Traveler credentials untouched.
const signedOut = new Set(cfg.signedOut || []);
const chars = () => { const o = []; try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith('whmap.tok.')){ const t = store.get(k, null); if (t && t.charId && !signedOut.has(String(t.charId))) o.push(t); } } }catch(e){} return o.sort((a, b) => String(a.charName).localeCompare(String(b.charName))); };
const tokOf = id => id && !signedOut.has(String(id)) ? store.get('whmap.tok.' + id, null) : null;
/* délai maximal d'une requête : sans lui, une requête d'ESI ou d'EVE qui ne répond jamais bloquait la relecture de la fleet */
const tmo = ms => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
async function fresh(t){
  if (!t) return null;
  t = tokOf(t.charId) || t;                                    // la carte a peut-être déjà renouvelé ce jeton
  if (Date.now() < (t.exp || 0) - 60000) return t;
  const cid = await clientId(); if (!cid || !t.refresh_token) return null;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:t.refresh_token, client_id:cid }), signal:tmo(15000) });
    if (!r.ok) return null; const j = await r.json(), c = jwt(j.access_token), n = { ...t, access_token:j.access_token, refresh_token:j.refresh_token || t.refresh_token, exp:(c.exp || 0) * 1000 };
    store.set('whmap.tok.' + t.charId, n); return n; }catch(e){ return null; }
}
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/* permissions que l'appli EVE du site n'offre pas (connexion jamais revenue) ; oublié après 12 h pour réessayer si l'appli a été corrigée */
const noApp = () => { const v = store.get('roam.noApp', null); return v && Array.isArray(v.s) && Date.now() - v.t < 12 * 3600e3 ? v.s : []; };
const setNoApp = list => store.set('roam.noApp', { s:list, t:Date.now() });
async function login(t, keepPilot = false, askJB = false){
  const cid = await clientId(); if (!cid){ toast('No EVE application set for the site', true); return; }
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'rm' + b64(crypto.getRandomValues(new Uint8Array(12)));          // "rm" : la racine du site renvoie la réponse ici
  sessionStorage.setItem('roam.pkce', JSON.stringify({ verifier, state, keepWho:keepPilot ? cfg.who : '' }));
  // permissions en option (fleet, destinations) : si l'appli EVE du site ne les a pas, EVE affiche une page d'erreur et ne revient jamais ici.
  // Une connexion qui n'est pas revenue (moins de 30 min) : la suivante se fait sans la dernière permission en option demandée (comme la carte v3).
  let opt = [FLEET_SCOPE, WP_SCOPE];
  const last = store.get('roam.loginOpt', null);
  if (last && Date.now() - last.t < 30 * 60e3 && Array.isArray(last.opt)) opt = last.opt.slice(0, Math.max(0, last.opt.length - 1));
  // la fleet manque plus souvent que les destinations (déjà utilisées par la carte) : on la retire en premier
  if (last && opt.length === 1 && last.opt.length === 2) opt = [WP_SCOPE];
  const dropped = [FLEET_SCOPE, WP_SCOPE].filter(x => !opt.includes(x));
  if (dropped.length){ setNoApp(dropped); toast(dropped.includes(FLEET_SCOPE) ? 'Logging in without the fleet permission: the site\'s EVE application does not offer it yet.' : 'Logging in without the optional permissions: the site\'s EVE application does not offer them yet.', true); }
  store.set('roam.loginOpt', { t:Date.now(), opt });
  const scope = [...new Set([...(t ? scopesOf(t).filter(x => !dropped.includes(x)) : []), ...MAP_SCOPES, ...opt, ...(askJB ? JB_SCOPES : [])])].join(' ');
  const url = `${SSO}/authorize/?` + new URLSearchParams({ response_type:'code', redirect_uri:location.origin + '/', client_id:cid, scope, code_challenge:challenge, code_challenge_method:'S256', state });
  // dans le cadre plein écran de la carte v3 : la page de connexion d'EVE refuse les cadres, tout l'onglet part et revient sur la carte, fenêtre ouverte
  let top = null; try{ if (window.top !== window.self && window.top.location.origin === location.origin) top = window.top; }catch(e){}
  if (top){ sessionStorage.setItem('roam.back', top.location.pathname + '?open=roam'); top.location.href = url; }
  else { sessionStorage.removeItem('roam.back'); location.href = url; }
}
async function callback(){
  const q = new URLSearchParams(location.search); if (!q.has('code') && !q.has('error')) return;
  history.replaceState(null, '', location.pathname);
  const tried = store.get('roam.loginOpt', null); try{ localStorage.removeItem('roam.loginOpt'); }catch(e){}
  if (tried && Array.isArray(tried.opt) && q.has('code')) setNoApp(noApp().filter(x => !tried.opt.includes(x)));
  if (q.has('error')){
    const d = q.get('error_description') || q.get('error');
    toast(/scope/i.test(d) ? 'The site\'s EVE application does not offer the fleet permission yet.' : 'EVE refused the login: ' + d, true); return;
  }
  const saved = JSON.parse(sessionStorage.getItem('roam.pkce') || 'null'); sessionStorage.removeItem('roam.pkce');
  if (!saved || saved.state !== q.get('state')) return;
  try{ const r = await fetch(`${SSO}/token`, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ grant_type:'authorization_code', code:q.get('code'), client_id:await clientId(), code_verifier:saved.verifier }) });
    if (!r.ok) throw new Error(); const j = await r.json(), c = jwt(j.access_token), id = Number(String(c.sub || '').split(':').pop());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error();
    const old = store.get('whmap.tok.' + id, {}) || {};
    signedOut.delete(String(id));
    cfg.signedOut = [...signedOut];
    store.set('whmap.tok.' + id, { ...old, access_token:j.access_token, refresh_token:j.refresh_token, exp:(c.exp || 0) * 1000, charId:id, charName:c.name || old.charName || '' });
    cfg.awaitPilot = false; cfg.who = tokOf(saved.keepWho) ? saved.keepWho : String(id); saveCfg(); toast('Logged in: ' + (c.name || id));
    const back = sessionStorage.getItem('roam.back'); sessionStorage.removeItem('roam.back');
    if (back && /^\/[\w\/.-]*\?open=roam$/.test(back)){ location.replace(back); return 'gone'; }
  }catch(e){ toast('EVE refused the login', true); }
}

/* ---------- ESI ---------- */
let esiWait = 0;
async function esi(path, tok, opt){
  opt = opt || {};
  if (Date.now() < esiWait) return { status:420 };
  const h = {}; if (tok) h.Authorization = 'Bearer ' + tok.access_token; if (opt.body) h['Content-Type'] = 'application/json';
  try{
    const r = await fetch(ESI + path, { method:opt.method || 'GET', headers:h, body:opt.body ? JSON.stringify(opt.body) : undefined, signal:tmo(15000),
      cache:tok ? 'no-store' : 'default' });   // comme la carte v3 : jamais une ancienne copie du navigateur pour une position ou la fleet
    const rem = Number(r.headers.get('x-esi-error-limit-remain'));
    if (r.status === 429) esiWait = Date.now() + 1000 * (Number(r.headers.get('retry-after')) || 10);   // limite de requêtes d'EVE : on attend ce qu'EVE demande
    if (r.status === 420 || (r.headers.has('x-esi-error-limit-remain') && rem < 15)) esiWait = Date.now() + 1000 * (Number(r.headers.get('x-esi-error-limit-reset')) || 60);
    const ex = Date.parse(r.headers.get('expires') || '');
    return { status:r.status, data:r.ok && r.status !== 204 ? await r.json() : null, exp:isFinite(ex) ? ex : 0 };
  }catch(e){ return { status:0 }; }
}
/* prochaine relecture : juste après la fin du cache d'EVE (5 s pour la fleet et la position), entre 1 et 6 s */
const nextRead = (exp, dflt) => exp ? Math.max(1000, Math.min(6000, exp - Date.now() + 400)) : dflt;
const NAMEC = store.get('roam.names', {});
async function names(ids){
  const need = [...new Set(ids.filter(id => id && !NAMEC[id]))];
  for (let k = 0; k < need.length; k += 900){
    const part = need.slice(k, k + 900), r = await esi('/universe/names/', null, { method:'POST', body:part });
    if (r.data) r.data.forEach(x => { NAMEC[x.id] = x.name; });
    else for (const id of part){ const one = await esi('/universe/names/', null, { method:'POST', body:[id] }); NAMEC[id] = one.data && one.data[0] ? one.data[0].name : '#' + id; }
  }
  if (need.length){ const k = Object.keys(NAMEC); if (k.length > 4000) k.slice(0, k.length - 3000).forEach(x => delete NAMEC[x]); store.set('roam.names', NAMEC); }
}
const nm = id => NAMEC[id] || '…';

/* kills et sauts de la dernière heure, par système (ESI, cache 1 h, relu toutes les 10 min) */
const ACT = new Map(); let actAt = 0;
async function loadActivity(){
  if (Date.now() - actAt < 600000) return; actAt = Date.now();
  const [k, j] = await Promise.all([esi('/universe/system_kills/'), esi('/universe/system_jumps/')]);
  ACT.clear();
  (k.data || []).forEach(x => ACT.set(x.system_id, { ship:x.ship_kills, pod:x.pod_kills, npc:x.npc_kills, jumps:0 }));
  (j.data || []).forEach(x => { const a = ACT.get(x.system_id) || { ship:0, pod:0, npc:0, jumps:0 }; a.jumps = x.ship_jumps; ACT.set(x.system_id, a); });
  for (const k of Object.keys(STATS)){ let m = 1; for (const a of ACT.values()) m = Math.max(m, STATS[k](a)); GMAX[k] = m; }
}
const GMAX = {};   // maximum de chaque statistique dans tout New Eden (fond de la carte)

/* ---------- Kills en direct : flux temps réel de zKillboard (R2Z2), comme la galaxie de la v3 ----------
   Chaque kill publié est lu une fois (fichiers numérotés) ; gardés 2 h dans ce navigateur (roam.kills) ;
   la carte montre ceux de moins de cfg.liveMin minutes dans les systèmes affichés. */
const LK_KEEP = 2 * 3600e3;
let LK = (store.get('roam.kills', []) || []).filter(k => Date.now() - k.t < LK_KEEP);
const lkSeen = new Set(LK.map(k => k.id));
let lkErr = '', lkSaveT = 0, lkSaveAt = 0, lkDirty = false;
const liveMs = () => Math.max(1, Math.min(120, Math.round(Number(cfg.liveMin) || 15))) * 60000;
const killAge = k => Math.max(0, Date.now() - k.t);
const ageTxt = ms => { const m = Math.floor(ms / 60000); return m < 1 ? '<1 min' : m + ' min'; };
function lkAdd(j){
  const e = j && j.esi; if (!e || !j.killmail_id || lkSeen.has(j.killmail_id)) return;
  lkSeen.add(j.killmail_id); if (lkSeen.size > 20000) lkSeen.clear();
  const t = Date.parse(e.killmail_time); if (!(Date.now() - t < LK_KEEP)) return;
  const v = e.victim || {}, z = j.zkb || {};
  // attaquants (pour les camps de gate et les droppers) : paires uniques [vaisseau, alliance ou corporation], 12 au plus
  const a = [], ak = new Set();
  for (const x of e.attackers || []){ if (!x.ship_type_id) continue; const g = x.alliance_id || x.corporation_id || 0, key = x.ship_type_id + ':' + g; if (!ak.has(key) && a.length < 12){ ak.add(key); a.push([x.ship_type_id, g]); } }
  // black ops / capitaux parmi les attaquants (types uniques) et pilotes des vaisseaux à cyno identifiables (force recon, frégate d'expédition)
  const k = { id:j.killmail_id, sys:e.solar_system_id, t, ty:v.ship_type_id || 0, ch:v.character_id || 0, isk:z.totalValue || 0, npc:!!z.npc, loc:z.locationID || 0,
    n:(e.attackers || []).length, a, pod:v.ship_type_id === 670 || v.ship_type_id === 33328, seen:performance.now() };
  const cp = window.AtCamps && AtCamps.rec(j); if (cp) k.cp = cp;   // kill sur une porte : données de la note de camp (/gate-camps.js)
  const h = !k.npc && ZK && ZK.heavy(e);   // vaisseau à cyno ET black ops / capitaux parmi les attaquants (classement de /zkill-feed.js)
  if (h){ k.hv = h.hv; k.cy = h.cy; names([k.ty, ...k.hv, ...k.cy.flat()]).then(() => { needList = true; }); }
  if (!k.npc && j._gk){ k.gk = j._gk; gkNames(k); }   // kill de gankers (suicide gank en high-sec, /zkill-feed.js)
  LK.push(k);
  if (LK.length > 6000) LK = LK.filter(k => Date.now() - k.t < LK_KEEP).slice(-6000);
  lkDirty = true; needList = true;
  clearTimeout(lkSaveT); if (!lkSaveAt) lkSaveAt = Date.now();
  lkSaveT = setTimeout(lkSave, Date.now() - lkSaveAt > 30000 ? 0 : 3000);   // pendant la relecture du flux (un kill toutes les 0,4 s), la sauvegarde part quand même toutes les 30 s
}
/* lecture : /zkill-feed.js, commun avec la galaxie de la v3 (un seul onglet du site lit le flux et le partage aux autres) ;
   page cachée : l'horloge du Worker (startTicker) appelle lkPump() pour que les alertes (camps, droppers) restent à jour */
const ZK = window.AtZkill;
function lkPump(){ if (ZK) ZK.pump(); }
function lkStep(){ if (!ZK) return; ZK.subscribe(lkAdd); ZK.onStatus(e => { lkErr = e; needList = true; });
  // un kill déjà reçu reconnu plus tard comme gank (ganker abattu par CONCORD après coup), ou un ganker de plus abattu
  if (ZK.onGank) ZK.onGank((id, gk) => { const k = LK.find(x => x.id === id); if (!k || k.npc) return; k.gk = gk; gkNames(k); lkDirty = true; needList = true; clearTimeout(lkSaveT); lkSaveT = setTimeout(lkSave, 3000); }); }
function lkSave(){ clearTimeout(lkSaveT); lkSaveAt = 0; store.set('roam.kills', LK.filter(k => Date.now() - k.t < LK_KEEP).map(k => ({ ...k, seen:0 }))); }
addEventListener('pagehide', () => { if (lkSaveAt) lkSave(); });
/* kills récents (moins de cfg.liveMin minutes) dans les systèmes affichés, par système */
function liveKills(){
  const by = new Map(); if (!cfg.live) return by;
  const win = liveMs();
  for (const k of LK){ if (k.npc && !cfg.liveNpc) continue; if (killAge(k) >= win) continue; const i = IDX.get(k.sys); if (i == null || !VIS.has(i)) continue; (by.get(i) || by.set(i, []).get(i)).push(k); }
  return by;
}
async function killNames(list){ await names([...list.map(k => k.ty), ...list.map(k => k.ch)].filter(Boolean)); }
const iskTxt = v => v >= 1e9 ? (v / 1e9).toFixed(1) + ' B' : v >= 1e6 ? Math.round(v / 1e6) + ' M' : v >= 1e3 ? Math.round(v / 1e3) + ' k' : String(Math.round(v));

/* ---------- Menaces : camps de gate et droppers potentiels (12/12/2026) ----------
   D'après les kills zKillboard en direct (LK), lieu exact du kill (zkb.locationID : 50 000 000 à 59 999 999 = une porte) et vaisseaux des attaquants.
   Camp de gate : note de confiance sur 100 (/gate-camps.js, commun avec la galaxie de la v3, 16/12/2026) : ≥ 55 = « Gate camp », ≥ 50 = « Possible camp », rien en dessous ; partout dans New Eden,
   raisons dans la bulle de la note. Interdictor ou HIC parmi les attaquants en null-sec = bulles probables. Porte → système d'arrivée lu chez EVE (/universe/stargates/, roam.sg).
   Dropper : en DROP_WIN (60 min), un kill hors high-sec, W-space et Pochven où un attaquant vole un black ops (portée 8 al) ou un capital
   (carrier, dread, FAX 7 al ; super, titan 6 al), groupé par alliance (ou corporation) ; « à portée » si un système de la fleet où l'on peut ouvrir
   un cyno (ni high-sec, ni W-space, ni Pochven) est à moins de cette portée. Force recon / frégate d'expédition seule (vaisseaux à cyno) : signalée
   si le kill est dans la zone affichée. Classes des vaisseaux : ship-classes.json (copié de appraisal/data/types.json). */
const DROP_WIN = 60 * 60e3, DROP_ALERT = 30 * 60e3, THR_REALERT = 30 * 60e3;
const SC = new Map();                                                     // id du vaisseau → classe (T titan, S super, C carrier, D dread, F FAX, B black ops, R force recon, E expédition, I interdictor, H HIC)
const SC_READY = fetch('ship-classes.json?v=1').then(r => r.ok ? r.json() : null).then(j => { if (j && j.c) for (const [c, ids] of Object.entries(j.c)) for (const id of ids) SC.set(id, c); needList = true; }).catch(() => {});
const DROP_RANGE = { B:8, C:7, D:7, F:7, S:6, T:6 };
/* Kills avec un vaisseau à cyno ET des black ops ou capitaux parmi les attaquants (16/12/2026) : panneau danger qui pulse une heure (HV_WIN) sur le système, dans la zone et sur le fond de New Eden ;
   au survol, les pilotes des vaisseaux à cyno identifiables parmi les attaquants (k.cy). Kills relus du stockage sans k.hv : d'après k.a. */
const HV_WIN = 3600e3, HV_CLS = /[BCDFST]/, CY_CLS = /[RE]/;
let HV_HIT = [];
const HV_ASK = new Set();   // noms déjà demandés
const hvOf = k => k.hv || (k.a ? [...new Set(k.a.map(x => x[0]).filter(t => HV_CLS.test(SC.get(t) || '')))] : []);
function heavyKills(){
  const by = new Map(), now = Date.now();
  for (const k of LK){ if (k.npc || now - k.t >= HV_WIN || !(k.cy && k.cy.length) || !hvOf(k).length) continue;   const i = IDX.get(k.sys); if (i == null) continue; (by.get(i) || by.set(i, []).get(i)).push(k); }
  return by;
}
function heavyTip(i){
  const ks = (heavyKills().get(i) || []).sort((a, b) => b.t - a.t); if (!ks.length) return '';
  const need = ks.flatMap(k => [k.ty, ...hvOf(k), ...(k.cy || []).flat()]).filter(x => x && !NAMEC[x] && !HV_ASK.has(x)); need.forEach(x => HV_ASK.add(x)); if (need.length) names(need).then(() => { if (hover === i) tip(i, tipXY.x, tipXY.y); });
  const kind = k => { const h = hvOf(k), b = h.some(t => SC.get(t) === 'B'), c = h.some(t => SC.get(t) !== 'B'); return b && c ? 'Black ops + capitals' : b ? 'Black ops' : 'Capitals'; };
  return `<div class="hvt"><div class="hvh">⚠ <span>Cyno ship with black ops or capitals on a kill in the last hour</span> (${ks.length})</div>` +
    ks.slice(0, 4).map(k => `<div><span class="kt">✖ ${ageTxt(killAge(k))}</span> <span data-noi18n>${esc(k.ty ? nm(k.ty) : '?')}</span> · <span class="dim"><span>${kind(k)}</span>: <span data-noi18n>${hvOf(k).map(t => esc(nm(t))).join(', ')}</span></span></div>` +
      ((k.cy || []).length ? `<div class="cy"><span>Cyno:</span> <span data-noi18n>${k.cy.map(([c, t]) => `<b>${esc(nm(c))}</b> <i>(${esc(nm(t))})</i>`).join(', ')}</span></div>` : '')).join('') + '</div>';
}
/* Kills de gankers (17/12/2026) : suicide gank en high-sec (étiquette « ganked » de zKillboard, CONCORD parmi les attaquants ou attaquant abattu par CONCORD, /zkill-feed.js).
   Pastille « GANK » rose à gauche du système pendant une heure (GK_WIN), dans la zone et sur le fond de New Eden, quel que soit le nombre de sauts affichés ;
   au survol : victime, valeur, vaisseaux des gankers, leur groupe, nombre abattus par CONCORD ; clic droit : chaque kill s'ouvre sur zKillboard. */
const GK_WIN = 3600e3;
const gkNames = k => names([k.ty, ...k.gk.sh.map(x => x[0]), k.gk.g]).then(() => { needList = true; });
function gankKills(){
  const by = new Map(), now = Date.now();
  for (const k of LK){ if (k.npc || !k.gk || now - k.t >= GK_WIN) continue; const i = IDX.get(k.sys); if (i == null) continue; (by.get(i) || by.set(i, []).get(i)).push(k); }
  return by;
}
function gankTip(i){
  const ks = (gankKills().get(i) || []).sort((a, b) => b.t - a.t); if (!ks.length) return '';
  const need = ks.flatMap(k => [k.ty, ...k.gk.sh.map(x => x[0]), k.gk.g]).filter(x => x && !NAMEC[x] && !HV_ASK.has(x)); need.forEach(x => HV_ASK.add(x)); if (need.length) names(need).then(() => { if (hover === i) tip(i, tipXY.x, tipXY.y); });
  return `<div class="gkt"><div class="gkh">☠ <span>Ganked in the last hour</span> (${ks.length})</div>` +
    ks.slice(0, 4).map(k => `<div><span class="kt">✖ ${ageTxt(killAge(k))}</span> <span data-noi18n>${esc(k.ty ? nm(k.ty) : '?')}${k.isk ? ' · ' + iskTxt(k.isk) + ' ISK' : ''}</span></div>` +
      `<div class="gs">${k.gk.n} <span>${k.gk.n > 1 ? 'gankers' : 'ganker'}</span>: <span data-noi18n>${k.gk.sh.map(([t, c]) => esc(nm(t)) + (c > 1 ? ' ×' + c : '')).join(', ')}${k.gk.g ? ' · <b>' + esc(nm(k.gk.g)) + '</b>' : ''}</span>` +
      (k.gk.cc ? ` · ${k.gk.cc} <span>killed by CONCORD</span>` : '') + '</div>').join('') + '</div>';
}
/* panneau danger : triangle jaune bordé de rouge, « ! » noir, halo rouge qui pulse */
function dangerSign(x, y, s, beat, n){
  const h = s * 1.73;
  ctx.beginPath(); ctx.arc(x, y + h * 0.12, s * (1.3 + 0.5 * beat), 0, 7); ctx.fillStyle = `rgba(255,40,30,${0.18 + 0.22 * beat})`; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.55); ctx.lineTo(x + s, y + h * 0.45); ctx.lineTo(x - s, y + h * 0.45); ctx.closePath();
  ctx.fillStyle = '#ffd21f'; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.5, s * 0.2); ctx.strokeStyle = `rgb(255,${Math.round(40 + 60 * (1 - beat))},30)`; ctx.stroke(); ctx.lineJoin = 'miter';
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${Math.round(s * 1.1)}px "IBM Plex Mono",monospace`; ctx.fillText('!', x, y + h * 0.14);
  if (n > 1){ ctx.font = '700 10px "IBM Plex Mono",monospace'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.strokeText('×' + n, x + s + 3, y); ctx.fillStyle = '#ffd21f'; ctx.fillText('×' + n, x + s + 3, y); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
}
const SG = store.get('roam.sg', {});                                      // porte → système d'arrivée
let sgAsk = new Set(), thrNames = new Set();
const isGate = loc => loc >= 50000000 && loc < 60000000;
const cynoOk = i => i != null && !isWh(i) && regName(i) !== 'Pochven' && secRound(SEC[i]) < 0.5;   // un cyno peut s'y ouvrir
async function sgLoad(ids){
  const need = ids.filter(id => !(id in SG) && !sgAsk.has(id)).slice(0, 12); if (!need.length) return;
  need.forEach(id => sgAsk.add(id));
  await Promise.all(need.map(async id => { const r = await esi(`/universe/stargates/${id}/`); if (r.data && r.data.destination) SG[id] = r.data.destination.system_id; }));
  const k = Object.keys(SG); if (k.length > 3000) k.slice(0, 1000).forEach(x => delete SG[x]);
  store.set('roam.sg', SG); needList = true;
}
let CAMPS = [], DROPS = [], CAMP_SYS = new Map(), DROP_SYS = new Map();
/* systèmes des routes en cours : la destination de la fleet et celles des scouts */
function routeSys(){
  const out = new Set(); if (RT.path) RT.path.forEach(i => out.add(i));
  for (const [sid, d] of scoutDests()){ const p = gatePath(sysOf(sid), d.sys, d.mode); if (p) p.forEach(i => out.add(i)); }
  return out;
}
const topBy = (arr, n) => { const c = new Map(); arr.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); };
function thrCompute(){
  const now = Date.now(), want = [];
  // camps de gate : note de confiance commune avec la galaxie de la v3 (/gate-camps.js)
  const RS = routeSys(), camps = [];
  const found = cfg.camps && window.AtCamps ? AtCamps.find(LK.filter(k => k.cp).map(k => k.cp), { now, sec:id => { const i = IDX.get(id); return i == null ? null : secRound(SEC[i]); } }) : [];
  for (const f of found){
    const i = IDX.get(f.sys); if (i == null) continue;
    const to = SG[f.loc] != null ? IDX.get(SG[f.loc]) : null, d = HOOK_D.get(i);
    const c = { ...f, i, to, n:f.ships, pods:f.podKills, route:RS.has(i), d };
    camps.push(c); if (!(f.loc in SG)) want.push(f.loc);   // tout New Eden, sans tenir compte des sauts affichés autour de soi
  }
  camps.sort((a, b) => (b.route - a.route) || ((a.d ?? 99) - (b.d ?? 99)) || (b.score - a.score) || (b.last - a.last));
  CAMPS = camps; CAMP_SYS = new Map(); for (const c of camps) if (!CAMP_SYS.has(c.i)) CAMP_SYS.set(c.i, c);
  sgLoad(want);
  // droppers
  const targets = [...new Set([...M.values()].map(m => m.sys))].filter(cynoOk);
  const grp = new Map();
  if (cfg.drops) for (const k of LK){
    if (k.npc || now - k.t >= DROP_WIN || !k.a) continue; const i = IDX.get(k.sys); if (!cynoOk(i)) continue;
    for (const [t, g] of k.a){ const c = SC.get(t); if (!c || /[IH]/.test(c)) continue;
      const key = g || 't' + t, o = grp.get(key) || grp.set(key, { g, kills:new Map(), types:new Set(), cls:new Set() }).get(key);
      o.kills.set(k.id, k); o.types.add(t); o.cls.add(c); }
  }
  const drops = [];
  for (const o of grp.values()){
    const ks = [...o.kills.values()], cls = [...o.cls], drop = cls.some(c => DROP_RANGE[c]);
    const kind = cls.includes('B') && cls.some(c => /[CDFST]/.test(c)) ? 'both' : cls.includes('B') ? 'blops' : drop ? 'caps' : 'cyno';
    const range = Math.max(0, ...cls.map(c => DROP_RANGE[c] || 0)), last = ks.reduce((a, b) => b.t > a.t ? b : a);
    let dist = Infinity, near = null;
    for (const k of ks){ const i = IDX.get(k.sys); for (const tg of targets){ const ly = lyDist(i, tg); if (ly < dist){ dist = ly; near = i; } } }
    const li = IDX.get(last.sys), inR = drop && dist <= range;
    if (!drop && !VIS.has(li)) continue;                                   // vaisseau à cyno seul : seulement près de la fleet
    if (drop && !(dist <= range + 5)) continue;                            // capitaux ou black ops trop loin
    drops.push({ key:o.g || 't' + [...o.types][0], g:o.g, kind, range, dist, inR, i:li, near, last:last.t, n:ks.length, types:[...o.types].slice(0, 5), sys:[...new Set(ks.map(k => IDX.get(k.sys)))] });
  }
  drops.sort((a, b) => (b.inR - a.inR) || ((b.kind !== 'cyno') - (a.kind !== 'cyno')) || (a.dist - b.dist) || (b.last - a.last));
  DROPS = drops.slice(0, 15); DROP_SYS = new Map(); for (const d of DROPS) for (const i of d.sys) if (!DROP_SYS.has(i)) DROP_SYS.set(i, d);
  // noms (vaisseaux, alliances / corporations)
  const ids = [...CAMPS.flatMap(c => [c.grp, ...c.types]), ...DROPS.flatMap(d => [d.g, ...d.types])].filter(x => x && !NAMEC[x] && !thrNames.has(x));
  if (ids.length){ ids.forEach(x => thrNames.add(x)); names(ids).then(() => { needList = true; }); }
  thrAlerts();
}
/* alertes : un camp sur la route (ou à 3 sauts de moi au plus), un dropper à portée (kill de moins de 30 min) ; une fois par menace et par 30 min */
const THR_AL = store.get('roam.thrAl', {});
let audioCtx = null;
addEventListener('pointerdown', () => { try{ if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); }catch(e){} }, { once:false, passive:true });
function beep(force){   // force : alerte des skyhooks (case à elle, sans le réglage 🔔 des menaces)
  if (!audioCtx || (!force && !cfg.thrSound)) return;
  try{ const t = audioCtx.currentTime; [880, 660, 880].forEach((f, k) => { const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + k * 0.16); g.gain.exponentialRampToValueAtTime(0.12, t + k * 0.16 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.16 + 0.14);
    o.connect(g).connect(audioCtx.destination); o.start(t + k * 0.16); o.stop(t + k * 0.16 + 0.15); }); }catch(e){}
}
function thrAlerts(){
  const now = Date.now(), out = [];
  for (const c of CAMPS) if (c.lvl === 'camp' && (c.route || (c.d != null && c.d <= 3))) out.push(['c' + c.loc, (c.route ? 'Gate camp on the route: ' : 'Gate camp nearby: ') + NAMES[c.i] + (c.to != null ? ' → ' + NAMES[c.to] : '')]);
  for (const d of DROPS) if (d.inR && now - d.last < DROP_ALERT) out.push(['d' + d.key, 'Possible hot drop: ' + (d.g ? nm(d.g) : nm(d.types[0])) + ', ' + d.dist.toFixed(1) + ' ly from the fleet']);
  let fired = 0;
  for (const [k, msg] of out){
    if (now - (THR_AL[k] || 0) < THR_REALERT) continue;
    THR_AL[k] = now; fired++;
    if (fired === 1){ toast('⚠ ' + msg, true); beep(); }
    // notification du bureau : le texte de l'alerte affichée, une fois traduit par la page (i18n.js) ; les suivantes en anglais
    if (cfg.thrNotif && 'Notification' in window && Notification.permission === 'granted'){ const first = fired === 1;
      setTimeout(() => { try{ new Notification('Anoikis Roamer', { body:first ? $('#toast').textContent : '⚠ ' + msg, tag:k }); }catch(e){} }, 200); }
  }
  if (fired){ for (const k of Object.keys(THR_AL)) if (now - THR_AL[k] > 2 * THR_REALERT) delete THR_AL[k]; store.set('roam.thrAl', THR_AL); }
}
const typesTxt = ts => ts.map(t => esc(nm(t))).join(', ');
function thrList(){
  const box = $('#thr'); if (!box) return;
  const now = Date.now(), nc = CAMPS.length, nd = DROPS.filter(d => d.kind !== 'cyno').length;
  $('#tCnt').textContent = nc || nd ? `(${nc ? '⚠ ' + nc : ''}${nc && nd ? ' · ' : ''}${nd ? '☢ ' + nd : ''})` : '';
  const sysB = i => `<b data-noi18n>${esc(NAMES[i])}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span>`;
  let h = '';
  if (cfg.camps){
    h += '<div class="th">Gate camps</div>' + (CAMPS.length ? CAMPS.map(c => `<button type="button" class="tr ${c.lvl}${c.route ? ' rt' : ''}" data-sys="${c.i}" title="Centre the map on this system"><b class="ti">⚠</b><span class="kn">` +
      sysB(c.i) + (c.to != null ? ` <span class="dim">→</span> <span data-noi18n>${esc(NAMES[c.to])}</span>` : '') + (c.d != null ? ` <span class="jd">${c.d} j</span>` : '') +
      (c.route ? ' <span class="tg">On the route</span>' : '') + `<br><span>${c.lvl === 'camp' ? 'Gate camp' : 'Possible camp'}</span> <b class="cs" title="${esc(campWhy(c))}">${c.score}/100</b> · <span>${c.n === 1 ? '1 ship' : c.n + ' ships'}</span>${c.pods ? ` + <span>${c.pods === 1 ? '1 pod' : c.pods + ' pods'}</span>` : ''} · <span>${c.att} attackers</span>` +
      (c.bub ? ' · <span class="tg b">Bubbles likely</span>' : '') +
      `<br><span class="dim" data-noi18n>${c.grp ? esc(nm(c.grp)) + ' · ' : ''}${typesTxt(c.types)}</span></span><span class="hw">${ageTxt(now - c.last)}</span></button>`).join('')
      : '<p class="dim">No gate camp seen near the fleet.</p>');
  }
  if (cfg.drops){
    const fl = [...M.values()].some(m => cynoOk(m.sys));
    h += '<div class="th">Possible droppers</div>' + (!fl && M.size ? '<p class="dim">The fleet is in high-sec, W-space or Pochven: no cyno can be lit there.</p>' : '') + (DROPS.length ? DROPS.map(d => `<button type="button" class="tr dr ${d.kind}${d.inR ? ' in' : ''}" data-sys="${d.i}" title="Centre the map on this system"><b class="ti">☢</b><span class="kn">` +
      `<b data-noi18n>${esc(d.g ? nm(d.g) : nm(d.types[0]))}</b> <span class="tg${d.inR ? ' r' : ''}">${{ both:'Black ops + capitals', blops:'Black ops', caps:'Capitals', cyno:'Cyno ship' }[d.kind]}</span>` +
      `<br><span>Last kill:</span> ${sysB(d.i)}${d.n > 1 ? ` · <span>${d.n} kills</span>` : ''}` +
      (d.kind === 'cyno' ? '' : `<br><span class="${d.inR ? 'warn' : 'dim'}">${d.inR ? 'In jump range of the fleet' : 'Out of jump range'}</span> ${isFinite(d.dist) ? `<span>${d.dist.toFixed(1)} ly</span>` : ''} <span class="dim">(<span>range</span> <span>${d.range} ly</span>)</span>`) +
      `<br><span class="dim" data-noi18n>${typesTxt(d.types)}</span></span><span class="hw">${ageTxt(now - d.last)}</span></button>`).join('')
      : '<p class="dim">No black ops or capital seen on a kill within jump range.</p>');
  }
  box.innerHTML = h || '<p class="dim">Tick a watch above.</p>';
  if (lkErr) box.insertAdjacentHTML('afterbegin', `<p class="warn">${lkErr}</p>`);
}
/* raisons de la note d'un camp (bulle), traduites par la page */
const campWhy = c => c.why.map(w => (w[0] ? (w[0] > 0 ? '+' : '') + w[0] + ' · ' : '• ') + L(w[1])).join('\n');
function thrTip(i){
  const c = CAMP_SYS.get(i), d = DROP_SYS.get(i); if (!c && !d) return '';
  return `<div class="tht">` + (c ? `<div><b>⚠</b> <span>${c.lvl === 'camp' ? 'Gate camp' : 'Possible camp'}</span> <b>${c.score}/100</b>${c.to != null ? ` <span class="dim">→</span> <span data-noi18n>${esc(NAMES[c.to])}</span>` : ''} · ${ageTxt(Date.now() - c.last)}${c.bub ? ' · <span>Bubbles likely</span>' : ''}</div>` + c.why.slice(0, 5).map(w => `<div class="dim">${w[0] ? (w[0] > 0 ? '+' : '') + w[0] + ' · ' : '• '}<span>${esc(w[1])}</span></div>`).join('') : '') +
    (d ? `<div><b>☢</b> <span data-noi18n>${esc(d.g ? nm(d.g) : nm(d.types[0]))}</span> · <span>${{ both:'Black ops + capitals', blops:'Black ops', caps:'Capitals', cyno:'Cyno ship' }[d.kind]}</span> · ${ageTxt(Date.now() - d.last)}</div>` : '') + '</div>';
}

/* ---------- Skyhooks pillables (ESI public /skyhooks/raidable, mai 2026) ----------
   Liste des skyhooks dont la fenêtre de vol (2 h) est ouverte ou va s'ouvrir (~4 h à l'avance) : planète, système, début et fin.
   Relue toutes les 5 min (cache d'EVE). Planètes (nom, type : lave = magmatic gas, glace = superionic ice) gardées dans roam.planets ;
   propriétaire = alliance qui tient la souveraineté du système (/sovereignty/systems, relu toutes les 30 min). */
const HOOK_URL = 'https://esi.evetech.net/skyhooks/raidable?compatibility_date=2026-11-19', SOV_URL = 'https://esi.evetech.net/sovereignty/systems?compatibility_date=2026-11-19';
let HOOKS = [], hookAt = 0, hookErr = '', sovAt = 0, HOOK_D = new Map();
const SOV = new Map();                                        // id du système → id de l'alliance
const PLANETS = store.get('roam.planets', {});                // id de la planète → [nom, type_id]
const HOOK_KIND = { 2015:['lava', 'Magmatic gas', '#ff8a3d'], 12:['ice', 'Superionic ice', '#7fe0ff'] };
const hookKind = h => HOOK_KIND[(PLANETS[h.planet] || [])[1]] || ['', 'Planet', '#e8d25a'];
const hookOpen = (h, now) => now >= h.start && now < h.end;
async function loadHooks(force){
  if (!cfg.hooks || (!force && Date.now() - hookAt < 300000)) return; hookAt = Date.now();
  await loadHookData();
  try{
    const r = await fetch(HOOK_URL, { signal:tmo(15000) }); if (!r.ok) throw r;
    const j = await r.json();
    HOOKS = (j.skyhooks || []).map(x => ({ planet:x.planet_id, sys:x.solar_system_id, i:IDX.get(x.solar_system_id), start:Date.parse(x.theft_vulnerability.start), end:Date.parse(x.theft_vulnerability.end) }))
      .filter(h => h.i != null && isFinite(h.start) && isFinite(h.end));
    hookErr = '';
  }catch(e){ hookErr = 'EVE did not answer, retrying in 5 min.'; }
  if (Date.now() - sovAt > 1800000){ sovAt = Date.now();
    try{ const r = await fetch(SOV_URL, { signal:tmo(15000) }); if (r.ok){ SOV.clear(); for (const s of (await r.json()).solar_systems || []){ const a = s.claim && s.claim.alliance; if (a) SOV.set(s.solar_system_id, a.alliance_id); } } }catch(e){ sovAt = 0; } }
  // planètes inconnues : 6 lectures à la fois
  const need = [...new Set(HOOKS.map(h => h.planet).filter(p => !PLANETS[p]))];
  for (let k = 0; k < need.length; k += 6){
    await Promise.all(need.slice(k, k + 6).map(async p => { const r = await esi(`/universe/planets/${p}/`); if (r.data) PLANETS[p] = [r.data.name, r.data.type_id]; }));
  }
  if (need.length){ const ks = Object.keys(PLANETS); if (ks.length > 3000) ks.slice(0, ks.length - 2000).forEach(x => delete PLANETS[x]); store.set('roam.planets', PLANETS); }
  await names([...new Set(HOOKS.map(h => SOV.get(h.sys)).filter(Boolean))]);
  needList = true;
  hkHistLoad();
}
/* skyhooks encore à venir ou ouverts, par système */
function hooksBy(){
  const by = new Map(), now = Date.now(); if (!cfg.hooks) return by;
  const off = new Set(cfg.hookOff || []);   // types masqués (lava / ice) ; un type pas encore lu reste affiché
  for (const h of HOOKS){ if (h.end <= now || off.has(hookKind(h)[0])) continue; (by.get(h.i) || by.set(h.i, []).get(h.i)).push(h); }
  return by;
}
const hmTxt = ms => { const m = Math.max(0, Math.ceil(ms / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
const hookWhen = (h, now) => hookOpen(h, now) ? `<b class="op">OPEN</b> <span>ends in</span> <span data-noi18n>${hmTxt(h.end - now)}</span>` : `<span>opens in</span> <span data-noi18n>${hmTxt(h.start - now)}</span>`;
const hookPlanet = h => (PLANETS[h.planet] || [])[0] || 'Planet #' + h.planet;
const hookOwner = h => { const a = SOV.get(h.sys); return a ? nm(a) : ''; };
/* Butin estimé (soute volable, « surplus bay ») : production de la planète (SDE planetResources, copie roamer/skyhook-planets.json : [0 lave / 1 glace, unités par heure]),
   La production est partagée moitié soute protégée, moitié soute volable ; un pillage emporte toute la soute volable.
   Butin accumule depuis le dernier pillage detecte, ou sur 72 h ; vente immediate selon les ordres ESI. */
let HP = null;
const REAGENT = [{ id:81143, vol:0.01 }, { id:81144, vol:1.5 }];
const JITA_STATION = 60003760;
const HOOK_HOUR = 3600e3;
const HOOK_BOOKS = store.get('roam.hookBooks', {}) || {};
let hookBooksAt = 0;
const HOOK_EST_T = {
  en:['Estimated loot', 'Since last detected raid', '72 h estimate', 'Jita immediate sale, before tax', 'units sellable', 'Jita orders unavailable'],
  fr:['Butin estimé', 'Depuis le dernier pillage détecté', 'Estimation sur 72 h', 'Vente immédiate à Jita, avant taxe', 'unités vendables', 'Ordres de Jita indisponibles'],
  de:['Geschätzte Beute', 'Seit dem letzten erkannten Überfall', '72-Stunden-Schätzung', 'Sofortverkauf in Jita, vor Steuern', 'verkaufbare Einheiten', 'Keine Jita-Orders verfügbar'],
  es:['Botín estimado', 'Desde el último saqueo detectado', 'Estimación de 72 h', 'Venta inmediata en Jita, antes de impuestos', 'unidades vendibles', 'Órdenes de Jita no disponibles']
};
const HOOK_EST_NOTE = {
  en:'Estimated surplus since the last detected raid, or 72 hours with incomplete history. Sale value uses Jita buy orders, before tax. EVE does not publish the actual contents.',
  fr:'Surplus estimé depuis le dernier pillage détecté, ou sur 72 heures si l’historique est incomplet. Valeur de vente selon les ordres d’achat de Jita, avant taxe. EVE ne publie pas le contenu réel.',
  de:'Geschätzter Überschuss seit dem letzten erkannten Überfall, bei lückenhafter Historie für 72 Stunden. Verkaufswert anhand der Jita-Kauforders, vor Steuern. EVE veröffentlicht den tatsächlichen Inhalt nicht.',
  es:'Excedente estimado desde el último saqueo detectado, o para 72 horas si falta historial. Valor de venta según las órdenes de compra de Jita, antes de impuestos. EVE no publica el contenido real.'
};
const hookEstText = () => HOOK_EST_T[window.I18N?.lang] || HOOK_EST_T.en;
async function hookBuyBook(id){
  const read = async page => {
    const url = ESI + '/markets/10000002/orders/?order_type=buy&type_id=' + id + '&page=' + page;
    const r = await fetch(url, { signal:tmo(15000) });
    if (!r.ok) throw new Error('ESI ' + r.status);
    return { orders:await r.json(), pages:Math.max(1, Number(r.headers.get('x-pages')) || 1) };
  };
  const first = await read(1), orders = first.orders;
  for (let page = 2; page <= first.pages; page++) orders.push(...(await read(page)).orders);
  return orders.filter(o => o.is_buy_order && o.location_id === JITA_STATION && o.price > 0 && o.volume_remain > 0)
    .sort((a, b) => b.price - a.price)
    .map(o => [o.price, o.volume_remain, Math.min(o.volume_remain, Math.max(1, o.min_volume || 1))]);
}
async function loadHookData(){
  if (!HP){ try{ const r = await fetch('skyhook-planets.json?v=1'); if (r.ok) HP = await r.json(); }catch(e){} }
  if (Date.now() - hookBooksAt < 300000) return;
  hookBooksAt = Date.now();
  await Promise.all(REAGENT.map(async g => {
    const book = HOOK_BOOKS[g.id];
    if (book && Date.now() - book.t < 300000) return;
    try{ HOOK_BOOKS[g.id] = { t:Date.now(), orders:await hookBuyBook(g.id) }; }catch(e){}
  }));
  store.set('roam.hookBooks', HOOK_BOOKS);
}
function hookSell(orders, units){
  let remaining = units, isk = 0;
  for (const [price, volume, minimum] of orders){
    const fill = Math.min(remaining, volume);
    if (fill < minimum) continue;
    remaining -= fill;
    isk += fill * price;
    if (!remaining) break;
  }
  return { isk, sold:units - remaining };
}
function hookLoot(h, now = Date.now()){
  const d = HP && HP.p[h.planet]; if (!d) return null;
  const g = REAGENT[d[0]], rate = d[1], H = hkHist(h), status = HK_HIST?.status;
  const at = Math.max(now, h.start);
  const age = H?.last ? (at - H.last) / HOOK_HOUR : 0;
  // The endpoint has no scan-by-scan coverage. Require a recent successful scan and reject gaps inconsistent with the observed windows.
  const tracked = !!(H?.exact && H.last >= HK_HIST.since && age > 0 && status?.ok
    && !hkHistErr && now - status.t <= 25 * 60e3 && age <= 96 * (1 + H.streak) + 2);
  const u = Math.floor(rate * 0.5 * Math.min(tracked ? age : 72, HP.cap_h || 1460));
  const book = HOOK_BOOKS[g.id], priced = !!(book && now - book.t <= 15 * 60e3);
  const sale = priced ? hookSell(book.orders, u) : { isk:0, sold:0 };
  return { rate, tracked, u, m3:u * g.vol, priced, ...sale };
}
const m3Txt = v => v >= 1e4 ? Math.round(v / 1e3) + 'k' : Math.round(v).toLocaleString('en-US');
const lootTxt = L => !L ? '' : L.priced ? `≈ ${iskTxt(L.isk)} ISK` : `${m3Txt(L.u)} u`;

/* ---------- Skyhook tracker (13/12/2026) : grande fenêtre #hkT ouverte par « ⤢ Tracker » de la fenêtre Skyhooks ----------
   Filtres (départ = mon perso ou un système, sauts max, fenêtres sans pillage, réactif, région, texte, à venir, épinglés), tri,
   meilleures cibles atteignables à temps, constructeur de route (12 skyhooks au plus, ordre calculé avec les fenêtres de vol),
   alertes à l'ouverture d'une fenêtre, actions (destination, point de passage, copier, Dotlan), journal des pillages.
   Historique des pillages : serveur anoikis-live, GET /skyhooks (relevé de la liste d'EVE toutes les 10 min ; un skyhook qui sort de la liste
   pendant sa fenêtre a été pillé). Lu toutes les 10 min, seulement quand la fenêtre est ouverte. */
const HK_DEF = { from:'', maxJ:0, nr:0, reg:'', q:'', up:true, pin:false, sort:'time', mpj:1, mpr:5, leave:0, back:false, local:false, al:false, alPin:false, alNotif:false };
const hkC = () => (cfg.hkT = Object.assign({}, HK_DEF, cfg.hkT || {}));
const HK_PIN = new Set(store.get('roam.hkPin', []));
const HK_SEL = new Set(), HK_AL = store.get('roam.hkAl', {});
let HK_HIST = null, hkHistAt = 0, hkHistErr = false, hkRoute = null, hkTab = 'list', hkDistC = { s:-1, d:null };
const hkKey = h => h.planet + ':' + h.start;
const hkNow = () => HOOKS.filter(h => h.end > Date.now());
async function hkHistLoad(force){
  if (!force && Date.now() - hkHistAt < 600e3) return; hkHistAt = Date.now();
  try{
    const u = await liveUrl(); if (!u) throw 0;
    const r = await fetch(u + '/skyhooks', { signal:tmo(15000) }); if (!r.ok) throw 0;
    HK_HIST = await r.json(); hkHistErr = false;
    // noms des planètes du journal (30 au plus par lecture)
    const need = [...new Set((HK_HIST.log || []).map(x => x[1]).filter(p => !PLANETS[p]))].slice(0, 30);
    for (let k = 0; k < need.length; k += 6) await Promise.all(need.slice(k, k + 6).map(async p => { const x = await esi(`/universe/planets/${p}/`); if (x.data) PLANETS[p] = [x.data.name, x.data.type_id]; }));
    if (need.length) store.set('roam.planets', PLANETS);
  }catch(e){ hkHistErr = true; }
  needList = true;
  hkRender();
}
const hkHist = h => { const o = HK_HIST && HK_HIST.hooks && HK_HIST.hooks[h.planet]; return o ? { watched:o[0], raids:o[1], last:o[2], streak:o[3], exact:!!o[4] } : null; };
function hkStart(){
  const c = hkC();
  if (c.from){ const q = c.from.trim().toLowerCase(); let i = BYNAME.get(q); if (i == null) i = KSPACE.find(k => NAMES[k].toLowerCase().startsWith(q)); return i == null ? null : i; }
  const m = [M.get(Number(cfg.who)), M.get(bossId), ...M.values()].find(x => x && x.sys != null);   // mon perso, sinon le boss ou un membre (fleet d'exemple)
  return m ? m.sys : null;
}
function hkDist(){
  const s = hkStart(); if (s == null) return null;
  if (hkDistC.s !== s){ hkDistC = { s, d:ball([s], 120) }; }
  return hkDistC.d;
}
const hkAgo = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days'; };
const hkT = (t, withDay) => { const o = { hour:'2-digit', minute:'2-digit', hour12:false }; if (withDay) o.weekday = 'short'; if (!hkC().local) o.timeZone = 'UTC';
  try{ return new Date(t).toLocaleString((window.I18N && I18N.lang) || 'en', o); }catch(e){ return new Date(t).toISOString().slice(11, 16); } };
function hkMatch(h, now, d){
  const c = hkC(), off = new Set(cfg.hookOff || []);
  if (off.has(hookKind(h)[0])) return false;
  if (!c.up && !hookOpen(h, now)) return false;
  if (c.pin && !HK_PIN.has(h.planet)) return false;
  if (c.reg && regName(h.i) !== c.reg) return false;
  if (c.q){ const q = c.q.trim().toLowerCase(); if (q && ![NAMES[h.i], hookPlanet(h), hookOwner(h)].some(x => String(x).toLowerCase().includes(q))) return false; }
  if (c.maxJ > 0 && d){ const j = d.get(h.i); if (j == null || j > c.maxJ) return false; }
  if (c.nr > 0){ const H = hkHist(h); if (!H || H.streak < c.nr) return false; }
  return true;
}
function hkRows(){
  const now = Date.now(), d = hkDist(), c = hkC();
  const rows = hkNow().filter(h => hkMatch(h, now, d));
  const val = h => { const e = hookLoot(h); return e ? e.isk : 0; }, jd = h => d && d.has(h.i) ? d.get(h.i) : 999;
  const tm = (a, b) => (hookOpen(b, now) - hookOpen(a, now)) || ((hookOpen(a, now) ? a.end - b.end : a.start - b.start));
  rows.sort(c.sort === 'jumps' ? (a, b) => jd(a) - jd(b) || tm(a, b)
    : c.sort === 'value' ? (a, b) => val(b) - val(a) || tm(a, b)
    : c.sort === 'nr' ? (a, b) => { const x = hkHist(a), y = hkHist(b); return ((y ? y.exact : 0) - (x ? x.exact : 0)) || ((y ? y.streak : -1) - (x ? x.streak : -1)) || tm(a, b); }
    : tm);
  return rows;
}
/* une visite possible ? arrivée = départ + sauts × min/saut ; pillage = max(arrivée, ouverture) + min/pillage, avant la fin de la fenêtre */
const hkVisit = (t, jumps, h) => { const c = hkC(), arr = t + jumps * c.mpj * 60e3, beg = Math.max(arr, h.start), fin = beg + c.mpr * 60e3; return fin <= h.end ? { arr, beg, fin } : null; };
function hkBest(rows){
  const d = hkDist(); if (!d) return [];
  const now = Date.now(), t0 = now + hkC().leave * 60e3, out = [];
  for (const h of rows){ const j = d.get(h.i); if (j == null) continue; const v = hkVisit(t0, j, h); if (!v) continue;
    const e = hookLoot(h), val = e ? e.isk : 1; out.push({ h, j, v, score:val / (1 + j / 8) }); }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}
/* route : 12 skyhooks au plus ; programmation dynamique sur les sous-ensembles (le plus de skyhooks, puis le plus de butin, puis le plus tôt) */
function hkBuild(){
  const s = hkStart(); if (s == null){ hkRoute = { err:'Set a starting system first (or choose your character).' }; return; }
  const list = hkNow().filter(h => HK_SEL.has(hkKey(h))).slice(0, 12); if (!list.length){ hkRoute = { err:'Tick skyhooks in the table first (12 at most).' }; return; }
  const n = list.length, c = hkC(), t0 = Date.now() + c.leave * 60e3;
  const D = [ball([s], 120), ...list.map(h => ball([h.i], 120))], dj = (a, b) => { const x = D[a].get(b === -1 ? s : list[b].i); return x == null ? Infinity : x; };   // a : 0 = départ, k + 1 = skyhook k
  const val = list.map(h => { const e = hookLoot(h); return e ? e.isk : 0; });
  const S = 1 << n, fin = new Float64Array(S * n).fill(Infinity), par = new Int32Array(S * n).fill(-1);
  for (let k = 0; k < n; k++){ const v = hkVisit(t0, dj(0, k), list[k]); if (v) fin[(1 << k) * n + k] = v.fin; }
  for (let m = 1; m < S; m++) for (let k = 0; k < n; k++){ const f = fin[m * n + k]; if (!isFinite(f)) continue;
    for (let q = 0; q < n; q++){ if (m & (1 << q)) continue; const v = hkVisit(f, dj(k + 1, q), list[q]); if (!v) continue; const mm = m | (1 << q);
      if (v.fin < fin[mm * n + q]){ fin[mm * n + q] = v.fin; par[mm * n + q] = k; } } }
  let best = null;
  for (let m = 1; m < S; m++) for (let k = 0; k < n; k++){ const f = fin[m * n + k]; if (!isFinite(f)) continue;
    let cnt = 0, vv = 0; for (let q = 0; q < n; q++) if (m & (1 << q)){ cnt++; vv += val[q]; }
    const end = f + (c.back ? (dj(k + 1, -1) === Infinity ? 1e15 : dj(k + 1, -1) * c.mpj * 60e3) : 0);
    if (!best || cnt > best.cnt || (cnt === best.cnt && (vv > best.vv || (vv === best.vv && end < best.end)))) best = { m, k, cnt, vv, end }; }
  if (!best){ hkRoute = { err:'None of these skyhooks can be reached and raided before its window closes.' }; return; }
  const order = []; let m = best.m, k = best.k; while (k >= 0){ order.unshift(k); const p = par[m * n + k]; m &= ~(1 << k); k = p; }
  const steps = []; let t = t0, prev = 0, jumps = 0;
  for (const q of order){ const j = dj(prev, q), v = hkVisit(t, j, list[q]); steps.push({ h:list[q], j, ...v }); jumps += j; t = v.fin; prev = q + 1; }
  const back = c.back ? dj(prev, -1) : 0; if (c.back) jumps += back;
  hkRoute = { s, steps, skipped:list.filter((h, q) => !order.includes(q)), jumps, back, end:best.end, isk:best.vv };
}
async function hkWp(ids, clear){
  if (clear && !SAMPLE && tokOf(cfg.who)){
    let a = sysOf(cfg.who);
    const enabled = await chooseRoute(ids,'shorter',a);
    if (enabled == null) return;
    if (enabled) ids = ids.flatMap(id => {
      const path = gatePath(a,IDX.get(id),'shorter',true);
      a = IDX.get(id);
      return path ? routeWaypoints(path,'shorter',true) : [id];
    });
  }
  const t = await fresh(tokOf(cfg.who));
  if (!t){ toast(L('Log in with EVE to send destinations to your game.'), true); return; }
  if (!scopesOf(t).includes(WP_SCOPE)){ toast(L('This character has not given the permission to set destinations yet.'), true); return; }
  let r = null;
  for (let k = 0; k < ids.length; k++){ r = await esi(`/ui/autopilot/waypoint/?add_to_beginning=false&clear_other_waypoints=${clear && k === 0}&destination_id=${ids[k]}`, t, { method:'POST' });
    if (!(r.status === 204 || r.status === 200)) break; }
  const ok = r && (r.status === 204 || r.status === 200), nmS = IDX.has(ids[ids.length - 1]) ? NAMES[IDX.get(ids[ids.length - 1])] : '';
  toast(ok ? L(clear ? 'Destination set in game: ' : 'Waypoint added in game: ') + nmS + (ids.length > 1 ? ` (${ids.length})` : '') : L('EVE refused the destination: is the character logged in to the game?'), !ok);
  try{ if (window.atVoice) window.atVoice(ok ? (clear ? 'sent' : 'waypoint') : 'fail', nmS); }catch(e){}
}
const hkLine = h => `${NAMES[h.i]} (${secTxt(h.i)}, ${regName(h.i)}) · ${hookPlanet(h)} · ${hookKind(h)[1]} · ${hkT(h.start, true)}–${hkT(h.end)} ${hkC().local ? '' : 'EVE'}`.trim();
const hkCopy = txt => { try{ navigator.clipboard.writeText(txt); toast(L('Copied.')); }catch(e){} };
const dotlan = i => 'https://evemaps.dotlan.net/system/' + encodeURIComponent(NAMES[i].replace(/ /g, '_'));
function hkIcs(rows){
  const z = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), ev = [];
  for (const h of rows){ for (const [a, b, est] of [[h.start, h.end, 0], [h.start + 72 * 3600e3, h.end + 72 * 3600e3, 1]])
    ev.push(['BEGIN:VEVENT', `UID:${h.planet}-${a}@anoikistraveler.com`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(a)}`, `DTEND:${z(b)}`,
      `SUMMARY:Skyhook ${hookPlanet(h)} (${hookKind(h)[1]})${est ? ' (estimated)' : ''}`, `DESCRIPTION:${NAMES[h.i]} ${secTxt(h.i)} · ${regName(h.i)}${hookOwner(h) ? ' · ' + hookOwner(h) : ''}`, 'END:VEVENT'].join('\r\n')); }
  const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Anoikis Roamer//Skyhooks//EN', ...ev, 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type:'text/calendar' })); a.download = 'skyhooks.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/* alertes : une fenêtre qui vient de s'ouvrir (moins de 15 min) et qui passe les filtres (ou épinglée) ; une fois par fenêtre */
function hkAlertTick(){
  const c = hkC(); if (!c.al || !cfg.hooks) return;
  const now = Date.now(), d = hkDist(); let fired = 0;
  for (const h of hkNow()){
    if (!hookOpen(h, now) || now - h.start > 15 * 60e3 || HK_AL[hkKey(h)]) continue;
    if (c.alPin ? !HK_PIN.has(h.planet) : !hkMatch(h, now, d)) continue;
    HK_AL[hkKey(h)] = now; fired++;
    const msg = L('Skyhook window open: ') + `${NAMES[h.i]} · ${hookPlanet(h)} · ${hookKind(h)[1]}`;
    if (fired === 1){ toast('◆ ' + msg); beep(true); }
    if (c.alNotif && 'Notification' in window && Notification.permission === 'granted'){ try{ new Notification('Anoikis Roamer', { body:msg, tag:'hk' + hkKey(h) }); }catch(e){} }
  }
  if (fired){ for (const k of Object.keys(HK_AL)) if (now - HK_AL[k] > 864e5) delete HK_AL[k]; store.set('roam.hkAl', HK_AL); }
}
function hkHistTxt(h){
  if (!HK_HIST) return '';
  const H = hkHist(h); if (!H) return '<span class="dim">No history yet</span>';
  const a = H.exact ? `<span>Not raided for ${H.streak} window${H.streak === 1 ? '' : 's'}</span>` : `<span>At least ${H.streak} window${H.streak === 1 ? '' : 's'} not raided</span>`;
  return a + (H.last ? ` · <span class="dim">last raided ${hkAgo(Date.now() - H.last)} ago</span>` : '');
}
function hkRender(){
  const w = $('#hkT'); if (!w || w.hidden) return;
  const c = hkC(), now = Date.now(), all = hkNow(), rows = hkRows(), d = hkDist();
  $('#hkTC').textContent = `(${rows.length})`;
  for (const b of document.querySelectorAll('#hkTab button')) b.setAttribute('aria-pressed', String(b.dataset.t === hkTab));
  $('#hkPList').hidden = hkTab !== 'list'; $('#hkPLog').hidden = hkTab !== 'log';
  $('#hkSum').innerHTML = `<span>${rows.length} shown of ${all.length} listed</span>` + (hookAt ? ` · <span>EVE data read ${Math.max(0, Math.round((now - hookAt) / 60000))} min ago</span>` : '')
    + '<br>' + (HK_HIST && HK_HIST.since ? `<span>Raid history since ${new Date(HK_HIST.since).toISOString().slice(0, 10)}, read every 10 min by the site's server</span>`
      : hkHistErr ? '<span class="warn">Raid history: the server does not offer it yet.</span>' : '<span>Reading the raid history…</span>');
  // sélecteur de régions (celles des skyhooks listés)
  const rs = $('#hkReg'), regs = [...new Set(all.map(h => regName(h.i)))].sort(), want = ['', ...regs].join('|');
  if (rs.dataset.k !== want){ rs.dataset.k = want; rs.innerHTML = '<option value="">All regions</option>' + regs.map(r => `<option value="${esc(r)}" data-noi18n>${esc(r)}</option>`).join(''); }
  rs.value = c.reg;
  $('#hkStartTxt').textContent = hkStart() != null ? NAMES[hkStart()] : '';
  if (hkTab === 'log') return hkLogRender();
  // meilleures cibles
  const best = hkBest(rows);
  $('#hkBest').innerHTML = !d ? '<p class="dim">Set a starting system (or choose your character) to see the best targets and build a route.</p>'
    : `<div class="hkH"><b>Best targets right now</b> <span class="dim">top 5</span><span class="grow"></span>${best.length ? '<button type="button" data-a="bestSel">Tick these</button> <button type="button" data-a="bestRoute">Build a route to these</button>' : ''}</div>`
      + (best.length ? '<ol>' + best.map(x => { const e = hookLoot(x.h); return `<li><button type="button" class="hkLk" data-sys="${x.h.i}"><b data-noi18n>${esc(NAMES[x.h.i])}</b></button> <span class="sec ${secClass(x.h.i)}">${secTxt(x.h.i)}</span> · <span data-noi18n>${esc(hookPlanet(x.h))}</span> · <span class="jd">${x.j} j</span> · ${hookWhen(x.h, now)}${e ? ` · <span class="lt" data-noi18n>${lootTxt(e)}</span>` : ''}</li>`; }).join('') + '</ol>'
        : '<p class="dim">No skyhook can be reached and raided in time with these settings.</p>');
  // route
  $('#hkSelN').textContent = HK_SEL.size ? `(${HK_SEL.size} / 12)` : '';
  const R = hkRoute, rb = $('#hkRoute'); if (R && !hkRender.rbOpen){ $('#hkRB').open = true; } hkRender.rbOpen = !!R;   // une nouvelle route ouvre le constructeur
  if (!R) rb.innerHTML = '';
  else if (R.err) rb.innerHTML = `<p class="warn">${R.err}</p>`;
  else rb.innerHTML = `<ol class="hkRt"><li class="dim"><span>Start:</span> <b data-noi18n>${esc(NAMES[R.s])}</b> · <span data-noi18n>${hkT(Date.now() + c.leave * 60e3)}</span></li>`
      + R.steps.map(x => `<li><button type="button" class="hkLk" data-sys="${x.h.i}"><b data-noi18n>${esc(NAMES[x.h.i])}</b></button> <span class="sec ${secClass(x.h.i)}">${secTxt(x.h.i)}</span> · <span data-noi18n>${esc(hookPlanet(x.h))}</span> · <span class="jd">${x.j} j</span> · <span>arrive</span> <span data-noi18n>${hkT(x.arr)}</span>${x.beg > x.arr + 30e3 ? ` · <span>wait</span> <span data-noi18n>${hmTxt(x.beg - x.arr)}</span>` : ''} · <span>leave</span> <span data-noi18n>${hkT(x.fin)}</span></li>`).join('')
      + (c.back ? `<li class="dim"><span>Back to start:</span> <span class="jd">${R.back} j</span></li>` : '') + '</ol>'
      + `<p><b>${R.steps.length}</b> <span>skyhooks</span> · <b>${R.jumps}</b> <span>jumps</span> · <span>done at</span> <span data-noi18n>${hkT(R.end)}</span>${R.isk ? ` · <span class="lt" data-noi18n>≈ ${iskTxt(R.isk)} ISK</span>` : ''}</p>`
      + (R.skipped.length ? `<p class="warn"><span>Left out (cannot be reached in time):</span> <span data-noi18n>${R.skipped.map(h => esc(NAMES[h.i])).join(', ')}</span></p>` : '')
      + '<div class="hkH"><button type="button" data-a="routeGame">Set this route in my game</button> <button type="button" data-a="routeCopy">Copy</button></div>';
  // tableau
  const tb = $('#hkTbl');
  tb.innerHTML = !cfg.hooks ? '<p class="dim">Raidable skyhooks are switched off in the Skyhooks window.</p>' : !rows.length ? `<p class="dim">${HOOKS.length ? 'No skyhook matches these filters.' : 'Reading EVE…'}</p>`
    : '<table class="hkTb"><thead><tr><th title="Pin">☆</th><th title="Route">✓</th><th>Window</th><th>System</th><th>Planet</th><th>Owner</th><th>Loot</th><th>History</th><th></th></tr></thead><tbody>' + rows.slice(0, 250).map(h => {
      const i = h.i, k = hookKind(h), e = hookLoot(h), j = d && d.has(i) ? d.get(i) : null, key = hkKey(h), op = hookOpen(h, now);
      return `<tr class="${op ? 'on' : ''}" data-k="${key}" data-sys="${i}">
        <td><button type="button" class="pin${HK_PIN.has(h.planet) ? ' on' : ''}" data-a="pin" title="Pin: pinned skyhooks can be shown alone and alerted alone">${HK_PIN.has(h.planet) ? '★' : '☆'}</button></td>
        <td><input type="checkbox" data-a="sel" ${HK_SEL.has(key) ? 'checked' : ''} title="Add to the route builder"></td>
        <td class="hw">${hookWhen(h, now)}<br><span class="dim" data-noi18n>${hkT(h.start, true)}–${hkT(h.end)}</span><br><span class="dim">next (est.)</span> <span class="dim" data-noi18n>${hkT(h.start + 72 * 3600e3, true)}</span></td>
        <td><button type="button" class="hkLk" data-sys="${i}"><b data-noi18n>${esc(NAMES[i])}</b></button> <span class="sec ${secClass(i)}">${secTxt(i)}</span>${j != null ? ` <span class="jd">${j} j</span>` : ''}<br><span class="dim" data-noi18n>${esc(regName(i))}</span></td>
        <td><b style="color:${k[2]}">${op ? '◆' : '◇'}</b> <span data-noi18n>${esc(hookPlanet(h))}</span><br><span class="dim">${k[1]}</span></td>
        <td class="dim" data-noi18n>${esc(hookOwner(h))}</td>
        <td class="lt" data-noi18n title="${e ? esc(lootTitle(e)) : ''}">${lootTxt(e)}</td>
        <td class="hh">${hkHistTxt(h)}</td>
        <td class="act"><button type="button" data-a="dest" title="Set destination in my game">⚑</button><button type="button" data-a="wp" title="Add a waypoint in my game">+</button><button type="button" data-a="copy" title="Copy">⧉</button><a href="${dotlan(i)}" target="_blank" rel="noopener" title="Dotlan">D</a></td></tr>`; }).join('') + '</tbody></table>'
      + (rows.length > 250 ? `<p class="dim">${rows.length - 250} more: narrow the filters.</p>` : '');
}
function hkLogRender(){
  const box = $('#hkLog'), log = (HK_HIST && HK_HIST.log) || [];
  if (!HK_HIST){ box.innerHTML = `<p class="dim">${hkHistErr ? 'Raid history: the server does not offer it yet.' : 'Reading the raid history…'}</p>`; return; }
  const st = HK_HIST.status;
  box.innerHTML = (st ? `<p class="dim"><span>Last check of EVE's list:</span> <span data-noi18n>${hkAgo(Date.now() - st.t)}</span> · <span data-noi18n>${st.n}</span> <span>skyhooks</span>${st.ok ? '' : ' · <span class="warn">EVE did not answer</span>'}</p>` : '')
    + '<p class="dim">A skyhook that leaves EVE\'s list while its window is still open was raided (or its structure was lost). Checked every 10 min.</p>'
    + (!log.length ? '<p class="dim">No raid noticed yet.</p>' : '<table class="hkTb"><thead><tr><th>Noticed</th><th>System</th><th>Planet</th><th>Window</th></tr></thead><tbody>' + log.map(([t, p, sid, s, e]) => {
      const i = IDX.get(sid), h = { planet:p }, k = hookKind(h);
      return `<tr data-sys="${i ?? ''}"><td><span data-noi18n>${hkAgo(Date.now() - t)}</span><br><span class="dim" data-noi18n>${hkT(t, true)}</span></td><td>${i != null ? `<button type="button" class="hkLk" data-sys="${i}"><b data-noi18n>${esc(NAMES[i])}</b></button> <span class="sec ${secClass(i)}">${secTxt(i)}</span><br><span class="dim" data-noi18n>${esc(regName(i))}</span>` : sid}</td>
        <td><b style="color:${k[2]}">◆</b> <span data-noi18n>${esc(hookPlanet(h))}</span><br><span class="dim">${k[1]}</span></td><td class="dim" data-noi18n>${hkT(s, true)}–${hkT(e)}</td></tr>`; }).join('') + '</tbody></table>');
}
function hkInit(){
  for (const note of document.querySelectorAll('[data-hook-est-note]')){
    note.textContent = HOOK_EST_NOTE[window.I18N?.lang] || HOOK_EST_NOTE.en;
  }
  const w = $('#hkT'); if (!w) return;
  floatW(w, 'roam.hkTW', hkRender);
  const c = hkC(), open = v => { w.hidden = !v; store.set('roam.hkTOpen', !!v); if (v){ hkHistLoad(); hkRender(); } };
  $('#hBig').onclick = () => open(w.hidden); $('#hkTX').onclick = () => open(false);
  if (store.get('roam.hkTOpen', false)) open(true);
  const bind = (id, k, num) => { const el = $(id); if (el.type === 'checkbox') el.checked = !!c[k]; else el.value = c[k] || (num ? 0 : '');
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', () => { const cc = hkC(); cc[k] = el.type === 'checkbox' ? el.checked : num ? Math.max(0, Number(el.value) || 0) : el.value; saveCfg(); hkRender(); }); };
  bind('#hkFrom', 'from'); bind('#hkMaxJ', 'maxJ', 1); bind('#hkNr', 'nr', 1); bind('#hkReg', 'reg'); bind('#hkQ', 'q'); bind('#hkSort', 'sort'); bind('#hkUp', 'up'); bind('#hkPinOnly', 'pin'); bind('#hkLocal', 'local');
  bind('#hkMpj', 'mpj', 1); bind('#hkMpr', 'mpr', 1); bind('#hkLeave', 'leave', 1); bind('#hkBack', 'back'); bind('#hkAl', 'al'); bind('#hkAlPin', 'alPin'); bind('#hkAlNotif', 'alNotif');
  $('#hkAlNotif').addEventListener('change', e => { if (e.target.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission(); });
  const rg = $('#hkReag'), off = () => new Set(cfg.hookOff || []);
  const syncReag = () => { const o = off(); rg.value = o.has('ice') && !o.has('lava') ? 'lava' : o.has('lava') && !o.has('ice') ? 'ice' : 'all'; };
  syncReag(); rg.onchange = () => { cfg.hookOff = rg.value === 'lava' ? ['ice'] : rg.value === 'ice' ? ['lava'] : []; saveCfg(); needList = true; hkRender(); };
  $('#hTy').addEventListener('change', () => { syncReag(); hkRender(); });
  $('#hkTab').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; hkTab = b.dataset.t; if (hkTab === 'log') hkHistLoad(); hkRender(); };
  $('#hkIcs').onclick = () => hkIcs(hkRows());
  $('#hkAddShown').onclick = () => { for (const h of hkRows()){ if (HK_SEL.size >= 12) break; HK_SEL.add(hkKey(h)); } hkRender(); };
  $('#hkClear').onclick = () => { HK_SEL.clear(); hkRoute = null; hkRender(); };
  $('#hkGo').onclick = () => { hkBuild(); hkRender(); };
  w.addEventListener('click', e => {
    const lk = e.target.closest('.hkLk'); if (lk){ focusSysFn && focusSysFn(Number(lk.dataset.sys)); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const tr = a.closest('tr'), h = tr ? hkNow().find(x => hkKey(x) === tr.dataset.k) : null, act = a.dataset.a;
    if (act === 'pin' && h){ HK_PIN.has(h.planet) ? HK_PIN.delete(h.planet) : HK_PIN.add(h.planet); store.set('roam.hkPin', [...HK_PIN]); hkRender(); }
    else if (act === 'sel' && h){ if (a.checked && HK_SEL.size >= 12){ a.checked = false; toast(L('12 skyhooks at most in a route.'), true); return; } a.checked ? HK_SEL.add(hkKey(h)) : HK_SEL.delete(hkKey(h)); $('#hkSelN').textContent = HK_SEL.size ? `(${HK_SEL.size} / 12)` : ''; }
    else if (act === 'dest' && h) hkWp([IDS[h.i]], true);
    else if (act === 'wp' && h) hkWp([IDS[h.i]], false);
    else if (act === 'copy' && h) hkCopy(hkLine(h));
    else if (act === 'bestSel' || act === 'bestRoute'){ const b = hkBest(hkRows()); if (act === 'bestRoute') HK_SEL.clear(); for (const x of b) if (HK_SEL.size < 12) HK_SEL.add(hkKey(x.h)); if (act === 'bestRoute') hkBuild(); hkRender(); }
    else if (act === 'routeGame' && hkRoute && hkRoute.steps) hkWp([...hkRoute.steps.map(x => IDS[x.h.i]), ...(hkC().back ? [IDS[hkRoute.s]] : [])], true);
    else if (act === 'routeCopy' && hkRoute && hkRoute.steps) hkCopy(hkRoute.steps.map((x, n) => `${n + 1}. ${hkLine(x.h)} · ${x.j} j · ${hkT(x.arr)}`).join('\n'));
  });
  w.addEventListener('mouseover', e => { const r = e.target.closest('[data-sys]'); hover = r && r.dataset.sys !== '' ? Number(r.dataset.sys) : null; });
  w.addEventListener('mouseleave', () => { hover = null; });
  setInterval(() => { if (!w.hidden && !document.hidden && !w.classList.contains('min') && !w.contains(document.activeElement && document.activeElement.matches('input[type=text],input:not([type]),input[type=number]') ? document.activeElement : null)) hkRender(); if (!w.hidden) hkHistLoad(); }, 5000);
}

/* ---------- Entrées de Thera et Turnur (EVE-Scout, public, 12/12/2026) ----------
   api.eve-scout.com/v2/public/signatures, relu toutes les 5 min : chaque trou de ver de Thera (31000005) ou de Turnur (30002086) et son système de sortie.
   Sur la carte : point qui pulse et arcs, bleu = Thera, vert = Turnur (13/12/2026, choix du propriétaire) (pastille TH / TU à côté du système, petit point sur le fond de New Eden).
   Fenêtre « Thera / Turnur » : l'entrée la plus proche de chacun, en sauts par les portes depuis MON perso (TT_D, sans limite), puis les autres. */
const TT_HUBS = [{ id:31000005, key:'th', name:'Thera', tag:'TH', col:'#4d94ff' }, { id:30002086, key:'tu', name:'Turnur', tag:'TU', col:'#45e38a' }];
/* chaque hub s'affiche ou non (bouton 👁 de la fenêtre Thera / Turnur, cfg.ttOff = clés cachées) : entrées, arcs, losange et nom */
const ttOn = h => !(cfg.ttOff || []).includes(h.key);
const TT_SIZE = { small:'S', medium:'M', large:'L', xlarge:'XL', capital:'XL' };
let TT = [], ttAt = 0, ttErr = '', TT_D = new Map(), ttFrom = null;
async function loadTT(force){
  if (!force && Date.now() - ttAt < 300000) return; ttAt = Date.now();
  try{
    const r = await fetch('https://api.eve-scout.com/v2/public/signatures', { signal:tmo(15000) }); if (!r.ok) throw r;
    const j = await r.json();
    TT = (Array.isArray(j) ? j : []).filter(c => c && (c.signature_type || 'wormhole') === 'wormhole' && TT_HUBS.some(h => h.id === Number(c.out_system_id)) && c.in_system_id)
      .map(c => ({ hub:TT_HUBS.find(h => h.id === Number(c.out_system_id)), sys:Number(c.in_system_id), i:IDX.get(Number(c.in_system_id)), name:c.in_system_name || '?',
        size:TT_SIZE[String(c.max_ship_size || '').toLowerCase()] || '?', exp:Date.parse(c.expires_at) || null, outSig:c.out_signature || '', inSig:c.in_signature || '' }))
      .filter(c => c.i != null);
    ttErr = '';
  }catch(e){ ttErr = 'EVE-Scout did not answer, retrying in 5 min.'; }
  needList = true;
}
const ttLive = () => { const now = Date.now(); return cfg.tt ? TT.filter(c => (!c.exp || c.exp > now) && ttOn(c.hub)) : []; };
function ttBy(){ const by = new Map(); for (const c of ttLive()) (by.get(c.i) || by.set(c.i, []).get(c.i)).push(c); return by; }
/* sauts par les portes depuis un système, sans limite (recalculé seulement si le départ change) */
function ttDist(from){
  if (from === ttFrom) return; ttFrom = from; TT_D = new Map(); if (from == null) return;
  TT_D.set(from, 0); let fr = [from];
  for (let d = 1; fr.length; d++){ const nx = []; for (const a of fr) for (const b of ADJ[a]) if (!TT_D.has(b)){ TT_D.set(b, d); nx.push(b); } fr = nx; }
}
const ttLeft = c => c.exp ? hmTxt(c.exp - Date.now()) : '?';

/* ---------- Partage par le serveur de la carte (anoikis-live) ----------
   Le boss envoie son jeton (roamPublish) : le serveur lit lui-même la fleet sur ESI et la garde 60 s.
   Un membre de cette fleet la relit (roamGet), même sans la permission fleet : seulement sur cette page, aucun accès à la carte. */
const LV = { ws:null, ready:null, seq:0, wait:new Map(), who:'', exp:0 };
let shareMsg = '', shareOk = false;
async function liveUrl(){ try{ const r = await fetch('/site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); return j.live || ''; } }catch(e){} return ''; }
function lvSend(o, ws){
  return new Promise((res, rej) => {
    const id = ++LV.seq;
    LV.wait.set(id, m => m.ok ? res(m) : rej(Object.assign(new Error(m.error || 'Server error'), { status:m.status })));
    setTimeout(() => { if (LV.wait.delete(id)) rej(new Error('No answer from the server')); }, 10000);
    try{ ws.send(JSON.stringify({ id, ...o })); }catch(e){ LV.wait.delete(id); rej(e); }
  });
}
window.addEventListener('at-entry', () => {
  const ws = LV.ws, visit = window.atVisit?.();
  if (visit && ws?.readyState === 1) lvSend({ op:'visit', from:'roamer', visit }, ws).catch(() => {});
});
function lvOpen(tok){
  if (LV.ready && LV.who === String(tok.charId) && Date.now() < LV.exp - 30000) return LV.ready;
  try{ if (LV.ws) LV.ws.close(); }catch(e){}
  LV.who = String(tok.charId); LV.exp = tok.exp || 0;
  const p = LV.ready = (async () => {
    const url = await liveUrl(); if (!url) throw new Error('No live server');
    const ws = new WebSocket(url.replace(/\/+$/, '').replace(/^http/, 'ws') + '/ws'); LV.ws = ws;
    ws.onmessage = e => { if (e.data === 'pong') return; let m; try{ m = JSON.parse(e.data); }catch(x){ return; } if (m.push){ onPush(m); return; } const w = LV.wait.get(m.id); if (w){ LV.wait.delete(m.id); w(m); } };
    ws.onclose = () => { if (LV.ws === ws){ LV.ws = null; LV.ready = null; } };
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('Live server unreachable'));
      setTimeout(() => { if (ws.readyState !== 1){ try{ ws.close(); }catch(e){} rej(new Error('Live server unreachable')); } }, 8000); });   // connexion qui ne s'ouvre jamais
    await lvSend({ op:'auth', visit:window.atVisit?.(), token:tok.access_token, from:'roamer' }, ws);   // from : le serveur compte les connexions de Roamer à part
    return ws;
  })();
  p.catch(() => { if (LV.ready === p) LV.ready = null; });
  return p;
}
async function lv(tok, op, extra){ const ws = await lvOpen(tok); return lvSend({ op, ...(extra || {}) }, ws); }
/* position propre de chaque membre (roamSelf) : la page de chaque membre envoie celle de son perso, lue avec son jeton ; le serveur la met
   à la place des données de fleet d'EVE (jusqu'à ~30 s de retard) pendant 30 s. Envoyée quand elle change, et toutes les SELF_EVERY ms (sous les 30 s du serveur).
   Économie (12/12/2026) : chaque message envoyé au serveur compte dans le quota gratuit de Cloudflare (100 000 requêtes / jour, 20 messages = 1 requête,
   partagé avec la carte v3) ; les messages du serveur vers les pages sont gratuits. */
const SELF_EVERY = 20000, PUB_EVERY = 10000, SOLO_ASK = 20000;
let SELF = { list:[], at:0 }, selfSent = { k:'', t:0 };
function sendSelf(me, v){
  if (!me || !v) return; const k = v.sys + ':' + v.station + ':' + v.ship;
  if (k === selfSent.k && Date.now() - selfSent.t < SELF_EVERY) return; selfSent = { k, t:Date.now() };
  lv(me, 'roamSelf', { sys:v.sys, station:v.station, ship:v.ship }).catch(() => {});   // serveur plus ancien : « Unknown operation », sans gêne
}
/* Envois du serveur (roamPush) dès que la fleet change : un saut d'un membre, une nouvelle lecture chez EVE, la destination.
   Membre : la fleet entière (mêmes données que roamGet) ; boss : les positions envoyées par les pages des membres.
   Les messages du serveur sont gratuits chez Cloudflare : la page ne redemande la fleet (roamGet) que toutes les SH_ASK ms, en secours. */
const SH_ASK = 30000, SH_PUSH = 25000;   // le boss relit la fleet toutes les 10 s et le serveur l'envoie aussitôt : sans envoi depuis SH_PUSH ms, on la redemande
let SHP = { data:null, at:0, getAt:0, noneAt:0 }, lastFleetRows = null, pubAt = 0;
function onPush(m){
  if (m.push === 'roamEnd'){ if (mode === 'shared' || SHP.data) fleetEnded(Number(m.t) || Date.now()); return; }
  if (m.push === 'roam' && m.data && m.data.t && m.data.t <= ENDED_T) return;   // fleet dissolved by the FC: older data ignored
  if (m.push === 'roam' && m.data){ SHP.data = m.data; SHP.at = Date.now(); if (mode === 'shared') applyShared(m.data, true); }
  else if (m.push === 'roamSelf' && Array.isArray(m.self)){ SELF = { list:m.self, at:Date.now() }; bossState(m); if (mode === 'fleet' && lastFleetRows) applyFleet(lastFleetRows.rows, lastFleetRows.mine); }
}
const ownLoc = () => { const o = new Map(); for (const t of chars()){ const v = LOC.get(t.charId); if (v && Date.now() - v.exp < 30000) o.set(t.charId, v); } return o; };
function applyFleet(rows, mine){
  lastFleetRows = { rows, mine };
  applyMembers(rows.map(x => { const v = mine.get(x.character_id), o = v ? null : selfOf(x.character_id);   // mes persos, sinon la position envoyée par la page du membre
    return { id:x.character_id, sysId:v ? v.sys : o ? o.sys : x.solar_system_id, ship:x.ship_type_id, station:v ? v.station : o ? o.station : (x.station_id || x.structure_id || null), role:x.role }; }));
  if (!polling) render();
}
function applyShared(sh, pushed){
  const mine = ownLoc();                                                      // mes persos : leur position directe, plus fraîche que celle relayée par le serveur
  applyMembers(sh.members.map(x => { const v = mine.get(x.id); return v ? { id:x.id, sysId:v.sys, ship:v.ship || x.ship, station:v.station, role:x.role } : { id:x.id, sysId:x.sys, ship:x.ship, station:x.station, role:x.role }; }));
  if (Array.isArray(sh.marks)) setMarks(sh.marks, true);
  if (Array.isArray(sh.dscans)) setDscans(sh.dscans, true);
  lastOk = sh.t || lastOk; DIAG.shared = { t:sh.t || 0, at:Date.now(), push:!!pushed };
  if (pushed){ shOkAt = Date.now(); if (!polling) render(); }   // la destination suit à la relecture suivante (chaque seconde, avec ces données)
}
const selfOf = id => Date.now() - SELF.at < 25000 ? SELF.list.find(x => x.id === id) : null;
async function sharePublish(me){
  if (!cfg.share){ if (shareOk){ shareOk = false; lv(me, 'roamStop').catch(() => {}); } shareMsg = ''; return; }
  if (shareOk && Date.now() - pubAt < PUB_EVERY) return;            // la fleet partagée est relue (par le serveur, chez EVE) toutes les 10 s au plus
  pubAt = Date.now();
  try{ const r = await lv(me, 'roamPublish', { token:me.access_token }); shareOk = true; shareMsg = ''; if (Array.isArray(r.self)) SELF = { list:r.self, at:Date.now() }; bossState(r); }
  catch(e){ shareOk = false; shareMsg = /Unknown operation/.test(e.message) ? 'The map server does not offer fleet sharing yet.' : 'Fleet not shared: ' + e.message; }
}
/* ---------- Dissoudre la fleet partagée (13/12/2026) ----------
   Le FC (boss qui partage) clique « Dissolve the fleet » (#bDissolve) : op serveur roamDissolve. Le serveur envoie { push:'roamEnd' } aux pages des membres
   et efface aussitôt tout ce qu'il gardait de cette fleet (membres, positions, vaisseaux, destinations, ordres, D-scans, scouts) ; le partage est coupé sur la page du FC.
   Chez chaque membre (fleetEnded) : la vue de la fleet se ferme, ses données sont retirées de la page, fenêtre #endBox qui explique pourquoi.
   Un membre qui a raté l'envoi l'apprend par roamGet (ended, 10 min). */
let ENDED_T = 0, ENDED_AT = 0;
function clearShared(){
  SRV_MARKS = []; SRV_DS = []; SCOUTS = new Set(); SDEST = null; SDESTS = new Map(); DEST = null; SELF = { list:[], at:0 }; needList = true;
}
const canDissolve = () => mode === 'fleet' && cfg.share && shareOk;
async function dissolveFleet(){
  if (!canDissolve()) return;
  if (!confirm(L('Dissolve the shared fleet? The fleet view closes on every member\'s page and the server erases everything it kept about this fleet (positions, ships, destinations, orders, D-scans). Sharing is turned off on this page: tick the box again to share a new fleet.'))) return;
  const me = await fresh(tokOf(cfg.who)); if (!me) return;
  let n = null;
  try{ const r = await lv(me, 'roamDissolve'); n = r.n; }
  catch(e){ if (!/Unknown operation/.test(e.message)){ toast(L('Fleet not dissolved:') + ' ' + e.message, true); return; } await lv(me, 'roamStop').catch(() => {}); }   // serveur plus ancien : simple arrêt du partage
  cfg.share = false; saveCfg(); $('#cShare').checked = false; shareOk = false; shareMsg = ''; clearShared();
  toast('⛔ ' + L('Fleet dissolved: the members\' fleet view is closed and the server erased the fleet\'s data.') + (n ? ' (' + n + ')' : ''));
  render();
}
function fleetEnded(t){
  if (t <= ENDED_T) return; ENDED_T = t; ENDED_AT = Date.now();
  M.clear(); SHP = { data:null, at:0, getAt:0, noneAt:Date.now() }; shOkAt = 0; leftAt = 0; bossId = null; DIAG.shared = null; mode = 'none'; clearShared();
  $('#endBox').hidden = false; beep();
  if (cfg.thrNotif && document.hidden && 'Notification' in window && Notification.permission === 'granted'){ try{ new Notification('Anoikis Roamer', { body:L('Fleet dissolved by the FC'), tag:'roamEnd' }); }catch(e){} }
  render();
}
/* ---------- Scouts (12/12/2026) ----------
   Le FC (boss qui partage la fleet) désigne ses scouts dans la liste de la fleet (bouton 🔭, op serveur roamScouts) ; tout le monde voit qui ils sont.
   Chaque scout peut avoir sa propre destination (roamDest to:<id du scout>, ou to:'scouts' = la même pour tous) : seule la page de ce scout la reçoit
   (SDEST) et la met dans son jeu ; la page du FC les a toutes (SDESTS : id du scout → destination). */
let SCOUTS = new Set(), SDEST = null, SDESTS = new Map(), scoutsSrv = false;   // scoutsSrv : le serveur gère les scouts (sinon roamDest enverrait « scouts seulement » à toute la fleet)
const isScout = id => SCOUTS.has(Number(id));
const canScout = () => (mode === 'fleet' && cfg.share && shareOk && scoutsSrv) || mode === 'sample';
function setScouts(ids){ const n = new Set((ids || []).map(Number)); if ([...n].join() !== [...SCOUTS].join()){ SCOUTS = n; needList = true; } }
const destObj = d => d && IDX.has(d.sys) ? { sys:IDX.get(d.sys), sysId:d.sys, t:d.t, mode:d.mode === 'safer' ? 'safer' : 'shorter' } : null;
function setSDestLocal(d){ SDEST = destObj(d); needList = true; }
function setSDests(o){ const n = new Map(); for (const [id, d] of Object.entries(o || {})){ const v = destObj(d); if (v) n.set(Number(id), v); }
  const key = m => [...m].map(([k, v]) => k + ':' + v.t).join(); if (key(n) !== key(SDESTS)){ SDESTS = n; needList = true; } }
/* scouts visés par le choix du FC (cfg.destTo : 'fleet', 'scouts' ou 's:<id>') */
const destTargets = () => cfg.destTo === 'scouts' ? [...SCOUTS] : /^s:/.test(cfg.destTo || '') && SCOUTS.has(Number(cfg.destTo.slice(2))) ? [Number(cfg.destTo.slice(2))] : null;
/* page du boss : ce que garde le serveur (après un rechargement, ou une autre page du boss) */
function bossState(r){
  if (!r || mode !== 'fleet') return;
  if (Array.isArray(r.scouts)){ scoutsSrv = true; setScouts(r.scouts); }
  if (r.sdests) setSDests(r.sdests);
  if (Array.isArray(r.marks)){ marksSrv = true; setMarks(r.marks, false); }
  if (Array.isArray(r.dscans)) setDscans(r.dscans, true);
}
async function toggleScout(id){
  const n = new Set(SCOUTS); n.has(id) ? n.delete(id) : n.add(id);
  if (mode === 'sample'){ SCOUTS = n; for (const k of SDESTS.keys()) if (!n.has(k)) SDESTS.delete(k); needList = true; return; }
  const me = await fresh(tokOf(cfg.who)); if (!me) return;
  try{ const r = await lv(me, 'roamScouts', { ids:[...n] }); setScouts(r.scouts); }
  catch(e){ if (/Unknown operation/.test(e.message)){ scoutsSrv = false; destMsg = 'The map server does not offer scouts yet.'; } else destMsg = 'Scouts not saved: ' + e.message; destBad = true; needList = true; }
}
/* ---------- Ordres du FC sur la carte (12/12/2026) ----------
   Clic droit sur un système : le FC (boss qui partage) y pose un ordre rapide (regroupement, hold sur la gate vers un système, hold, à éviter,
   hostiles, combat, texte court) ; op serveur roamMarks (toute la liste à chaque fois), reçue par chaque page de la fleet (marks), gardée 3 h.
   Sans fleet partagée (perso seul, ?sample) : ordres personnels gardés dans ce navigateur (roam.marks). Un membre (mode shared) les voit seulement. */
const MARK_K = {
  regroup:{ ic:'◎', lbl:'Regroup here', tag:'REGROUP', col:'#45e38a' },
  gate:{ ic:'⏸', lbl:'Hold on the gate to', tag:'HOLD GATE', col:'#ffb43b' },
  hold:{ ic:'✋', lbl:'Hold here', tag:'HOLD', col:'#7fb8ff' },
  hostile:{ ic:'⚠', lbl:'Hostiles reported', tag:'HOSTILES', col:'#ff7a2e' },
  avoid:{ ic:'⛔', lbl:'Avoid', tag:'AVOID', col:'#ff4d4d' },
  fight:{ ic:'⚔', lbl:'Fight here', tag:'FIGHT', col:'#ff4df0' },
  note:{ ic:'✎', lbl:'Note', tag:'NOTE', col:'#e8e8e8' } };
const MARK_TTL = 3 * 3600e3, MARK_MAX = 30;
const L = s => window.I18N ? I18N.t(s) : s;                               // textes dessinés sur la carte et des messages composés
let SRV_MARKS = [], marksSrv = null, LOCAL_MARKS = store.get('roam.marks', []);
const marksShared = () => mode === 'shared' || (mode === 'fleet' && cfg.share && shareOk);
const canMark = () => mode !== 'shared';                                   // FC qui partage : pour la fleet ; sinon pour soi
function marks(){ const now = Date.now(); return (marksShared() ? SRV_MARKS : LOCAL_MARKS).filter(x => now - x.t < MARK_TTL && IDX.has(x.sys)); }
const markOf = i => marks().find(x => x.sys === IDS[i]);
const markTxt = x => { const k = MARK_K[x.k] || MARK_K.note; return x.k === 'note' ? (x.txt || L('Note')) : x.k === 'gate' && x.to && IDX.has(x.to) ? L(k.lbl) + ' ' + NAMES[IDX.get(x.to)] : L(k.lbl); };
const mkey = x => x.sys + ':' + x.k + ':' + (x.to || '') + ':' + (x.txt || '') + ':' + x.t;
/* ordres reçus du serveur ; un membre est prévenu de chaque nouvel ordre (toast, bip si 🔔 Son, notification du bureau si cochée et page cachée) */
function setMarks(list, notify){
  const old = new Set(SRV_MARKS.map(mkey)), n = (list || []).filter(x => x && IDX.has(x.sys));
  if (n.map(mkey).join() === SRV_MARKS.map(mkey).join()) return;
  const nw = notify && marksSeen ? n.filter(x => !old.has(mkey(x)) && Date.now() - x.t < 120000) : [];
  SRV_MARKS = n; marksSeen = true; needList = true;
  if (nw.length){ const x = nw[nw.length - 1], msg = (MARK_K[x.k] || MARK_K.note).ic + ' ' + L('FC order') + ': ' + markTxt(x) + ' · ' + NAMES[IDX.get(x.sys)];
    toast(msg); beep();
    if (cfg.thrNotif && document.hidden && 'Notification' in window && Notification.permission === 'granted'){ try{ new Notification('Anoikis Roamer', { body:msg, tag:'mark' + x.sys }); }catch(e){} } }
}
let marksSeen = false;
async function saveMarks(list){
  list = list.filter(x => Date.now() - x.t < MARK_TTL).slice(-MARK_MAX);
  if (!marksShared()){ LOCAL_MARKS = list; store.set('roam.marks', list); needList = true; return; }
  const me = await fresh(tokOf(cfg.who)); if (!me) return;
  try{ const r = await lv(me, 'roamMarks', { marks:list }); marksSrv = true; SRV_MARKS = r.marks || list; needList = true; toast(L('Sent to the fleet')); }
  catch(e){ if (/Unknown operation/.test(e.message)){ marksSrv = false; toast(L('The map server does not offer FC orders yet.'), true); } else toast(L('Order not sent:') + ' ' + e.message, true); }
}
function putMark(i, k, extra){
  const list = marks().filter(x => x.sys !== IDS[i]);
  if (k) list.push(Object.assign({ sys:IDS[i], k, t:Date.now() }, extra || {}));
  saveMarks(list);
}
/* ---------- D-scans des scouts (12/12/2026) ----------
   Clic droit sur un système › « Paste a D-scan » : un scout (ou le FC) colle la copie du D-scan du jeu (colonnes séparées par tabulations :
   id du type, nom, type, distance). Rangé par type (nombre, sur grille = 10 000 km au plus) ; op serveur roamDscan, reçue par chaque page (dscans),
   un par système, gardé DS_TTL (10 min). Carte : logo 📡 à côté du système, un clic ouvre la fenêtre #dsW. Groupes et catégories : roamer/dscan-types.json.
   Sans fleet partagée : D-scans personnels (roam.dscans). */
const DS_TTL = 10 * 60e3, DS_GRID = 10000;   // km
let dsDraft = '', DS_HIT = [], SRV_DS = [], LOCAL_DS = store.get('roam.dscans', []), DST = null, dsOpen = null, dsSeen = false;
const dsShared = () => mode === 'shared' || (mode === 'fleet' && cfg.share && shareOk);
const canDscan = () => !dsShared() || mode === 'fleet' || isScout(Number(cfg.who));
function dscans(){ const now = Date.now(); return (dsShared() ? SRV_DS : LOCAL_DS).filter(d => now - d.t < DS_TTL && IDX.has(d.sys)); }
const dsOf = i => dscans().find(d => d.sys === IDS[i]);
async function dsTypes(){ if (DST) return DST; try{ const r = await fetch('dscan-types.json?v=2'); if (r.ok) DST = await r.json(); }catch(e){} return DST || (DST = { g:{}, t:{} }); }
/* lecture du texte collé : [[id du type, nom du type, nombre, sur grille], ...] et le nombre d'objets */
function dsParse(txt){
  const by = new Map(); let n = 0;
  for (const line of String(txt || '').split(/\r?\n/)){
    const c = line.split('\t').map(x => x.trim()); if (c.length < 3) continue;
    let id = 0, name, dist;
    if (/^\d+$/.test(c[0]) && c.length >= 4){ id = Number(c[0]); name = c[2]; dist = c[3]; } else { name = c[1]; dist = c[2]; }
    if (!name) continue; n++;
    // seulement les vaisseaux (catégorie 6) : drones, structures, portes, épaves, déployables… sont écartés
    if (!id && DST && DST.s) id = DST.s[name.toLowerCase()] || DST.s[String(c[1] || '').toLowerCase()] || 0;
    if (!DST || (DST.g[DST.t[id]] || [])[1] !== 6) continue;
    const m = String(dist || '').replace(/[\s ]/g, '').match(/^([\d.,]+)(km|m)$/i);
    const km = m ? Number(m[1].replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.')) / (m[2].toLowerCase() === 'm' ? 1000 : 1) : Infinity;
    const k = id || name, o = by.get(k) || by.set(k, [id, name, 0, 0]).get(k); o[2]++; if (km <= DS_GRID) o[3]++;
  }
  return { rows:[...by.values()].sort((a, b) => b[2] - a[2]).slice(0, 300), n };
}
function setDscans(list, notify){
  const key = l => l.map(d => d.sys + ':' + d.t).join();
  const n = (list || []).filter(d => d && IDX.has(d.sys)); if (key(n) === key(SRV_DS)) return;
  const old = new Set(SRV_DS.map(d => d.sys + ':' + d.t)), nw = notify && dsSeen ? n.filter(d => !old.has(d.sys + ':' + d.t) && d.by !== Number(cfg.who)) : [];
  SRV_DS = n; dsSeen = true; needList = true;
  if (nw.length){ const d = nw[nw.length - 1]; toast('📡 ' + L('D-scan from') + ' ' + nm(d.by) + ': ' + NAMES[IDX.get(d.sys)] + ' (' + dsShips(d) + ' ' + L('ships') + ')'); names([d.by]); }
}
const dsShips = d => d.rows.reduce((s, r) => s + r[2], 0);   // les lignes ne sont que des vaisseaux
async function postDscan(i, txt){
  await dsTypes();
  const p = dsParse(txt); if (!p.n){ toast(L('Nothing read: copy the D-scan in the game (Ctrl + A, Ctrl + C) and paste it here.'), true); return false; }
  if (!p.rows.length){ toast(L('No ship in this D-scan.')); }
  const d = { sys:IDS[i], by:Number(cfg.who) || 0, t:Date.now(), rows:p.rows, n:p.n };
  if (!dsShared()){ LOCAL_DS = dscans().filter(x => x.sys !== d.sys).concat(d); store.set('roam.dscans', LOCAL_DS); needList = true; dsShow(i); return true; }
  const me = await fresh(tokOf(cfg.who)); if (!me) return false;
  try{ const r = await lv(me, 'roamDscan', { sys:d.sys, rows:d.rows, n:d.n }); SRV_DS = (r.dscans || []).filter(x => IDX.has(x.sys)); needList = true; toast(L('D-scan sent to the fleet')); dsShow(i); return true; }
  catch(e){ toast(/Unknown operation/.test(e.message) ? L('The map server does not offer D-scans yet.') : L('D-scan not sent:') + ' ' + e.message, true); return false; }
}
async function dropDscan(i){
  if (!dsShared()){ LOCAL_DS = dscans().filter(x => x.sys !== IDS[i]); store.set('roam.dscans', LOCAL_DS); needList = true; return; }
  const me = await fresh(tokOf(cfg.who)); if (!me) return;
  try{ const r = await lv(me, 'roamDscan', { sys:IDS[i], rows:null }); SRV_DS = (r.dscans || []).filter(x => IDX.has(x.sys)); needList = true; }catch(e){ toast(L('D-scan not sent:') + ' ' + e.message, true); }
}
/* fenêtre D-scan : seulement les noms des vaisseaux, avec leur nombre quand il y en a plusieurs du même type (le collage a été trié à la lecture) */
function dsShow(i){ dsOpen = i; const w = $('#dsW'); w.hidden = false; w.classList.remove('min'); dsRender(); stackW(); }
function dsRender(){
  const w = $('#dsW'), box = $('#dsBody'); if (!w || w.hidden) return;
  const d = dsOpen != null ? dsOf(dsOpen) : null;
  if (!d){ box.innerHTML = `<p class="dim">${dsOpen != null ? 'This D-scan has expired.' : 'No D-scan.'}</p>`; $('#dsTitle').textContent = ''; return; }
  const i = IDX.get(d.sys), now = Date.now(), rows = d.rows.slice().sort((a, b) => b[2] - a[2] || String(a[1]).localeCompare(String(b[1])));
  $('#dsTitle').innerHTML = `<b data-noi18n>${esc(NAMES[i])}</b>`;
  box.innerHTML = `<div class="dmeta"><span class="sec ${secClass(i)}">${secTxt(i)}</span> ${d.by ? `<span>by</span> <b data-noi18n>${esc(nm(d.by))}</b> · ` : ''}<span data-noi18n>${ageTxt(now - d.t)}</span> · <span>expires in</span> <span data-noi18n>${Math.max(1, Math.ceil((DS_TTL - (now - d.t)) / 60000))} min</span></div>` +
    (rows.length ? `<div class="dsum"><b>${dsShips(d)}</b> <span>ships</span></div><div class="dl" data-noi18n>` + rows.map(r => `<div class="dr">${esc(r[1])}${r[2] > 1 ? ` <b>× ${r[2]}</b>` : ''}</div>`).join('') + '</div>' : '<p class="dim">No ship.</p>') +
    (canDscan() && (!dsShared() || mode === 'fleet' || d.by === Number(cfg.who)) ? '<button type="button" id="dsDel">✕ <span>Remove this D-scan</span></button>' : '');
  const del = $('#dsDel'); if (del) del.onclick = () => { dropDscan(i); };
}
/* destinations des scouts à montrer : toutes pour le FC, la mienne pour un scout ([id du scout, destination]) */
const scoutDests = () => mode === 'shared' ? (SDEST ? [[Number(cfg.who), SDEST]] : []) : [...SDESTS].filter(([id]) => SCOUTS.has(id));

/* ---------- Destination de la fleet ----------
   Le FC la choisit (roamDest) ; la page de chaque membre l'envoie dans SON jeu, avec SON jeton (permission esi-ui.write_waypoint.v1),
   une seule fois par destination (roam.destDone). Chaque membre choisit (cfg.destMode) : 'auto' = envoyée tout de suite
   (DEST_WAIT = 0), 'ask' = boutons Mettre dans mon jeu / Refuser, 'never' = jamais. */
let DEST = null, destMsg = '', destBad = false, destAsked = false, destPend = null;   // destPend : { d, at, tok }
const DEST_WAIT = 0;                     // mode auto : la destination part dans le jeu dès qu'elle arrive
const BYNAME = new Map(); for (let i = 0; i < N; i++) BYNAME.set(NAMES[i].toLowerCase(), i);
const destDone = store.get('roam.destDone', {});
/* points de passage à envoyer au jeu (comme compactWaypoints() de la galaxie v3) : on saute un système de la route seulement si
   tous les plus courts chemins jusqu'au suivant restent sur la route ou en high-sec (safer). Shorter : la destination seule suffit. */
function compactWaypoints(path, rmode){
  if (rmode !== 'safer' || path.length < 3) return [path[path.length - 1]];
  const onRoute = new Set(path), ok = v => onRoute.has(v) || isSafe(v);
  const out = []; let a = 0;
  while (a < path.length - 1){
    const s0 = path[a], dist = new Int32Array(N).fill(-1), all = new Float64Array(N), good = new Float64Array(N), q = [s0];
    dist[s0] = 0; all[s0] = 1; good[s0] = 1;
    for (let h = 0; h < q.length; h++){ const u = q[h];
      for (const v of ADJ[u]){ if (dist[v] === -1){ dist[v] = dist[u] + 1; q.push(v); } if (dist[v] === dist[u] + 1){ all[v] += all[u]; if (ok(v)) good[v] += good[u]; } } }
    let j = a + 1;
    while (j + 1 < path.length && dist[path[j + 1]] === j + 1 - a && good[path[j + 1]] === all[path[j + 1]]) j++;
    out.push(path[j]); a = j;
  }
  return out;
}
/* met la destination dans le jeu ; fromIdx = système du perso (pour la route safer), rmode = 'shorter' | 'safer' */
async function wpSend(tok, sysId, rmode, fromIdx){
  const nmS = IDX.has(sysId) ? NAMES[IDX.get(sysId)] : String(sysId);
  if (!tok || !scopesOf(tok).includes(WP_SCOPE)){ destMsg = 'This character has not given the permission to set destinations yet.'; destBad = true; return false; }
  if ($('#jbRoute').checked && jbPending) await jbPending;
  const path = fromIdx != null && IDX.has(sysId) && (rmode === 'safer' || useJB()) ? gatePath(fromIdx, IDX.get(sysId), rmode) : null;
  const wps = path ? routeWaypoints(path,rmode) : [sysId];
  let r = null;
  for (let k = 0; k < wps.length; k++){
    r = await esi(`/ui/autopilot/waypoint/?add_to_beginning=false&clear_other_waypoints=${k === 0}&destination_id=${wps[k]}`, tok, { method:'POST' });
    if (!(r.status === 204 || r.status === 200)) break;
  }
  const ok = r.status === 204 || r.status === 200;
  destMsg = ok ? 'Destination set in game: ' + nmS + (path?.some((v,k) => k && bridgeAt(path[k-1],v)) ? ' · JB' : wps.length > 1 ? ` · ${wps.length - 1} waypoints for the safer route` : '')
    : r.status === 401 || r.status === 403 ? 'EVE refused the destination: log in again with EVE and accept the permission to set destinations.'
    : r.status === 0 ? 'EVE could not be reached: check your connection.'
    : r.status === 420 ? 'Too many errors with EVE: wait a minute.'
    : `EVE refused the destination (error ${r.status}): is the character logged in to the game?`;
  destBad = !ok;
  try{ if (window.atVoice) window.atVoice(ok ? 'sent' : 'fail', nmS); }catch(e){}
  return ok;
}
function setDestLocal(d){ DEST = d && IDX.has(d.sys) ? { sys:IDX.get(d.sys), sysId:d.sys, t:d.t, mode:d.mode === 'safer' ? 'safer' : 'shorter' } : null; needList = true; }
const sysOf = charId => { const m = M.get(Number(charId)); return m && m.sys != null ? m.sys : null; };
/* membre : nouvelle destination reçue → dans son jeu (une fois) */
const curDest = k => k === 's' ? SDEST : DEST, doneKey = (charId, k) => k === 's' ? charId + ':s' : charId;
async function destFollow(me, d, kind){
  kind = kind || 'f';
  if (!d){ if (curDest(kind)) (kind === 's' ? setSDestLocal : setDestLocal)(null); return; }
  if (!curDest(kind) || curDest(kind).t !== d.t) (kind === 's' ? setSDestLocal : setDestLocal)(d);
  if (destDone[doneKey(me.charId, kind)] === d.t || cfg.destMode === 'never') return;
  if (!destPend || destPend.d.t !== d.t){ destPend = { d, kind, at:Date.now() + DEST_WAIT, charId:me.charId }; needList = true; }
  if (cfg.destMode === 'auto') destTick();
}
/* le membre accepte (ou le délai passe en mode auto) / refuse la destination en attente */
async function destAccept(manual=false){
  const p = destPend; if (!p || $('#sendRoute').open) return;
  if (manual){
    const enabled = await chooseRoute([p.d.sys],p.d.mode,sysOf(p.charId));
    if (enabled == null || destPend !== p) return;
    selectRouteJB(enabled);
  }
  destPend = null;
  destDone[doneKey(p.charId, p.kind)] = p.d.t; store.set('roam.destDone', destDone);
  await wpSend(await fresh(tokOf(p.charId)), p.d.sys, p.d.mode, sysOf(p.charId)); needList = true;
}
function destRefuse(){
  const p = destPend; if (!p) return; destPend = null;
  destDone[doneKey(p.charId, p.kind)] = p.d.t; store.set('roam.destDone', destDone);
  destMsg = 'Destination refused: your game was not changed.'; destBad = false; needList = true;
}
function destTick(){
  if (destPend && (!curDest(destPend.kind) || curDest(destPend.kind).t !== destPend.d.t || String(destPend.charId) !== cfg.who)){ destPend = null; needList = true; }
  if (destPend && cfg.destMode === 'auto' && Date.now() >= destPend.at) destAccept();
  const w = $('#dWait'); if (!w) return;
  w.hidden = !destPend;
  if (destPend){ const left = Math.max(0, Math.ceil((destPend.at - Date.now()) / 1000)); $('#dWaitT').textContent = destPend.kind === 's' ? 'Your scout destination: set it in your game?' : cfg.destMode === 'auto' ? `Set in your game in ${left} s` : 'Set it in your game?'; }
}
/* FC : choisit la destination de la fleet */
// A route decision belongs to this pilot. Fleet orders carry the destination only.
async function chooseRoute(ids, modeName, start){
  const dlg = $('#sendRoute');
  if (dlg.open) return null;
  const [without,withJB,empty,loading,unknown] = ({
    fr:['Sans JB','Avec JB','Aucun JB détecté pour ce pilote','Recherche des JB…','Position du pilote inconnue'],
    de:['Ohne Sprungbrücken','Mit Sprungbrücken','Keine Sprungbrücken gefunden','Suche nach Sprungbrücken…','Position unbekannt'],
    es:['Sin puentes','Con puentes','No se encontraron puentes','Buscando puentes…','Posición desconocida']
  })[window.I18N?.lang] || ['Without JB','With JB','No jump bridges found for this pilot','Loading jump bridges…','Pilot position unknown'];
  const check = $('#jbRoute'), yes = $('#sendWith'), no = $('#sendWithout'), note = $('#sendNote');
  const label = id => IDX.has(id) ? NAMES[IDX.get(id)] : String(id);
  $('#sendName').textContent = ids.map(label).join(' → ');
  $('#sendMode').textContent = [tokOf(cfg.who)?.charName,L(modeName === 'safer' ? 'Safer' : 'Shorter')].filter(Boolean).join(' · ');
  function summary(enabled){
    let a = start, jumps = 0, count = 0;
    for (const id of ids){
      const path = gatePath(a,IDX.get(id),modeName,enabled);
      if (!path) return '—';
      jumps += path.length-1;
      if (enabled) count += path.filter((v,k) => k && bridgeAt(path[k-1],v,true)).length;
      a = IDX.get(id);
    }
    return L(jumps === 1 ? '1 jump' : jumps+' jumps') + (enabled ? ' · '+count+' JB' : '');
  }
  no.querySelector('b').textContent = without;
  yes.querySelector('b').textContent = withJB;
  no.querySelector('small').textContent = summary(false);
  yes.querySelector('small').textContent = '—';
  yes.disabled = true;
  $('#sendAllow').hidden = !check.disabled;
  note.textContent = check.disabled ? L('Allow jump bridges') : loading;
  dlg.returnValue = '';
  const choice = new Promise(resolve => dlg.addEventListener('close',()=>resolve(dlg.returnValue),{once:true}));
  dlg.showModal();
  if (!check.disabled){
    const show = () => {
      if (!dlg.open || dlg._choice !== choice) return;
      const stats = summary(true);
      yes.disabled = !jbLinks.size || stats === '—';
      yes.querySelector('small').textContent = jbLinks.size ? stats : '—';
      note.textContent = start == null ? unknown : !jbLinks.size ? ($('#jbCount').textContent.includes('⚠') ? L('Could not load jump bridges') : empty) : '';
    };
    dlg._choice = choice;
    Promise.resolve(jbPending).then(show);
  }
  const action = await choice;
  if (action === 'allow') $('#jbAllow').click();
  if (action !== 'with' && action !== 'without') return null;
  return action === 'with';
}
function selectRouteJB(enabled){
  $('#jbRoute').checked = enabled;
  updateRoutes();
}

async function destSet(sysIdx, rmode){
  if (sysIdx != null && !(mode === 'fleet' && cfg.destTo !== 'fleet' && canScout())){
    const enabled = await chooseRoute([IDS[sysIdx]],rmode,sysOf(cfg.who) ?? destFrom());
    if (enabled == null) return;
    selectRouteJB(enabled);
  }
  const me = await fresh(tokOf(cfg.who)); if (!me) return;
  const tg = destTargets();
  if (mode === 'fleet' && cfg.destTo !== 'fleet' && canScout()){                 // FC : destination d'un scout ou de tous les scouts (pas dans son propre jeu)
    if (!tg || !tg.length){ destMsg = 'Choose your scouts first: 🔭 in the Fleet list.'; destBad = true; return; }
    try{ const r = await lv(me, 'roamDest', { sys:sysIdx == null ? null : IDS[sysIdx], mode:rmode, to:tg.length === 1 && cfg.destTo !== 'scouts' ? tg[0] : 'scouts' });
      setSDests(r.sdests); const who = tg.length === 1 && cfg.destTo !== 'scouts' ? nm(tg[0]) : null;
      destMsg = sysIdx == null ? (who ? 'Destination cleared for ' + who : 'Scouts destinations cleared.') : (who ? 'Sent to ' + who + ' only: ' : 'Sent to the scouts only: ') + NAMES[sysIdx]; destBad = false; }
    catch(e){ destMsg = /Unknown operation|Too large/.test(e.message) ? 'The map server does not offer scouts yet.' : 'Not sent to the scouts: ' + e.message; destBad = true; }
    needList = true; return;
  }
  if (sysIdx == null){
    try{ await lv(me, 'roamDest', { sys:null }); }catch(e){}
    setDestLocal(null); destMsg = 'Fleet destination cleared.'; destBad = false; return;
  }
  const sysId = IDS[sysIdx]; let shared = false;
  if (mode === 'shared'){                                         // membre : dans son jeu seulement, la destination de la fleet ne change pas
    await wpSend(me, sysId, rmode, sysOf(me.charId) ?? destFrom()); needList = true; return;
  }
  // sans fleet partagée (pas boss, partage coupé, serveur sans ce service) : seulement dans le jeu du perso choisi
  if (mode === 'fleet' && cfg.share){ try{ const r = await lv(me, 'roamDest', { sys:sysId, mode:rmode }); shared = true; setDestLocal(Object.assign({ mode:rmode }, r.dest)); }catch(e){} }
  if (!shared) setDestLocal({ sys:sysId, t:Date.now(), mode:rmode });
  destDone[me.charId] = DEST && DEST.t; store.set('roam.destDone', destDone);
  const ok = await wpSend(me, sysId, rmode, sysOf(me.charId) ?? destFrom());
  if (ok && shared) destMsg = 'Sent to the fleet: ' + NAMES[sysIdx];
  else if (ok && mode === 'fleet'){ destMsg = 'Destination set in your game only: fleet sharing is off or the map server does not offer it yet.'; destBad = true; }
  needList = true;
}
/* trajet par les portes (le plus court) d'un système à un autre, pour le dessin et le nombre de sauts */
const JB_SCOPES = ['esi-search.search_structures.v1', 'esi-universe.read_structures.v1'];
// Directed links: visibility of one Ansiblex does not grant use of the other endpoint.
const bridges = new Map(), jbLinks = new Map();
let jbPending = null;
const useJB = () => $('#jbRoute').checked && jbLinks.size > 0;
const routeEdges = (u,enabled) => enabled && jbLinks.has(u) ? ADJ[u].concat([...jbLinks.get(u).keys()]) : ADJ[u];
const bridgeAt = (a,b,enabled=useJB()) => enabled && !ADJ[a].includes(b) && jbLinks.get(a)?.get(b);
function updateRoutes(){
  PATHS.clear(); RT.t = null; rtKey = ''; needList = true;
  $('#dIn').dispatchEvent(new Event('input'));
  routeUI();
}
function showBridges(list){
  bridges.clear(); jbLinks.clear();
  for (const {a,b,id} of list){
    const u = IDX.get(a), v = IDX.get(b);
    if (u == null || v == null || u === v || !Number.isSafeInteger(id)) continue;
    if (!jbLinks.has(u)) jbLinks.set(u,new Map());
    jbLinks.get(u).set(v,id);
    bridges.set(Math.min(u,v)+':'+Math.max(u,v),[u,v]);
  }
  $('#jbCount').textContent = String(bridges.size);
  updateRoutes();
}
async function scanBridges(force){
  const key = 'roam.bridges.' + cfg.who, cached = store.get(key,null);
  if (!force && cached && Date.now()-cached.time < 3600000){ showBridges(cached.list); return; }
  $('#jbReload').disabled = true;
  $('#jbCount').textContent = '…';
  try {
    const t = await fresh(tokOf(cfg.who));
    if (!t) throw Error();
    const q = new URLSearchParams({categories:'structure',search:' » ',strict:'false'});
    const r = await esi('/characters/'+t.charId+'/search/?'+q,t);
    if (r.status !== 200 || !r.data) throw Error();
    const ids = (r.data.structure || []).slice(0,3000), list = [];
    let incomplete = false;
    async function worker(){
      while (ids.length && Date.now() >= esiWait){
        const id = Number(ids.pop());
        const res = await esi('/universe/structures/'+id+'/',t);
        if (res.status !== 200){ if (![403,404].includes(res.status)) incomplete = true; continue; }
        const s = res.data;
        if (Number(s?.type_id) !== 35841) continue;
        const m = /^(.+?)\s+»\s+(.+?)(?:\s+-\s+.*)?$/.exec(String(s.name).trim());
        if (!m) continue;
        const a = Number(s.solar_system_id), b = BYNAME.get(m[2].trim().toLowerCase());
        if (IDX.has(a) && b != null && a !== IDS[b]) list.push({a,b:IDS[b],id});
      }
    }
    await Promise.all(Array.from({length:5},worker));
    showBridges(list);
    if (!incomplete && !ids.length) store.set(key,{time:Date.now(),list});
    else $('#jbCount').textContent += ' ⚠';
  }catch(e){ showBridges([]); $('#jbCount').textContent = '⚠'; toast(L('Could not load jump bridges'),true); }
  finally { $('#jbReload').disabled = false; }
}
function initBridges(){
  const t = tokOf(cfg.who);
  if (!t || SAMPLE) return;
  $('#jbPanel').hidden = false;
  const allowed = JB_SCOPES.every(s => scopesOf(t).includes(s));
  $('#jbAllow').hidden = allowed;
  $('#jbReload').hidden = !allowed;
  $('#jbAllow').onclick = () => login(t,false,true);
  const check = $('#jbRoute'), pref = 'roam.routeJB.'+cfg.who;
  check.disabled = !allowed;
  check.checked = allowed && !!store.get(pref,false);
  check.onchange = () => { store.set(pref,check.checked); updateRoutes(); };
  if (!allowed) return;
  const load = force => { if (!$('#jbReload').disabled) jbPending = scanBridges(force); };
  $('#jbReload').onclick = () => load(true);
  load(false);
  setInterval(() => { if (!document.hidden) load(false); },3600000);
}
function routeWaypoints(path,mode,enabled=useJB()){
  const out = [];
  let start = 0;
  for (let k=1; k<path.length; k++){
    const id = bridgeAt(path[k-1],path[k],enabled);
    if (!id) continue;
    if (k-1 > start) out.push(...compactWaypoints(path.slice(start,k),mode).slice(0,-1).map(i=>IDS[i]));
    out.push(id,IDS[path[k]]);
    start = k;
  }
  if (start < path.length-1 || !out.length) out.push(...compactWaypoints(path.slice(start),mode).map(i=>IDS[i]));
  return out;
}
function drawBridges(pp){
  ctx.save(); ctx.strokeStyle = '#42e5c4'; ctx.fillStyle = '#42e5c4'; ctx.lineWidth = 1.8;
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
  for (const [a,b] of bridges.values()){
    if (!galaxyView && !VIS.has(a) && !VIS.has(b) && !(useJB() && RT.path?.includes(a) && RT.path.includes(b))) continue;
    const p = pp(a), q = pp(b), dx=q.x-p.x, dy=q.y-p.y, d=Math.hypot(dx,dy);
    if (d<3) continue;
    const bend=Math.min(60,d*.28)/d, x=(p.x+q.x)/2, y=(p.y+q.y)/2;
    ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.quadraticCurveTo(x-dy*bend,y+dx*bend,q.x,q.y); ctx.stroke();
    if (d>55) ctx.fillText('JB',x-dy*bend/2,y+dx*bend/2-4);
    for (const point of [p,q]){ ctx.beginPath(); ctx.arc(point.x,point.y,7,0,Math.PI*2); ctx.stroke(); }
  }
  ctx.restore();
}

const PATHS = new Map();
const isSafe = i => !isWh(i) && regName(i) !== 'Pochven' && secRound(SEC[i]) >= 0.5;
function gatePath(a, z, rmode, enabled=useJB()){
  if (a == null || z == null) return null;
  const safer = rmode === 'safer', key = a + '>' + z + (safer ? 's' : '') + (enabled ? 'j' : ''); if (PATHS.has(key)) return PATHS.get(key);
  const par = new Int32Array(N).fill(-1); par[a] = a;
  if (!safer){ const q = [a]; for (let h = 0; h < q.length && par[z] < 0; h++){ const u = q[h]; for (const v of routeEdges(u,enabled)) if (par[v] < 0){ par[v] = u; q.push(v); } } }
  else {
    // safer (comme EVE) : un système low-sec, null-sec, Pochven ou W-space compte comme 1000 sauts (Dijkstra, tas binaire)
    const dist = new Float64Array(N).fill(Infinity); dist[a] = 0; const heap = [[0, a]];
    const push = e => { heap.push(e); let i = heap.length - 1; while (i){ const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length){ heap[0] = last; let i = 0; for (;;){ const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length){ const [d, u] = pop(); if (d > dist[u]) continue; if (u === z) break;
      for (const v of routeEdges(u,enabled)){ const nd = d + (isSafe(v) ? 1 : 1000); if (nd < dist[v]){ dist[v] = nd; par[v] = u; push([nd, v]); } } }
  }
  let out = null; if (par[z] >= 0){ out = [z]; let c = z; while (c !== a){ c = par[c]; out.push(c); } out.reverse(); }
  if (PATHS.size > 200) PATHS.clear(); PATHS.set(key, out); return out;
}
function destWho(){ return mode === 'shared' ? (M.get(Number(cfg.who)) || M.get(bossId)) : M.get(bossId) || M.get(Number(cfg.who)); }
function destFrom(){ const m = destWho(); return m ? m.sys : null; }
/* widget de route en bas de la carte : affiché dès qu'une destination est fixée ; la route de départ est gardée, la progression suit le pilote suivi
   (FC, ou soi-même pour un membre) ; hors de la route : nouvelle route depuis sa position. Repliable (roam.rtMin). */
let RT = { t:null, path:null, rer:false }, rtMin = store.get('roam.rtMin', false), rtKey = '';
function routeUI(){
  const box = $('#route'); if (!box) return;
  const RD = mode === 'shared' && SDEST ? SDEST : DEST;                  // un scout suit sa propre destination
  if (!RD){ if (!box.hidden){ box.hidden = true; rtKey = ''; placeLegend(); } return; }
  const who = destWho(), cur = who && who.sys != null ? who.sys : null;
  if (RT.t !== RD.t || RT.dest !== RD.sys || RT.mode !== RD.mode){ const p = cur != null ? gatePath(cur, RD.sys, RD.mode) : null; RT = { t:RD.t, dest:RD.sys, mode:RD.mode, path:p ? p.slice() : null, rer:false }; }
  if (cur != null && (!RT.path || !RT.path.includes(cur))){ const p = gatePath(cur, RD.sys, RD.mode); if (p){ RT.rer = !!RT.path; RT.path = p.slice(); } }
  const path = RT.path, idx = path && cur != null ? path.indexOf(cur) : -1;
  const tag = who && Number(who.charId) === Number(cfg.who) ? 'You' : 'Fleet';
  const key = [[...CAMP_SYS.keys()].join(','), RD.t, RD.mode, path ? path.join(',') : '', idx, tag, rtMin, RT.rer].join('|');
  box.hidden = false; box.classList.toggle('min', rtMin);
  if (key === rtKey) return; rtKey = key;
  const nm = i => `<b data-noi18n>${esc(NAMES[i])}</b>`;
  let sum;
  if (!path) sum = `<span>${nm(RD.sys)}</span> <span class="dim">${cur == null ? 'Position of the fleet unknown' : 'No gate route from here'}</span>`;
  else {
    const left = idx < 0 ? path.length - 1 : path.length - 1 - idx;
    const low = path.slice(Math.max(0, idx) + 1).filter(i => !isWh(i) && SEC[i] < 0.45).length;
    sum = `<span class="rmd">${RD.mode === 'safer' ? 'Safer' : 'Shorter'}</span> ${nm(path[0])} → ${nm(RD.sys)} · <span>${path.length - 1 === 1 ? '1 jump' : (path.length - 1) + ' jumps'}</span>` +
      (left === 0 ? ` · <span class="ok">Arrived</span>` : ` · <span class="hl">${left} left</span>`) +
      (low && left ? ` · <span class="ls">${low} low/null-sec</span>` : '') + (RT.rer ? ` · <span class="dim">New route from the current position</span>` : '');
  }
  $('#rtSum').innerHTML = sum;
  $('#rtMin').textContent = rtMin ? '▴' : '▾'; $('#rtMin').title = rtMin ? 'Unfold' : 'Fold';
  // systèmes déjà passés : retirés de la liste (elle commence au système du pilote suivi)
  $('#rtList').innerHTML = !path ? '' : path.map((i, k) => k < idx ? '' : (k > Math.max(0, idx) ? (bridgeAt(path[k-1],i) ? '<span style="color:#42e5c4">JB ↝</span>' : '<span class="ar">›</span>') : '') +
    `<button type="button" class="rs${k < idx ? ' done' : ''}${k === idx ? ' cur' : ''}${i === RD.sys ? ' dst' : ''}" data-sys="${i}" title="${esc(NAMES[i])} · ${esc(regName(i))}">` +
    (k === idx ? `<em>${tag}</em>` : k < idx ? '<em class="ck">✓</em>' : '') + `<span class="sec ${secClass(i)}">${secTxt(i)}</span> <span data-noi18n>${esc(NAMES[i])}</span>${i === RD.sys ? ' <b class="fl">⚑</b>' : ''}${CAMP_SYS.has(i) && k >= idx ? ' <b class="cp" title="Gate camp">⚠</b>' : ''}</button>`).join('');
  const c = $('#rtList .cur'); if (c) c.scrollIntoView({ block:'nearest', inline:'center' });
  placeLegend();
}
/* fenêtres pas encore déplacées : empilées en colonne, à gauche et à droite de la carte, dans cet ordre */
/* ancrage à gauche : les fenêtres posées dans la bande de gauche s'empilent en colonne (ordre gardé dans roam.dock) */
const DOCKABLE = ['pilotW', 'viewW', 'personalMap', 'colW', 'killW', 'hookW', 'thrW', 'ttW', 'dsW', 'dCard', 'fleetW'], FW = {}, DOCK_SNAP = 30;
let DOCK = (store.get('roam.dock', []) || []).filter(id => DOCKABLE.includes(id)), dockRight = 0;
const DOCK_STOWED = new Set((store.get('roam.dockStowed', []) || []).filter(id => DOCK.includes(id)));
// Add the new tab once without resetting existing window positions.
if (!store.get('roam.personalDockV1', false) && !DOCK.includes('personalMap')){
  DOCK.splice(DOCK.indexOf('viewW') + 1, 0, 'personalMap');
  DOCK_STOWED.add('personalMap');
  store.set('roam.dock', DOCK);
  store.set('roam.dockStowed', [...DOCK_STOWED]);
  store.set('roam.personalDockV1', true);
}
const DOCK_TABS = new Map();
const foldedSides = new Set(store.get('roam.foldedSides',[]));
function sideOf(id){
  if (DOCK.includes(id)) return 'left';
  if ($('#'+id).classList.contains('moved')) return null;
  return STACKS.find(s=>s.ids.includes(id))?.side;
}
function syncSides(){
  for (const {side} of STACKS){
    const button = $('#fold-'+side), folded = foldedSides.has(side);
    button.hidden = !DOCKABLE.some(id => sideOf(id) === side && !$('#'+id).hidden);
    button.setAttribute('aria-expanded',String(!folded));
    button.title = L(folded ? 'Expand dock' : 'Collapse dock')+' · '+L(side === 'left' ? 'Left' : 'Right');
    button.setAttribute('aria-label',button.title);
    const arrow = (side === 'left') === folded ? '▶' : '◀';
    if (button.textContent !== arrow) button.textContent = arrow;
  }
}
const DOCK_T = {
  en:['Stow window','Show window','Hide top bar','Show top bar'],
  fr:['Escamoter la fenêtre','Afficher la fenêtre','Masquer le bandeau','Afficher le bandeau'],
  de:['Fenster einklappen','Fenster anzeigen','Kopfleiste ausblenden','Kopfleiste anzeigen'],
  es:['Ocultar ventana','Mostrar ventana','Ocultar barra superior','Mostrar barra superior']
};
const saveStowed = () => store.set('roam.dockStowed', [...DOCK_STOWED]);
const saveDock = () => store.set('roam.dock', DOCK);
function initEdgeControls(){
  for (const {side} of STACKS){
    $('#fold-'+side).onclick = () => {
      if (foldedSides.has(side)) foldedSides.delete(side); else foldedSides.add(side);
      store.set('roam.foldedSides',[...foldedSides]);
      layoutDock(); stackW();
    };
  }
  const [hideWindow, showWindow, hideTop, showTop] = DOCK_T[window.I18N?.lang] || DOCK_T.en;
  for (const id of DOCKABLE){
    const w = $('#' + id), head = w.querySelector('.wh'), hide = document.createElement('button'), tab = document.createElement('button');
    hide.type = tab.type = 'button';
    hide.className = 'dock-stow'; hide.textContent = '◂'; hide.title = hideWindow;
    hide.setAttribute('aria-label', hideWindow); hide.setAttribute('data-noi18n', '');
    tab.hidden = true; tab.setAttribute('aria-expanded', 'false'); tab.setAttribute('aria-controls', id);
    tab.setAttribute('data-noi18n', '');
    DOCK_TABS.set(id, { tab, showWindow });
    $('#dockRail').append(tab);
    head.append(hide);
    hide.onclick = () => { DOCK_STOWED.add(id); saveStowed(); layoutDock(); stackW(); tab.focus(); };
    tab.onclick = () => { DOCK_STOWED.delete(id); saveStowed(); layoutDock(); stackW(); hide.focus(); };
  }
  const top = $('#top'), hide = $('#topStow'), show = $('#topRestore'), embedded = document.documentElement.classList.contains('embed');
  hide.title = hideTop; hide.setAttribute('aria-label', hideTop);
  show.title = showTop; show.setAttribute('aria-label', showTop); show.setAttribute('aria-expanded', 'false');
  function foldTop(folded, interactive){
    top.hidden = folded;
    show.hidden = !folded;
    document.body.classList.toggle('roam-top-folded', folded);
    if (interactive){
      store.set('roam.topStowed', folded);
      size(); galaxyScale(); placeLegend(); layoutDock(); stackW(); PLACES.forEach(place => place());
      (folded ? show : hide).focus();
    }
  }
  hide.onclick = () => foldTop(true, true);
  show.onclick = () => foldTop(false, true);
  if (!embedded) foldTop(!!store.get('roam.topStowed', false), false);
}
function layoutDock(){
  // colonne sur le bord gauche, de haut en bas ; plus de place au-dessus de la publicité : colonne suivante à droite
  const view = $('#view'), ad = adRect(), lg = $('#legend'), H = lg && !lg.classList.contains('moved') ? lg.offsetTop : view.clientHeight;   // au-dessus de la légende
  const rail = $('#dockRail');
  let visibleTabs = 0;
  for (const [id, {tab, showWindow}] of DOCK_TABS){
    const w = $('#' + id), stowed = DOCK_STOWED.has(id) && DOCK.includes(id);
    const folded = foldedSides.has(sideOf(id));
    w.classList.toggle('dock-stowed', stowed || folded);
    tab.hidden = folded || !stowed || w.hidden;
    if (tab.hidden) continue;
    const name = w.getAttribute('aria-label') || w.querySelector('.wh b')?.textContent || '';
    const label = '▸ ' + name;
    if (tab.textContent !== label) tab.textContent = label;
    tab.title = showWindow + ' · ' + name;
    tab.setAttribute('aria-label', tab.title);
    visibleTabs++;
  }
  syncSides();
  rail.hidden = !visibleTabs;
  rail.style.maxHeight = Math.max(26, Math.min(H, ad ? ad.t : H) - 16) + 'px';
  let x = Math.max(10, rail.offsetWidth + 6), y = 6, wide = 0;
  dockRight = visibleTabs ? rail.offsetWidth : 0;
  for (const id of DOCK){ const w = $('#' + id); if (!w || w.hidden) continue;
    if (foldedSides.has('left') || DOCK_STOWED.has(id)) continue;
    const hh = w.querySelector('.wh').offsetHeight || 24, end = () => (ad && x < ad.r ? ad.t : H) - 8;
    if (y > 6 && end() - y - hh < 70){ x += wide + 6; y = 6; wide = 0; }
    w.classList.add('moved', 'docked'); w.style.right = w.style.bottom = 'auto'; w.style.left = x + 'px'; w.style.top = y + 'px';
    const wb = w.querySelector('.wb'), mh = Math.max(60, end() - y - hh) + 'px';
    if (wb && wb.style.maxHeight !== mh){ wb.style.maxHeight = mh; wb.style.overflowY = 'auto'; }   // le contenu défile au-dessus de la publicité
    y += w.offsetHeight + 6; wide = Math.max(wide, w.offsetWidth); dockRight = Math.max(dockRight, x + w.offsetWidth); }
  const b = $('#bDock'); if (b) b.setAttribute('aria-pressed', String(DOCKABLE.every(id => DOCK.includes(id))));
}
function undock(id){ DOCK = DOCK.filter(d => d !== id); DOCK_STOWED.delete(id); saveStowed(); saveDock(); const w = $('#' + id); if (w) w.classList.remove('docked'); layoutDock(); }
function dockAt(id, cy){
  foldedSides.delete('left'); store.set('roam.foldedSides',[...foldedSides]);
  DOCK = DOCK.filter(d => d !== id);
  let i = DOCK.findIndex(d => { const e = $('#' + d); return e && !e.hidden && e.offsetLeft < 40 && e.offsetTop + e.offsetHeight / 2 > cy; });
  if (i < 0) i = DOCK.length; DOCK.splice(i, 0, id); saveDock(); layoutDock();
}
function dockAll(){
  if (DOCKABLE.every(id => DOCK.includes(id))){                      // tout est ancré : on libère tout (les fenêtres retournent dans leurs colonnes)
    for (const id of DOCK){ const w = $('#' + id), f = FW[id]; if (!w) continue; w.classList.remove('docked', 'moved'); w.style.left = w.style.top = w.style.right = '';
      if (f){ delete f.pos.x; delete f.pos.y; store.set(f.key, f.pos); } }
    DOCK = []; DOCK_STOWED.clear(); saveStowed(); saveDock(); layoutDock(); stackW(); return;
  }
  for (const id of DOCKABLE) if (!DOCK.includes(id)) DOCK.push(id);
  saveDock(); layoutDock(); stackW();
}
const STACKS = [{ side:'left', ids:['pilotW', 'viewW', 'personalMap', 'colW', 'killW', 'hookW'] }, { side:'right', ids:['dsW', 'thrW', 'ttW', 'dCard', 'fleetW'] }];
function stackW(){
  const view = $('#view'), top = ($('#tools').offsetHeight || 30) + 18, lg = $('#legend'), bottom = lg && !lg.classList.contains('moved') ? lg.offsetTop - 8 : view.clientHeight - 10;   // sous la barre d'outils, au-dessus de la légende
  const ad = adRect();
  for (const s of STACKS){ if (foldedSides.has(s.side)) continue; let y = top, x = s.side === 'left' && dockRight ? dockRight + 8 : 10, wide = 0;   // à gauche : à droite de la colonne ancrée
    const end = s.side === 'left' && ad ? ad.t - 8 : bottom;   // à gauche : au-dessus de la publicité
    for (const id of s.ids){ const w = $('#' + id); if (!w || w.hidden || w.classList.contains('moved')) continue;
      const wb = w.querySelector('.wb'), hh = w.querySelector('.wh').offsetHeight || 24;
      if (y > top && end - y - hh < 70){ x += wide + 8; y = top; wide = 0; }        // plus de place dans cette colonne : une colonne à côté
      const room = end - y - hh;
      // la fenêtre se raccourcit (son contenu défile) pour tenir au-dessus de la légende
      const mh = Math.max(30, room) + 'px'; if (wb.style.maxHeight !== mh){ wb.style.maxHeight = mh; wb.style.overflowY = 'auto'; }
      w.style.top = y + 'px'; w.style[s.side] = x + 'px'; y += w.offsetHeight + 8; wide = Math.max(wide, w.offsetWidth); } }
}
/* la légende remonte au-dessus du widget de route, tant qu'aucun des deux n'a été déplacé */
let LEG_PLACE = null, RT_PLACE = null;
function placeLegend(){ const box = $('#route'), lg = $('#legend'); if (!lg || (LEG_PLACE && LEG_PLACE.moved())) return;
  lg.style.bottom = box && !box.hidden && !(RT_PLACE && RT_PLACE.moved()) ? (box.offsetHeight + 18) + 'px' : ''; }
function destUI(){
  const card = $('#dCard'); if (!card) return;
  const show = mode !== 'none'; card.hidden = !show; if (!show) return;
  const own = mode === 'chars';                                  // pas de fleet partagée : la destination va seulement dans le jeu du perso choisi
  $('#dBoss').hidden = false;                                    // un membre peut aussi mettre une destination dans son propre jeu
  $('#dClr').hidden = mode === 'shared';                         // la destination de la fleet reste au FC
  $('#dLab').hidden = false;
  $('#dHead').textContent = 'Destination';
  const mine = own || mode === 'shared';                         // membre : seulement dans son jeu
  $('#dLab').textContent = mode === 'shared' ? 'Only in my game: system (or click it on the map)' : own ? 'System (or click it on the map)' : 'Fleet commander: system (or click it on the map)';
  $('#dSet').textContent = mine ? 'Set destination in my game' : 'Set destination for the fleet';
  $('#dFol').hidden = mode !== 'shared';
  const sc = canScout();                                                         // FC : toute la fleet, tous les scouts, ou un scout
  if (sc && cfg.destTo !== 'fleet' && !destTargets()){ cfg.destTo = 'fleet'; saveCfg(); }   // ce scout ne l'est plus
  const toS = sc && cfg.destTo !== 'fleet';
  $('#dToW').hidden = !sc;
  const opts = [['fleet', 'Whole fleet']].concat(SCOUTS.size ? [['scouts', 'All scouts (' + SCOUTS.size + ')']] : [])
    .concat([...SCOUTS].sort((a, b) => nm(a).localeCompare(nm(b))).map(id => ['s:' + id, '🔭 ' + nm(id)]));
  const sel = $('#dTo'), html = opts.map(([v, t]) => `<option value="${esc(v)}"${/^s:/.test(v) ? ' data-noi18n' : ''}>${esc(t)}</option>`).join('');
  if (sel.dataset.h !== html){ sel.innerHTML = html; sel.dataset.h = html; }
  sel.value = toS ? cfg.destTo : 'fleet';
  if (toS) $('#dSet').textContent = cfg.destTo === 'scouts' ? 'Set destination for every scout' : 'Set destination for this scout';
  if ($('#dMode').value !== cfg.destMode) $('#dMode').value = cfg.destMode;
  const p = DEST ? gatePath(destFrom(), DEST.sys, DEST.mode) : null;
  $('#dCur').innerHTML = DEST ? `<span>${own ? 'Destination:' : 'Fleet destination:'}</span> <b data-noi18n>${esc(NAMES[DEST.sys])}</b> <span class="sec ${secClass(DEST.sys)}">${secTxt(DEST.sys)}</span>` + ` <span class="rmd">${DEST.mode === 'safer' ? 'Safer' : 'Shorter'}</span>` + (p ? ` <span class="jd">${p.length - 1} j</span>` : '') : (own ? '' : '<span class="dim">No fleet destination.</span>');
  for (const [id, d] of scoutDests()){ const q = gatePath(sysOf(id), d.sys, d.mode);
    $('#dCur').innerHTML += `<div class="sdc">🔭 <span data-noi18n>${esc(mode === 'shared' ? '' : nm(id) + ' →')}</span>${mode === 'shared' ? '<span>My scout destination:</span>' : ''} <b data-noi18n>${esc(NAMES[d.sys])}</b> <span class="sec ${secClass(d.sys)}">${secTxt(d.sys)}</span> <span class="rmd">${d.mode === 'safer' ? 'Safer' : 'Shorter'}</span>` + (q ? ` <span class="jd">${q.length - 1} j</span>` : '') + '</div>'; }
  const t = tokOf(cfg.who), noWp = mode !== 'sample' && t && !scopesOf(t).includes(WP_SCOPE);
  $('#dPerm').hidden = !noWp;
  $('#dMsg').innerHTML = destMsg ? `<span class="${destBad ? 'warn' : 'ok'}">${esc(destMsg)}</span>` : '';
}
let shOkAt = 0; const SH_GRACE = 20000;
async function shareRead(me){
  try{ const r = await lv(me, 'roamGet'); if (r.ended && !r.data && mode === 'shared') fleetEnded(Number(r.ended)); return r.data || null; }catch(e){ return undefined; }   // undefined = serveur injoignable (≠ pas de fleet)
}

/* ---------- La fleet ---------- */
const M = new Map();                     // charId → membre { id, ship, sys (index), station, role, boss, from, moveT, trail:[[sysId, t]] }
const TRAILS = store.get('roam.trail', {});
const TRAIL_MAX = 30, TRAIL_AGE = 3 * 3600e3;
let leftAt = 0, mode = SAMPLE ? 'sample' : 'none', bossId = null, fleetId = null, fleetAt = 0, lastOk = 0, why = '', nextAt = 0, timer = 0;
function saveTrails(){
  const now = Date.now();
  for (const k of Object.keys(TRAILS)){ TRAILS[k] = TRAILS[k].filter(p => now - p[1] < TRAIL_AGE).slice(-TRAIL_MAX); if (!TRAILS[k].length) delete TRAILS[k]; }
  store.set('roam.trail', TRAILS);
}
/* liste reçue : [{ id, sysId, ship, station, role }] ; garde les déplacements pour l'animation et les traces */
/* passages par wormhole : un saut d'un système à un autre sans porte entre eux (ni jump bridge probable : deux null-sec à 5 al au plus),
   gardés tant que la fleet ne change pas, 48 h au plus (durée de vie d'un trou). Un filament ou un saut de capital y ressemble. */
const WH_LIFE = 48 * 3600e3, CAPS = new Set([670, 33328]);
const WHX = Object.assign({ fleet:null, list:[] }, store.get('roam.wh', {}));
let WHA = new Map();
function whIndex(){
  const now = Date.now(); WHX.list = (WHX.list || []).filter(w => now - w.t < WH_LIFE && IDX.has(w.a) && IDX.has(w.b)); WHA = new Map();
  for (const w of WHX.list){ const a = IDX.get(w.a), b = IDX.get(w.b); (WHA.get(a) || WHA.set(a, []).get(a)).push(b); (WHA.get(b) || WHA.set(b, []).get(b)).push(a); }
}
const saveWh = () => store.set('roam.wh', WHX);
const effectBoxes = [], effectCache = new Map();
const whDestColors = {
  HS:'#53e58c', LS:'#ffa247', '0.0':'#ff5656',
  C1:'#52b6e8', C2:'#4f8de8', C3:'#7c74e8', C4:'#b06ce0', C5:'#e06cb8', C6:'#e85a6c',
  C13:'#9aa6b8', Thera:'#e8d25a', Drifter:'#5ad6c6'
};
const whRunCache = new Map();
function whRuns(links){
  if (!whRunCache.has(links)){
    const parts = links.replace(/→NS\b/g,'→0.0').split(/((?:HS|LS|0\.0|C13|C[1-6])\b)/g);
    whRunCache.set(links,parts.filter(Boolean).map(text=>({text,color:whDestColors[text] || '#c1d1e8'})));
  }
  return whRunCache.get(links);
}
function whSummary(i){
  const {cls,links}=whDetails(i);
  const runs=[{text:cls,color:whDestColors[cls] || '#b8cbff'},...whRuns(' · '+links)];
  return '<div data-noi18n style="white-space:pre-wrap">'+runs.map(r=>'<span style="color:'+r.color+'">'+esc(r.text)+'</span>').join('')+'</div>';
}
const whCardAnchors = new Map();
function whDetails(i){
  const cls = ({A:'C1',B:'C2',C:'C3',D:'C4',E:'C5',F:'C6',G:'Thera',H:'C13',K:'Drifter'})[regName(i)[0]] || 'WH';
  const fx = systemEffect(i);
  const links = typeof RoamerStatics === 'undefined' ? '' : RoamerStatics.get(IDS[i]);
  const lang = document.documentElement.lang;
  const none = ({fr:'Sans effet',de:'Kein Effekt',es:'Sin efecto'})[lang] || 'No effect';
  return {cls,links:links || regName(i),effect:fx ? fx.name : typeof AnoikisEffects === 'undefined' ? '—' : none,color:fx ? fx.color : '#a9bcdc'};
}
function drawWhCard(i,p,here,boxes){
  const {cls,links,effect,color} = whDetails(i);
  const w = links.length>17 ? 202 : 178, h = 68;
  if (p.x < -w/2 || p.x > W+w/2 || p.y < -h/2 || p.y > H+h/2) return;
  const x = Math.round(Math.max(4,Math.min(W-w-4,p.x-w/2)));
  const start = Math.round(p.y-h/2);
  let y = start;
  // Keep the system anchor fixed when separating nearby cards.
  const marked = markOf(i) || dsOf(i);
  for (let k=marked ? 1 : 0;k<16;k++){
    const top=start+(k%2?1:-1)*Math.ceil(k/2)*(h+12);
    if(top<3 || top+h>H-4) continue;
    if(!effectBoxes.some(b=>x<b.right+5 && x+w>b.left-5 && top<b.bottom+9 && top+h>b.top-9)){ y=top; break; }
  }
  y=Math.max(3,Math.min(H-h-4,y));
  effectBoxes.push({i,left:x,right:x+w,top:y,bottom:y+h});
  whCardAnchors.set(i,{x:x+w/2,y:y+h,w});
  boxes.push([x-3,y-3,x+w+3,y+h+4]);
  ctx.save();
  ctx.globalAlpha=1;
  if(y!==start){
    ctx.strokeStyle='#879ec4'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(x+w/2,y+h/2); ctx.stroke();
  }
  ctx.translate(x,y);
  const active=i===hover || i===selSys;
  ctx.fillStyle=active?'#142942':'#0b172a';
  ctx.strokeStyle=active?'#fff':here?'#f2a74b':pins.has(i)?'#50e3d3':'#506889';
  ctx.lineWidth=active || here ? 2 : 1;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(0,0,w,h,7); else ctx.rect(0,0,w,h);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle=color; ctx.fillRect(0,7,3,h-14);
  ctx.textAlign='left'; ctx.textBaseline='alphabetic';
  ctx.fillStyle='#f1f7ff'; ctx.font='700 14px "IBM Plex Mono",monospace';
  ctx.fillText(NAMES[i],11,19,w-85);
  ctx.textAlign='right'; ctx.font='700 12px "IBM Plex Mono",monospace';
  ctx.fillStyle=whDestColors[cls] || '#b8cbff'; ctx.fillText(cls,w-10,19);
  ctx.textAlign='left'; ctx.fillStyle=color; ctx.font='600 12px "IBM Plex Sans",sans-serif';
  ctx.fillText(effect,11,39,w-(here?58:21));
  if(here){ ctx.textAlign='right'; ctx.fillStyle='#ffd38d'; ctx.fillText('● '+here.length,w-10,39,39); }
  ctx.textAlign='left'; ctx.fillStyle='#c1d1e8'; ctx.font='11px "IBM Plex Mono",monospace';
  const runs=whRuns(links);
  const width=runs.reduce((sum,r)=>sum+ctx.measureText(r.text).width,0);
  ctx.translate(11,57);
  ctx.scale(Math.min(1,(w-20)/Math.max(1,width)),1);
  let offset=0;
  for(const run of runs){
    ctx.fillStyle=run.color;
    ctx.fillText(run.text,offset,0);
    offset+=ctx.measureText(run.text).width;
  }
  ctx.restore();
}
function systemEffect(i){
  if (is3d() || !isWh(i) || typeof AnoikisEffects === 'undefined') return null;
  if (!effectCache.has(i)){
    const cls = ({A:'C1',B:'C2',C:'C3',D:'C4',E:'C5',F:'C6',H:'C13',K:'DRIFT'})[regName(i)[0]];
    effectCache.set(i,AnoikisEffects.info(AnoikisEffects.lookup(IDS[i]),cls));
  }
  return effectCache.get(i);
}
function effectTip(i){
  const fx = systemEffect(i);
  if (!fx) return '';
  return '<div data-noi18n style="margin:5px 0;color:'+fx.color+'">'+esc(fx.heading)+'</div>'+
    fx.rows.map(([label,value,bad])=>'<div data-noi18n style="display:flex;justify-content:space-between;gap:12px"><span>'+esc(label)+'</span><strong style="color:'+(bad?'#ff958d':'#62e5bc')+'">'+value+'</strong></div>').join('');
}
let WH_HIT = [];   // pastilles « WH » dessinées (clic droit = menu du passage)
/* retire un passage par wormhole (menu du clic droit) ; il revient si un perso de la fleet le reprend */
function whDel(A, B){ WHX.list = WHX.list.filter(o => !((o.a === A && o.b === B) || (o.a === B && o.b === A))); whIndex(); saveWh(); needList = true; toast(L('Wormhole removed.')); }
whIndex();
function whFleet(key){ if (key == null || String(key) === String(WHX.fleet)) return; WHX.fleet = String(key); WHX.list = []; whIndex(); saveWh(); }   // nouvelle fleet : on repart de zéro
const lyDist = (a, b) => Math.hypot(G.x[a] - G.x[b], G.y[a] - G.y[b], G.h[a] - G.h[b]) / 94.607;   // positions des données : 1 unité = 1e14 m (1 al = 94,607 unités)
function whNote(a, b, x){
  if (a == null || b == null || a === b || ADJ[a].includes(b) || jbLinks.get(a)?.has(b)) return;                         // une porte : pas un trou
  if (!isWh(a) && !isWh(b) && SEC[a] <= 0 && SEC[b] <= 0 && lyDist(a, b) <= 5) return;          // deux null-sec proches : jump bridge probable
  if (CAPS.has(x.ship) && x.station) return;                                                    // capsule en station : mort ou jump clone
  const A = IDS[a], B = IDS[b], w = WHX.list.find(o => (o.a === A && o.b === B) || (o.a === B && o.b === A));
  if (w){ w.t = Date.now(); w.n = (w.n || 1) + 1; } else WHX.list.push({ a:A, b:B, t:Date.now(), n:1 });
  whIndex(); saveWh();
}
function applyMembers(list){
  const seen = new Set(), now = Date.now();
  for (const x of list){
    seen.add(x.id);
    const sys = IDX.has(x.sysId) ? IDX.get(x.sysId) : null;
    let m = M.get(x.id);
    if (!m){ m = { id:x.id, sys, from:null, moveT:0 }; M.set(x.id, m); }
    else if (m.sys !== sys && sys != null){ m.from = m.sys; m.moveT = performance.now(); if (mode !== 'sample' && now - (m.at || 0) < 90000) whNote(m.sys, sys, x); }
    m.at = now;
    Object.assign(m, { sys, sysId:x.sysId, ship:x.ship, station:x.station, role:x.role || '', boss:x.id === bossId });
    if (sys != null){ const tr = TRAILS[x.id] || (TRAILS[x.id] = []); if (!tr.length || tr[tr.length - 1][0] !== x.sysId) tr.push([x.sysId, now]); }
  }
  for (const id of [...M.keys()]) if (!seen.has(id)) M.delete(id);
  saveTrails(); lastOk = now;
}

const ROLE = { fleet_commander:['★', 'Fleet commander'], wing_commander:['◆', 'Wing commander'], squad_commander:['▲', 'Squad commander'], squad_member:['', 'Squad member'] };
const ROLE_ORDER = ['fleet_commander', 'wing_commander', 'squad_commander', 'squad_member', ''];

let polling = false, pollAt = 0, pollGen = 0;
async function poll(){
  clearTimeout(timer); polling = true; pollAt = Date.now(); const gen = ++pollGen;
  let delay = 5000;
  try{
    if (mode === 'sample'){ sampleStep(); delay = 5000; }
    else delay = await pollEve();
  }catch(e){ delay = 10000; }
  if (gen !== pollGen) return;                                              // relecture abandonnée par le garde-fou : une plus récente a pris le relais
  polling = false;
  render(); loadActivity().then(() => { needList = true; });
  nextAt = Date.now() + delay; timer = setTimeout(poll, delay);
}
/* Horloge dans un Worker : quand l'onglet est caché (le joueur est dans EVE), le navigateur arrête l'animation et ralentit
   les minuteurs de la page (jusqu'à une fois par minute) ; ceux d'un Worker continuent. Elle relance la lecture de la fleet
   à l'heure et fait partir la destination de la fleet dans le jeu sans attendre que la page soit regardée. */
function startTicker(){
  let hkTk = 0;
  const tick = () => { destTick(); if (++hkTk % 15 === 0) hkAlertTick(); if (document.hidden) lkPump(); if (polling && Date.now() - pollAt > 30000) polling = false;   // relecture bloquée : on repart
    if (!polling && Date.now() > nextAt + 300) poll(); };
  try{ const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type:'text/javascript' }))); w.onmessage = tick; }
  catch(e){ setInterval(tick, 1000); }
}
/* position d'un perso chez EVE (cache d'EVE : 5 s) ; gardée jusqu'à la fin de ce cache pour ne pas redemander pour rien */
const LOC = new Map(), DIAG = { loc:null, fleet:null, shared:null };   // relevé affiché sous l'état : quand et comment chaque source a répondu
async function readLoc(t){
  const c = LOC.get(t.charId); if (c && Date.now() < c.exp) return c;
  const needShip = !c || Date.now() - c.shipAt > 30000;                  // le vaisseau : toutes les 30 s (et après un saut), pour rester sous les limites d'EVE
  const [loc, ship] = await Promise.all([esi(`/characters/${t.charId}/location/`, t), needShip ? esi(`/characters/${t.charId}/ship/`, t) : null]);
  DIAG.loc = { status:loc.status, at:Date.now(), char:t.charId };
  if (!loc.data) return c || null;
  const now = Date.now(), sys = loc.data.solar_system_id, moved = c && c.sys !== sys;
  const v = { sys, station:loc.data.station_id || loc.data.structure_id || null, ship:ship && ship.data ? ship.data.ship_type_id : (c ? c.ship : null), shipAt:ship && ship.data ? now : (moved ? 0 : (c ? c.shipAt : 0)),
    exp:loc.exp > now ? Math.min(now + 6000, loc.exp) : now + 4500 };   // EVE ne donne plus toujours sa durée de cache : relue toutes les 4,5 s, comme la carte v3 (5 s)
  LOC.set(t.charId, v); return v;
}
const charRows = l => l.map(({ t, v }) => { NAMEC[t.charId] = t.charName; return { id:t.charId, sysId:v.sys, ship:v.ship, station:v.station, role:'' }; });
async function pollEve(){
  const all = chars();
  const me = await fresh(tokOf(cfg.who) || (!cfg.awaitPilot && all[0]) || null);
  if (!me){ mode = 'none'; why = all.length && !cfg.awaitPilot ? 'The EVE login of this character has expired: log in again.' : ''; M.clear(); return 15000; }
  if (cfg.who !== String(me.charId)){ cfg.who = String(me.charId); saveCfg(); }
  // en même temps : la position de mes persos lue directement chez EVE (sans attendre le serveur ni la page du boss)
  const locP = Promise.all(all.slice(0, 12).map(async t0 => {
    const t = await fresh(t0); if (!t || !scopesOf(t).includes(MAP_SCOPES[0])) return null;
    const v = await readLoc(t).catch(() => null); return v ? { t, v } : null;
  })).then(l => l.filter(Boolean));
  if (mode === 'chars') locP.then(l => { if (mode === 'chars' && l.length){ applyMembers(charRows(l)); render(); } });   // sans fleet partagée : affichées dès qu'EVE répond, sans attendre le serveur
  // 1. la fleet du perso (ESI : cache 60 s)
  if (scopesOf(me).includes(FLEET_SCOPE)){
    if (Date.now() - fleetAt > 55000 || !fleetId){
      const f = await esi(`/characters/${me.charId}/fleet/`, me); fleetAt = Date.now();
      if (f.status === 200 && f.data){ fleetId = f.data.fleet_id; bossId = f.data.fleet_boss_id; whFleet(fleetId); }
      else if (f.status === 404){ fleetId = null; bossId = null; }
    }
    if (fleetId && bossId === me.charId){
      const r = await esi(`/fleets/${fleetId}/members/`, me); DIAG.fleet = { status:r.status, at:Date.now() };
      if (r.status === 200 && r.data){
        mode = 'fleet'; why = '';
        names([...r.data.map(x => x.character_id), ...r.data.map(x => x.ship_type_id)]).then(() => { needList = true; });   // les positions d'abord, les noms ensuite
        // mes persos : leur position lue directement (la position dans les données de fleet d'EVE peut avoir jusqu'à ~30 s de retard)
        const mine = new Map((await locP).map(o => [o.t.charId, o.v]));
        applyFleet(r.data, mine);
        if (cfg.share) sendSelf(me, mine.get(me.charId));
        sharePublish(me).then(() => { if (!destAsked && shareOk){ destAsked = true; shareRead(me).then(d => { if (d && d.dest) setDestLocal(d.dest); }); } });
        return nextRead(r.exp, 5000);
      }
      if (r.status === 404 || r.status === 403){ fleetAt = 0; }
    }
    why = fleetId ? 'notboss' : 'nofleet';
  } else why = 'noscope';
  // 2. la fleet partagée par son boss sur le serveur de la carte (on en est membre)
  // le serveur envoie la fleet dès qu'elle change (onPush) : on ne la redemande que toutes les 10 s, en secours (ou si les envois n'arrivent pas)
  const pushOk = mode === 'shared' && SHP.data && Date.now() - SHP.at < SH_PUSH && Date.now() - SHP.getAt < SH_ASK;
  const solo = mode !== 'shared' && Date.now() - SHP.noneAt < SOLO_ASK;   // dans aucune fleet partagée : on ne redemande que toutes les 20 s
  const sh = pushOk ? SHP.data : solo ? null : await Promise.race([shareRead(me), new Promise(r => setTimeout(() => r(undefined), 3000))]);   // serveur lent : on n'attend pas plus de 3 s pour afficher mes persos
  if (!pushOk && !solo && sh !== undefined){ SHP.getAt = Date.now(); if (sh) SHP.data = sh; }
  if (!pushOk && !solo) SHP.noneAt = sh && Array.isArray(sh.members) && sh.members.some(x => x.id === me.charId) ? 0 : Date.now();
  const inIt = sh && !(sh.t && sh.t <= ENDED_T) && Array.isArray(sh.members) && sh.members.some(x => x.id === me.charId);   // pas la fleet que le FC vient de dissoudre
  if (mode === 'shared' && !inIt){
    // un raté (serveur injoignable, relecture du boss en retard) ne ferme pas la vue : elle reste 20 s sur la dernière position connue
    if (Date.now() - shOkAt < SH_GRACE) return 1500;
    leftAt = Date.now(); M.clear();                                         // plus dans la fleet (ou le boss a fermé sa page) : la vue partagée se ferme toute seule
  }
  if (inIt){
    shOkAt = Date.now();
    bossId = sh.boss; mode = 'shared'; why = '';
    names([...sh.members.map(x => x.id), ...sh.members.map(x => x.ship)]).then(() => { needList = true; });   // les positions d'abord
    const mine = new Map((await locP).map(o => [o.t.charId, o.v]));      // mes persos : leur position directe, plus fraîche que celle relayée par le boss
    applyShared(sh, false);
    sendSelf(me, mine.get(me.charId));                                      // ma position pour la page du boss et les autres membres (le serveur l'envoie aux autres)
    whFleet(sh.fleet);
    setScouts(sh.scouts || []);
    destFollow(me, sh.dest || null, 'f');
    if (isScout(me.charId) || SDEST) destFollow(me, sh.sdest || null, 's');   // la destination des scouts n'arrive que chez les scouts
    return 1000;                                                          // ma position (lue chez EVE toutes les 4,5 s) ; la fleet arrive par les envois du serveur
  }
  // 3. sinon : les persos connectés sur ce navigateur
  mode = 'chars';
  if (SCOUTS.size || SDEST || SDESTS.size){ SCOUTS = new Set(); SDEST = null; SDESTS = new Map(); needList = true; }
  let exp = 0;                                                               // tous les persos en même temps, lus pendant la question au serveur
  const l = await locP; for (const { v } of l) if (!exp || v.exp < exp) exp = v.exp;
  const list = charRows(l);
  bossId = null;
  applyMembers(list);
  names(list.map(x => x.ship)).then(() => { needList = true; });
  return nextRead(exp, 6000);
}

/* ---------- fleet d'exemple (?sample) ---------- */
const SAMPLE_SHIPS = ['Sabre', 'Loki', 'Huginn', 'Svipul', 'Stiletto', 'Cynabal', 'Scimitar', 'Jackdaw', 'Confessor', 'Hecate', 'Vagabond', 'Loki'];
let sampleBoss = null;
function sampleStep(){
  if (!M.size){
    const start = IDX.get(30002813) ?? 0;                     // Tama
    bossId = -1;
    SAMPLE_SHIPS.forEach((s, k) => { NAMEC[-1 - k] = 'Sample pilot ' + (k + 1); NAMEC['s' + k] = s; });
    applyMembers(SAMPLE_SHIPS.map((s, k) => ({ id:-1 - k, sysId:IDS[start], ship:'s' + k, role:k ? 'squad_member' : 'fleet_commander' })));
    sampleBoss = start; return;
  }
  // le FC avance d'un saut une fois sur deux (sans revenir en arrière), les autres le suivent, avec un peu de retard ou un éclaireur devant
  const b = M.get(-1); const prev = (TRAILS[-1] || []).map(p => p[0]);
  if (Math.random() < 0.55){ const opts = ADJ[b.sys].filter(n => !isWh(n) && !prev.slice(-6).includes(IDS[n])); if (opts.length) sampleBoss = opts[Math.floor(Math.random() * opts.length)]; }
  const path = (a, z) => { if (a === z) return a; const par = new Map([[a, -1]]); let fr = [a]; while (fr.length && !par.has(z)){ const nx = []; for (const x of fr) for (const y of ADJ[x]) if (!par.has(y)){ par.set(y, x); nx.push(y); } fr = nx; } let c = z; while (par.get(c) !== a && par.get(c) !== -1 && par.has(c)) c = par.get(c); return par.has(z) ? c : a; };
  const list = [];
  for (const m of M.values()){
    let s = m.sys;
    if (m.id === -1) s = sampleBoss;
    else if (m.id === -2 && Math.random() < 0.5){ const o = ADJ[sampleBoss]; s = o[Math.floor(Math.random() * o.length)]; }   // l'éclaireur
    else if (s !== sampleBoss && Math.random() < 0.75) s = path(s, sampleBoss);
    list.push({ id:m.id, sysId:IDS[s], ship:m.ship, role:m.role });
  }
  applyMembers(list);
}

/* ---------- Ce qu'on montre ---------- */
// Personal annotations use stable system IDs on disk and galaxy indices on screen.
const personalKey = SAMPLE ? 'roam.personal.sample' : 'roam.personal';
const savedMap = store.get(personalKey, {}) || {};
const pins = new Set((Array.isArray(savedMap.systems) ? savedMap.systems : []).filter(id => IDX.has(id)).map(id => IDX.get(id)));
let links = [];
for (const pair of Array.isArray(savedMap.links) ? savedMap.links : []){
  if (!Array.isArray(pair)) continue;
  const [a,b] = pair.map(id => IDX.get(id));
  if (a !== b && pins.has(a) && pins.has(b)) links.push([a,b]);
}
const personalText = (en,fr) => document.documentElement.lang === 'fr' ? fr : en;
// Display coordinates only. The galaxy data used for routes and distances stays unchanged.
const whPositions = new Map();
for (const [id,xyz] of Object.entries(savedMap.positions || {})){
  const i = IDX.get(Number(id));
  if (pins.has(i) && isWh(i) && Array.isArray(xyz) && xyz.length === 3 && xyz.every(Number.isFinite))
    whPositions.set(i,xyz);
}
const mapX = i => whPositions.get(i)?.[0] ?? G.x[i];
const mapZ = i => whPositions.get(i)?.[1] ?? G.y[i];
function savePersonal(){
  const positions = Object.fromEntries([...whPositions].map(([i,xyz]) => [IDS[i],xyz]));
  store.set(personalKey,{positions,systems:[...pins].map(i => IDS[i]),links:links.map(pair => pair.map(i => IDS[i]))});
}
function focusPersonal(points){

  galaxyView = false; cam.zoom = 1; cam.px = cam.py = 0;
  fit(false,points);
}
function removePersonal(i,j){
  if (j == null){
    const count = links.filter(pair => pair.includes(i)).length;
    if (count && !confirm(personalText('Remove this system and its links?', 'Retirer ce système et ses liens ?') + ' ' + NAMES[i] + ' (' + count + ')')) return;
    whPositions.delete(i); pins.delete(i);
  }
  links = links.filter(pair => !(pair.includes(i) && (j == null || pair.includes(j))));
  savePersonal();
}
function personalRows(){
  const list = $('#personalList');
  list.replaceChildren();
  function row(points){
    const line = document.createElement('div'), view = document.createElement('button'), del = document.createElement('button');
    view.textContent = points.map(i => NAMES[i]).join(' ↔ ');
    view.onclick = () => focusPersonal(points);
    del.textContent = points.length === 2 ? personalText('Remove link','Retirer le lien') : personalText('Remove system','Retirer le système');
    del.style.color = '#ffa7a7';
    del.title = personalText('Remove','Retirer') + ' ' + view.textContent;
    del.onclick = () => { removePersonal(...points); personalRows(); };
    line.append(view,del); list.append(line);
  }
  for (const pair of links) row(pair);
  for (const i of pins) row([i]);
}
function openPersonal(i){
  const dialog = $('#personalMap'), a = $('#personalA'), b = $('#personalB'), error = $('#personalError'), tr = personalText;
  dialog.setAttribute('aria-label', tr('＋ Systems & links','＋ Systèmes et liens'));
  $('#personalTitle').textContent = dialog.getAttribute('aria-label');
  $('#personalHelp').textContent = tr('Saved in this browser only. Dashed links do not change routes. Drag an added WH to move it. Right-click to reset its position.','Enregistrés dans ce navigateur uniquement. Les liens en pointillés ne modifient pas les itinéraires. Faites glisser un WH ajouté pour le déplacer. Clic droit pour rétablir sa position.');
  $('#personalOrigin').textContent = tr('System','Système');
  $('#personalTarget').textContent = tr('Connect to (optional)','Relier à (facultatif)');

  a.value = NAMES[i] || ''; b.value = error.textContent = '';
  function suggest(input){
    const query = input.value.trim().toLowerCase();
    const options = query ? NAMES.filter(n => n.toLowerCase().startsWith(query)).slice(0,30) : [...pins].map(j => NAMES[j]);
    $('#personalOptions').replaceChildren(...options.map(n => new Option(n,n)));
    $('#personalSave').textContent = b.value.trim() ? tr('Add link','Ajouter le lien') : tr('Add system','Ajouter le système');
    error.textContent = '';
  }
  for (const input of [a,b]) input.oninput = input.onfocus = () => suggest(input);
  $('#personalForm').onsubmit = e => {
    e.preventDefault();
    const points = (b.value.trim() ? [a,b] : [a]).map(input => NAMES.findIndex(n => n.toLowerCase() === input.value.trim().toLowerCase()));
    const [x,y] = points;
    if (points.includes(-1)) error.textContent = tr('Choose an existing system.','Choisissez un système existant.');
    else if (x === y) error.textContent = tr('Choose two different systems.','Choisissez deux systèmes différents.');
    else if (y == null ? pins.has(x) : links.some(p => p.includes(x) && p.includes(y))) error.textContent = tr('Already added.','Déjà ajouté.');
    else {
      points.forEach(j => pins.add(j));
      if (y != null) links.push(points);
      savePersonal(); personalRows(); focusPersonal([...pins]);
      a.value = b.value = ''; suggest(a);
    }
  };
  personalRows(); layoutDock(); stackW();
  if (i == null){ suggest(a); return; }
  const side = sideOf(dialog.id);
  if (foldedSides.has(side)) $('#fold-' + side).click();
  if (DOCK_STOWED.has(dialog.id)) DOCK_TABS.get(dialog.id).tab.click();
  if (dialog.classList.contains('min')) dialog.querySelector('.wm').click();
  const input = i == null ? a : b;
  input.focus(); suggest(input);
}

let VIS = new Map(), ANCHOR = [], FROM_BOSS = new Map(), needList = true, selSys = null, hover = null;
function anchorMembers(){
  const ms = [...M.values()].filter(m => m.sys != null);
  if (cfg.around === 'self'){ const m = M.get(Number(cfg.who)); if (m && m.sys != null) return [m]; }
  if (cfg.around === 'me'){ const id = mode === 'chars' ? Number(cfg.who) : bossId; const m = M.get(id); return m && m.sys != null ? [m] : ms.slice(0, 1); }
  if (/^m:/.test(cfg.around)){ const m = M.get(Number(cfg.around.slice(2))); if (m && m.sys != null) return [m]; }
  return ms;
}
let lastKey = '';
function render(){
  const am = anchorMembers();
  ANCHOR = [...new Set(am.map(m => m.sys))];
  VIS = ball(ANCHOR, cfg.jumps);
  const ref = (M.get(bossId) || M.get(Number(cfg.who)) || am[0] || {}).sys;
  FROM_BOSS = ref != null ? ball([ref], 60) : new Map();
  // skyhooks : sauts depuis MON perso (sinon comme ci-dessus)
  const mine = (M.get(Number(cfg.who)) || {}).sys ?? ref;
  HOOK_D = mine == null ? new Map() : mine === ref ? FROM_BOSS : ball([mine], 60);
  ttDist(mine ?? null);
  routeUI();
  const key = [...VIS.keys()].sort((a, b) => a - b).join(',');
  if (key !== lastKey){ lastKey = key; if (cfg.follow && !galaxyView) fit(false); }
  needList = true;
}

/* ---------- Liste à gauche ---------- */
function status(){
  const st = $('#st'), n = M.size;
  let h = '';
  if (mode === 'sample') h = '<b class="warn">Sample fleet: not real pilots.</b> <a href="./">Track my fleet</a>';
  else if (mode === 'fleet') h = `<span class="ok">● Live fleet</span> <span>Fleet boss:</span> <b data-noi18n>${esc(nm(bossId))}</b>` +
    (cfg.share ? (shareOk ? '<br><span class="dim">Fleet members can follow it on this page too.</span>' : shareMsg ? `<br><span class="warn">${esc(shareMsg)}</span>` : '') : '');
  else if (mode === 'shared') h = `<span class="ok">● Live fleet</span> <span>Shared by the fleet boss:</span> <b data-noi18n>${esc(nm(bossId))}</b>`;
  else if (mode === 'chars') h = '<span class="ok">● Live</span> <span>Your characters logged in on this site</span>';
  else h = !cfg.awaitPilot && chars().length ? '<span class="dim">Reading EVE…</span>' : '<span>Log in with EVE to see your fleet.</span>';
  const W = { nofleet:'This character is not in a fleet.', notboss:'Only the fleet boss can read where every member is (EVE\'s rule). Take the boss role, or ask your FC to open this page.', noscope:noApp().includes(FLEET_SCOPE) ? 'The site\'s EVE application does not offer the fleet permission yet: only your own characters are shown.' : 'This character has not given the fleet permission yet: use “Log in with EVE” again.' };
  $('#bDissolve').hidden = !canDissolve();
  if ((mode === 'chars' || mode === 'none') && ENDED_AT && Date.now() - ENDED_AT < 600000) h += '<br><span class="warn">The FC dissolved the shared fleet: the fleet view is closed and the server erased the fleet\'s data.</span>';
  else if (mode === 'chars' && leftAt && Date.now() - leftAt < 120000) h += '<br><span class="warn">You are no longer in the shared fleet (or its boss closed the page): the fleet view is closed.</span>';
  else if (mode === 'chars' && W[why]) h += `<br><span class="warn">${W[why]}</span>`;
  else if (mode === 'none' && why) h += `<br><span class="warn">${why}</span>`;
  $('#st').innerHTML = h;
  const ago = lastOk ? Math.round((Date.now() - lastOk) / 1000) : null, nx = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
  const sec = t => Math.max(0, Math.round((Date.now() - t) / 1000)), d = [];
  if (DIAG.loc && mode !== 'sample') d.push(`<span>My position read ${sec(DIAG.loc.at)} s ago</span>` + (DIAG.loc.status !== 200 ? ` · <b class="warn" data-noi18n>EVE ${DIAG.loc.status || '—'}</b>` : ''));
  if (DIAG.fleet && mode === 'fleet') d.push(`<span>Fleet read ${sec(DIAG.fleet.at)} s ago</span>` + (DIAG.fleet.status !== 200 ? ` · <b class="warn" data-noi18n>EVE ${DIAG.fleet.status || '—'}</b>` : ''));
  if (DIAG.shared && mode === 'shared') d.push(`<span>Fleet read by the server ${DIAG.shared.t ? sec(DIAG.shared.t) : 0} s ago</span>`);
  if (Date.now() < esiWait) d.push(`<b class="warn">EVE asks to wait ${Math.ceil((esiWait - Date.now()) / 1000)} s</b>`);
  $('#tick').innerHTML = (lastOk ? `<span>Updated ${ago} s ago</span> · <span>next in ${nx} s</span>` : '') + (d.length ? '<div class="dg">' + d.join('<br>') + '</div>' : '');
}
/* systèmes repliés dans la liste de la fleet (id EVE du système, -1 = inconnu), gardés dans roam.grpMin */
const GRP_MIN = new Set(store.get('roam.grpMin', []));
/* case scout de la liste : bouton pour le FC (marquer / retirer), sinon 🔭 seulement sur les scouts */
const scoutCell = m => canScout() && !m.boss ? `<button type="button" class="sc${isScout(m.id) ? ' on' : ''}" data-sc="${m.id}" title="${isScout(m.id) ? 'Scout: click to remove' : 'Make this pilot a scout'}" aria-pressed="${isScout(m.id)}">🔭</button>`
  : `<span class="sc${isScout(m.id) ? ' on' : ''}"${isScout(m.id) ? ' title="Scout"' : ''}>${isScout(m.id) ? '🔭' : ''}</span>`;
function list(){
  needList = false; thrCompute(); killList(); hookList(); ttList(); marksList(); dsRender(); thrList(); destUI(); routeUI();
  const groups = new Map();
  for (const m of M.values()){ const k = m.sys == null ? -1 : m.sys; (groups.get(k) || groups.set(k, []).get(k)).push(m); }
  const order = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length || (FROM_BOSS.get(a) ?? 999) - (FROM_BOSS.get(b) ?? 999));
  $('#cnt').textContent = M.size ? `(${M.size}${SCOUTS.size ? ' · 🔭 ' + SCOUTS.size : ''})` : '';
  const roleOf = m => ROLE[m.role] || ['', ''];
  $('#list').innerHTML = M.size ? order.map(k => {
    const ms = groups.get(k).sort((a, b) => (b.boss - a.boss) || ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || nm(a.id).localeCompare(nm(b.id)));
    const a = k >= 0 ? ACT.get(IDS[k]) : null, d = FROM_BOSS.get(k);
    const gid = k < 0 ? -1 : IDS[k], folded = GRP_MIN.has(gid);
    const head = `<button type="button" class="gt" data-gid="${gid}" title="${folded ? 'Unfold' : 'Fold'}">${folded ? '▸' : '▾'}</button>` + (k < 0 ? '<span class="dim">Unknown system</span>' :
      `<b class="sn" data-noi18n title="${esc(regName(k))}">${esc(NAMES[k])}</b> <span class="sec ${secClass(k)}">${secTxt(k)}</span>` +
      (d ? ` <span class="jd">${d} j</span>` : '') + (VIS.has(k) ? '' : ' <span class="dim">· out of range</span>') +
      (a && (a.ship || a.pod) ? ` <span class="kill" title="Ship and pod kills in the last hour">✖ ${a.ship + a.pod}</span>` : ''));
    return `<div class="grp${k === selSys ? ' on' : ''}${folded ? ' fold' : ''}" data-sys="${k}"><div class="gh">${head}<span class="gc" title="Characters of the fleet in this system">${ms.length}</span></div>` +
      (folded ? '' : ms.map(m => `<div class="mem" data-id="${m.id}" title="Centre the map on this pilot"><span class="ro" title="${esc(roleOf(m)[1])}">${m.boss ? '<i class="boss">★</i>' : roleOf(m)[0]}</span>${scoutCell(m)}<span class="pn" data-noi18n>${esc(nm(m.id))}</span><span class="sh" data-noi18n>${esc(m.ship ? nm(m.ship) : '')}</span>${m.station ? '<span class="dk" title="Docked">⌂</span>' : ''}</div>`).join('')) + '</div>';
  }).join('') : '<p class="dim">No pilot yet.</p>';
  // « Centrer sur »
  const sel = $('#around'), cur = cfg.around;
  const opts = [['self', 'Me (the character chosen above)'], ['fleet', 'Whole fleet']].concat(mode === 'chars' ? [] : [['me', 'Fleet boss']])
    .concat([...M.values()].sort((a, b) => nm(a.id).localeCompare(nm(b.id))).map(m => ['m:' + m.id, nm(m.id)]));
  const html = opts.map(([v, t], k) => `<option value="${esc(v)}"${/^m:/.test(v) ? ' data-noi18n' : ''}>${esc(t)}</option>`).join('');
  if (sel.dataset.h !== html){ sel.innerHTML = html; sel.dataset.h = html; }
  sel.value = opts.some(o => o[0] === cur) ? cur : 'self';
}
let lkListAt = 0;
function killList(){
  const box = $('#kills'); if (!box) return;
  lkListAt = Date.now();
  const all = [...liveKills().values()].flat().sort((a, b) => b.t - a.t);
  $('#kCnt').textContent = all.length ? `(${all.length})` : '';
  if (all.some(k => (k.ty && !NAMEC[k.ty]) || (k.ch && !NAMEC[k.ch]))) killNames(all.slice(0, 60)).then(() => { needList = true; });
  box.innerHTML = !cfg.live ? '' : (lkErr ? `<p class="warn">${lkErr}</p>` : '') + (all.length ? all.slice(0, 60).map(k => { const i = IDX.get(k.sys), d = FROM_BOSS.get(i);
    return `<a class="lk" href="https://zkillboard.com/kill/${k.id}/" target="_blank" rel="noopener" data-sys="${i}" title="Open on zKillboard"><span class="kt">${ageTxt(killAge(k))}</span><span class="kn" data-noi18n><b>${esc(NAMES[i])}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span>${d != null ? ` <span class="jd">${d} j</span>` : ''}<br>${esc(k.ty ? nm(k.ty) : '?')}${k.ch ? ' · ' + esc(nm(k.ch)) : ''}</span><span class="ki">${iskTxt(k.isk)}</span></a>`; }).join('')
    : '<p class="dim">No kill in the systems shown.</p>');
}
/* fenêtre Skyhooks : ouverts d'abord (fin la plus proche), puis à venir ; zone affichée ou tout New Eden, rangés par sauts depuis moi */
function lootTitle(L){
  const [, tracked, fallback, sale, sellable, unavailable] = hookEstText();
  return `${L.rate.toLocaleString('en-US')} u/h · ${L.u.toLocaleString('en-US')} u · ${m3Txt(L.m3)} m³ · ${L.tracked ? tracked : fallback} · ${L.priced ? `${sale} · ${L.sold.toLocaleString('en-US')}/${L.u.toLocaleString('en-US')} ${sellable}` : unavailable}`;
}
function hookList(){
  const box = $('#hooks'); if (!box) return;
  const now = Date.now(), all = [...hooksBy().values()].flat();
  const rows = all.filter(h => cfg.hookAll || VIS.has(h.i))
    .sort((a, b) => (hookOpen(b, now) - hookOpen(a, now)) || ((HOOK_D.get(a.i) ?? 999) - (HOOK_D.get(b.i) ?? 999)) || a.start - b.start);
  const open = all.filter(h => hookOpen(h, now)).length;
  $('#hCnt').textContent = cfg.hooks && HOOKS.length ? `(${open} / ${all.length})` : '';
  for (const b of document.querySelectorAll('#hRg button')) b.setAttribute('aria-pressed', String((b.dataset.h === 'all') === !!cfg.hookAll));
  $('#hRg').hidden = !cfg.hooks; $('#hTy').hidden = !cfg.hooks;
  for (const c of document.querySelectorAll('#hTy input')) c.checked = !(cfg.hookOff || []).includes(c.dataset.k);
  box.innerHTML = !cfg.hooks ? '' : (hookErr ? `<p class="warn">${hookErr}</p>` : '') + (rows.length ? rows.slice(0, 80).map(h => {
    const i = h.i, k = hookKind(h), d = HOOK_D.get(i), o = hookOwner(h), L = hookLoot(h);
    return `<button type="button" class="hk${hookOpen(h, now) ? ' on' : ''}" data-sys="${i}" title="Centre the map on this system"><b class="hd" style="color:${k[2]}">◆</b><span class="kn"><b data-noi18n>${esc(hookPlanet(h))}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span>${d != null ? ` <span class="jd">${d} j</span>` : ''}<br><span>${k[1]}</span>${o ? ` · <span class="dim" data-noi18n>${esc(o)}</span>` : ''}${L ? `<br><span class="lt" title="${esc(lootTitle(L))}"><span data-noi18n>${hookEstText()[0]}</span> <span data-noi18n>${lootTxt(L)}</span></span>` : ''}</span><span class="hw">${hookWhen(h, now)}</span></button>`; }).join('')
    : `<p class="dim">${HOOKS.length ? (cfg.hookAll ? 'No raidable skyhook right now.' : 'No raidable skyhook in the systems shown.') : 'Reading EVE…'}</p>`);
}
/* ordres du FC, en haut de la fenêtre Fleet : le plus récent d'abord, sauts depuis moi, âge ; ✕ pour le FC (ou pour soi hors fleet partagée) */
function marksList(){
  const box = $('#marks'); if (!box) return;
  const ms = marks().sort((a, b) => b.t - a.t), now = Date.now();
  box.innerHTML = ms.length ? `<div class="mt">${marksShared() || mode === 'sample' ? 'FC orders' : 'My marks'}</div>` + ms.map(x => { const i = IDX.get(x.sys), k = MARK_K[x.k] || MARK_K.note, d = TT_D.get(i);
    return `<div class="mk${now - x.t < 120000 ? ' new' : ''}" data-sys="${i}" title="Centre the map on this system" style="--mc:${k.col}"><b class="mi">${k.ic}</b><span class="kn"><span data-noi18n>${esc(markTxt(x))}</span><br><b data-noi18n>${esc(NAMES[i])}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span>${d != null ? ` <span class="jd">${d} j</span>` : ''}</span><span class="ma" data-noi18n>${ageTxt(now - x.t)}</span>${canMark() ? `<button type="button" class="mx" data-del="${x.sys}" title="Remove this order">✕</button>` : ''}</div>`; }).join('') : '';
}
/* fenêtre Thera / Turnur : pour chacun, l'entrée la plus proche (gros chiffre = sauts par les portes depuis moi), puis les autres (dépliables, roam.ttOpen) */
const TT_OPEN = new Set(store.get('roam.ttOpen', []));
function ttList(){
  const box = $('#tt'); if (!box) return;
  const live = ttLive(), jd = c => TT_D.get(c.i);
  $('#ttCnt').textContent = cfg.tt && TT.length ? `(${live.length})` : '';
  if (!cfg.tt){ box.innerHTML = ''; return; }
  const row = (c, best) => `<button type="button" class="te${best ? ' best' : ''}" data-sys="${c.i}" title="Centre the map on this system"><span class="tj">${jd(c) != null ? jd(c) + ' j' : '—'}</span>` +
    `<span class="kn"><b data-noi18n>${esc(NAMES[c.i])}</b> <span class="sec ${secClass(c.i)}">${secTxt(c.i)}</span> <span class="dim" data-noi18n>${esc(regName(c.i))}</span></span>` +
    `<span class="tz" data-noi18n title="${esc(c.inSig + ' → ' + c.outSig)}">${c.size} · ${ttLeft(c)}</span></button>`;
  box.innerHTML = (ttErr ? `<p class="warn">${ttErr}</p>` : '') + (!TT.length && !ttErr ? '<p class="dim">Reading EVE-Scout…</p>' : '') + (!TT.length ? '' : TT_HUBS.map(h => {
    const es = live.filter(c => c.hub === h).sort((a, b) => (jd(a) ?? 1e9) - (jd(b) ?? 1e9)), best = es[0], d = best ? jd(best) : null, open = TT_OPEN.has(h.key);
    const gate = h.key === 'tu' ? TT_D.get(IDX.get(h.id)) : null;
    const eye = `<button type="button" class="tv" data-tv="${h.key}" aria-pressed="${ttOn(h)}" title="${ttOn(h) ? 'Hide this chain on the map' : 'Show this chain on the map'}">${ttOn(h) ? '👁' : '⊘'}</button>`;
    if (!ttOn(h)) return `<div class="tb ${h.key} off" style="--tc:${h.col}"><div class="tt"><i></i><b data-noi18n>${h.name}</b><span class="grow"></span><span class="dim">Hidden</span>${eye}</div></div>`;
    return `<div class="tb ${h.key}" style="--tc:${h.col}"><div class="tt"><i></i><b data-noi18n>${h.name}</b><span class="grow"></span>` +
      (d != null ? `<span class="tn">${d}</span> <span class="tu">${d === 1 ? 'jump' : 'jumps'}</span>` : '<span class="tn">—</span>') + eye + '</div>' +
      (best ? `<div class="tl">Nearest entrance</div>` + row(best, true) : '<p class="dim">No entrance right now.</p>') +
      (gate != null ? `<div class="tg2"><span>Turnur itself, by gates:</span> <b>${gate} j</b></div>` : '') +
      (es.length > 1 ? `<button type="button" class="tmore" data-tt="${h.key}">${open ? '▾' : '▸'} <span data-noi18n>${es.length - 1}</span> <span>${es.length === 2 ? 'other entrance' : 'other entrances'}</span></button>` +
        (open ? es.slice(1).map(c => row(c)).join('') : '') : '') + '</div>';
  }).join('')) + (TT.length && !TT_D.size ? '<p class="dim">Log in (or choose a character) to count the jumps.</p>' : '');
}
/* bulle d'un système : ses trous de ver vers Thera / Turnur */
function ttTip(i){
  const cs = ttBy().get(i); if (!cs) return '';
  return `<div class="ttt">${cs.map(c => `<div><b style="color:${c.hub.col}">●</b> <span>${c.hub.key === 'th' ? 'Thera entrance' : 'Turnur entrance'}</span> · <span data-noi18n>${c.size} · ${ttLeft(c)} · ${esc(c.inSig)} → ${esc(c.outSig)}</span></div>`).join('')}</div>`;
}
function whoList(){
  const cs = chars(), sel = $('#who');
  sel.innerHTML = cs.length ? cs.map(t => `<option value="${t.charId}" data-noi18n>${esc(t.charName)}${scopesOf(t).includes(FLEET_SCOPE) ? '' : ' ⚠'}</option>`).join('') : '<option value="">(no character)</option>';
  if (cfg.awaitPilot && cs.length) sel.prepend(new Option('(no character)', ''));
  if (!cs.some(t => String(t.charId) === cfg.who)) cfg.who = !cfg.awaitPilot && cs.length ? String(cs[0].charId) : '';
  sel.value = cfg.who;
  sel.disabled = !cs.length;
  const t = tokOf(cfg.who);
  const noFleetApp = noApp().includes(FLEET_SCOPE), askFleet = t && !scopesOf(t).includes(FLEET_SCOPE) && !noFleetApp;
  $('#btnAddPlayer').hidden = !t;
  $('#btnLogin').hidden = !!t;
  $('#btnLogout').hidden = !t;
  $('#btnFleetPerm').hidden = !askFleet;
  $('#perm').hidden = !askFleet;
  // bandeau du haut : le perso pris en compte par la page
  const tw = $('#topWho'), cn = t && cs.find(x => String(x.charId) === cfg.who);
  tw.hidden = !cn;
  if (cn){ tw.querySelector('b').textContent = cn.charName; const im = tw.querySelector('img'), src = `https://images.evetech.net/characters/${cn.charId}/portrait?size=32`; if (im.getAttribute('src') !== src) im.src = src; }
}

/* ---------- 3D ---------- */
const cv = $('#cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const cam = { yaw:0.35, pitch:0.95, cx:0, cy:0, cz:0, s:0.05, tcx:0, tcy:0, tcz:0, ts:0.05, zoom:1, px:0, py:0 };
function size(){ const r = cv.getBoundingClientRect(); DPR = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); }
/* 2D : la vue de dessus à plat (hauteur ignorée), comme la galaxie de la v3 ; 3D : la vraie hauteur des systèmes */
const is3d = () => cfg.view !== '2d';
const hOf = i => is3d() ? (whPositions.get(i)?.[2] ?? G.h[i] * VEX) : 0;
const KSPACE = []; for (let i = 0; i < N; i++) if (!isWh(i)) KSPACE.push(i);       // New Eden sans le W-space (rangé à part dans les données)
const KFIT = KSPACE.filter(i => ADJ[i].length);                                    // cadrage de New Eden : systèmes reliés par des portes (pas les systèmes isolés)
let galaxyView = false;                                                          // vue d'ensemble demandée (bouton New Eden)
function fit(instant, list){
  const pts = list || [...VIS.keys(), ...pins]; if (!pts.length) return;
  const mm = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const i of pts){ const a = mapX(i), b = hOf(i), c = mapZ(i); if (a < mm[0]) mm[0] = a; if (a > mm[1]) mm[1] = a; if (b < mm[2]) mm[2] = b; if (b > mm[3]) mm[3] = b; if (c < mm[4]) mm[4] = c; if (c > mm[5]) mm[5] = c; }
  const x = (mm[0] + mm[1]) / 2, y = (mm[2] + mm[3]) / 2, z = (mm[4] + mm[5]) / 2;
  // échelle : l'étendue des systèmes vue sous l'angle actuel de la caméra (sans perspective) remplit l'écran, marges comprises
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  let ex = 0, ey = 0;
  for (const i of pts){ const dx = mapX(i) - x, up = hOf(i) - y, dz = mapZ(i) - z, z1 = dx * sy + dz * cy;
    ex = Math.max(ex, Math.abs(dx * cy - dz * sy)); ey = Math.max(ey, Math.abs(z1 * sp - up * cp)); }
  const ts = Math.min((W / 2 - 50) / Math.max(ex, 12), (H / 2 - 60) / Math.max(ey, 12));
  // centré sur le perso suivi (un seul système de départ) plutôt que sur le milieu de la zone ; l'échelle est élargie d'autant
  let c = [x, y, z], k = 0.92;
  if (!list && ANCHOR.length === 1){ const a = ANCHOR[0], ax = mapX(a), ay = hOf(a), az = mapZ(a);
    let fx = 0, fy = 0; for (const i of pts){ const dx = mapX(i) - ax, up = hOf(i) - ay, dz = mapZ(i) - az, z1 = dx * sy + dz * cy;
      fx = Math.max(fx, Math.abs(dx * cy - dz * sy)); fy = Math.max(fy, Math.abs(z1 * sp - up * cp)); }
    c = [ax, ay, az]; k = 0.92 * Math.min((W / 2 - 50) / Math.max(fx, 12), (H / 2 - 60) / Math.max(fy, 12)) / ts; }
  Object.assign(cam, { tcx:c[0], tcy:c[1], tcz:c[2], ts:Math.max(0.0005, ts * k) });
  if (instant){ Object.assign(cam, { cx:c[0], cy:c[1], cz:c[2], s:cam.ts }); }
}
/* monde : x à droite, y (données) vers le bas de la vue de dessus, h vers le haut ; pitch = π/2 : vue de dessus comme la galaxie */
function proj(i){
  const dx = mapX(i) - cam.cx, up = hOf(i) - cam.cy, dz = mapZ(i) - cam.cz;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const x1 = dx * cy - dz * sy, z1 = dx * sy + dz * cy;
  const sx = x1, syv = z1 * sp - up * cp, d = z1 * cp + up * sp;
  const s = cam.s * cam.zoom, D = 2.2 * Math.max(W, H), f = D / Math.max(D * 0.25, D - d * s);
  return { x:W / 2 + cam.px + sx * s * f, y:H / 2 + cam.py + syv * s * f, f, d };
}
/* tout New Eden, très estompé : portes, systèmes (couleur de sécurité), noms des régions de loin ; la zone choisie est dessinée par-dessus */
const BX = new Float32Array(N), BY = new Float32Array(N), BOK = new Uint8Array(N);
let REG_C = null;
function regionCenters(){
  const acc = REGN.map(() => [0, 0, 0, 0]);
  for (const i of KSPACE){ const a = acc[REG[i]]; a[0] += G.x[i]; a[1] += G.y[i]; a[2] += G.h[i] * VEX; a[3]++; }
  return acc.map((a, k) => a[3] ? { k, x:a[0] / a[3], y:a[1] / a[3], h:a[2] / a[3], n:a[3] } : null).filter(Boolean);
}
const territory=window.createGalaxySov({
  hud:$('#tools'),G,vex:VEX,dist:1,redraw(){ /* continuous animation loop */ },
  focus(points){
    if(!points.length)return;
    galaxyView=true;cam.zoom=1;cam.px=cam.py=0;fit(false,points);
  }
});
const sovPanel=$('.gx-sov'),collapse=document.createElement('button');
collapse.type='button';collapse.textContent='−';collapse.title='Collapse or expand sovereignty';
collapse.setAttribute('aria-expanded','true');
collapse.onclick=()=>{
  const mini=sovPanel.classList.toggle('compact');
  collapse.textContent=mini?'+':'−';
  collapse.setAttribute('aria-expanded',String(!mini));
};
sovPanel.querySelector('.sov-close').before(collapse);
const showSov=()=>is3d() && territory.visible();
function drawGalaxy(){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s * cam.zoom, D = 2.2 * Math.max(W, H), ox = W / 2 + cam.px, oy = H / 2 + cam.py, flat = !is3d();
  for (const i of KSPACE){
    const dx = G.x[i] - cam.cx, up = (flat ? 0 : G.h[i] * VEX) - cam.cy, dz = G.y[i] - cam.cz;
    const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
    const x = ox + x1 * s * f, y = oy + (z1 * sp - up * cp) * s * f;
    BX[i] = x; BY[i] = y; BOK[i] = x > -40 && x < W + 40 && y > -40 && y < H + 40 ? 1 : 0;
  }
  const sovereign=showSov();
  if(sovereign)territory.draw(ctx,{x:cam.cx,y:cam.cz,h:cam.cy,k:s,ps:s/D,minW:0.25,yaw:cam.yaw,pitch:cam.pitch,px:cam.px,py:cam.py},W,H,DPR);
  // portes : un seul tracé
  ctx.beginPath();
  for (let k = 0; k < G.g.length; k += 2){ const a = G.g[k], b = G.g[k + 1]; if (!(BOK[a] || BOK[b]) || isWh(a) || (VIS.has(a) && VIS.has(b))) continue; ctx.moveTo(BX[a], BY[a]); ctx.lineTo(BX[b], BY[b]); }
  ctx.strokeStyle = 'rgba(120,140,185,.07)'; ctx.lineWidth = 1; ctx.stroke();
  // systèmes : un tracé par couleur de sécurité
  const byCol = new Map();
  for (const i of KSPACE){ if (!BOK[i] || VIS.has(i)) continue; const c = sovereign ? territory.color(i) : sysColor(i, GMAX[cfg.stat]); (byCol.get(c) || byCol.set(c, []).get(c)).push(i); }
  ctx.globalAlpha = sovereign ? 0.85 : 0.16;
  for (const [c, list] of byCol){ ctx.fillStyle = c; ctx.beginPath(); for (const i of list) ctx.rect(BX[i] - 1, BY[i] - 1, 2, 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  // noms des régions quand on voit loin
  if (!sovereign && s < 0.12){
    REG_C = REG_C || regionCenters();
    ctx.font = '600 12px "Saira Condensed","Arial Narrow",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(170,185,215,' + Math.min(0.4, (0.12 - s) * 6) + ')';
    for (const r of REG_C){
      const dx = r.x - cam.cx, up = (flat ? 0 : r.h) - cam.cy, dz = r.y - cam.cz, x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
      const x = ox + x1 * s * f, y = oy + (z1 * sp - up * cp) * s * f;
      if (x > -60 && x < W + 60 && y > -20 && y < H + 20) ctx.fillText(REGN[r.k][0].toUpperCase(), x, y);
    }
  }
}
/* Thera et Turnur comme dans la galaxie d'Anoikis Traveler (v3/galaxy.js) : Thera (W-space, sans vraie place) toujours au même point fixe,
   au-dessus du centre du k-space, sur une place libre (même calcul que theraAnchor) ; Turnur à sa place ; même icône en losange et nom en capitales ;
   liens d'entrée en arc vers chaque sortie k-space (EVE-Scout), couleur de la sortie : vert HS, orange LS, rouge null-sec ou Pochven ; fin de vie (< 4 h) : clignote. */
const THERA_ID = 31000005, TURNUR_ID = 30002086, HUB_COL = '#e8d25a';
const THERA_AT = (() => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, kh = 0;
  for (const i of KSPACE){ x0 = Math.min(x0, G.x[i]); x1 = Math.max(x1, G.x[i]); y0 = Math.min(y0, G.y[i]); y1 = Math.max(y1, G.y[i]); kh += G.h[i] * VEX; }
  kh /= KSPACE.length; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, height = kh + 950, maxOffset = 640, clearance = 200;
  const nearby = KSPACE.filter(i => Math.abs(G.x[i] - cx) <= maxOffset + clearance && Math.abs(G.y[i] - cy) <= maxOffset + clearance);
  let best = [cx, cy, height], bestGap = -1;
  for (let off = 0; off <= maxOffset; off += 80){ const count = off ? 16 : 1;
    for (let j = 0; j < count; j++){ const a = j * 2 * Math.PI / count, x = cx + off * Math.cos(a), y = cy + off * Math.sin(a);
      let gap = Infinity; for (const i of nearby) gap = Math.min(gap, (G.x[i] - x) ** 2 + (G.y[i] - y) ** 2);
      if (gap >= clearance ** 2) return [x, y, height]; if (gap > bestGap){ bestGap = gap; best = [x, y, height]; } } }
  return best;
})();
/* projection d'un point quelconque (x, y des données, hauteur déjà accentuée) */
function projAt(x, y, h){
  const dx = x - cam.cx, up = (is3d() ? h : 0) - cam.cy, dz = y - cam.cz;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const x1 = dx * cy - dz * sy, z1 = dx * sy + dz * cy, d = z1 * cp + up * sp;
  const s = cam.s * cam.zoom, D = 2.2 * Math.max(W, H), f = D / Math.max(D * 0.25, D - d * s);
  return { x:W / 2 + cam.px + x1 * s * f, y:H / 2 + cam.py + (z1 * sp - up * cp) * s * f, f };
}
function drawHubs(now){
  if (!cfg.tt) return;
  const blink = 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(now / 1000 * 2 * Math.PI)), live = ttLive();
  const hubs = [], on = id => ttOn(TT_HUBS.find(h => h.id === id));
  if (on(THERA_ID)) hubs.push([THERA_ID, projAt(THERA_AT[0], THERA_AT[1], THERA_AT[2]), 'THERA']);
  const tu = IDX.get(TURNUR_ID); if (tu != null && on(TURNUR_ID)) hubs.push([TURNUR_ID, proj(tu), 'TURNUR']);
  if (!hubs.length) return;
  ctx.save(); ctx.lineCap = 'round';
  for (const [id, a] of hubs){
    const drawn = new Set();
    for (const c of live){ if (c.hub.id !== id || isWh(c.i) || drawn.has(c.i)) continue; drawn.add(c.i);
      const b = P.has(c.i) ? P.get(c.i) : proj(c.i), dx = b.x - a.x, rise = Math.max(25, Math.min(115, Math.hypot(dx, b.y - a.y) * 0.24)), crest = Math.min(a.y, b.y) - rise;
      ctx.globalAlpha = c.exp && c.exp - Date.now() < 4 * 3600e3 ? blink : 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.bezierCurveTo(a.x + dx * 0.18, crest, b.x - dx * 0.22, crest, b.x, b.y);
      ctx.strokeStyle = 'rgba(2,4,8,.85)'; ctx.lineWidth = 4.5; ctx.stroke(); ctx.strokeStyle = c.hub.col; ctx.lineWidth = 2.2; ctx.stroke();   // arcs : bleu = Thera, vert = Turnur (choix du propriétaire)
      ctx.beginPath(); ctx.arc(b.x, b.y, 4.5, 0, 7); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  // icône en losange et nom, comme les hubs de la galaxie
  ctx.font = '700 12px "IBM Plex Mono",monospace'; ctx.textAlign = 'left';
  for (const [, a, name] of hubs){ if (a.x < -60 || a.x > W + 60 || a.y < -30 || a.y > H + 30) continue;
    const r = 6; ctx.beginPath(); ctx.moveTo(a.x, a.y - r); ctx.lineTo(a.x + r, a.y); ctx.lineTo(a.x, a.y + r); ctx.lineTo(a.x - r, a.y); ctx.closePath();
    ctx.fillStyle = HUB_COL; ctx.fill(); ctx.strokeStyle = 'rgba(2,4,8,.95)'; ctx.lineWidth = 2; ctx.stroke();
    // Turnur trop près de Thera : son nom passe à gauche
    const t0 = projAt(THERA_AT[0], THERA_AT[1], THERA_AT[2]), left = name === 'TURNUR' && on(THERA_ID) && Math.abs(a.y - t0.y) < 18 && Math.abs(a.x - t0.x) < 110, tx = left ? a.x - 10 : a.x + 10;
    ctx.textAlign = left ? 'right' : 'left'; ctx.lineWidth = 3; ctx.strokeText(name, tx, a.y + 4); ctx.fillStyle = HUB_COL; ctx.fillText(name, tx, a.y + 4); }
  ctx.restore();
}
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
let P = new Map();
function frame(now){
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const k = drag?.wh != null ? 0 : 0.12; cam.cx += (cam.tcx - cam.cx) * k; cam.cy += (cam.tcy - cam.cy) * k; cam.cz += (cam.tcz - cam.cz) * k; cam.s += (cam.ts - cam.s) * k;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  P = new Map(); const pp = i => { let p = P.get(i); if (!p){ p = proj(i); P.set(i, p); } return p; };
  const vis = [...VIS.keys()];
  drawGalaxy(now);
  drawHubs(now);
  // portes
  ctx.lineWidth = 1;
  for (const a of vis) for (const b of ADJ[a]) if (b > a && VIS.has(b)){
    const pa = pp(a), pb = pp(b), edge = Math.max(VIS.get(a), VIS.get(b)) === cfg.jumps;
    ctx.strokeStyle = regName(a) !== regName(b) ? 'rgba(190,140,255,.35)' : 'rgba(140,170,220,' + (edge ? .18 : .32) + ')';
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  }
  drawBridges(pp);
  // portes vers l'extérieur (amorces)
  ctx.strokeStyle = 'rgba(140,170,220,.12)';
  for (const a of vis) if (VIS.get(a) === cfg.jumps) for (const b of ADJ[a]) if (!VIS.has(b)){ const pa = pp(a), pb = pp(b); ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pa.x + (pb.x - pa.x) * 0.25, pa.y + (pb.y - pa.y) * 0.25); ctx.stroke(); }
  if (links.length){
    ctx.save(); ctx.strokeStyle = '#50e3d3'; ctx.lineWidth = 2.4; ctx.setLineDash([6,4]);
    for (const [a,b] of links){
      const u = pp(a), v = pp(b);
      ctx.beginPath(); ctx.moveTo(u.x,u.y); ctx.lineTo(v.x,v.y); ctx.stroke();
    }
    ctx.restore();
  }
  // traces
  // destination de la fleet : trajet par les portes (tirets violets) et repère sur le système
  if (DEST){
    const path = gatePath(destFrom(), DEST.sys, DEST.mode);
    if (path && path.length > 1){ ctx.strokeStyle = 'rgba(200,140,255,.85)'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -now / 60; ctx.beginPath(); path.forEach((i, n) => { const p = pp(i); n ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    const p = pp(DEST.sys), y0 = p.y - 6;
    ctx.strokeStyle = '#c88cff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, y0 - 22); ctx.stroke();
    ctx.fillStyle = '#c88cff'; ctx.beginPath(); ctx.moveTo(p.x, y0 - 22); ctx.lineTo(p.x + 15, y0 - 16); ctx.lineTo(p.x, y0 - 10); ctx.closePath(); ctx.fill();
    ctx.font = '700 12px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#e6d2ff'; ctx.fillText(NAMES[DEST.sys], p.x + 18, y0 - 12); ctx.textAlign = 'center';
  }
  // destination des scouts (FC et scouts seulement) : drapeau et trajet en tirets turquoise, depuis le premier scout (ou moi si je suis scout)
  for (const [sid, SD] of scoutDests()){
    const path = gatePath(sysOf(sid), SD.sys, SD.mode);
    if (path && path.length > 1){ ctx.strokeStyle = 'rgba(60,220,200,.85)'; ctx.lineWidth = 2.2; ctx.setLineDash([3, 5]); ctx.lineDashOffset = -now / 60; ctx.beginPath(); path.forEach((i, n) => { const q = pp(i); n ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    const p = pp(SD.sys), y0 = p.y - 6;
    ctx.strokeStyle = '#3cdcc8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, y0 - 22); ctx.stroke();
    ctx.fillStyle = '#3cdcc8'; ctx.beginPath(); ctx.moveTo(p.x, y0 - 22); ctx.lineTo(p.x - 15, y0 - 16); ctx.lineTo(p.x, y0 - 10); ctx.closePath(); ctx.fill();
    ctx.font = '700 12px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = '#b8fff4'; ctx.fillText('🔭 ' + (mode === 'shared' ? '' : nm(sid) + ' → ') + NAMES[SD.sys], p.x - 18, y0 - 12); ctx.textAlign = 'center';
  }
  if (cfg.trails) for (const m of M.values()){
    const tr = (TRAILS[m.id] || []).map(p => IDX.get(p[0])).filter(i => i != null); if (tr.length < 2) continue;
    ctx.strokeStyle = m.boss ? 'rgba(242,167,75,.85)' : 'rgba(242,167,75,.28)'; ctx.lineWidth = m.boss ? 2.5 : 1.5; ctx.setLineDash(m.boss ? [] : [4, 4]);
    ctx.beginPath(); tr.forEach((i, n) => { const p = pp(i); n ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); ctx.setLineDash([]);
  }
  // passages par wormhole de la fleet : courbe violette lumineuse, « WH » au milieu, anneau sur chaque système
  WH_HIT = [];
  if (WHX.list.length){
    const ends = new Set();
    for (const w of WHX.list){ const a = IDX.get(w.a), b = IDX.get(w.b), pa = pp(a), pb = pp(b); ends.add(a); ends.add(b);
      const dx = pb.x - pa.x, dy = pb.y - pa.y, L = Math.hypot(dx, dy) || 1, k = Math.min(80, L * 0.22), cx = (pa.x + pb.x) / 2 - dy / L * k, cy = (pa.y + pb.y) / 2 + dx / L * k;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.quadraticCurveTo(cx, cy, pb.x, pb.y);
      ctx.strokeStyle = 'rgba(160,110,255,.22)'; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = 'rgba(200,160,255,.95)'; ctx.lineWidth = 2.2; ctx.stroke();
      const mx = 0.25 * pa.x + 0.5 * cx + 0.25 * pb.x, my = 0.25 * pa.y + 0.5 * cy + 0.25 * pb.y;
      ctx.fillStyle = 'rgba(40,20,80,.92)'; ctx.beginPath(); ctx.arc(mx, my, 10, 0, 7); ctx.fill(); ctx.strokeStyle = '#c8a0ff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = '700 9px "IBM Plex Mono",monospace'; ctx.fillStyle = '#e6d2ff'; ctx.textAlign = 'center'; ctx.fillText('WH', mx, my + 3); WH_HIT.push({ x:mx, y:my, a:w.a, b:w.b }); }
    ctx.setLineDash([3, 3]); ctx.lineDashOffset = -now / 80; ctx.strokeStyle = 'rgba(200,160,255,.9)'; ctx.lineWidth = 1.5;
    for (const i of ends){ const p = pp(i), r = sysR(i, p); ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 7); ctx.stroke(); }
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
  // Anneau sur chaque système à portée où un cyno peut s'ouvrir (jump-range.js)
  drawCynoHalos();
  // systèmes, du plus loin au plus près
  const occ = new Map(); for (const m of M.values()) if (m.sys != null) (occ.get(m.sys) || occ.set(m.sys, []).get(m.sys)).push(m);
  const ids = [...new Set([...vis, ...pins, ...occ.keys(), ...WHA.keys(), ...[hover, selSys].filter(i => i != null)])].sort((a, b) => pp(a).d - pp(b).d);
  const t = now / 1000;
  if (cfg.color === 'act'){ let m = 1; for (const i of ids) m = Math.max(m, statOf(i)); visMax = m; }
  ctx.textAlign = 'center';
  for (const i of ids){
    if (!is3d() && isWh(i)) continue;
    const p = pp(i), r = sysR(i, p), inVis = VIS.has(i) || pins.has(i);
    if (pins.has(i)){
      ctx.strokeStyle = '#50e3d3'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x,p.y,r+5,0,Math.PI*2); ctx.stroke();
    }
    if (cfg.kills){ const a = ACT.get(IDS[i]); if (a && a.ship + a.pod > 0){ const rr = r + 4 + 3 * Math.log2(1 + a.ship + a.pod) + 1.5 * Math.sin(t * 3); ctx.fillStyle = 'rgba(239,70,70,.22)'; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 7); ctx.fill(); } }
    ctx.globalAlpha = inVis ? 1 : 0.45;
    ctx.fillStyle = showSov() && !isWh(i) ? territory.color(i) : sysColor(i, visMax); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    if (i === selSys || i === hover){ ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, 7); ctx.stroke(); }
    const here = occ.get(i);
    if (here){
      ctx.strokeStyle = '#f2a74b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, r + 7 + Math.sin(t * 2.4) * 1.2, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // kills de moins de X minutes : halo rouge qui pulse autour du système, d'autant plus vif que le kill est récent et plus large qu'il y a de kills ; un kill qui vient d'arriver lance une onde
  const LKS = liveKills(), win = liveMs();
  for (const [i, ks] of LKS){
    const p = pp(i), r = sysR(i, p), young = Math.min(...ks.map(killAge)), a = 0.35 + 0.65 * (1 - young / win);
    const beat = 0.5 + 0.5 * Math.sin(now / 260 + i), R = r + 7 + Math.min(10, ks.length * 2) + beat * 6;
    const g = ctx.createRadialGradient(p.x, p.y, r * 0.6, p.x, p.y, R);
    g.addColorStop(0, `rgba(255,40,40,${a * (0.45 + 0.35 * beat)})`); g.addColorStop(0.6, `rgba(255,40,40,${a * 0.25 * (0.6 + 0.4 * beat)})`); g.addColorStop(1, 'rgba(255,40,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(255,70,70,${a * (0.35 + 0.5 * beat)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, R - 2, 0, 7); ctx.stroke();
    if (ks.length > 1){ ctx.font = '700 10px "IBM Plex Mono",monospace'; ctx.textAlign = 'center'; ctx.fillStyle = `rgba(255,150,150,${a})`; ctx.fillText(String(ks.length), p.x, p.y + R + 10); }
    for (const k of ks){ const el = now - (k.seen || 0); if (k.seen && el < 2500){ const q = el / 2500; ctx.strokeStyle = `rgba(255,80,80,${1 - q})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, r + 6 + q * 40, 0, 7); ctx.stroke(); } }
  }
  // skyhooks pillables : losange à côté du système (orange = lave, cyan = glace), anneau qui pulse si la fenêtre de vol est ouverte,
  // anneau en tirets si elle va s'ouvrir ; hors de la zone affichée : petit losange sur le fond de New Eden (fenêtre ouverte seulement)
  { const HB = hooksBy(), wall = Date.now();
    for (const [i, hs] of HB){
      const open = hs.some(h => hookOpen(h, wall)), col = hookKind(hs.find(h => hookOpen(h, wall)) || hs[0])[2];
      let x, y, r;
      if (P.has(i)){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); }
      else if (open && BOK[i]){ x = BX[i]; y = BY[i]; r = 2; }
      else continue;
      const d = P.has(i) ? 5 : 3.2, cx = x + r + d + 2, cy = y + r + d - 1;
      ctx.globalAlpha = open ? 1 : 0.7;
      ctx.fillStyle = open ? col : 'rgba(10,14,26,.9)'; ctx.strokeStyle = col; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (P.has(i)){
        if (open){ const q = (now % 2000) / 2000; ctx.globalAlpha = 1 - q; ctx.beginPath(); ctx.arc(x, y, r + 5 + q * 16, 0, 7); ctx.stroke(); }
        else { ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
        if (hs.length > 1){ ctx.globalAlpha = 1; ctx.font = '700 9px "IBM Plex Mono",monospace'; ctx.textAlign = 'left'; ctx.fillStyle = col; ctx.fillText(String(hs.length), cx + d + 2, cy + 3); ctx.textAlign = 'center'; }
      }
      ctx.globalAlpha = 1;
    } }
  // entrées de Thera (bleu) et Turnur (vert) : point qui pulse sur le système + pastille TH / TU en bas à gauche ; hors zone : point qui pulse sur le fond
  { const beat = 0.5 + 0.5 * Math.sin(now / 300);
    for (const [i, cs] of ttBy()){
      const hubs = TT_HUBS.filter(h => cs.some(c => c.hub === h)); let x, y, r, inZ = P.has(i);
      if (inZ){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); } else if (BOK[i]){ x = BX[i]; y = BY[i]; r = 2; } else continue;
      hubs.forEach((h, k) => {
        const R = (inZ ? r + 4 : 4) + k * 4 + beat * (inZ ? 5 : 3);
        ctx.globalAlpha = 0.25 + 0.3 * beat; ctx.fillStyle = h.col; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
        ctx.globalAlpha = 0.6 + 0.4 * beat; ctx.strokeStyle = h.col; ctx.lineWidth = inZ ? 2 : 1.4; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.stroke();
        if (!inZ){ ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke(); }
      });
      ctx.globalAlpha = 1;
      if (inZ){ ctx.font = '700 9px "IBM Plex Mono",monospace'; ctx.textAlign = 'center';
        hubs.forEach((h, k) => { const w = 18, bx = x - r - 6 - w - k * (w + 3), by = y + r + 2;
          ctx.fillStyle = h.col; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, w, 12, 3); else ctx.rect(bx, by, w, 12); ctx.fill();
          ctx.fillStyle = '#0a0e1a'; ctx.fillText(h.tag, bx + w / 2, by + 9); }); }
    } }
  // ordres du FC : étiquette au-dessus du système (icône + ordre), anneau qui pulse les 2 premières minutes ; hold gate : flèche vers le système de la gate
  { const wall = Date.now();
    for (const x of marks()){
      const i = IDX.get(x.sys), k = MARK_K[x.k] || MARK_K.note; let px, py, r, inZ = P.has(i);
      if (inZ){ const p = P.get(i); px = p.x; py = p.y; r = sysR(i, p); } else if (BOK[i]){ px = BX[i]; py = BY[i]; r = 2; } else continue;
      if (x.k === 'gate' && x.to && IDX.has(x.to)){ const j = IDX.get(x.to), t = P.has(j) ? P.get(j) : BOK[j] ? { x:BX[j], y:BY[j] } : null;
        if (t){ const ex = px + (t.x - px) * 0.45, ey = py + (t.y - py) * 0.45, a = Math.atan2(ey - py, ex - px);
          ctx.strokeStyle = k.col; ctx.fillStyle = k.col; ctx.lineWidth = 3; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(ex + 7 * Math.cos(a), ey + 7 * Math.sin(a)); ctx.lineTo(ex + 7 * Math.cos(a + 2.5), ey + 7 * Math.sin(a + 2.5)); ctx.lineTo(ex + 7 * Math.cos(a - 2.5), ey + 7 * Math.sin(a - 2.5)); ctx.fill(); } }
      const age = wall - x.t;
      if (age < 120000){ const q = (now % 1400) / 1400; ctx.strokeStyle = k.col; ctx.lineWidth = 2.2; ctx.globalAlpha = 1 - q; ctx.beginPath(); ctx.arc(px, py, r + 6 + q * 22, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = k.col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, r + 3, 0, 7); ctx.stroke();
      const txt = k.ic + ' ' + (x.k === 'note' ? (x.txt || L('Note')).slice(0, 28) : x.k === 'gate' && x.to && IDX.has(x.to) ? L(k.tag) + ' → ' + NAMES[IDX.get(x.to)] : L(k.tag));
      ctx.font = '700 10px "IBM Plex Sans",sans-serif'; const w = ctx.measureText(txt).width + 10, bx = px - w / 2, by = py - r - 26;
      ctx.fillStyle = 'rgba(8,12,22,.92)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, w, 16, 4); else ctx.rect(bx, by, w, 16); ctx.fill();
      ctx.strokeStyle = k.col; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 4, by + 16); ctx.lineTo(px + 4, by + 16); ctx.lineTo(px, by + 21); ctx.closePath(); ctx.fillStyle = k.col; ctx.fill();
      ctx.fillStyle = k.col; ctx.textAlign = 'center'; ctx.fillText(txt, px, by + 12);
    } }
  // D-scans : logo 📡 à droite du système (nombre de vaisseaux), anneau turquoise qui pulse la première minute ; un clic ouvre la fenêtre D-scan
  { DS_HIT = []; const wall = Date.now();
    for (const d of dscans()){
      const i = IDX.get(d.sys); let x, y, r; if (P.has(i)){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); } else if (BOK[i]){ x = BX[i]; y = BY[i]; r = 2; } else continue;
      const txt = '📡 ' + dsShips(d), age = wall - d.t; ctx.font = '700 10px "IBM Plex Sans",sans-serif';
      const w = ctx.measureText(txt).width + 10, bx = x + r + 12, by = y - 8;
      if (age < 60000){ const q = (now % 1300) / 1300; ctx.strokeStyle = '#3cdcc8'; ctx.globalAlpha = 1 - q; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 5 + q * 18, 0, 7); ctx.stroke(); }
      ctx.globalAlpha = Math.max(0.55, 1 - age / DS_TTL);
      ctx.fillStyle = i === dsOpen ? 'rgba(60,220,200,.3)' : 'rgba(8,12,22,.92)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, w, 16, 8); else ctx.rect(bx, by, w, 16); ctx.fill();
      ctx.strokeStyle = '#3cdcc8'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = '#bff7ef'; ctx.textAlign = 'left'; ctx.fillText(txt, bx + 5, by + 12);
      ctx.globalAlpha = 1; DS_HIT.push({ x:bx - 3, y:by - 3, w:w + 6, h:22, i });
    } }
  // kills avec black ops ou capitaux (moins d'une heure) : panneau danger qui pulse au-dessus du système (au-dessus de l'ordre du FC s'il y en a un)
  // partout dans New Eden, quel que soit le nombre de sauts affichés : hors de la zone (W-space compris) à sa place sur le fond ;
  // hors de l'écran, au bord, dans la direction du système, avec son nom (survol et clic droit comme sur le système)
  { HV_HIT = []; const EM = 22, cx0 = W / 2, cy0 = H / 2;
    for (const [i, ks] of heavyKills()){
      let x, y, r, inZ = P.has(i);
      if (inZ){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); }
      else if (BOK[i]){ x = BX[i]; y = BY[i]; r = 2; }
      else { const p = proj(i); x = p.x; y = p.y; r = 2; }
      const beat = 0.5 + 0.5 * Math.sin(now / 220 + i);
      const dx = x - cx0, dy = y - cy0, t = Math.min(dx ? (cx0 - EM) / Math.abs(dx) : Infinity, dy ? (cy0 - EM) / Math.abs(dy) : Infinity);
      if (!inZ && t < 1){   // hors de l'écran : au bord
        const ex = cx0 + dx * t, ey = cy0 + dy * t, a = Math.atan2(dy, dx), s = 7 * (1 + 0.14 * beat);
        ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * (s + 9), ey + Math.sin(a) * (s + 9));
        ctx.lineTo(ex + Math.cos(a + 0.5) * (s + 3), ey + Math.sin(a + 0.5) * (s + 3)); ctx.lineTo(ex + Math.cos(a - 0.5) * (s + 3), ey + Math.sin(a - 0.5) * (s + 3)); ctx.closePath(); ctx.fill();
        dangerSign(ex, ey, s, beat, ks.length);
        ctx.font = '700 9px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.fillStyle = '#ffd21f';
        const ly = ey + (dy > 0 ? -s - 8 : s + 14); ctx.strokeText(NAMES[i], ex, ly); ctx.fillText(NAMES[i], ex, ly);
        HV_HIT.push({ x:ex, y:ey, r:s + 6, i }); continue;
      }
      const s = (inZ ? 10 : 7) * (1 + 0.14 * beat), cy = y - r - s * 0.9 - 4 - (inZ && markOf(i) ? 26 : 0);
      dangerSign(x, cy, s, beat, ks.length); HV_HIT.push({ x, y:cy, r:s + 3, i });
    } }
  // kills de gankers (moins d'une heure) : pastille « GANK » rose à gauche du système (dans la zone, et sur le fond de New Eden), dessinée à la fin avec les pastilles de camp
  const gankBadges = [];
  for (const [i, ks] of gankKills()){
    const inZ = P.has(i); let x, y, r;
    if (inZ){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); } else if (BOK[i]){ x = BX[i]; y = BY[i]; r = 2; } else continue;
    const txt = 'GANK' + (ks.length > 1 ? ' ×' + ks.length : ''), font = `500 ${inZ ? 10.5 : 8.5}px "IBM Plex Mono",monospace`; ctx.font = font;
    const w = ctx.measureText(txt).width + (inZ ? 10 : 7), h = inZ ? 15 : 12, cx = x - r - (inZ ? 7 : 4) - w / 2, last = Math.max(...ks.map(k => k.t));
    if (now - (ks.find(k => k.t === last).seen || 0) < 60000 || Date.now() - last < 3 * 60000){ const q = (now % 1400) / 1400; ctx.beginPath(); ctx.arc(x, y, r + 3 + q * (inZ ? 16 : 10), 0, 7); ctx.strokeStyle = `rgba(255,79,163,${0.85 * (1 - q)})`; ctx.lineWidth = 1.6; ctx.stroke(); }
    gankBadges.push({ x:cx, y, w, h, txt, font });
    HV_HIT.push({ x:cx, y, r:Math.max(h / 2 + 2, Math.min(w / 2, 20)), i });
  }
  const campBadges = [];
  // camps de gate (même rendu que la galaxie de la v3) : anneau qui pulse autour du système, pastille « CAMP 82 » sous le système (rouge ≥ 55, orange « CAMP? » sinon),
  // nom du système dans la pastille hors de la zone ; droppers : ☢ magenta (anneau qui pulse s'il est à portée)
  { const q = (now % 1600) / 1600;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of CAMPS){
      const i = c.i, inZ = P.has(i); let x, y, r;
      if (inZ){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); } else if (BOK[i]){ x = BX[i]; y = BY[i]; r = 3; } else continue;
      const col = c.lvl === 'camp' ? '255,59,59' : '255,154,59', beat = 0.5 + 0.5 * Math.sin(now / 300 + i);
      const txt = (c.lvl === 'camp' ? 'CAMP ' : 'CAMP? ') + c.score + (inZ ? '' : ' · ' + NAMES[i]);
      const font = `500 ${inZ ? 10.5 : 9.5}px "IBM Plex Mono",monospace`; ctx.font = font; const w = ctx.measureText(txt).width + 10, h = inZ ? 15 : 13, by = y + r + (inZ ? 12 : 9);
      ctx.beginPath(); ctx.arc(x, y, r + 4 + 3 * beat, 0, 7); ctx.strokeStyle = `rgba(${col},${0.5 + 0.4 * beat})`; ctx.lineWidth = 2; ctx.stroke();
      campBadges.push({ x, by, w, h, col, txt, font });   // pastille dessinée à la fin, au-dessus des noms
      HV_HIT.push({ x, y:by, r:Math.max(h / 2 + 2, Math.min(w / 2, 22)), i });   // survol de la pastille = bulle du système (raisons du camp)
    }
    ctx.textBaseline = 'alphabetic';
    for (const d of DROPS){
      if (d.kind === 'cyno' && !P.has(d.i)) continue;
      const col = d.kind === 'cyno' ? '#d59bff' : '#ff4dd2';
      for (const i of d.sys){ let x, y, r;
        if (P.has(i)){ const p = P.get(i); x = p.x; y = p.y; r = sysR(i, p); } else if (BOK[i]){ x = BX[i]; y = BY[i]; r = 2; } else continue;
        if (d.inR){ ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.globalAlpha = 1 - q; ctx.beginPath(); ctx.arc(x, y, r + 5 + q * 18, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
        ctx.font = '700 12px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.fillText('☢', x + r + 9, y - r - 3);
      }
    }
    ctx.textAlign = 'center'; }
  // noms : d'abord les systèmes de la fleet, le survolé, le choisi, puis du plus proche de la fleet au plus loin ; un nom qui en chevauche un autre est sauté
  const prio = i => pins.has(i) || occ.has(i) ? 0 : (i === hover || i === selSys) ? 1 : 2 + (VIS.get(i) ?? 99);
  effectBoxes.length = 0;
  whCardAnchors.clear();
  const lab = ids.filter(i => pins.has(i) || cfg.names || occ.has(i) || i === hover || i === selSys).sort((a, b) => prio(a) - prio(b)), boxes = [];
  if (!is3d()) for (const i of ids) if (isWh(i)) drawWhCard(i,pp(i),occ.get(i),boxes);
  for (const i of lab){
    if (!is3d() && isWh(i)) continue;
    const p = pp(i), r = sysR(i, p), here = occ.get(i), pr = prio(i);
    ctx.font = (here ? '600 12px ' : '11px ') + '"IBM Plex Sans",system-ui,sans-serif';
    const v = cfg.color === 'act' ? statOf(i) : 0;
    const txt = NAMES[i] + (v > 0 ? ' · ' + v : '');
    const w = ctx.measureText(txt).width, y = p.y - r - (here ? 12 : 5), bx = [p.x - w / 2 - 2, y - 11, p.x + w / 2 + 2, y + 3];
    if (pr > 1 && boxes.some(b => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1])) continue;
    boxes.push(bx);
    ctx.fillStyle = here ? '#ffe2b8' : 'rgba(205,215,235,' + (VIS.get(i) === cfg.jumps ? .55 : .8) + ')';
    ctx.fillText(txt, p.x, y);
    if (here){ const bw = 18; ctx.fillStyle = '#f2a74b'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(p.x + r + 6, p.y - 8, bw, 16, 7) : ctx.rect(p.x + r + 6, p.y - 8, bw, 16); ctx.fill();
      ctx.font = '700 11px "IBM Plex Mono",monospace'; ctx.fillStyle = '#1a1004'; ctx.fillText(String(here.length), p.x + r + 6 + bw / 2, p.y + 4); boxes.push([p.x + r + 4, p.y - 9, p.x + r + 26, p.y + 9]); }
  }
  if(showSov()){
    const panel=sovPanel;
    const room=(x,y,w,h)=>{
      if(boxes.some(b=>x<b[2]&&x+w>b[0]&&y<b[3]&&y+h>b[1]))return false;
      boxes.push([x,y,x+w,y+h]);return true;
    };
    territory.names(ctx,BX,BY,BOK,room,cam.zoom,W,H,[panel.offsetLeft,panel.offsetTop,panel.offsetWidth,panel.offsetHeight]);
  }
  // pilotes : petits points autour de leur système, glissent d'un système à l'autre après un saut
  for (const [i, here] of occ){
    here.forEach((m, n) => {
      const p = pp(i), a = (n / here.length) * Math.PI * 2 + t * 0.35, rad = sysR(i, p) + 7;
      let x = p.x + Math.cos(a) * rad, y = p.y + Math.sin(a) * rad;
      const card = whCardAnchors.get(i);
      if (card){
        x = card.x + (n-(here.length-1)/2)*Math.min(16,(card.w-20)/Math.max(1,here.length-1));
        y = card.y+2;
      }
      if (m.from != null && now - m.moveT < 800){ const q = pp(m.from), e = ease((now - m.moveT) / 800); x = q.x + (x - q.x) * e; y = q.y + (y - q.y) * e; }
      const self = (mode === 'shared' || mode === 'fleet') && m.id === Number(cfg.who);
      ctx.fillStyle = m.boss ? '#ffd84a' : self ? '#5ad6ff' : '#fff'; ctx.beginPath(); ctx.arc(x, y, m.boss || self ? 3.6 : 2.6, 0, 7); ctx.fill();
      if (self){ ctx.strokeStyle = '#5ad6ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.stroke(); }
      if (isScout(m.id)){ ctx.strokeStyle = '#3cdcc8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, self ? 8.5 : 5.5, 0, 7); ctx.stroke(); }
    });
  }
  // pastilles des camps de gate, par-dessus les noms et les pilotes
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const b of campBadges){ ctx.font = b.font; ctx.fillStyle = `rgba(${b.col},.92)`; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(b.x - b.w / 2, b.by - b.h / 2, b.w, b.h, 3); else ctx.rect(b.x - b.w / 2, b.by - b.h / 2, b.w, b.h); ctx.fill(); ctx.fillStyle = '#100'; ctx.fillText(b.txt, b.x, b.by + 0.5); }
  for (const b of gankBadges){ ctx.font = b.font; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, b.h / 2); else ctx.rect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
    ctx.fillStyle = 'rgba(70,6,38,.92)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff4fa3'; ctx.stroke(); ctx.fillStyle = '#ffd3ea'; ctx.fillText(b.txt, b.x, b.y + 0.5); }
  ctx.textBaseline = 'alphabetic';
  if (!VIS.size && !pins.size){ ctx.fillStyle = '#8b98b0'; ctx.font = '14px "IBM Plex Sans",sans-serif'; const msg = mode === 'none' ? 'Log in with EVE to see your fleet on the map.' : 'Waiting for positions…'; ctx.fillText(window.I18N ? window.I18N.t(msg) : msg, W / 2, H / 2); }
  if (needList || Date.now() - lkListAt > 30000) list();
  if (Math.floor(now / 500) !== frame.s){ frame.s = Math.floor(now / 500); status(); destTick(); legCol(); }
}

function drawCynoHalos(){
  const J = window.AtJump; if (!J || mode === 'sample') return;
  const me = M.get(Number(cfg.who)); const ty = Number(me && me.ship); if (!me || me.sys == null || isWh(me.sys) || !(ty > 0)) return;
  const ly = J.range(ty); if (!ly) return;
  const c = me.sys;
  const near = J.inRange(G, c, ly, cynoOk);
  ctx.save(); ctx.strokeStyle = 'rgba(120,170,255,.75)'; ctx.lineWidth = 1.2; ctx.beginPath();
  for (const i of near){ const p = proj(i); if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue; const r = sysR(i, p) + 3; ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 7); }
  ctx.stroke(); ctx.restore();
}

/* ---------- souris / doigts ---------- */
let GS = 0.01;   // échelle qui montre tout New Eden
function galaxyScale(){ const save = { tcx:cam.tcx, tcy:cam.tcy, tcz:cam.tcz, ts:cam.ts }; fit(false, KFIT); GS = cam.ts; Object.assign(cam, save); }
const clampZoom = z => Math.max(GS * 0.6 / Math.max(cam.s, 1e-6), Math.min(40, z));
function pick(x, y){
  for (let k = HV_HIT.length - 1; k >= 0; k--){ const h = HV_HIT[k]; if (Math.hypot(x - h.x, y - h.y) <= h.r) return h.i; }
  if (!is3d()) for (let j=effectBoxes.length-1;j>=0;j--){
    const b=effectBoxes[j];
    if (x>=b.left && x<=b.right && y>=b.top && y<=b.bottom) return b.i;
  }
  let best = null, bd = 14 * 14; for (const [i, p] of P){ const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd){ bd = d; best = i; } }
  if (best != null) return best;
  bd = 7 * 7; for (const i of KSPACE){ if (!BOK[i]) continue; const d = (BX[i] - x) ** 2 + (BY[i] - y) ** 2; if (d < bd){ bd = d; best = i; } }
  return best;
}
function liveTip(i){
  const ks = (liveKills().get(i) || []).sort((a, b) => b.t - a.t).slice(0, 6);
  return ks.length ? `<div class="lkt">${ks.map(k => `<div><span class="kt">✖ ${ageTxt(killAge(k))}</span> <span data-noi18n>${esc(k.ty ? nm(k.ty) : '?')}${k.ch ? ' · ' + esc(nm(k.ch)) : ''}</span> <span class="dim">${iskTxt(k.isk)} ISK</span></div>`).join('')}</div>` : '';
}
function hookTip(i){
  const hs = (hooksBy().get(i) || []).sort((a, b) => a.start - b.start), now = Date.now(); if (!hs.length) return '';
  return `<div class="hkt">${hs.map(h => { const k = hookKind(h); const L = hookLoot(h); return `<div><b style="color:${k[2]}">◆</b> <span data-noi18n>${esc(hookPlanet(h))}</span> · <span>${k[1]}</span> · ${hookWhen(h, now)}</div>` + (L ? `<div class="lt"><span data-noi18n>${hookEstText()[0]}</span> <span data-noi18n>${lootTxt(L)} · ${m3Txt(L.m3)} m³ · ${L.rate}/h</span></div>` : ''); }).join('')}${hookOwner(hs[0]) ? `<div class="dim" data-noi18n>${esc(hookOwner(hs[0]))}</div>` : ''}</div>`;
}
const tipXY = { x:0, y:0 };
function tip(i, x, y){
  const el = $('#tip'); tipXY.x = x; tipXY.y = y; if (i == null){ el.hidden = true; return; }
  const here = [...M.values()].filter(m => m.sys === i), a = ACT.get(IDS[i]), d = FROM_BOSS.get(i);
  el.innerHTML = `<b data-noi18n>${esc(NAMES[i])}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span> <span class="dim" data-noi18n>${esc(regName(i))}</span>` +
    (!is3d() && isWh(i) ? whSummary(i) : '') +
    (showSov() && territory.describe(i) ? '<div data-noi18n>'+esc(territory.describe(i))+'</div>' : '') +
    effectTip(i) +
    (d != null ? `<div><span>Jumps from the fleet boss:</span> ${d}</div>` : '') +
    (markOf(i) ? `<div style="color:${(MARK_K[markOf(i).k] || MARK_K.note).col}">${(MARK_K[markOf(i).k] || MARK_K.note).ic} <span data-noi18n>${esc(markTxt(markOf(i)))}</span></div>` : '') +
    (dsOf(i) ? `<div class="dst">📡 <span>D-scan:</span> ${dsShips(dsOf(i))} <span>ships</span> · <span data-noi18n>${esc(dsOf(i).by ? nm(dsOf(i).by) : '')} · ${ageTxt(Date.now() - dsOf(i).t)}</span></div>` : '') +
    [...(jbLinks.get(i)?.keys() || [])].map(j => `<div style="color:#42e5c4" data-noi18n>JB → ${esc(NAMES[j])}</div>`).join('') +
    heavyTip(i) + gankTip(i) + thrTip(i) + liveTip(i) + hookTip(i) + ttTip(i) +
    (a ? `<div><span>Last hour:</span> ✖ ${a.ship} <span>ships</span>, ${a.pod} <span>pods</span>, ${a.npc} <span>NPC</span> · ${a.jumps} <span>jumps</span></div>` : '') +
    (here.length ? `<div class="tm" data-noi18n>${here.map(m => esc(nm(m.id)) + (m.ship ? ' <i>' + esc(nm(m.ship)) + '</i>' : '')).join('<br>')}</div>` : '');
  el.hidden = false;
  const r = cv.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.min(r.width - w - 6, x + 14) + 'px'; el.style.top = Math.max(4, Math.min(r.height - h - 6, y + 14)) + 'px';
}
/* menu du clic droit sur un système : ordres du FC (MARK_K), destination, centrer */
let menuSys = null, focusSysFn = null;
function closeMenu(){ const m = $('#cMenu'); if (m) m.hidden = true; menuSys = null; }
function openMenu(i, x, y, sub){
  const m = $('#cMenu'); if (!m) return; menuSys = i;
  const cur = markOf(i), edit = canMark(), b = (act, ic, txt, col, extra) => `<button type="button" data-a="${act}"${extra || ''}><b style="color:${col || 'var(--text)'}">${ic}</b><span>${txt}</span></button>`;
  if (sub && sub.startsWith('wh:')){   // pastille « WH » : le passage seul
    const j = IDX.get(Number(sub.slice(3))); if (j == null) return;
    m.innerHTML = `<div class="mh"><b style="color:#c8a0ff">WH</b> <b data-noi18n>${esc(NAMES[i])}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span> ↔ <b data-noi18n>${esc(NAMES[j])}</b> <span class="sec ${secClass(j)}">${secTxt(j)}</span></div>`
      + b('whDel', '✕', 'Remove this wormhole', '#ff8a8a', ` data-to="${IDS[j]}"`);
    m.hidden = false; const W = cv.clientWidth, H = cv.clientHeight; m.style.left = Math.max(4, Math.min(W - m.offsetWidth - 4, x + 6)) + 'px'; m.style.top = Math.max(4, Math.min(H - m.offsetHeight - 4, y + 6)) + 'px';
    m.dataset.x = x; m.dataset.y = y; return;
  }
  let h = `<div class="mh"><b data-noi18n>${esc(NAMES[i])}</b> <span class="sec ${secClass(i)}">${secTxt(i)}</span> <span class="dim" data-noi18n>${esc(regName(i))}</span></div>`;
  if (cur) h += `<div class="mc" style="color:${(MARK_K[cur.k] || MARK_K.note).col}">${(MARK_K[cur.k] || MARK_K.note).ic} <span data-noi18n>${esc(markTxt(cur))}</span></div>`;
  if (sub === 'gate') h += '<div class="ml">Hold on the gate to</div>' + ADJ[i].filter(j => !isWh(j)).sort((a, c) => NAMES[a].localeCompare(NAMES[c]))
    .map(j => `<button type="button" data-a="gateTo" data-to="${IDS[j]}"><b style="color:${MARK_K.gate.col}">⏸</b><span data-noi18n>${esc(NAMES[j])} <span class="sec ${secClass(j)}">${secTxt(j)}</span></span></button>`).join('') + b('back', '‹', 'Back');
  else if (sub === 'dscan') h += `<div class="ml">${dsShared() ? 'D-scan for the fleet' : 'D-scan for me only'}</div><div class="md"><textarea id="cmDs" rows="5" placeholder="In the game: D-scan, Ctrl + A, Ctrl + C, then Ctrl + V here">${esc(dsDraft)}</textarea><button type="button" data-a="dsOk" class="primary">Post the D-scan</button></div>` + b('back', '‹', 'Back');
  else if (sub === 'note') h += `<div class="ml">Note for the fleet</div><div class="mn"><input id="cmNote" maxlength="60" placeholder="Short text…" value="${esc(cur && cur.k === 'note' ? cur.txt : '')}"><button type="button" data-a="noteOk" class="primary">OK</button></div>` + b('back', '‹', 'Back');
  else {
    // kills avec vaisseau à cyno et black ops / capitaux (panneau danger) : chacun s'ouvre sur zKillboard
    const hk = (heavyKills().get(i) || []).sort((a, c) => c.t - a.t);
    if (hk.length) h += '<div class="ml" style="color:#ffd21f">⚠ <span>Kills with cyno + black ops / capitals</span></div>' + hk.slice(0, 8).map(k => b('hvKill', '↗',
      `<span data-noi18n>${ageTxt(killAge(k))} · ${esc(k.ty ? nm(k.ty) : '?')} · ${hvOf(k).map(t => esc(nm(t))).join(', ')}</span>`, '#ffd21f', ` data-id="${k.id}"`)).join('') + '<div class="sep"></div>';
    // kills de gankers (dernière heure) : chacun s'ouvre sur zKillboard
    const gk = (gankKills().get(i) || []).sort((a, c) => c.t - a.t);
    if (gk.length) h += '<div class="ml" style="color:#ff4fa3">☠ <span>Ganked (last hour)</span></div>' + gk.slice(0, 8).map(k => b('hvKill', '↗',
      `<span data-noi18n>${ageTxt(killAge(k))} · ${esc(k.ty ? nm(k.ty) : '?')} · ${k.gk.sh.map(([t, c]) => esc(nm(t)) + (c > 1 ? ' ×' + c : '')).join(', ')}</span>`, '#ff4fa3', ` data-id="${k.id}"`)).join('') + '<div class="sep"></div>';
    h += b('personal','＋',personalText('System or link…','Système ou liaison…'),'#50e3d3');
    if (pins.has(i)){
      if (whPositions.has(i)) h += b('resetWH','↺',personalText('Reset WH position','Rétablir la position du WH'),'#50e3d3');
      h += b('unpin','×',personalText('Remove system','Retirer le système'),'#ffa7a7');
      for (const pair of links){
        if (!pair.includes(i)) continue;
        const j = pair.find(k => k !== i);
        h += b('unlink','×',personalText('Remove link to ','Retirer le lien vers ') + esc(NAMES[j]),'#ffa7a7',' data-to="' + j + '"');
      }
    }
    if (edit){
      h += `<div class="ml">${marksShared() || mode === 'sample' ? 'Order for the fleet' : 'Mark for me only'}</div>`;
      for (const k of ['regroup', 'gate', 'hold', 'hostile', 'avoid', 'fight', 'note']){ const d = MARK_K[k]; h += b(k === 'gate' || k === 'note' ? 'sub:' + k : 'k:' + k, d.ic, d.lbl + (k === 'gate' || k === 'note' ? ' …' : ''), d.col); }
      if (cur) h += b('del', '✕', 'Remove this order', '#ff8a8a');
      if (marks().length > 1 || (marks().length && !cur)) h += b('clear', '✕', 'Clear all orders', '#ff8a8a');
    } else h += '<div class="ml">Only the FC can place orders.</div>';
    if (canDscan()) h += '<div class="sep"></div>' + b('sub:dscan', '📡', 'Paste a D-scan …', '#3cdcc8');
    if (dsOf(i)) h += b('dsOpen', '📡', 'Open the D-scan', '#3cdcc8');
    h += '<div class="sep"></div>';
    if (mode !== 'none' && mode !== 'sample') h += b('dest', '⚑', mode === 'fleet' && cfg.share ? 'Set as destination' : 'Set destination in my game', '#c88cff');
    h += b('focus', '⌖', 'Centre the map here');
    const wj = WHA.get(i) || []; if (wj.length) h += '<div class="sep"></div>' + wj.map(j => b('whDel', '✕', `<span>Remove the wormhole to</span> <span data-noi18n>${esc(NAMES[j])}</span>`, '#c8a0ff', ` data-to="${IDS[j]}"`)).join('');
  }
  m.innerHTML = h; m.hidden = false;
  const W = cv.clientWidth, H = cv.clientHeight; m.style.left = Math.max(4, Math.min(W - m.offsetWidth - 4, x + 6)) + 'px'; m.style.top = Math.max(4, Math.min(H - m.offsetHeight - 4, y + 6)) + 'px';
  m.dataset.x = x; m.dataset.y = y;
  const ta = $('#cmDs'); if (ta){ ta.focus(); ta.onkeydown = e => { if (e.key === 'Escape') closeMenu(); }; }
  const n = $('#cmNote'); if (n){ n.focus(); n.onkeydown = e => { if (e.key === 'Enter') m.querySelector('[data-a="noteOk"]').click(); if (e.key === 'Escape') closeMenu(); }; }
}
function menuAct(e){
  const btn = e.target.closest('button[data-a]'), m = $('#cMenu'); if (!btn || menuSys == null) return;
  const i = menuSys, a = btn.dataset.a, x = Number(m.dataset.x), y = Number(m.dataset.y);
  if (a === 'resetWH'){
    closeMenu(); whPositions.delete(i); savePersonal(); focusPersonal([...pins]); return;
  }
  if (a === 'unpin' || a === 'unlink'){
    closeMenu();
    removePersonal(i, a === 'unlink' ? Number(btn.dataset.to) : null); personalRows();
    return;
  }
  if (a === 'personal'){ closeMenu(); openPersonal(i); return; }
  if (a === 'hvKill'){ closeMenu(); window.open('https://zkillboard.com/kill/' + Number(btn.dataset.id) + '/', '_blank', 'noopener'); return; }
  if (a.startsWith('sub:')) return openMenu(i, x, y, a.slice(4));
  if (a === 'back') return openMenu(i, x, y);
  if (a.startsWith('k:')) putMark(i, a.slice(2));
  else if (a === 'gateTo') putMark(i, 'gate', { to:Number(btn.dataset.to) });
  else if (a === 'noteOk'){ const t = ($('#cmNote').value || '').trim().slice(0, 60); putMark(i, 'note', { txt:t }); }
  else if (a === 'del') putMark(i, null);
  else if (a === 'dsOk'){ const t = dsDraft = $('#cmDs').value; postDscan(i, t).then(ok => { if (ok) dsDraft = ''; else openMenu(i, x, y, 'dscan'); }); }
  else if (a === 'dsOpen') dsShow(i);
  else if (a === 'clear') saveMarks([]);
  else if (a === 'dest') destSet(i, cfg.routeMode);
  else if (a === 'focus' && focusSysFn) focusSysFn(i);
  else if (a === 'whDel') whDel(IDS[i], Number(btn.dataset.to));
  closeMenu();
}
const ptrs = new Map(); let drag = null, pinch = 0;
cv.addEventListener('pointerdown', e => {
  closeMenu();
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x:e.offsetX, y:e.offsetY });
  if (drag?.wh != null && drag.moved) savePersonal();
  const i = ptrs.size === 1 && e.button === 0 && !e.shiftKey ? pick(e.offsetX,e.offsetY) : null;
  drag = { x:e.offsetX, y:e.offsetY, moved:ptrs.size > 1, pan:e.button === 2 || e.shiftKey || !is3d() };
  if (pins.has(i) && isWh(i)){
    drag.wh = i; drag.before = whPositions.get(i);
    cv.style.cursor = 'grabbing'; tip(null);
  }
  if (ptrs.size === 2){ const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
});
cv.addEventListener('pointermove', e => {
  if (!drag){ const onDs = DS_HIT.some(h => e.offsetX >= h.x && e.offsetX <= h.x + h.w && e.offsetY >= h.y && e.offsetY <= h.y + h.h);
    hover = pick(e.offsetX, e.offsetY); tip(onDs ? null : hover, e.offsetX, e.offsetY); const onWh = WH_HIT.some(h => Math.hypot(e.offsetX - h.x, e.offsetY - h.y) <= 12);
    if (onWh && hover == null){ cv.title = L('Right-click: remove this wormhole'); } else if (cv.title) cv.title = '';
    if (pins.has(hover) && isWh(hover)){
      cv.title = personalText('Drag to move this WH','Faire glisser pour déplacer ce WH');
      cv.style.cursor = 'move'; return;
    }
    cv.style.cursor = hover != null || onDs || onWh ? 'pointer' : 'grab'; return; }
  const old = ptrs.get(e.pointerId); ptrs.set(e.pointerId, { x:e.offsetX, y:e.offsetY });
  if (ptrs.size === 2){ const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomAt(cam.zoom * d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; drag.moved = true; return; }
  const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  if (drag.wh != null){
    if (!drag.moved) return;
    // Invert the camera rotation at constant depth so the node tracks the pointer.
    const i = drag.wh, scale = cam.s * cam.zoom * proj(i).f;
    const u = dx / scale, v = dy / scale, forward = v * Math.sin(cam.pitch);
    const c = Math.cos(cam.yaw), sn = Math.sin(cam.yaw);
    const height = whPositions.get(i)?.[2] ?? G.h[i] * VEX;
    whPositions.set(i,[mapX(i) + u*c + forward*sn, mapZ(i) - u*sn + forward*c,
      is3d() ? height - v*Math.cos(cam.pitch) : height]);
    drag.x = e.offsetX; drag.y = e.offsetY;
    return;
  }
  if (drag.pan){ cam.px += dx; cam.py += dy; }
  else { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.05, Math.min(Math.PI / 2, cam.pitch + dy * 0.006)); }
  drag.x = e.offsetX; drag.y = e.offsetY; tip(null);
  void old;
});
let rMoved = false;   // clic droit glissé = déplacement de la vue, pas de menu
const up = e => {
  if (drag?.wh != null){
    cv.style.cursor = 'move';
    if (e.type === 'pointercancel'){
      if (drag.before) whPositions.set(drag.wh,drag.before);
      else whPositions.delete(drag.wh);
      drag.moved = true;
    } else if (drag.moved) savePersonal();
  }
  if (e.button === 2) rMoved = !!(drag && drag.moved);
  ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0;
  if (drag && !drag.moved && ptrs.size === 0 && e.button !== 2){ const hd = DS_HIT.find(h => e.offsetX >= h.x && e.offsetX <= h.x + h.w && e.offsetY >= h.y && e.offsetY <= h.y + h.h); if (hd){ dsShow(hd.i); drag = null; return; } }
  if (drag && !drag.moved && ptrs.size === 0){ const i = pick(e.offsetX, e.offsetY); selSys = i === selSys ? null : i; needList = true; if (selSys != null && !$('#dBoss').hidden) { $('#dIn').value = NAMES[selSys]; $('#dIn').dispatchEvent(new Event('input')); } if (selSys != null){ const g = document.querySelector(`.grp[data-sys="${selSys}"]`); if (g) setTimeout(() => document.querySelector(`.grp[data-sys="${selSys}"]`)?.scrollIntoView({ block:'nearest', behavior:'smooth' }), 30); } }
  if (ptrs.size === 0) drag = null;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('pointerleave', () => { if (!drag){ hover = null; tip(null); } });
cv.addEventListener('contextmenu', e => { e.preventDefault(); if (rMoved){ rMoved = false; return; } const hw = WH_HIT.find(h => Math.hypot(e.offsetX - h.x, e.offsetY - h.y) <= 12); if (hw && IDX.has(hw.a)) return openMenu(IDX.get(hw.a), e.offsetX, e.offsetY, 'wh:' + hw.b);
  const i = pick(e.offsetX, e.offsetY); if (i != null) openMenu(i, e.offsetX, e.offsetY); else closeMenu(); });
// Zoom vers le point visé (souris ou milieu des deux doigts) : le décalage px / py est ajusté pour que ce point reste sous le pointeur.
function zoomAt(z, mx, my){
  const old = cam.zoom; cam.zoom = clampZoom(z); const r = cam.zoom / old;
  cam.px = mx - W / 2 - (mx - W / 2 - cam.px) * r; cam.py = my - H / 2 - (my - H / 2 - cam.py) * r;
}
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(cam.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 30 : 1) * 0.0015), e.offsetX, e.offsetY); if (cam.zoom * cam.s < cam.ts * 0.5) galaxyView = false; }, { passive:false });
cv.addEventListener('dblclick', () => { galaxyView = false; cam.zoom = 1; cam.px = cam.py = 0; fit(false); });

/* légende de la couleur des systèmes (sécurité, ou activité : échelle de 0 au maximum des systèmes affichés) */
let legKey = '';
function legCol(){
  const el = $('#lgCol'); if (!el) return;
  const key = cfg.color + cfg.stat + visMax; if (key === legKey) return; legKey = key;
  el.innerHTML = cfg.color === 'act' ? `0 <b class="grad ga"></b> ${visMax}`
    : cfg.color === 'sec' ? `1.0 <b class="grad gs"></b> 0.0 <i style="background:#7c74e8"></i><span>WH</span> <i style="background:#d65a9a"></i><span>Pochven</span>` : '';
}
/* widget « System colours » : flottant sur la carte, déplaçable par son en-tête, repliable ; position gardée dans roam.colW */
/* fenêtre flottante de la carte (.fw) : déplaçable par son en-tête (.wh), repliable (bouton .wm) ; position et repli gardés dans localStorage[key] */
/* emplacement de la publicité (en bas à gauche) : aucune fenêtre ne s'y pose */
const adRect = () => { const a = $('#adBox'); return a && !a.hidden && a.offsetWidth ? { t:a.offsetTop, r:a.offsetLeft + a.offsetWidth } : null; };
const PLACES = [];                                                         // repositionnement des fenêtres déplacées (taille changée, publicité affichée)
function floatW(w, key, onFold, head){
  const view = $('#view'), pos = store.get(key, {}), fb = w.querySelector('.wm'); FW[w.id] = { pos, key };
  const place = () => { if (DOCK.includes(w.id) || pos.x == null) return; const mx = Math.max(0, view.clientWidth - w.offsetWidth), my = Math.max(0, view.clientHeight - w.offsetHeight);
    let x = Math.min(mx, Math.max(0, pos.x)), y = Math.min(my, Math.max(0, pos.y)); const ad = adRect();
    if (ad && x < ad.r && y + w.offsetHeight > ad.t){ if (ad.t - w.offsetHeight - 8 >= 0) y = ad.t - w.offsetHeight - 8; else x = Math.min(mx, ad.r + 8); }   // jamais sur la publicité
    w.classList.add('moved'); w.style.right = w.style.bottom = 'auto'; w.style.left = x + 'px'; w.style.top = y + 'px'; };
  const fold = () => { if (fb){ w.classList.toggle('min', !!pos.min); fb.textContent = pos.min ? '▸' : '▾'; fb.title = pos.min ? 'Unfold' : 'Fold'; } place(); if (onFold) onFold(); };
  if (fb) fb.addEventListener('click', () => { pos.min = !pos.min; store.set(key, pos); fold(); });
  let drag = null;
  w.querySelector(head || '.wh').addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    drag = { dx:e.clientX - w.offsetLeft, dy:e.clientY - w.offsetTop }; w.setPointerCapture(e.pointerId); e.preventDefault();
    if (DOCK.includes(w.id)){ pos.x = w.offsetLeft; pos.y = w.offsetTop; undock(w.id); }   // on le décroche, les autres se resserrent
    if (DOCKABLE.includes(w.id)) view.classList.add('dragging');
  });
  w.addEventListener('pointermove', e => { if (!drag) return; pos.x = e.clientX - drag.dx; pos.y = e.clientY - drag.dy; place();
    $('#dockZone').classList.toggle('hot', DOCKABLE.includes(w.id) && pos.x < DOCK_SNAP); });
  w.addEventListener('pointerup', () => { if (!drag) return; drag = null; view.classList.remove('dragging'); $('#dockZone').classList.remove('hot');
    pos.x = w.offsetLeft; pos.y = w.offsetTop; store.set(key, pos);
    if (DOCKABLE.includes(w.id) && pos.x < DOCK_SNAP) dockAt(w.id, pos.y + w.offsetHeight / 2); else { const wb = w.querySelector('.wb'); if (wb && w.classList.contains('moved')) wb.style.maxHeight = ''; } });
  window.addEventListener('resize', place);
  fold();
  place.moved = () => pos.x != null || DOCK.includes(w.id); PLACES.push(place);
  return place;
}
function colWidget(){
  const w = $('#colW'), place = floatW(w, 'roam.colW');
  const show = () => {
    for (const b of w.querySelectorAll('[data-c]')) b.setAttribute('aria-pressed', String(b.dataset.c === cfg.color));
    for (const b of w.querySelectorAll('[data-s]')) b.setAttribute('aria-pressed', String(b.dataset.s === cfg.stat));
    $('#cwStat').hidden = cfg.color !== 'act'; legKey = ''; legCol(); place();
  };
  w.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c){ cfg.color = b.dataset.c; saveCfg(); }
    else if (b.dataset.s){ cfg.stat = b.dataset.s; saveCfg(); }
    show();
  });
  show();
}
/* ---------- réglages ---------- */
function wire(){
  colWidget(); floatW($('#fleetW'), 'roam.fleetW'); floatW($('#killW'), 'roam.killW'); floatW($('#hookW'), 'roam.hookW'); floatW($('#thrW'), 'roam.thrW'); floatW($('#ttW'), 'roam.ttW'); floatW($('#dsW'), 'roam.dsW'); $('#dsX').onclick = () => { $('#dsW').hidden = true; dsOpen = null; stackW(); };
  floatW($('#pilotW'), 'roam.pilotW'); floatW($('#viewW'), 'roam.viewW'); floatW($('#personalMap'), 'roam.personalMap'); floatW($('#dCard'), 'roam.destW');
  initEdgeControls(); layoutDock(); stackW(); window.addEventListener('resize', () => { layoutDock(); stackW(); }); $('#bDock').onclick = dockAll;
  if (window.ResizeObserver){ const ro = new ResizeObserver(() => { layoutDock(); stackW(); PLACES.forEach(f => f()); }); for (const s of STACKS) for (const id of s.ids) ro.observe($('#' + id)); ro.observe($('#adBox')); }
  LEG_PLACE = floatW($('#legend'), 'roam.legW'); if (window.ResizeObserver) new ResizeObserver(() => stackW()).observe($('#legend')); RT_PLACE = floatW($('#route'), 'roam.routeW', null, '.rh');
  const j = $('#jumps'); j.value = cfg.jumps; $('#jOut').textContent = cfg.jumps;
  j.oninput = () => { cfg.jumps = Number(j.value); $('#jOut').textContent = cfg.jumps; saveCfg(); render(); };
  for (const [id, k] of [['#cNames', 'names'], ['#cKills', 'kills'], ['#cTrails', 'trails'], ['#cFollow', 'follow'], ['#cLive', 'live'], ['#cNpc', 'liveNpc'], ['#cShare', 'share']]){
    const c = $(id); c.checked = !!cfg[k]; c.onchange = () => { cfg[k] = c.checked; saveCfg(); if (k === 'follow' && c.checked){ cam.px = cam.py = 0; fit(false); } };
  }
  const jd = $('#jdc'); if (window.AtJump){ jd.value = String(AtJump.jdc()); jd.onchange = () => AtJump.setJdc(jd.value); } else jd.disabled = true;
  const lm = $('#liveMin'); lm.value = cfg.liveMin;
  lm.onchange = () => { cfg.liveMin = Math.max(1, Math.min(120, Math.round(Number(lm.value) || 15))); lm.value = cfg.liveMin; saveCfg(); needList = true; };
  for (const c of ['#cLive', '#cNpc']) $(c).addEventListener('change', () => { needList = true; });
  const ch = $('#cHook'); ch.checked = !!cfg.hooks; ch.onchange = () => { cfg.hooks = ch.checked; saveCfg(); loadHooks(true); needList = true; };
  $('#hTy').onchange = e => { const c = e.target.closest('input[data-k]'); if (!c) return;   // types de skyhook affichés
    const off = new Set(cfg.hookOff || []); c.checked ? off.delete(c.dataset.k) : off.add(c.dataset.k); cfg.hookOff = [...off]; saveCfg(); needList = true; };
  $('#hRg').onclick = e => { const b = e.target.closest('[data-h]'); if (!b) return; cfg.hookAll = b.dataset.h === 'all'; saveCfg(); needList = true; };
  $('#hooks').addEventListener('mouseover', e => { const a = e.target.closest('.hk'); hover = a ? Number(a.dataset.sys) : null; });
  $('#hooks').addEventListener('mouseleave', () => { hover = null; });
  const focusSys = i => {
    if (cfg.follow){ cfg.follow = false; saveCfg(); $('#cFollow').checked = false; toast('Following paused: ◎ Recenter follows the fleet again.'); }   // sinon la carte revient sur la fleet
    galaxyView = false; selSys = i; needList = true; cam.px = 0; cam.py = 0; Object.assign(cam, { tcx:mapX(i), tcy:hOf(i), tcz:mapZ(i) }); };
  $('#hooks').onclick = e => { const b = e.target.closest('.hk'); if (b) focusSys(Number(b.dataset.sys)); };
  focusSysFn = focusSys; hkInit(); $('#cMenu').onclick = menuAct;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#cMenu') && e.target !== cv) closeMenu(); });
  $('#marks').onclick = e => { const d = e.target.closest('[data-del]'); if (d){ e.stopPropagation(); putMark(IDX.get(Number(d.dataset.del)), null); return; } const b = e.target.closest('.mk'); if (b) focusSys(Number(b.dataset.sys)); };
  $('#marks').addEventListener('mouseover', e => { const a = e.target.closest('.mk'); hover = a ? Number(a.dataset.sys) : null; });
  $('#marks').addEventListener('mouseleave', () => { hover = null; });
  $('#bDissolve').onclick = dissolveFleet; $('#endOk').onclick = () => { $('#endBox').hidden = true; };
  { const ct = $('#cTT'); ct.checked = !!cfg.tt; ct.onchange = () => { cfg.tt = ct.checked; saveCfg(); if (cfg.tt) loadTT(); needList = true; }; }
  $('#tt').onclick = e => {
    const v = e.target.closest('.tv'); if (v){ const k = v.dataset.tv, off = new Set(cfg.ttOff || []); off.has(k) ? off.delete(k) : off.add(k); cfg.ttOff = [...off]; saveCfg(); needList = true; return; }
    const m = e.target.closest('.tmore'); if (m){ const k = m.dataset.tt; TT_OPEN.has(k) ? TT_OPEN.delete(k) : TT_OPEN.add(k); store.set('roam.ttOpen', [...TT_OPEN]); needList = true; return; }
    const b = e.target.closest('.te'); if (b) focusSys(Number(b.dataset.sys)); };
  $('#tt').addEventListener('mouseover', e => { const a = e.target.closest('.te'); hover = a ? Number(a.dataset.sys) : null; });
  $('#tt').addEventListener('mouseleave', () => { hover = null; });
  $('#thr').onclick = e => { const b = e.target.closest('.tr'); if (b) focusSys(Number(b.dataset.sys)); };
  $('#thr').addEventListener('mouseover', e => { const a = e.target.closest('.tr'); hover = a ? Number(a.dataset.sys) : null; });
  $('#thr').addEventListener('mouseleave', () => { hover = null; });
  for (const [id, k] of [['#cCamp', 'camps'], ['#cDrop', 'drops'], ['#cSnd', 'thrSound']]){ const el = $(id); el.checked = !!cfg[k]; el.onchange = () => { cfg[k] = el.checked; saveCfg(); if (k === 'thrSound' && el.checked) beep(); needList = true; }; }
  { const el = $('#cNotif'); el.checked = !!cfg.thrNotif && 'Notification' in window && Notification.permission === 'granted';
    el.onchange = async () => { if (el.checked && 'Notification' in window && Notification.permission !== 'granted'){ const p = await Notification.requestPermission(); if (p !== 'granted'){ el.checked = false; toast('The browser refused notifications for this page.', true); } }
      cfg.thrNotif = el.checked; saveCfg(); }; }
  $('#kills').addEventListener('mouseover', e => { const a = e.target.closest('.lk'); hover = a ? Number(a.dataset.sys) : null; });
  $('#kills').addEventListener('mouseleave', () => { hover = null; });
  const dl = $('#dList'); dl.innerHTML = KSPACE.map(i => NAMES[i]).sort().map(n => `<option value="${esc(n)}">`).join('');
  const SORTED = KSPACE.slice().sort((a, b) => NAMES[a].localeCompare(NAMES[b]));
  const pickDest = () => { const q = $('#dIn').value.trim().toLowerCase(); let i = BYNAME.get(q);
    if (i == null && q){ i = SORTED.find(k => NAMES[k].toLowerCase().startsWith(q)); if (i == null) i = SORTED.find(k => NAMES[k].toLowerCase().includes(q)); if (i != null) $('#dIn').value = NAMES[i]; }
    if (i == null){ destMsg = 'Unknown system.'; destBad = true; destUI(); return null; } return i; };
  // Shorter / Safer : choix du FC (ou du perso sans fleet partagée), avec l'aperçu de chaque route depuis la position suivie
  const findSys = q => { q = q.trim().toLowerCase(); if (!q) return null; let i = BYNAME.get(q);
    if (i == null) i = SORTED.find(k => NAMES[k].toLowerCase().startsWith(q)); if (i == null) i = SORTED.find(k => NAMES[k].toLowerCase().includes(q)); return i == null ? null : i; };
  const rmPrev = () => {
    const z = findSys($('#dIn').value), a = destFrom();
    for (const b of document.querySelectorAll('#dRm button')){
      b.setAttribute('aria-pressed', String(b.dataset.rm === cfg.routeMode));
      const p = z != null && a != null ? gatePath(a, z, b.dataset.rm) : null, sm = b.querySelector('small');
      if (!p){ sm.textContent = ''; continue; }
      const low = p.slice(1).filter(i => !isSafe(i)).length;
      const jb = p.filter((v,k) => k && bridgeAt(p[k-1],v)).length;
      sm.textContent = `${p.length - 1} j` + (jb ? ' · '+jb+' JB' : '') + (low ? ` · ${low} LS/NS` : ' · HS');
    }
  };
  for (const b of document.querySelectorAll('#dRm button')) b.onclick = () => { cfg.routeMode = b.dataset.rm; saveCfg(); rmPrev(); };
  $('#dIn').addEventListener('input', rmPrev); setInterval(rmPrev, 5000); rmPrev();
  $('#dTo').onchange = e => { cfg.destTo = e.target.value; saveCfg(); destMsg = ''; destUI(); };
  $('#dSet').onclick = () => { const i = pickDest(); if (i == null) return; rmPrev(); if (mode === 'sample' && cfg.destTo !== 'fleet'){ const tg = destTargets(); if (!tg || !tg.length){ destMsg = 'Choose your scouts first: 🔭 in the Fleet list.'; destBad = true; destUI(); return; } for (const id of tg) SDESTS.set(id, destObj({ sys:IDS[i], t:Date.now(), mode:cfg.routeMode })); needList = true; destMsg = 'Sample fleet: nothing is sent to the game.'; destBad = false; destUI(); return; }
    if (mode === 'sample'){ setDestLocal({ sys:IDS[i], t:Date.now(), mode:cfg.routeMode }); destMsg = 'Sample fleet: nothing is sent to the game.'; destBad = false; destUI(); return; } destSet(i, cfg.routeMode).then(destUI); };
  $('#dIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('#dSet').click(); });
  $('#rtMin').onclick = () => { rtMin = !rtMin; store.set('roam.rtMin', rtMin); rtKey = ''; routeUI(); };
  $('#rtList').onclick = e => { const b = e.target.closest('.rs'); if (!b) return; const i = Number(b.dataset.sys);
    selSys = i; needList = true; cam.px = 0; cam.py = 0; Object.assign(cam, { tcx:mapX(i), tcy:hOf(i), tcz:mapZ(i) }); };
  $('#dClr').onclick = () => { if (mode === 'sample'){ const tg = cfg.destTo !== 'fleet' ? destTargets() : null; if (tg) tg.forEach(id => SDESTS.delete(id)); else setDestLocal(null); needList = true; destMsg = ''; destUI(); return; } destSet(null).then(destUI); };
  $('#dPermBtn').onclick = () => login(tokOf(cfg.who));
  $('#dMode').onchange = e => { cfg.destMode = e.target.value; saveCfg(); if (cfg.destMode === 'never') destRefuse(); else if (destPend && cfg.destMode === 'auto') destPend.at = Date.now() + DEST_WAIT; destTick(); };
  $('#dYes').onclick = () => destAccept(true); $('#dNo').onclick = () => destRefuse();
  $('#around').onchange = e => { cfg.around = e.target.value; saveCfg(); cam.px = cam.py = 0; lastKey = ''; render(); };
  // A new document cancels old pilot polling and clears fleet-specific state.
  function switchPilot(id){
    cfg.who = id;
    cfg.awaitPilot = !id;
    cfg.signedOut = [...signedOut];
    saveCfg();
    location.reload();
  }
  $('#who').onchange = e => switchPilot(e.target.value);
  $('#topWho').onclick = () => { const w = $('#pilotW'); if (w){ const fb = w.querySelector('.wm'); if (w.classList.contains('min') && fb) fb.click(); $('#who').focus(); } };
  $('#btnLogout').onclick = () => {
    if (!cfg.who) return;
    signedOut.add(String(cfg.who));
    try{ localStorage.removeItem('roam.bridges.' + cfg.who); }catch(e){}
    switchPilot('');
  };
  $('#btnFleetPerm').onclick = () => login(tokOf(cfg.who));
  $('#btnAddPlayer').onclick = () => login(null, true);
  $('#btnLogin').onclick = () => login(null);
  // Recentrer : revient sur l'utilisateur et le suit de nouveau (après un déplacement, un zoom, la vue New Eden ou un autre centrage)
  $('#bMe').onclick = () => { cfg.around = 'self'; cfg.follow = true; saveCfg(); $('#cFollow').checked = true; galaxyView = false; cam.zoom = 1; cam.px = cam.py = 0; lastKey = ''; render(); fit(false); };
  openPersonal();
  new MutationObserver(() => openPersonal()).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  $('#bFit').onclick = () => { galaxyView = false; cam.zoom = 1; cam.px = cam.py = 0; fit(false); };
  $('#bTop').onclick = () => { const top = cam.pitch > 1.5; cam.pitch = top ? 0.95 : Math.PI / 2; if (!top) cam.yaw = 0; };
  $('#bGal').onclick = () => { galaxyView = true; cam.zoom = 1; cam.px = cam.py = 0; fit(false, KFIT); };
  const setView = v => { territory.set3d(v !== "2d"); cfg.view = v; saveCfg(); $('#b2d').setAttribute('aria-pressed', String(v === '2d')); $('#b3d').setAttribute('aria-pressed', String(v !== '2d')); $('#bTop').hidden = v === '2d';
    if (v === '2d'){ cam.yaw = 0; cam.pitch = Math.PI / 2; } else if (cam.pitch > 1.5) cam.pitch = 0.95;
    REG_C = null; galaxyScale(); cam.px = cam.py = 0; galaxyView ? fit(false, KFIT) : fit(false); };
  $('#b2d').onclick = () => setView('2d'); $('#b3d').onclick = () => setView('3d');
  setView(cfg.view === '2d' ? '2d' : '3d');
  $('#bClear').onclick = () => { WHX.list = []; whIndex(); saveWh(); for (const k of Object.keys(TRAILS)) delete TRAILS[k]; for (const m of M.values()) if (m.sysId) TRAILS[m.id] = [[m.sysId, Date.now()]]; saveTrails(); };
  $('#list').addEventListener('click', e => {
    const sc = e.target.closest('button.sc[data-sc]'); if (sc){ toggleScout(Number(sc.dataset.sc)); return; }
    const t = e.target.closest('.gt'); if (t){ const g = Number(t.dataset.gid); GRP_MIN.has(g) ? GRP_MIN.delete(g) : GRP_MIN.add(g); store.set('roam.grpMin', [...GRP_MIN]); needList = true; return; }
    const m = e.target.closest('.mem'); if (m){ cfg.around = 'm:' + m.dataset.id; saveCfg(); cam.px = cam.py = 0; lastKey = ''; render(); return; }
    const g = e.target.closest('.gh'); if (g){ const k = Number(g.parentNode.dataset.sys); selSys = k >= 0 && k !== selSys ? k : null; needList = true; }
  });
  window.addEventListener('resize', () => { stackW(); placeLegend(); size(); galaxyScale(); galaxyView ? fit(true, KFIT) : fit(true); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() > nextAt + 2000) poll(); });
}

(async function start(){
  size(); wire();
  if (!SAMPLE && await callback() === 'gone') return;
  whoList();
  if (SAMPLE){ $('#login').hidden = true; }
  initBridges(); galaxyScale(); await poll(); fit(true); lkStep(); startTicker(); loadHooks(); loadTT(); setInterval(() => { if (!document.hidden){ loadHooks(); loadTT(); } }, 60000);
  requestAnimationFrame(frame);
})();
})();
