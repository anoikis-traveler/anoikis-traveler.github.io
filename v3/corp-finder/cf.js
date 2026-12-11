/* Corp Finder · Anoikis Traveler v3
   Reads data/index.json (made every week by tools/corp-finder/update.py from 90 days of public killmails)
   and ranks the corporations against what the player asked: hours, activities, profile, language, size.
   Texts are in English; v3/i18n.js (loaded by site-nav.js) translates them. Numbers sit in their own nodes. */
'use strict';
(function(){
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY = 'corpfinder.cfg';
const OFF = -Math.round(new Date().getTimezoneOffset() / 60);              // local hour = UTC hour + OFF
const loc = u => ((u + OFF) % 24 + 24) % 24;
const utc = l => ((l - OFF) % 24 + 24) % 24;
let cfg = { h: [19, 20, 21, 22], a: [], w: '', lang: '', size: '', noDisc: false, noAlli: false, hideClosed: true };
try{ Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); }catch(e){}
const save = () => { try{ localStorage.setItem(KEY, JSON.stringify(cfg)); }catch(e){} };
let DATA = null, shown = 30, open = null;
const DET = {};

// ---------------------------------------------------------------- questionnaire
function hoursUI(){
  const box = $('#hours'); box.innerHTML = '';
  for (let l = 0; l < 24; l++){ const i = document.createElement('i'); i.dataset.l = l; i.title = l + 'h'; box.appendChild(i); }
  const paint = () => box.querySelectorAll('i').forEach(i => i.classList.toggle('on', cfg.h.includes(+i.dataset.l)));
  let drag = null;
  const hit = e => { const i = e.target.closest('i'); if (!i) return; const l = +i.dataset.l;
    if (drag === null) drag = !cfg.h.includes(l);
    cfg.h = cfg.h.filter(x => x !== l); if (drag) cfg.h.push(l); paint(); };
  box.addEventListener('pointerdown', e => { drag = null; hit(e); box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => { if (drag === null || !e.buttons) return; const el = document.elementFromPoint(e.clientX, e.clientY); if (el && box.contains(el)) hit({ target:el }); });
  box.addEventListener('pointerup', () => { drag = null; save(); render(); });
  paint();
}
function chipsUI(){
  const acts = $('#acts'), who = $('#who');
  const paint = () => {
    acts.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', cfg.a.includes(b.dataset.a)));
    who.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', cfg.w === b.dataset.w));
  };
  acts.onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
    cfg.a = cfg.a.includes(a) ? cfg.a.filter(x => x !== a) : cfg.a.concat(a); paint(); save(); render(); };
  who.onclick = e => { const b = e.target.closest('button'); if (!b) return; cfg.w = cfg.w === b.dataset.w ? '' : b.dataset.w; paint(); save(); render(); };
  paint();
  for (const id of ['lang', 'size']){ const el = $('#' + id); el.value = cfg[id]; el.onchange = () => { cfg[id] = el.value; save(); render(); }; }
  for (const id of ['noDisc', 'noAlli', 'hideClosed']){ const el = $('#' + id); el.checked = !!cfg[id]; el.onchange = () => { cfg[id] = el.checked; save(); render(); }; }
  $('#nameQ').oninput = () => { shown = 30; render(); };
}

// ---------------------------------------------------------------- scoring
const H = c => c._h || (c._h = [...c.h].map(Number));
const sp = (c, k) => c.sp[k] || 0;
function actScore(c, a){
  const f = c.f, fs = f[0] + f[1] + f[2] + f[3], l = Math.max(1, c.l), lt = c.lt;
  switch (a){
    case 'small': return fs ? (f[0] + f[1]) / fs : 0;
    case 'fleet': return fs ? Math.min(1, (f[2] + f[3]) / fs * 1.5) : 0;
    case 'wh': return Math.min(1, sp(c, 'wh') + sp(c, 'th'));
    case 'fw': return Math.min(1, c.fw * 1.2);
    case 'ns': case 'ls': case 'hs': case 'pv': return sp(c, a);
    case 'pve': return Math.min(1, (lt.npc || 0) / l * 3);
    case 'mine': return Math.min(1, (lt.mine || 0) / l * 4);
    case 'haul': return Math.min(1, (lt.haul || 0) / l * 4);
    case 'str': return Math.min(1, (lt.sk || 0) / Math.max(1, c.k) * 6);
  }
  return 0;
}
function score(c){
  const h = H(c), tot = h.reduce((a, b) => a + b, 0) || 1;
  const mine = cfg.h.length ? cfg.h.map(utc) : null;
  const tz = mine ? mine.reduce((a, u) => a + h[u], 0) / tot * Math.min(1, 24 / (mine.length * 3.2)) : 0.5;   // share of its activity in your hours
  const acts = cfg.a.length ? cfg.a.map(a => actScore(c, a)) : null;
  const act = acts ? acts.reduce((a, b) => a + b, 0) / acts.length : 0.5;
  const nb = c.fl.includes('newbro') ? 0.35 : 0;
  const prof = cfg.w === 'new' ? Math.min(1, c.yg * 2 + nb) : cfg.w === 'back' ? Math.min(1, c.yg + nb + 0.3) : 0.5;
  const life = Math.min(1, Math.log(1 + c.act) / Math.log(150)) * (c.tr == null ? 1 : Math.min(1.15, 0.85 + c.tr * 0.15));
  const conf = Math.min(1, Math.sqrt(c.dd / Math.max(3, DATA.span[2] * 0.25))) * Math.min(1, Math.sqrt((c.k + c.l) / 25));   // a few lucky killmails prove little
  const s = (0.38 * Math.min(1, tz * 1.6) + 0.34 * act + (cfg.w ? 0.16 : 0.06) * prof + 0.12 * life) * (0.55 + 0.45 * conf);
  return { s: Math.round(Math.min(1, s) * 100), tz: mine ? mine.reduce((a, u) => a + h[u], 0) / tot : 0, act, acts };
}
function keep(c){
  if (cfg.lang && c.lang && c.lang !== cfg.lang) return false;
  if (cfg.lang && !c.lang && cfg.lang !== 'en') return false;
  const m = c.m || 0;
  if (cfg.size === 's' && m >= 50 || cfg.size === 'm' && (m < 50 || m > 500) || cfg.size === 'l' && m <= 500) return false;
  if (cfg.noDisc && c.fl.includes('discord')) return false;
  if (cfg.noAlli && c.a) return false;
  if (cfg.hideClosed && c.fl.includes('rec_closed')) return false;
  return true;
}

// ---------------------------------------------------------------- list
const SPN = { hs:'High-sec', ls:'Low-sec', ns:'Null-sec', wh:'Wormholes', th:'Thera', pv:'Pochven' };
const ACTN = { small:'Small gang PvP', fleet:'Big fleets', wh:'Wormholes', fw:'Faction warfare', ns:'Null-sec', ls:'Low-sec', hs:'High-sec', pv:'Pochven', pve:'PvE', mine:'Mining', haul:'Industry & hauling', str:'Structure fights' };
const pct = x => Math.round(x * 100);
function strip(c, cls){
  const h = H(c), mx = Math.max(1, ...h), mine = new Set(cfg.h);
  let s = '';
  for (let l = 0; l < 24; l++){ const v = h[utc(l)]; s += `<i class="${mine.has(l) ? 'u' : ''}" style="height:${Math.max(4, v / mx * 100)}%"></i>`; }
  return `<div class="${cls}" title="Activity by hour, your local time (orange: your hours)">${s}</div>`;
}
function mainSpace(c){ const e = Object.entries(c.sp).sort((a, b) => b[1] - a[1])[0]; return e ? e : null; }
function card(c, r){
  const al = c.a ? (DATA.alliances[c.a] || '') : '';
  const ms = mainSpace(c);
  const why = [];
  if (cfg.h.length) why.push(`<b>${pct(r.tz)} %</b> <span>active in your hours</span>`);
  if (r.acts) cfg.a.forEach((a, i) => { if (r.acts[i] >= 0.15) why.push(`<b>${pct(r.acts[i])} %</b> <span>${esc(ACTN[a])}</span>`); });
  if (c.yg >= 0.15) why.push(`<b>${pct(c.yg)} %</b> <span>pilots under 6 months</span>`);
  const bd = [];
  if (ms) bd.push(`<span class="bd hud">${esc(SPN[ms[0]] || ms[0])}</span>`);
  if (c.fl.includes('newbro')) bd.push('<span class="bd ok">New players welcome</span>');
  if (c.fl.includes('rec_open')) bd.push('<span class="bd ok">Recruiting</span>');
  if (c.fl.includes('rec_selective')) bd.push('<span class="bd warn">Selective</span>');
  const steady = c.dd >= DATA.span[2] * 0.2;                                       // trend only for corporations seen on enough days
  if (steady && c.tr != null && c.tr >= 1.4) bd.push('<span class="bd ok">More active lately</span>');
  if (steady && c.tr != null && c.tr <= 0.5) bd.push('<span class="bd warn">Less active lately</span>');
  return `<div class="corp" data-id="${c.id}">
    <div class="top">
      <img loading="lazy" alt="" src="https://images.evetech.net/corporations/${c.id}/logo?size=64">
      <div>
        <div class="nm"><span data-noi18n>${esc(c.n)}</span> <small data-noi18n>[${esc(c.t)}]</small></div>
        <div class="al">${al ? `<span data-noi18n>${esc(al)}</span> · ` : ''}<b>${c.act}</b> <span>active pilots</span> · <b>${c.m == null ? '?' : c.m}</b> <span>members</span></div>
        <div class="why">${bd.join('')}${why.join('')}</div>
      </div>
      ${strip(c, 'strip')}
      <div class="sc">${r.s}<small>match</small></div>
    </div>${open === c.id ? detail(c) : ''}</div>`;
}
function render(){
  if (!DATA) return;
  const q = $('#nameQ').value.trim().toLowerCase();
  let rows;
  if (q){
    rows = DATA.corps.filter(c => c.n.toLowerCase().includes(q) || String(c.t).toLowerCase() === q || (c.a && (DATA.alliances[c.a] || '').toLowerCase().includes(q)))
      .map(c => [c, score(c)]).sort((a, b) => b[0].act - a[0].act);
  } else rows = DATA.corps.filter(keep).map(c => [c, score(c)]).sort((a, b) => b[1].s - a[1].s || b[0].act - a[0].act);
  $('#meta').innerHTML = `<b>${rows.length}</b> <span>corporations</span> · <span>Killmails</span> <b>${esc(DATA.span[0])}</b> → <b>${esc(DATA.span[1])}</b>`;
  const L = $('#list');
  if (!rows.length){ L.innerHTML = '<div class="empty">No corporation matches. Remove a filter.</div>'; return; }
  L.innerHTML = rows.slice(0, shown).map(([c, r]) => card(c, r)).join('') +
    (rows.length > shown ? '<button type="button" class="more" id="more">Show more</button>' : '');
  const m = $('#more'); if (m) m.onclick = () => { shown += 30; render(); };
}

// ---------------------------------------------------------------- detail
function bars(list){
  const mx = Math.max(1e-9, ...list.map(x => x[1]));
  return list.map(([n, v, lab]) => `<div class="bar"><span>${esc(n)}</span><i><i style="width:${v / mx * 100}%"></i></i><b>${esc(lab)}</b></div>`).join('');
}
function detail(c){
  const d = DET[c.id];
  const h = H(c), mx = Math.max(1, ...h), mine = new Set(cfg.h);
  let ch = ''; for (let l = 0; l < 24; l++) ch += `<i class="${mine.has(l) ? 'u' : ''}" style="height:${Math.max(3, h[utc(l)] / mx * 100)}%" title="${l}h"></i>`;
  const ev = c.k + c.l, fs = c.f.reduce((a, b) => a + b, 0) || 1, l = Math.max(1, c.l);
  const spc = Object.entries(c.sp).sort((a, b) => b[1] - a[1]).map(([k, v]) => [SPN[k] || k, v, pct(v) + ' %']);
  const fl = [['Solo', c.f[0]], ['2 to 10', c.f[1]], ['11 to 50', c.f[2]], ['Over 50', c.f[3]]].map(([n, v]) => [n, v / fs, pct(v / fs) + ' %']);
  const LT = { pvp:'Combat ships', npc:'Lost to NPCs', mine:'Mining ships', haul:'Haulers', pod:'Capsules', str:'Structures' };
  const lts = Object.entries(c.lt).filter(([k]) => LT[k]).sort((a, b) => b[1] - a[1]).map(([k, v]) => [LT[k], v / l, String(v)]);
  const rg = (d ? d.rg : c.rg).map(([r, v]) => [DATA.regions[r] || '?', v, String(v)]);
  const info = [];
  if (c.fd) info.push(`<span>Founded</span> <b>${esc(c.fd)}</b>`);
  if (c.tax != null) info.push(`<span>Tax</span> <b>${Math.round(c.tax * 100)} %</b>`);
  if (c.fw >= 0.2) info.push(`<b>${pct(c.fw)} %</b> <span>faction warfare</span>`);
  if (c.cap) info.push(`<b>${c.cap}</b> <span>capitals killed</span>`);
  const spm = (c.fl.find(f => /^sp\d+$/.test(f)) || '').slice(2);
  if (spm) info.push(`<span>Asks for</span> <b>${esc(spm)}M SP</b>`);
  return `<div class="det">
    <div class="big"><h3>Activity by hour (your local time, orange: your hours)</h3><div class="chart">${ch}</div>
      <div class="hlab"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div></div>
    <div><h3>Where</h3>${bars(spc)}</div>
    <div><h3>Main regions</h3>${rg.length ? bars(rg) : '<p class="meta">Only in wormholes.</p>'}</div>
    <div><h3>Fight sizes (kills)</h3>${c.k ? bars(fl) : '<p class="meta">No kill.</p>'}</div>
    <div><h3>Losses</h3>${c.l ? bars(lts) : '<p class="meta">No loss.</p>'}</div>
    <div class="big"><h3>In 90 days</h3><div class="why"><b>${c.k}</b> <span>kills</span> · <b>${c.l}</b> <span>losses</span> · <span>active on</span> <b>${c.dd}</b> <span>days</span> · ${info.join(' · ')}</div></div>
    <div class="big"><h3>Description</h3>${d ? (d.ds ? `<div class="desc" data-noi18n>${esc(d.ds)}</div>` : '<p class="meta">No description.</p>') : '<p class="meta">Loading…</p>'}</div>
    <div class="big links">
      <a href="https://zkillboard.com/corporation/${c.id}/" target="_blank" rel="noopener">zKillboard ↗</a>
      <a href="https://evewho.com/corporation/${c.id}" target="_blank" rel="noopener">EVE Who ↗</a>
      ${d && d.url && /^https?:\/\/[^\s/]+\.[^\s]+/.test(d.url) ? `<a href="${esc(d.url)}" target="_blank" rel="noopener nofollow">Website ↗</a>` : ''}
    </div>
  </div>`;
}
async function loadDetail(id){
  if (DET[id]) return;
  try{
    const r = await fetch(`data/detail/${id % 64}.json?v=${encodeURIComponent(DATA.generated)}`);
    const j = await r.json(); for (const k in j) DET[k] = j[k];
  }catch(e){ DET[id] = { ds:'', rg:[] }; }
  if (open === id) render();
}
$('#list').addEventListener('click', e => {
  const top = e.target.closest('.top'); if (!top || e.target.closest('a')) return;
  const id = +top.parentElement.dataset.id;
  open = open === id ? null : id; render();
  if (open) loadDetail(open);
});

// ---------------------------------------------------------------- start
hoursUI(); chipsUI();
fetch('data/index.json?v=' + Math.floor(Date.now() / 36e5))
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(j => { DATA = j; render(); })
  .catch(() => { $('#list').innerHTML = '<div class="empty">The corporations could not be loaded. Try again later.</div>'; });
})();
