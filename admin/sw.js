// Service worker do painel: permite instalar como app e receber as notificações das 8h.
const CACHE = 'emilly-admin-v3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Rede primeiro (sempre a versão mais nova); cache só se estiver sem internet.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      const copia = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request))
  );
});

self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { corpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.titulo || 'Emilly Nails', {
    body: m.corpo || 'Venha conferir!',
    tag: m.tag || 'en',
    renotify: true,
    icon: m.icone || 'assets/icone-192.png',
    badge: 'assets/icone-192.png',
    data: { url: new URL(m.url || './#agenda', self.registration.scope).href },
  }));
});

// Tocar na notificação abre (ou traz para frente) o painel na agenda.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = e.notification.data?.url || self.registration.scope;
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of abertas) {
      if (c.url.startsWith(self.registration.scope)) { await c.focus(); c.navigate?.(alvo); return; }
    }
    await self.clients.openWindow(alvo);
  })());
});
