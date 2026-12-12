/* First-party audience measurement for Anoikis Traveler. */
(function () {
  'use strict';
  if (new URLSearchParams(location.search).has('code') ||
      /^\/(?:private-stats|admin|pay|dons|mail)(?:\/|$)/.test(location.pathname)) return;
  const section = /^\/guide(?:\/|$)/.test(location.pathname) ? 'guide' : 'site';
  const preference = 'at.audience.disabled';
  const storageKey = 'at.audience.' + section;
  /* the site's language choice (localStorage at.lang, like site-nav.js and i18n.js), in 4 languages */
  const LANGS = ['en', 'fr', 'de', 'es'];
  const lang = (() => {
    const q = new URLSearchParams(location.search).get('lang'); if (LANGS.includes(q)) return q;
    try { const v = localStorage.getItem('at.lang'); if (LANGS.includes(v)) return v; } catch (_) {}
    for (const l of navigator.languages || [navigator.language || 'en']) { const c = String(l).slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
    return 'en';
  })();
  const TXT = {
    en: { title:'Audience measurement', note:'The site counts distinct browsers separately for the site and guide. A random ID per section stays in this browser for 90 days. Counting data is kept for 30 days. No EVE character or page history is attached to these counts.', off:'Turn off measurement', isOff:'Measurement off', on:'Turn on measurement' },
    fr: { title:'Mesure d’audience', note:'Le site compte les navigateurs distincts pour le site et le guide. Un identifiant aléatoire par rubrique est conservé dans ce navigateur pendant 90 jours. Les données de comptage sont conservées 30 jours. Aucun personnage EVE ni historique des pages n’est associé à ce comptage.', off:'Désactiver la mesure', isOff:'Mesure désactivée', on:'Activer la mesure' },
    de: { title:'Reichweitenmessung', note:'Die Seite zählt verschiedene Browser, getrennt für die Seite und die Anleitung. Eine zufällige Kennung pro Bereich bleibt 90 Tage in diesem Browser. Die Zähldaten werden 30 Tage aufbewahrt. Kein EVE-Charakter und kein Seitenverlauf wird mit dieser Zählung verknüpft.', off:'Messung ausschalten', isOff:'Messung aus', on:'Messung einschalten' },
    es: { title:'Medición de audiencia', note:'El sitio cuenta los navegadores distintos, por separado para el sitio y la guía. Un identificador aleatorio por sección se guarda en este navegador durante 90 días. Los datos de recuento se guardan 30 días. Ningún personaje de EVE ni historial de páginas se asocia a este recuento.', off:'Desactivar la medición', isOff:'Medición desactivada', on:'Activar la medición' }
  }[lang];
  const gpc = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  const disabled = () => gpc || localStorage.getItem(preference) === '1';
  let sending = false;
  async function count() {
    try {
      if (sending || disabled() || !crypto.randomUUID) return;
      const now = Date.now();
      let record = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (!record || record.expires <= now) {
        record = { id:crypto.randomUUID(), expires:now + 90*864e5, last:0 };
        localStorage.setItem(storageKey,JSON.stringify(record));
      }
      if (now - record.last < 300000) return;
      sending = true;
      const response = await fetch('https://anoikis-live.dual-cloporte.workers.dev/audience', {
        method:'POST', body:section + ':' + record.id, credentials:'omit', referrerPolicy:'no-referrer', keepalive:true
      });
      if (response.ok && !disabled()) localStorage.setItem(storageKey,JSON.stringify({...record,last:now}));
    } catch (_) {
      // Audience measurement must not interrupt the page.
    } finally { sending = false; }
  }
  function setup() {
    const settings = document.createElement('details');
    settings.style.cssText = 'font:12px system-ui;color:#b9c5d8;position:relative';
    settings.setAttribute('data-noi18n', '');
    /* a small icon in the banner: the notice opens on a click, it no longer takes room in the bar */
    const label = document.createElement('summary'); label.textContent = '📊';
    label.title = TXT.title; label.setAttribute('aria-label', TXT.title);
    label.style.cssText = 'list-style:none;cursor:pointer;border:1px solid #24314c;border-radius:4px;padding:2px 6px;font-size:13px';
    settings.append(label);
    const panel = document.createElement('div');
    panel.style.cssText = 'position:absolute;z-index:2100;right:0;top:100%;width:min(270px,75vw);padding:10px;background:#0e1424;color:#e2e8f3;border:1px solid #24314c;border-radius:4px';
    const notice = document.createElement('p');
    notice.innerHTML = '<b></b><br>'; notice.firstChild.textContent = TXT.title; notice.append(TXT.note);
    const toggle = document.createElement('button'); toggle.type = 'button';
    function render() {
      toggle.textContent = disabled() ? TXT.isOff : TXT.off;
      if (disabled() && !gpc) toggle.textContent = TXT.on;
      toggle.disabled = gpc;
    }
    toggle.onclick = () => {
      if (disabled()) { localStorage.removeItem(preference); count(); }
      else { localStorage.setItem(preference,'1'); localStorage.removeItem('at.audience.site'); localStorage.removeItem('at.audience.guide'); }
      render();
    };
    try { render(); } catch (_) { return; }
    panel.append(notice,toggle); settings.append(panel);
    const bar = document.querySelector('#sitebar .sb-right');
    if (bar) bar.append(settings);
    else {
      settings.style.cssText += ';position:fixed;z-index:2100;right:12px;top:10px;background:#0e1424;padding:5px';
      document.body.append(settings);
    }
    count();
    addEventListener('pageshow', event => { if (event.persisted) count(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',setup,{once:true});
  else setup();
})();
