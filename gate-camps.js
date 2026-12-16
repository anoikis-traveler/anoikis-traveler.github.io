/* Camps de gate probables (16/12/2026), commun à la galaxie de la v3 et à Anoikis Roamer.
   Plutôt que « 2 kills sur la même porte », une note de confiance d'après plusieurs indices tirés des killmails (flux zKillboard, /zkill-feed.js) :
   - victimes comptées par pilote (vaisseau puis capsule = une seule victime, capsule prise = indice de camp) ;
   - mêmes attaquants (mêmes pilotes) d'une victime à l'autre : une équipe qui reste sur la porte ;
   - victimes de corporations / alliances sans lien entre elles : des passants, pas un combat entre deux groupes ;
   - durée : des kills étalés sur plusieurs minutes ;
   - proies typiques d'un camp : capsules, navettes, frégates, intercepteurs, covert ops, transporteurs, industriels, barges ;
   - interdictor ou HIC parmi les attaquants en null-sec : bulles probables ;
   - combat de flotte : les « campeurs » perdent aussi des vaisseaux sur cette porte → ce n'est pas un camp (note très réduite) ;
   - durée d'affichage : la note ne baisse pas avec le temps ; le camp reste affiché SHOW (20 min) après son dernier kill, puis disparaît.
   API window.AtCamps : rec(j) (données utiles d'un kill sur une porte, sinon null), find(recs, { now, sec(sysId) }) → [camp],
   WIN, ready (promesse : groupes des vaisseaux chargés, /roamer/dscan-types.json). Textes en anglais (Roamer les traduit avec i18n). */
(function(){
  if (window.AtCamps) return;
  const WIN = 30 * 60e3, SHOW = 20 * 60e3;   // kills comptés sur 30 min ; camp affiché tel quel jusqu'à 20 min après son dernier kill, puis retiré
  const isGate = loc => loc >= 50000000 && loc < 60000000;
  // groupe d'un type de vaisseau (dscan-types.json : t type → groupe)
  let GRP = {};
  const ready = fetch('/roamer/dscan-types.json?v=2').then(r => r.ok ? r.json() : null).then(j => { if (j && j.t) GRP = j.t; }).catch(() => {});
  // proies typiques : capsule, navette, frégate, corvette, intercepteur, covert ops, frégate d'expédition, industriel, transport, blockade runner,
  // freighter, jump freighter, barge, exhumer, industrial command
  const PREY = new Set([29, 31, 25, 237, 831, 830, 1283, 28, 380, 1202, 513, 902, 463, 543, 941]);
  const CLS = t => (window.AtZkill && window.AtZkill.cls(t)) || '';
  function rec(j){
    const e = j && j.esi, z = (j && j.zkb) || {}; if (!e || !isGate(z.locationID) || z.npc) return null;
    const v = e.victim || {}, att = [], seen = new Set();
    for (const a of e.attackers || []){ if (!a.ship_type_id && !a.character_id) continue; const k = a.character_id || ('s' + a.ship_type_id); if (seen.has(k) || att.length >= 20) continue; seen.add(k);
      att.push([a.character_id || 0, a.ship_type_id || 0, a.alliance_id || a.corporation_id || 0]); }
    return { id:j.killmail_id, sys:e.solar_system_id, t:Date.parse(e.killmail_time), loc:z.locationID, vc:v.character_id || 0, vg:v.alliance_id || v.corporation_id || 0,
      vt:v.ship_type_id || 0, pod:v.ship_type_id === 670 || v.ship_type_id === 33328, n:(e.attackers || []).length, att, isk:z.totalValue || 0 };
  }
  const topBy = (arr, n) => { const c = new Map(); arr.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); };
  function find(recs, o){
    const now = (o && o.now) || Date.now(), sec = (o && o.sec) || (() => 0.5), by = new Map();
    for (const r of recs){ if (!r || now - r.t >= WIN) continue; (by.get(r.loc) || by.set(r.loc, []).get(r.loc)).push(r); }
    const out = [];
    for (const [loc, ks] of by){
      ks.sort((a, b) => a.t - b.t);
      // victimes : un pilote (vaisseau + capsule) = une victime
      const ev = new Map(); for (const k of ks){ const key = k.vc || 'k' + k.id; const e = ev.get(key) || ev.set(key, { ks:[], vg:k.vg, pod:false, prey:false, att:new Set(), ag:new Set() }).get(key);
        e.ks.push(k); if (k.pod) e.pod = true; if (PREY.has(+GRP[k.vt]) || k.pod) e.prey = true; for (const a of k.att){ if (a[0]) e.att.add(a[0]); if (a[2]) e.ag.add(a[2]); } }
      const evs = [...ev.values()], n = evs.length, first = ks[0].t, last = ks[ks.length - 1].t, age = now - last;
      if (age >= SHOW) continue;
      const allAtt = ks.flatMap(k => k.att), attG = new Set(allAtt.map(a => a[2]).filter(Boolean));
      // pilotes présents sur au moins 2 victimes différentes
      const cnt = new Map(); for (const e of evs) for (const c of e.att) cnt.set(c, (cnt.get(c) || 0) + 1);
      const regulars = [...cnt.values()].filter(x => x >= 2).length;
      // victimes sans lien entre elles (et pas du groupe des attaquants) ; pertes des « campeurs » sur cette porte
      const vGroups = new Set(evs.map(e => e.vg).filter(g => g && !attG.has(g)));
      const losses = ks.filter(k => k.vg && attG.has(k.vg)).length;
      const prey = evs.filter(e => e.prey).length, pods = evs.filter(e => e.pod).length;
      const s0 = sec(ks[0].sys), bub = s0 != null && s0 <= 0 && allAtt.some(a => /[IH]/.test(CLS(a[1])));
      const why = []; let s = n >= 4 ? Math.min(75, 65 + 3 * (n - 4)) : [0, 15, 40, 55][n];
      why.push([s, `${n} victim${n > 1 ? 's' : ''} on this gate in ${Math.max(1, Math.round((now - first) / 60e3))} min`]);
      if (n >= 2 && last - first >= 8 * 60e3){ s += 15; why.push([15, `kills spread over ${Math.round((last - first) / 60e3)} min: they stay on the gate`]); }
      if (n >= 2 && regulars){ s += 15; why.push([15, `the same ${regulars === 1 ? 'pilot is' : regulars + ' pilots are'} on several kills`]); }
      if (vGroups.size >= 2){ s += 10; why.push([10, `victims from ${vGroups.size} unrelated groups: passers-by`]); }
      if (prey && prey * 2 >= n){ s += 10; why.push([10, 'travel ships and pods caught']); }
      if (pods){ s += 5; why.push([5, `${pods} pod${pods > 1 ? 's' : ''} killed too`]); }
      if (bub){ s += 10; why.push([10, 'interdictor or HIC: bubbles likely']); }
      if (n === 1 && ks[0].n >= 3){ s += 10; why.push([10, `${ks[0].n} attackers on one kill`]); }
      const fight = losses >= 1 && losses * 3 >= ks.length;
      if (fight){ const cut = Math.max(35, s - 20); s -= cut; why.push([-cut, `the attackers lost ${losses} ship${losses > 1 ? 's' : ''} here too: a fight rather than a camp`]); }
      s = Math.max(0, Math.min(100, s));
      const lvl = s >= 55 ? 'camp' : s >= 50 ? 'maybe' : '';   // rien sous 50 (choix du propriétaire)
      if (!lvl) continue;
      out.push({ loc, sys:ks[0].sys, score:s, lvl, fight, why, n, pods, ships:ks.filter(k => !k.pod).length, podKills:ks.filter(k => k.pod).length, first, last, att:Math.max(...ks.map(k => k.n || 0)),
        grp:topBy(allAtt.map(a => a[2]).filter(Boolean), 1)[0] || 0, types:topBy(allAtt.map(a => a[1]).filter(Boolean), 4), bub, kills:ks.map(k => k.id) });
    }
    return out.sort((a, b) => b.score - a.score || b.last - a.last);
  }
  window.AtCamps = Object.freeze({ rec, find, WIN, SHOW, ready, isGate });
})();
