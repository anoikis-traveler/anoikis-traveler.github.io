/* Anoikis Traveler · Map v3 · map-util.js
   Constants, storage, settings, small helpers, toasts.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

/* =========================================================
   Constantes et utilitaires
   ========================================================= */
const APP_VERSION = '3.0.81';        // à augmenter à chaque mise à jour de la carte (map-*.js ou index.html)
const APP_DATE = '15/12/2026';
const ESI = 'https://esi.evetech.net/latest';
const ESI_ROOT = 'https://esi.evetech.net';
const SSO = 'https://login.eveonline.com/v2/oauth';
const SCOPES = 'esi-location.read_location.v1 esi-location.read_online.v1 esi-location.read_ship_type.v1';
const WP_SCOPE = 'esi-ui.write_waypoint.v1';
const AS_SCOPE = 'esi-assets.read_assets.v1', ST_SCOPE = 'esi-universe.read_structures.v1';
const OPT_SCOPES = [WP_SCOPE, AS_SCOPE, ST_SCOPE];   // optional: login falls back without them if the EVE app lacks them
const JB_SCOPE = 'esi-search.search_structures.v1';   // jump bridges: asked only once the player turns them on (see loadJumpBridges)
const DATA_URL = 'https://raw.githubusercontent.com/wanderer-industries/wanderer/main/priv/repo/data/';
const K = { cfg:'whmap.cfg', tok:'whmap.tok', map:'whmap.map', pkce:'whmap.pkce', me:'whmap.me', data:'whmap.data3', fb:'whmap.fb', alts:'whmap.alts' };
const NW = 252, NH = 104;
const HUBS = [
  { id:30000142, name:'Jita' }, { id:30002187, name:'Amarr' }, { id:30002659, name:'Dodixie' },
  { id:30002510, name:'Rens' }, { id:30002053, name:'Hek' }
];
const EFFECTS = {
  'Pulsar':'Stronger shields, larger signature, weaker armor',
  'Magnetar':'More damage, reduced tracking',
  'Black Hole':'Faster but less agile ships, longer missile range',
  'Wolf-Rayet Star':'Stronger armor, more small-weapon damage, weaker shields',
  'Cataclysmic Variable':'Stronger remote repairs, weaker local repairs',
  'Red Giant':'Better overheating, more bomb damage'
};
const DEST_LABEL = { hs:'HS', ls:'LS', ns:'NS', c1:'C1', c2:'C2', c3:'C3', c4:'C4', c5:'C5', c6:'C6', c13:'C13', thera:'Thera', pochven:'Pochven', drifter:'Drifter' };

const store = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem(k); }catch(e){} }
};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtInt = n => Math.round(n).toLocaleString('en-US');
const fmtMkg = kg => (kg / 1e6).toLocaleString('en-US', { maximumFractionDigits: kg < 1e8 ? 1 : 0 }) + ' M kg';
const fmtDur = min => { min = Math.max(0, Math.round(min)); const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`; };
const parseKg = s => { const v = Number(String(s || '').replace(/[\s  ,.]/g, '')); return isFinite(v) ? v : 0; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
/* ---------- Un personnage par onglet ----------
   Chaque onglet retient « son » personnage (sessionStorage). Les jetons de tous les personnages connectés
   sont rangés dans le navigateur sous des clés propres à chaque personnage. */
const sess = {
  get(k){ try{ return sessionStorage.getItem(k); }catch(e){ return null; } },
  set(k, v){ try{ sessionStorage.setItem(k, v); }catch(e){} },
  del(k){ try{ sessionStorage.removeItem(k); }catch(e){} }
};
const CK = { tok:'whmap.tok.', fb:'whmap.fb.', me:'whmap.me.', alts:'whmap.alts.', slot:'whmap.slot.' };
function vaultChars(){
  const out = [];
  try{ for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith(CK.tok)){ const t = store.get(k, null); if (t && t.charId) out.push({ charId:t.charId, charName:t.charName }); } } }catch(e){}
  return out.sort((a, b) => String(a.charName).localeCompare(String(b.charName)));
}
const START_MAP_KEY = 'anoikis.startMap';   // carte au lancement (Access), voir fillStartMap() et map-main.js
function loadSlot(charId){
  const s = store.get(CK.slot + charId, null) || { mapOwner:'' };
  try{ const t = JSON.parse(sess.get('whmap.tabMap') || 'null'); if (t && t.m && (!t.c || t.c === charId)) s.mapOwner = t.m; }catch(e){}
  return s;
}   // le choix de carte est maintenant propre à chaque personnage
const altState = {};                          // état en direct par personnage supplémentaire
let myMulti = false;                          // droit « multi-personnages » sur la carte affichée
const saveAlts = () => { if (tok) store.set(CK.alts + tok.charId, alts); };
let view = { x:0, y:0, k:1 };
let sel = null;
let pollTimer = null, demoTimer = null, demoMode = false, savedBeforeDemo = null;
let lastShipCheck = 0, lastOnlineCheck = 0;
const pilot = { online:false, ship:'', shipType:'', shipTypeId:0 };
const cache = new Map();
const routeCache = new Map();
/* Notes des systèmes : strictement personnelles, gardées dans ce navigateur (jamais envoyées sur la carte partagée) */
const SN_KEY = 'anoikis.sysnotes';
function sysNotes(){ try{ return JSON.parse(localStorage.getItem(SN_KEY)) || {}; }catch(e){ return {}; } }
function sysNote(id){ return sysNotes()[String(id)] || ''; }
function setSysNote(id, v){ const all = sysNotes(); if (String(v || '').trim()) all[String(id)] = v; else delete all[String(id)]; try{ localStorage.setItem(SN_KEY, JSON.stringify(all)); }catch(e){} }
let whData = { types:{}, systems:{}, loaded:false, error:false };
let activity = { kills:{}, jumps:{}, t:0 };
let zkill = {};

function emptyMap(){ return { nodes:{}, links:{}, pilots:{}, log:{} }; }
function normalize(m){
  m = m || {};
  const out = { nodes:m.nodes || {}, links:m.links || {}, pilots:m.pilots || {}, log:m.log || {}, exit:m.exit || null, enter:m.enter || null, chainNames:m.chainNames || null, probe:m.probe || {}, dellog:m.dellog || {}, title:typeof m.title === 'string' ? m.title : '', postit:m.postit && m.postit.text ? m.postit : null, postits:m.postits || {} };
  if (Array.isArray(m.links)) { out.links = {}; m.links.forEach(l => { if (l) out.links[l.id] = l; }); }
  if (Array.isArray(m.log)) { out.log = {}; m.log.forEach((e, i) => { if (e) out.log['k' + i] = e; }); }
  for (const id in out.nodes){ const n = out.nodes[id]; n.sigs = arr(n.sigs); const r = n && regionEn(id); if (r) n.region = r; }   // région : toujours le nom anglais d'EVE
  for (const id in out.links){ const l = out.links[id]; l.passes = arr(l.passes); }
  return out;
}
/* Nom anglais de la région d'un système (données de la galaxie) : corrige les noms traduits par ESI déjà enregistrés sur une carte
   (ex. « La Flèche » au lieu de « The Spire »). Affichage seulement : rien n'est réécrit sur la carte partagée. */
let regionEnIdx = null;
function regionEn(id){
  const G = window.ANOIKIS_GALAXY; if (!G || !G.id) return '';
  if (!regionEnIdx){ regionEnIdx = new Map(); for (let i = 0; i < G.id.length; i++) regionEnIdx.set(String(G.id[i]), i); }
  const i = regionEnIdx.get(String(id)); return i == null ? '' : (G.regions[G.r[i]] || [])[0] || '';
}
function arr(v){ return Array.isArray(v) ? v.filter(Boolean) : (v && typeof v === 'object' ? Object.values(v).filter(Boolean) : []); }
function toast(msg, err, duration = err ? 6500 : 3000){
  const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; t.style.display = 'block';
  clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', duration);
}
const alarmDurationKeys = {intel:'anoikis.alarmToastSeconds.intel'};
const alarmDurations = {intel:15, kill:15};
function updateAlarmSeconds(kind, value){
  if (Number.isFinite(value)) alarmDurations[kind] = Math.max(3, Math.min(120, Math.round(value)));
  return alarmDurations[kind];
}
function saveAlarmSeconds(kind, value){
  const seconds = updateAlarmSeconds(kind, value);
  try{ localStorage.setItem(alarmDurationKeys[kind], String(seconds)); }catch(e){}
  return seconds;
}
function alarmToast(kind, message){ toast(message, true, alarmDurations[kind] * 1000); }
function saveCfg(){ if (DEMO_ONLY) return; store.set(K.cfg, cfg); if (tok){ store.set(CK.slot + tok.charId, slot); sess.set('whmap.tabMap', JSON.stringify({ c:tok.charId, m:slot.mapOwner || '' })); } }
function saveMe(){ if (tok) store.set(CK.me + tok.charId, me); }
function saveTok(){ if (tok){ store.set(CK.tok + tok.charId, tok); } }
