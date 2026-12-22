// PSIPROD Mail and Calendar: shows a notification for new mail, or for an event a colleague added, when the app is closed.
// The push itself is empty; the sender and subject are read from the API with the user's own session.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let title = "PSIPROD Mail";
      let body = "New message";
      let id = "";
      try {
        const r = await fetch("/api/mail/push/latest", { credentials: "same-origin" });
        const { item, notice } = r.ok ? await r.json() : {};
        if (notice) {
          const text = [notice.title, notice.when, notice.by].filter(Boolean).join("\n");
          return self.registration.showNotification(notice.label, { body: text, icon: "/favicon.svg", tag: `notice-${notice.id}`, data: { url: notice.url } });
        }
        if (item) {
          title = item.from_name || item.from_address;
          body = item.subject || "(no subject)";
          id = String(item.id);
        }
      } catch {}
      await self.registration.showNotification(title, { body, icon: "/favicon.svg", tag: id ? `mail-${id}` : "mail" });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const url = event.notification.data?.url || "/mail";
      // An event opens in its own tab, so that a message being written is not lost.
      if (url !== "/mail") return self.clients.openWindow(url);
      const mail = open.find((c) => new URL(c.url).pathname.startsWith("/mail"));
      if (mail) return mail.focus();
      return self.clients.openWindow("/mail");
    })(),
  );
});
