/* Anoikis Traveler · Map v3 · map-demo.js
   Demo mode and guided tour.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';


/* =========================================================
   Démo (sans connexion ni partage)
   ========================================================= */
/* Demo: fake EVE-Scout connections for Thera (one of them reaches the demo chain) and Turnur (stays apart) */
const DEMO_SYS = {
  31000005:{ name:'Thera', sec:-1, region:'G-R00031', cls:'THERA' }, 30002086:{ name:'Turnur', sec:0.35, region:'Metropolis', cls:'LS' },
  dt1:{ name:'Osmon', sec:0.8, region:'The Forge', cls:'HS' }, dt2:{ name:'Tama', sec:0.3, region:'The Citadel', cls:'LS' },
  dt3:{ name:'Amamake', sec:0.4, region:'Heimatar', cls:'LS' }, dt4:{ name:'O-IOAI', sec:-0.4, region:'Delve', cls:'NS' },
  dt5:{ name:'J105443', sec:-1, region:'B-R00004', cls:'C2' }, dt6:{ name:'Sobaseki', sec:0.9, region:'The Citadel', cls:'HS' },
  dt7:{ name:'Pator', sec:0.9, region:'Heimatar', cls:'HS' }, dt8:{ name:'J140032', sec:-1, region:'D-R00016', cls:'C4' },
  dt9:{ name:'Abudban', sec:0.4, region:'Heimatar', cls:'LS' }, dt10:{ name:'Lustrevik', sec:0.6, region:'Heimatar', cls:'HS' },
  dt11:{ name:'J160530', sec:-1, region:'E-R00027', cls:'C5' }, dt12:{ name:'U-INPD', sec:-0.2, region:'Fountain', cls:'NS' },
  dt13:{ name:'Dal', sec:0.3, region:'Metropolis', cls:'LS' }
};
function demoHubData(){
  const t = Date.now(), H = 3600e3;
  const mk = (n, hub, sys, cls, wh, size, h) => ({ sid:'demo' + n, hub, sys, name:(DEMO_SYS[sys] || { name:'J201744' }).name, cls, region:(DEMO_SYS[sys] || { region:'C-R00011' }).region,
    wh, size, sizeTxt:size, expires:t + h * H, outSig:'TH' + String(100 + n), inSig:'IN' + String(500 + n) });
  const th = 31000005, tu = 30002086;
  return { t, error:false, conns:[
    mk(1, th, 'dt1', 'hs', 'Q063', 'M', 14), mk(2, th, 'dt2', 'ls', 'V898', 'L', 9), mk(3, th, 'dt3', 'ls', 'M164', 'L', 3),
    mk(4, th, 'dt4', 'ns', 'L031', 'XL', 15), mk(5, th, 'dt5', 'c2', 'F135', 'L', 11), mk(6, th, 'dt6', 'hs', 'Q063', 'M', 7),
    mk(7, th, 'dt7', 'hs', 'Q063', 'M', 12), mk(8, th, 'dt8', 'c4', 'T458', 'M', 5), mk(9, th, 'd6', 'c3', 'F135', 'L', 10),
    mk(10, tu, 'dt9', 'ls', 'T778', 'XL', 13), mk(11, tu, 'dt10', 'hs', 'J377', 'L', 8), mk(12, tu, 'dt11', 'c5', 'S199', 'L', 2),
    mk(13, tu, 'dt12', 'ns', 'R081', 'XL', 15), mk(14, tu, 'dt13', 'ls', 'F216', 'M', 6) ] };
}
const DEMO = [
  { id:'d1', name:'Hek', sec:0.5, region:'Metropolis', cls:'HS' },
  { id:'d2', name:'J114026', sec:-1, region:'B-R00008', cls:'C2' },
  { id:'d3', name:'J163512', sec:-1, region:'E-R00024', cls:'C5' },
  { id:'d2', name:'J114026', sec:-1, region:'B-R00008', cls:'C2' },
  { id:'d4', name:'Ennur', sec:0.3, region:'Heimatar', cls:'LS' },
  { id:'d5', name:'Rens', sec:0.9, region:'Heimatar', cls:'HS', gate:true },
  { id:'d4', name:'Ennur', sec:0.3, region:'Heimatar', cls:'LS', gate:true },
  { id:'d2', name:'J114026', sec:-1, region:'B-R00008', cls:'C2' },
  { id:'d6', name:'J201744', sec:-1, region:'C-R00011', cls:'C3' }
];
function startDemo(){
  if (demoMode){ stopDemo(); return; }
  stopTracking();
  savedBeforeDemo = { map, current:me.current, hubs:hubData, jb:jbOn,
    vw:{ gal:pressed('#btnGalaxy'), vol:cfg.view === 'vol', g3:pressed('#gx3d'), sec:pressed('#gxSec'), txt:pressed('#gxTxt') } }; jbOn = false;
  demoMode = true; streams.forEach(x => x.close()); streams = []; clearTimeout(reconnectT);
  map = emptyMap(); me.current = null; sel = null;
  setSync('', 'Demo');
  hubData = demoHubData(); hubCalc = {}; hubRoutes = null;
  pilot.online = true; pilot.ship = 'Astero (demo)';
  map.pilots.demo2 = { name:'Corpmate (demo)', sys:'d1', ship:'Tengu', online:true, t:Date.now() };
  map.pilots.demo3 = { name:'Scout (demo)', sys:'d4', ship:'Buzzard', online:false, t:Date.now() };
  map.pilots.demo4 = { name:'Hauler (demo)', sys:'d1', ship:'Viator', online:true, t:Date.now() };
  // Kills fictifs pour montrer l'aura (Ennur) et l'alarme (J163512)
  const nowD = Date.now();
  killFeed.d4 = [{ id:1, time:nowD - 6 * 60000, ship:'Heron' }];
  killFeed.d3 = [{ id:2, time:nowD - 2 * 60000, ship:'Gila' }, { id:3, time:nowD - 4 * 60000, ship:'Capsule' }, { id:4, time:nowD - 7 * 60000, ship:'Tengu' }];
  let i = 0;
  const step = () => {
    const d = DEMO[i], idx = i;
    arriveAt(d.id, d).then(() => {
      const ls = linksArr().filter(l => l.src !== 'eve-scout');
      if (idx === 2 && ls[0]){ ls[0].mass = 'reduced'; ls[0].wh = 'D382'; }
      if (idx === 3 && ls[1]){ ls[1].eol = true; ls[1].eolAt = Date.now() - 50 * 60000; ls[1].wh = 'H296'; ls[1].size = 'XL'; }
      if (idx === 4 && map.nodes.d2){ map.nodes.d2.sigs = [{ id:'ABC-123', group:'Wormhole', type:'Unstable Wormhole', strength:'100.0%' }, { id:'XYZ-789', group:'Gas Site', type:'', strength:'12.4%' }]; map.nodes.d2.notes = 'Static D382 to C2. No structure.'; }
      if (idx === 5){ map.pilots.demo2.sys = 'd3'; map.pilots.demo4.sys = 'd5'; }
      // fin de la démo : un trou de ver de J201744 vers le k-space (Dodixie), pour montrer une sortie
      if (idx === DEMO.length - 1 && !map.nodes.d7){
        ensureNode('d7', 'd6', { name:'Dodixie', sec:0.9, region:'Sinq Laison', cls:'HS' }).then(() => {
          const lid = addLink('d6', 'd7', false);
          if (map.links[lid]){ map.links[lid].wh = 'D845'; map.links[lid].size = 'L'; }
          scheduleRender();
        });
      }
      scheduleRender(); renderPilot();
    });
    i++;
    if (i >= DEMO.length){ clearInterval(demoTimer); demoTimer = null; $('#pTrack').textContent = 'Demo finished'; tourT = setTimeout(startTour, 3000); }
  };
  step();
  demoTimer = setInterval(step, 2000);
  $('#btnDemo').textContent = DEMO_ONLY ? 'Replay demo' : 'Exit demo';
  $('#pTrack').textContent = 'Demo running';
  $('#pName').textContent = 'Demo pilot';
}
/* Demo tour: after the chain is built, walks through the map's display options by pressing the real buttons */
let tourT = null, tourI = -1;
const tq = s => document.querySelector(s);
const pressed = s => { const e = tq(s); return !!e && e.getAttribute('aria-pressed') === 'true'; };
const galOn = v => { if (pressed('#btnGalaxy') !== v) tq('#btnGalaxy')?.click(); };
const chainView = v => { galOn(false); if ((cfg.view === 'vol') !== (v === 'vol')) $('#btnView').click(); };
const gal3d = v => { if (pressed('#gx3d') !== v) tq('#gx3d')?.click(); };
const galGrey = v => { if (pressed('#gxSec') === v) tq('#gxSec')?.click(); };      // pressed = coloured by security
const galText = v => { if (pressed('#gxTxt') !== v) tq('#gxTxt')?.click(); };      // pressed = text shown
const galFit = () => tq('#btnCenter')?.click();
const galGo = name => { const id = sysIdByName(name); if (id && window.AnoikisGalaxy) window.AnoikisGalaxy.follow(id); };
const jbShow = v => { if (jbOn !== v) toggleJb(); };
const TOUR = [
  ['Chain map', 'Every jump is added on its own: hole types, mass, end of life. Recent kills glow, three kills in ten minutes sound the alarm.', () => { chainView('flat'); center(); }],
  ['3D chain', 'The same chain in volume: drag to turn it around.', () => chainView('vol')],
  ['Galaxy', 'Your chain over the whole of New Eden. Thera and Turnur exits are linked to their systems.', () => { galOn(true); gal3d(false); galText(true); galGrey(false); galFit(); }],
  ['Relief', 'New Eden in 3D with the real height of every system (3D button).', () => gal3d(true)],
  ['Colours', 'K-space coloured by security status, or all grey to let your chain stand out (SEC / GREY).', () => { gal3d(false); galGrey(true); }],
  ['Jump bridges', 'The Ansiblex bridges your character can use, read from EVE in one click (🌉 JB). Drawn in green and used for every route.', () => { galGrey(false); jbShow(true); galGo('1DQ1-A'); }],
  ['Pilots', 'Your corp mates and all your own characters, live on the galaxy, with big readable names.', () => { jbShow(false); galGo('Rens'); }],
  ['Aa', 'One button hides every label on the map except the pilots\' names.', () => galText(false)],
  ['Route', 'Out of the chain at Dodixie, set destination: the route to Jita is drawn on the galaxy, the rest can be dimmed.', () => { galText(true);
    arriveAt('d7', { name:'Dodixie', sec:0.9, region:'Sinq Laison', cls:'HS' }).then(() => { scheduleRender(); renderPilot(); const id = sysIdByName('Jita'); if (id && window.AnoikisGalaxy && demoMode) window.AnoikisGalaxy.route(id); }); }],
  ['Your tools', 'Panels fold and move to your taste. Appraisal, jump planner, PI planner and EVE mail open over the map in one click.', () => { if (window.AnoikisGalaxy) window.AnoikisGalaxy.clearRoute(); galFit(); }]
];
function tourBox(){
  let b = $('#demoTour'); if (b) return b;
  b = document.createElement('div'); b.id = 'demoTour'; b.setAttribute('role', 'status');
  b.innerHTML = '<div class="dt-h"><b id="dtTitle"></b><span id="dtStep"></span><button type="button" id="dtNext" title="Next">›</button><button type="button" id="dtX" title="Stop the tour" aria-label="Stop the tour">✕</button></div><p id="dtText"></p><i id="dtBar"></i>';
  document.body.appendChild(b);
  $('#dtNext').addEventListener('click', () => tourStep(tourI + 1));
  $('#dtX').addEventListener('click', stopTour);
  return b;
}
function tourStep(n){
  clearTimeout(tourT); if (!demoMode) return stopTour();
  if (n >= TOUR.length){ stopTour(); toast('That\'s the tour. Open the map with your own EVE login to start your chain.'); return; }
  tourI = n; const [t, p, fn] = TOUR[n], b = tourBox(); b.hidden = false;
  $('#dtTitle').textContent = t; $('#dtStep').textContent = `${n + 1} / ${TOUR.length}`; $('#dtText').textContent = p;
  const bar = $('#dtBar'); bar.style.transition = 'none'; bar.style.width = '0'; void bar.offsetWidth; bar.style.transition = 'width 6.5s linear'; bar.style.width = '100%';
  try{ fn(); }catch(e){}
  tourT = setTimeout(() => tourStep(n + 1), 6500);
}
function startTour(){ tourStep(0); }
function stopTour(){ clearTimeout(tourT); tourT = null; tourI = -1; const b = $('#demoTour'); if (b) b.hidden = true; }
function stopDemo(){
  clearInterval(demoTimer); demoTimer = null; stopTour(); demoMode = false;
  if (savedBeforeDemo) jbOn = !!savedBeforeDemo.jb; jbChanged();
  ['d3', 'd4'].forEach(k => delete killFeed[k]); $('#killAlarm').innerHTML = '';
  const vw = savedBeforeDemo && savedBeforeDemo.vw;   /* the tour clicks the real view buttons: put the player's view back */
  if (vw){ try{ chainView(vw.vol ? 'vol' : 'flat'); galOn(vw.gal); if (vw.gal){ gal3d(vw.g3); galText(vw.txt); if (pressed('#gxSec') !== vw.sec) tq('#gxSec')?.click(); } }catch(e){} }
  if (savedBeforeDemo){ map = savedBeforeDemo.map; me.current = savedBeforeDemo.current; hubData = savedBeforeDemo.hubs || hubData; savedBeforeDemo = null; }
  hubCalc = {}; hubRoutes = null; renderHubCard();
  pilot.online = false; pilot.ship = '';
  $('#btnDemo').textContent = DEMO_ONLY ? 'Replay demo' : 'Demo mode';
  sel = null; connectShared(); renderAll(); center();
  if (tok && cfg.clientId) startTracking(); else $('#pTrack').textContent = 'Stopped';
}
