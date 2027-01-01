// Phone alerts only. Pages and scores always come straight from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Phones require a visible alert for every push, so show a plain one
  }
  event.waitUntil(self.registration.showNotification(message.title || "EdgeIQ", {
    body: message.body || "Open EdgeIQ to see what's new.",
    icon: "/icon-192.png",
    tag: message.tag,
    data: { url: message.url || "/" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  // Only ever open EdgeIQ itself
  const target = url.origin === self.location.origin ? url.href : self.location.origin;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open[0]) {
      await open[0].focus();
      return open[0].navigate(target).catch(() => self.clients.openWindow(target));
    }
    return self.clients.openWindow(target);
  })());
});
