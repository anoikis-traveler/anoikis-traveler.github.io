/* Notifications de demandes de carte (inscription push distincte de celle des dons). */
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Nouvelle demande de carte', {
    body:'Ouvrez Anoikis Traveler pour consulter la demande.',
    icon:new URL('icon-192.png', self.location.href).href,
    badge:new URL('badge-96.png', self.location.href).href,
    tag:'anoikis-map-requests'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL('./#demandes', self.location.href);
    const windows = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
    for (const window of windows){
      const url = new URL(window.url);
      if (url.origin !== target.origin || ![target.pathname, target.pathname + 'index.html'].includes(url.pathname)) continue;
      try{
        const client = url.hash === '#demandes' ? window : await window.navigate(target.href);
        if (client){ await client.focus(); return; }
      }catch(error){}
    }
    await self.clients.openWindow(target.href);
  })());
});
