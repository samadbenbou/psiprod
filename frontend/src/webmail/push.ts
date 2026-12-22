import { api } from "../lib/api";

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const registration = () => navigator.serviceWorker.getRegistration("/mail-sw.js");

export async function pushEnabled() {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  return !!(await (await registration())?.pushManager.getSubscription());
}

/** Subscribe this browser. Must run from a click. Throws Error("denied") when the browser blocks notifications. */
export async function enablePush() {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("denied");
  const { public_key } = await api<{ public_key: string }>("mail/push");
  await navigator.serviceWorker.register("/mail-sw.js");
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(public_key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    await api("mail/push", { method: "POST", json: { endpoint: sub.endpoint } });
  } catch (e) {
    await sub.unsubscribe();
    throw e;
  }
}

export async function disablePush() {
  if (!pushSupported()) return;
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await api("mail/push/remove", { method: "POST", json: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}
