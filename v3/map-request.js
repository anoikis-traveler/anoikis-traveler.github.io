/* Anoikis Traveler · Map v3 · map-request.js
   Map request, get-a-map, site lock and owners.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

function showMapRequest(record){
  const status = record?.status;
  requestForm.hidden = status === 'pending' || status === 'approved';
  $('#mapRequestRefresh').hidden = status !== 'pending';
  $('#mapRequestOpenMap').hidden = status !== 'approved';
  requestStatus.textContent = status === 'pending' ? 'Request sent. Approval is manual and may take a little time depending on the site owner’s availability.'
    : status === 'approved' ? 'Your map is ready.'
    : status === 'refused' ? 'The previous request was declined. You can submit a new request.'
    : 'Signed in as ' + (fb?.name || tok?.charName || 'your EVE character') + '.';
}
async function refreshMapRequest(){
  requestForm.hidden = true;
  $('#mapRequestRefresh').hidden = true;
  $('#mapRequestOpenMap').hidden = true;
  $('#mapRequestLogin').hidden = !!tok;
  if (!tok){ requestStatus.textContent = 'Sign in with the EVE character who will own the map.'; return; }
  if (!liveMode()){ requestStatus.textContent = 'The map request service is unavailable.'; return; }
  requestStatus.textContent = 'Checking your request…';
  try{
    await ensureFb();
    await liveOpen();
    const response = await liveSend({ op:'mapRequestStatus' });
    showMapRequest(response.data);
  }catch(e){
    requestStatus.textContent = e.message;
    $('#mapRequestRefresh').hidden = false;
  }
}
function openMapRequest(){
  $('#access').classList.remove('open');
  requestDialog.classList.add('open');
  refreshMapRequest();
}
function closeMapRequest(){
  requestDialog.classList.remove('open');
  sess.del('whmap.requestOpen');
  const url = new URL(location.href);
  if (url.searchParams.has('request-map')){
    url.searchParams.delete('request-map');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
}

function getMapHtml(){
  return `<h4>Want your own map?</h4>
    <p>Request a free map for yourself, your corporation or your alliance.</p>
    <p class="gm-note">Requests are reviewed by hand. Please allow some time, as real-life commitments can delay approval.</p>
    <button type="button" class="primary" data-map-request>Request a map</button>`;
}
function fillGetMap(){
  const h = getMapHtml();
  const a = $('#getMapLock'); if (a){ a.innerHTML = h; a.hidden = lockState === 'pending'; }
  const b = $('#getMapSide'); if (b){ b.innerHTML = h; b.hidden = !DEMO_ONLY; }
}
function renderLock(){
  fillGetMap();
  const box = $('#lockMsg'); if (!box) return;
  const show = locked() && lockState !== 'ok';
  box.hidden = !show; if (!show) return;
  const owner = SITE_LOCK.ownerName || 'the owner';
  $('#lockText').innerHTML = lockState === 'noaccess'
    ? `<b>${esc(tok ? tok.charName : '')}</b> has no access to any map on this site.<br>Ask the owner of the map you want to join (your corporation's map owner, or <b>${esc(owner)}</b>) to add this character in <i>Access</i>, then reload the page.`
    : lockState === 'pending' ? 'Checking your access…'
    : `This map belongs to <b>${esc(owner)}</b>'s group.<br>Log in with EVE if you have been given access.`;
  $('#lockLogin').hidden = lockState === 'pending';
  $('#lockLogin').textContent = lockState === 'noaccess' ? 'Log in with another character' : 'EVE login';
}
async function loadSiteLock(){
  try{ const r = await fetch('../site.json', { cache:'no-store' }); if (r.ok){ const j = await r.json(); if (j && j.owner && j.clientId && (j.live || (j.worker && j.db && j.apiKey))) SITE_LOCK = j; } }catch(e){}
  if (!SITE_LOCK) return;
  const nc = { worker:SITE_LOCK.worker, db:SITE_LOCK.db, apiKey:SITE_LOCK.apiKey };
  if (SITE_LOCK.live) nc.live = SITE_LOCK.live;
  const changed = JSON.stringify(nc) !== JSON.stringify(cfg.cloud) || cfg.clientId !== SITE_LOCK.clientId;
  cfg.clientId = SITE_LOCK.clientId; cfg.cloud = nc;
  if (changed){ fb = null; vaultChars().forEach(c => { store.del(CK.fb + c.charId); store.del(CK.slot + c.charId); }); }
  saveCfg();
  if (!tok) map = emptyMap();
  $('#setupTech').hidden = true; $('#setupTech2').hidden = true; $('#lockNote').hidden = false;
}
function lockedRules(owner){
  const S = `'${owner}'`, isMO = u => `(${u} === ${S} || root.child('owners').child(${u}).exists())`;
  const A = sub => `root.child('maps').child($owner).child('acl').child(auth.uid)${sub}`;
  const MEMBER = `auth != null && ($owner === auth.uid || ${A('.exists()')})`;
  const MAX = `root.child('owners').child($owner).child('max').val()`;
  return JSON.stringify({ rules:{ '.read':false, '.write':false,
    owners:{ '.read':`auth != null && auth.uid === ${S}`,
      $uid:{ '.read':`auth != null && ($uid === auth.uid || auth.uid === ${S})`, '.write':`auth != null && auth.uid === ${S}` } },
    maps:{ $owner:{ '.read':MEMBER,
      ownerName:{ '.read':MEMBER, '.write':`auth != null && $owner === auth.uid && ${isMO('auth.uid')}` },
      acl:{ '.read':`auth != null && ($owner === auth.uid || data.child(auth.uid).exists())`, '.write':`auth != null && $owner === auth.uid && ${isMO('auth.uid')}`,
        $uid:{ '.validate':`$owner === ${S} || (newData.child('slot').isNumber() && newData.child('slot').val() >= 1 && newData.child('slot').val() <= ${MAX} - 1 && newData.parent().parent().child('slots').child(newData.child('slot').val() + '').val() === $uid)` } },
      slots:{ '.read':`auth != null && $owner === auth.uid`, '.write':`auth != null && $owner === auth.uid && ${isMO('auth.uid')}`, $n:{ '.validate':'newData.isString()' } },
      data:{ '.read':MEMBER, '.write':`auth != null && ${isMO('$owner')} && ($owner === auth.uid || ${A(".child('role').val() === 'edit'")})` },
      pilots:{ '.read':MEMBER,
        $uid:{ '.write':`auth != null && ${isMO('$owner')} && ($owner === auth.uid || ($uid === auth.uid && ${A('.exists()')}))`,
          alts:{ '.validate':`$owner === auth.uid || ${A(".child('multi').val() === true")}` } } } } },
    access:{ $uid:{ '.read':'auth != null && $uid === auth.uid', $owner:{ '.write':`auth != null && $owner === auth.uid && ${isMO('auth.uid')}` } } } } }, null, 2);
}
/* Which map a player opens on a locked site: their own if they are a map owner, otherwise one they were given access to */
let isMapOwner = false, myOwnerRec = null, myAccess = {};
async function lockResolve(){
  myOwnerRec = fb.uid === SITE_LOCK.owner ? { max:0 } : await fbReq('GET', `owners/${fb.uid}`).catch(() => null);
  isMapOwner = !!myOwnerRec;
  myAccess = await fbReq('GET', `access/${fb.uid}`).catch(() => ({})) || {};
  if (isSiteChar() && !myAccess[SITE_LOCK.owner]) myAccess[SITE_LOCK.owner] = { name:SITE_LOCK.ownerName || 'Site' };   // tous les persos du propriétaire ont la carte du site
  if (slot.mapOwner && (slot.mapOwner === fb.uid ? isMapOwner : myAccess[slot.mapOwner])) return slot.mapOwner;
  if (isMapOwner) return fb.uid;
  if (myAccess[SITE_LOCK.owner]) return SITE_LOCK.owner;
  return Object.keys(myAccess)[0] || null;
}
function wpHelp(){
  toast('"Set destination" is not allowed by your EVE app yet. On developers.eveonline.com, open your app, tick esi-ui.write_waypoint.v1, save, then log out and log in again with EVE.', true);
}
