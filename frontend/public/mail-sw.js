// PSIPROD Mail, Calendar and mobile app: shows a notification when the app is closed.
// The text arrives encrypted for this device. Browsers subscribed before that receive an empty push: the news is then
// read from the API with the user's own session.
const ICON = "/media/brand/app-icon-192.png?v=2";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function latest() {
  try {
    const r = await fetch("/api/mail/push/latest", { credentials: "same-origin" });
    const { item, notice } = r.ok ? await r.json() : {};
    if (notice) return { title: notice.label, body: [notice.title, notice.note, notice.when, notice.by].filter(Boolean).join("\n"), tag: `notice-${notice.id}`, url: notice.url };
    if (item) return { title: item.from_name || item.from_address, body: item.subject, tag: `mail-${item.id}`, url: "/mail" };
  } catch {}
  return { title: "PSIPROD Mail", body: "New message", tag: "mail", url: "/mail" };
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let note = null;
      try {
        note = event.data?.json();
      } catch {}
      note ??= await latest();
      const { title, body, tag, url, app, call } = note;
      // renotify: a second chat message rings again even though it replaces the first one.
      await self.registration.showNotification(title, { body: body || "(no subject)", icon: ICON, tag, renotify: true, data: { url, app, call }, ...(call && { requireInteraction: true, vibrate: [500, 250, 500, 250, 500, 250, 500], actions: [{ action: "decline", title: call.decline }, { action: "answer", title: call.answer }] }) });
      // An open chat of the team shows the message at once.
      if (tag?.startsWith("team-")) for (const c of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) c.postMessage({ teamChat: true });
      await badge();
    })(),
  );
});

/** Number on the app icon of the home screen: the notifications not opened yet. */
async function badge() {
  try {
    const count = (await self.registration.getNotifications()).length;
    await (count ? self.navigator.setAppBadge?.(count) : self.navigator.clearAppBadge?.());
  } catch {}
}

/** The open mobile app goes to the page itself, without reloading. False when no window is the app. */
async function openInApp(url) {
  for (const client of await self.clients.matchAll({ type: "window" })) {
    const answered = await new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => resolve(true);
      setTimeout(() => resolve(false), 400);
      client.postMessage({ open: url }, [port2]);
    });
    if (answered) {
      await client.focus();
      return true;
    }
  }
  return false;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      await badge();
      let { url = "/mail", app, call } = event.notification.data || {};
      // Somebody of the team is calling (api/_lib/team-calls.js).
      if (call && event.action === "decline") return fetch(`/api/team-chat/calls/${call.id}/answer`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-requested-with": "psiprod" }, body: '{"accept":false}' }).catch(() => {});
      if (call && event.action === "answer") url += `?answer=${call.id}`;
      if (app) return (await openInApp(url)) || self.clients.openWindow(url);
      // An event opens in its own tab, so that a message being written is not lost.
      if (url !== "/mail") return self.clients.openWindow(url);
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const mail = open.find((c) => new URL(c.url).pathname.startsWith("/mail"));
      return mail ? mail.focus() : self.clients.openWindow("/mail");
    })(),
  );
});
