// Kaudal PWA Service Worker notification handlers (push & notificationclick)

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = (event.notification && event.notification.data) || {};
  let targetView = typeof data.view === 'string' ? data.view : 'alerts';

  if (event.action === 'open_loans') {
    targetView = 'loans';
  } else if (event.action === 'open_alerts') {
    targetView = 'alerts';
  }

  const params = new URLSearchParams();
  params.set('view', targetView);
  if (typeof data.direction === 'string' && data.direction) {
    params.set('direction', data.direction);
  }
  const targetUrl = `/?${params.toString()}`;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (
            client.url &&
            client.url.startsWith(self.location.origin) &&
            'focus' in client
          ) {
            client.postMessage({
              type: 'KAUDAL_OPEN_VIEW',
              view: targetView,
              direction: data.direction,
              loanId: data.loanId,
              installmentId: data.installmentId,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { body: event.data.text() };
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'Kaudal · Recordatorio de préstamo';
  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim()
      : 'Tienes un vencimiento de préstamo pendiente por revisar.';
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : 'kaudal-loan-push';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      requireInteraction: Boolean(payload.requireInteraction),
      data: {
        view: typeof payload.view === 'string' ? payload.view : 'alerts',
        loanId: payload.loanId,
        installmentId: payload.installmentId,
        direction: payload.direction,
      },
    })
  );
});
