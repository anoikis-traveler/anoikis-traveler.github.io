/* Petit Poucet · Dons : service worker (notifications + offline shell) */
const CACHE = 'dons-v5';   // v5: the page is always read fresh (no 10-min HTTP cache), new dashboard
const SHELL = ['./', 'index.html', 'manifest.webmanifest?v=4', 'icon-192.png?v=4', 'badge-96.png?v=4', '../img/finale-face.jpg', '../img/neweden.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('config.json')) return;
  // the page and its scripts are always read fresh from the server (GitHub Pages keeps them 10 min in the browser cache otherwise); offline: the copy kept here
  e.respondWith(fetch(e.request, { cache:'no-store' }).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
self.addEventListener('push', e => {
  let msg = { title:'Nouveau don en ISK', body:'Ouvrez l\'appli pour voir le détail.' };
  try{ if (e.data) msg = Object.assign(msg, e.data.json()); }catch(err){}
  e.waitUntil(self.registration.showNotification(msg.title, { body:msg.body, icon:'icon-192.png?v=4', badge:'badge-96.png?v=4', tag:msg.tag || 'don-isk', renotify:true, data:{ url:msg.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type:'window', includeUncontrolled:true }).then(list => {
    const url = (e.notification.data && e.notification.data.url) || './';
    for (const c of list) if ('focus' in c){ if (url !== './' && 'navigate' in c) c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
