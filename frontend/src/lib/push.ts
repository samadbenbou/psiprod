/**
 * Notifications of this device (api/_lib/push.js): Web Push in browsers and in the app added to the home screen,
 * Firebase in the installed Android app. In the mobile app the device also receives the admin's notifications.
 */
import { tr, uiLang } from "../admin/i18n";
import { api } from "./api";
import { inApp, isNative } from "./app-mode";

type Config = { public_key: string; firebase: boolean; apple?: boolean };

const SW = "/mail-sw.js";
/** First version of the Android app that contains the Firebase file: registering without it would close the app. */
const NATIVE_SINCE = "1.2.0";
const NATIVE_KEY = "psi_push_token";

export const pushSupported = () => !isNative && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const registration = () => navigator.serviceWorker.getRegistration(SW);
const subscription = async () => (await registration())?.pushManager.getSubscription();
const nativeToken = () => localStorage.getItem(NATIVE_KEY);

/** What this device can do. `install`: an iPhone page that must first be added to the home screen. */
export async function pushSupport(): Promise<"yes" | "install" | "no"> {
  if (!isNative) return pushSupported() ? "yes" : /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "install" : "no";
  const [{ Capacitor }, { App }, { isNewer }] = await Promise.all([import("@capacitor/core"), import("@capacitor/app"), import("../mobile/release")]);
  if (!Capacitor.isPluginAvailable("PushNotifications")) return "no";
  if (Capacitor.getPlatform() === "ios") return (await api<Config>("push")).apple ? "yes" : "no";
  if (isNewer(NATIVE_SINCE, (await App.getInfo()).version)) return "no";
  return (await api<Config>("push")).firebase ? "yes" : "no";
}

export async function pushEnabled() {
  if (isNative) {
    if (!nativeToken()) return false;
    const { PushNotifications } = await import("@capacitor/push-notifications");
    return (await PushNotifications.checkPermissions()).receive === "granted";
  }
  if (!pushSupported() || Notification.permission !== "granted") return false;
  return !!(await subscription());
}

const save = (address: { endpoint: string; p256dh: string; auth: string } | { token: string; platform: string }) => api("push", { method: "POST", json: { ...address, app: inApp, lang: uiLang() } });

async function saveNative(token: string) {
  const { Capacitor } = await import("@capacitor/core");
  await save({ token, platform: Capacitor.getPlatform() });
}

function saveWeb(sub: PushSubscription) {
  const { endpoint = "", keys = {} } = sub.toJSON();
  return save({ endpoint, p256dh: keys.p256dh ?? "", auth: keys.auth ?? "" });
}

/** The address Firebase gives to this installation. */
async function register() {
  const { PushNotifications } = await import("@capacitor/push-notifications");
  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), 20_000);
    void (async () => {
      const done = await Promise.all([
        PushNotifications.addListener("registration", (t) => finish(() => resolve(t.value))),
        PushNotifications.addListener("registrationError", (e) => finish(() => reject(new Error(e.error)))),
      ]);
      function finish(then: () => void) {
        window.clearTimeout(timer);
        done.forEach((l) => void l.remove());
        then();
      }
      await PushNotifications.register();
    })().catch(reject);
  });
}

/** Android categories ("channel" in api/_lib/push.js): sound, banner and lock screen, each with its own switch in the phone's settings. */
async function createChannels() {
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.getPlatform() !== "android") return;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const names = { chat: "Live chat", mail: "E-mails", calendar: "Calendrier", site: "Devis, messages du site et candidatures" };
  // Importance 4: rings and slides over the screen. An existing channel keeps the person's choices, only its name follows the language.
  await Promise.all(Object.entries(names).map(([id, name]) => PushNotifications.createChannel({ id, name: tr(name), importance: 4, vibration: true, lights: true })));
}

/** Must run from a click. Throws Error("denied") when the phone or the browser blocks notifications. */
export async function enablePush() {
  if (isNative) {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if ((await PushNotifications.requestPermissions()).receive !== "granted") throw new Error("denied");
    await createChannels();
    const token = await register();
    await saveNative(token);
    localStorage.setItem(NATIVE_KEY, token);
    return;
  }
  if ((await Notification.requestPermission()) !== "granted") throw new Error("denied");
  const { public_key } = await api<Config>("push");
  await navigator.serviceWorker.register(SW);
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(public_key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    await saveWeb(sub);
  } catch (e) {
    await sub.unsubscribe();
    throw e;
  }
}

export async function disablePush() {
  const address = await addressOf();
  if (!address) return;
  await api("push/remove", { method: "POST", json: { address } }).catch(() => {});
  if (isNative) {
    localStorage.removeItem(NATIVE_KEY);
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await PushNotifications.unregister();
  } else await (await subscription())?.unsubscribe();
}

/** Sends one notification to this device. False when it could not leave the server. */
export async function testPush() {
  await syncPush();
  return (await api<{ sent: boolean }>("push/test", { method: "POST", json: { address: await addressOf() } })).sent;
}

const addressOf = async () => (isNative ? nativeToken() : pushSupported() ? (await subscription())?.endpoint : null);

/** After a sign-in, and each time the app opens: the device follows the sessions open on it. */
export async function syncPush() {
  if (!(await pushEnabled())) return;
  if (isNative) {
    await createChannels();
    const token = await register(); // Firebase changes it from time to time
    await saveNative(token);
    localStorage.setItem(NATIVE_KEY, token);
    return;
  }
  const sub = await subscription();
  if (sub) await saveWeb(sub);
}

/** Before signing out. In the mobile app the other session keeps its notifications. */
export async function leavePush(from: "mail" | "admin") {
  if (!inApp) return from === "mail" ? disablePush() : undefined;
  const address = await addressOf();
  if (address) await api("push/leave", { method: "POST", json: { address, from } });
}
