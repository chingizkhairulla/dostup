// Firebase Messaging Service Worker
// Handles push notifications independently from the main PWA Service Worker
// Registered at scope /firebase-cloud-messaging-push-scope to avoid conflicts

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Raw push handler — shows notification in ALL states (foreground + background).
// Only title and short body are visible; target link stays inside data.
self.addEventListener('push', (event) => {
  const payload = event.data?.json() || {};
  const data = payload.data || {};

  if (!data.title) return;

  const tag = data.notificationId || data.eventKey || data.type || "default";

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag,
      renotify: data.type === "pending_purchase" || data.type === "payment",
      data,
      vibrate: [200, 100, 200],
      requireInteraction: true,
    })
  );
});

function resolveTargetUrl(data) {
  let targetUrl = '/';
  if (typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//')) {
    targetUrl = data.url;
  } else if (data.type === 'pending_purchase' || data.type === 'payment') {
    targetUrl = '/creator?tab=users&products=all';
  } else if (data.type === 'booking' || data.type === 'booking_created' || data.type === 'cancellation' || data.type === 'booking_cancelled' || data.type === 'booking_rescheduled') {
    targetUrl = '/creator?tab=schedule';
  } else if (data.type === 'creator_cancellation' || data.type === 'reminder' || data.type === 'booking_tomorrow' || data.type === 'booking_in_2h') {
    targetUrl = '/dashboard/schedule';
  } else if (data.type === 'material_unlocked') {
    targetUrl = '/dashboard/materials';
  } else if (data.type === 'channel_message') {
    targetUrl = '/dashboard/announcements';
  } else if (data.type === 'moderator_topic') {
    targetUrl = '/moderator?section=topic_suggestions';
  } else if (data.type === 'moderator_support') {
    targetUrl = '/moderator?section=support';
  } else if (data.type === 'moderator_report') {
    targetUrl = '/moderator?section=reports';
  } else if (data.type && data.type.startsWith('moderator')) {
    targetUrl = '/moderator';
  }

  // Carry the target profile id so the app switches profiles automatically if needed.
  if (data.profileId && !targetUrl.startsWith('/moderator')) {
    const sep = targetUrl.includes('?') ? '&' : '?';
    targetUrl = `${targetUrl}${sep}push_profile=${encodeURIComponent(data.profileId)}`;
  }

  return targetUrl;
}

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const targetUrl = resolveTargetUrl(data);

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
