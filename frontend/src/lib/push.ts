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
/** First version of the Android app with the ringtone of calls. */
const RINGS_SINCE = "1.3.15";
const NATIVE_KEY = "psi_push_token";
/** The person turned the notifications of this browser on. iPhones sometimes lose the subscription without telling: it is then renewed. */
const WANTED_KEY = "psi_push_on";
/** Sent to the window when notifications come back by themselves. */
export const PUSH_CHANGED = "psi-push-changed";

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

/** `gone`: the push service told the server that this address no longer exists. */
const save = (address: { endpoint: string; p256dh: string; auth: string } | { token: string; platform: string; rings: boolean }) => api<{ gone?: boolean }>("push", { method: "POST", json: { ...address, app: inApp, lang: uiLang() } });

async function saveNative(token: string) {
  const { Capacitor } = await import("@capacitor/core");
  await save({ token, platform: Capacitor.getPlatform(), rings: await hasRingtone() });
}

/** The page is always the latest one, the app around it may be older. */
async function hasRingtone() {
  const [{ Capacitor }, { App }, { isNewer }] = await Promise.all([import("@capacitor/core"), import("@capacitor/app"), import("../mobile/release")]);
  return Capacitor.getPlatform() === "android" && !isNewer(RINGS_SINCE, (await App.getInfo()).version);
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
  // The sound of a category can never be changed: it is made only where the file exists (res/raw/ring.ogg).
  if (await hasRingtone()) await PushNotifications.createChannel({ id: "calls", name: tr("Appels"), importance: 5, sound: "ring", vibration: true, lights: true, visibility: 1 });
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
  await subscribe(await prepare());
}

async function prepare() {
  const { public_key } = await api<Config>("push");
  await navigator.serviceWorker.register(SW);
  const reg = await navigator.serviceWorker.ready;
  return { reg, key: Uint8Array.from(atob(public_key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)) };
}

async function subscribe({ reg, key }: Awaited<ReturnType<typeof prepare>>) {
  const make = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  let sub = await make();
  try {
    if ((await saveWeb(sub)).gone) {
      await sub.unsubscribe();
      sub = await make();
      await saveWeb(sub);
    }
  } catch (e) {
    await sub.unsubscribe();
    throw e;
  }
  localStorage.setItem(WANTED_KEY, "1");
}

let renewing = false;
/** The subscription was lost although notifications are still allowed. Safari only gives a new one after a touch: the next one is used. */
async function renew() {
  if (renewing) return;
  renewing = true;
  try {
    const ready = await prepare();
    try {
      await subscribe(ready);
    } catch {
      await new Promise<void>((resolve, reject) => document.addEventListener("click", () => void subscribe(ready).then(resolve, reject), { once: true, capture: true }));
    }
    window.dispatchEvent(new Event(PUSH_CHANGED));
  } finally {
    renewing = false;
  }
}

export async function disablePush() {
  localStorage.removeItem(WANTED_KEY);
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
  const send = async () => (await api<{ sent: boolean }>("push/test", { method: "POST", json: { address: await addressOf() } })).sent;
  await syncPush();
  if (await send()) return true;
  // The server has just learned that the address is dead: a second try with a new one.
  if (isNative) return false;
  await subscribe(await prepare());
  return send();
}

const addressOf = async () => (isNative ? nativeToken() : pushSupported() ? (await subscription())?.endpoint : null);

/** After a sign-in, and each time the app opens: the device follows the sessions open on it. */
export async function syncPush() {
  if (!(await pushEnabled())) {
    if (pushSupported() && Notification.permission === "granted" && localStorage.getItem(WANTED_KEY)) await renew();
    return;
  }
  if (isNative) {
    await createChannels();
    const token = await register(); // Firebase changes it from time to time
    await saveNative(token);
    localStorage.setItem(NATIVE_KEY, token);
    return;
  }
  const sub = await subscription();
  if (!sub) return;
  localStorage.setItem(WANTED_KEY, "1");
  if (!(await saveWeb(sub)).gone) return;
  await sub.unsubscribe();
  await renew();
}

/** Before signing out. In the mobile app the other session keeps its notifications. */
export async function leavePush(from: "mail" | "admin") {
  if (!inApp) return from === "mail" ? disablePush() : undefined;
  const address = await addressOf();
  if (address) await api("push/leave", { method: "POST", json: { address, from } });
}
