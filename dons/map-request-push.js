/* Notifications « nouvelle carte » (inscription push distincte de celle des dons).
   Les demandes sont acceptées automatiquement (12/12/2026) : la notification annonce la carte créée, avec le nom du joueur,
   lu sur le serveur de la carte (action « latest ») avec la clé du téléphone gardée dans IndexedDB par l'appli. */
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
function appKey(){
  return new Promise(res => {
    const o = indexedDB.open('dons', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onsuccess = () => { try{ const r = o.result.transaction('kv').objectStore('kv').get('appKey'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }catch(e){ res(null); } };
    o.onerror = () => res(null);
  });
}
async function latestMap(){
  try{
    const key = await appKey(); if (!key) return null;
    const cfg = await (await fetch(new URL('../site.json', self.location.href), { cache:'no-store' })).json();
    const r = await fetch(new URL('/map-requests', cfg.live), { method:'POST', cache:'no-store',
      headers:{ Authorization:'Bearer ' + key, 'Content-Type':'application/json' }, body:JSON.stringify({ action:'latest' }) });
    return r.ok ? (await r.json()).map : null;
  }catch(e){ return null; }
}
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    const m = await latestMap(), types = { character:'carte perso', corporation:'carte de corporation', alliance:'carte d’alliance' };
    const body = m ? m.character + ' · ' + (types[m.type] || 'carte') + (m.entityName && m.entityName !== m.character ? ' ' + m.entityName : '') + (m.name ? ' · « ' + m.name + ' »' : '')
      : 'Ouvrez l’appli pour voir qui a pris la carte.';
    await self.registration.showNotification('Nouvelle carte ouverte', {
      body, icon:new URL('icon-192.png', self.location.href).href, badge:new URL('badge-96.png', self.location.href).href, tag:'anoikis-map-requests', renotify:true
    });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL('./#maps', new URL('./', self.location.href.replace(/map-request-push\.js.*$/, '')));
    const windows = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
    for (const window of windows){
      const url = new URL(window.url);
      if (url.origin !== target.origin || ![target.pathname, target.pathname + 'index.html'].includes(url.pathname)) continue;
      try{
        const client = url.hash === '#maps' ? window : await window.navigate(target.href);
        if (client){ await client.focus(); return; }
      }catch(error){}
    }
    await self.clients.openWindow(target.href);
  })());
});
