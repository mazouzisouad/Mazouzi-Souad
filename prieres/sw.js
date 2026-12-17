// L'appli Prières a déménagé (https://mazouzisouad.github.io/Prieres/) :
// cet ancien service worker vide son cache et se retire.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const k = await caches.keys();
    await Promise.all(k.filter((x) => x.startsWith('prieres-')).map((x) => caches.delete(x)));
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
