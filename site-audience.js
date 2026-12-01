/* First-party audience measurement for Anoikis Traveler. */
(function () {
  'use strict';
  if (new URLSearchParams(location.search).has('code') ||
      /^\/(?:private-stats|admin|pay|dons|mail)(?:\/|$)/.test(location.pathname)) return;
  const section = /^\/guide(?:\/|$)/.test(location.pathname) ? 'guide' : 'site';
  const preference = 'at.audience.disabled';
  const storageKey = 'at.audience.' + section;
  const fr = (document.documentElement.lang || navigator.language || '').toLowerCase().startsWith('fr');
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
    const label = document.createElement('summary'); label.textContent = fr ? 'Mesure d’audience' : 'Audience measurement';
    settings.append(label);
    const panel = document.createElement('div');
    panel.style.cssText = 'position:absolute;z-index:2100;right:0;top:100%;width:min(270px,75vw);padding:10px;background:#0e1424;color:#e2e8f3;border:1px solid #24314c;border-radius:4px';
    const notice = document.createElement('p');
    notice.textContent = fr ? 'Le site compte les navigateurs distincts pour le site et le guide. Un identifiant aléatoire par rubrique est conservé dans ce navigateur pendant 90 jours. Les données de comptage sont conservées 30 jours. Aucun personnage EVE ni historique des pages n’est associé à ce comptage.' : 'The site counts distinct browsers separately for the site and guide. A random ID per section stays in this browser for 90 days. Counting data is kept for 30 days. No EVE character or page history is attached to these counts.';
    const toggle = document.createElement('button'); toggle.type = 'button';
    function render() {
      toggle.textContent = disabled() ? (fr ? 'Mesure désactivée' : 'Measurement off') : (fr ? 'Désactiver la mesure' : 'Turn off measurement');
      if (disabled() && !gpc) toggle.textContent = fr ? 'Activer la mesure' : 'Turn on measurement';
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
