/**
 * What a phone's web view cannot do by itself, for the installed app: save or share files, open pages of the
 * public website without leaving the app, the Android back button, and the colour of the status bar.
 */
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Keyboard } from "@capacitor/keyboard";
import { PushNotifications } from "@capacitor/push-notifications";
import { Share } from "@capacitor/share";
import { blobToBase64 } from "../admin/biz/pdf";
import { tr } from "../admin/i18n";
import { TEAM_NEWS } from "../lib/ring";

const APP_PATH = /^\/(app|admin|mail|calendar|chat|meet)(\/|$)/;

/** Opens the phone's share sheet with the file: save it, print it, send it on WhatsApp… */
async function shareFile(url: string, name?: string) {
  try {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const header = res.headers.get("Content-Disposition") || "";
    const sent = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
    const blob = await res.blob();
    const extension = blob.type === "application/pdf" ? ".pdf" : blob.type.startsWith("image/") ? `.${blob.type.slice(6).replace("jpeg", "jpg").replace("svg+xml", "svg")}` : "";
    const raw = name || (sent ? decodeURIComponent(sent) : /filename="?([^";]+)/i.exec(header)?.[1]) || `psiprod${extension}`;
    const path = raw.replace(/[\\/:*?"<>|]+/g, "_").slice(-120);
    const { uri } = await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Cache });
    // Closing the share sheet is reported as an error: nothing to say then.
    await Share.share({ files: [uri] }).catch(() => {});
  } catch (e) {
    console.error("PSIPROD app: file", e);
    window.alert(tr("Le fichier n'a pas pu être ouvert. Vérifiez votre connexion et réessayez."));
  }
}

/** Handles an address the web view would open badly. Returns false when it can follow it as usual. */
function open(href: string, opts: { newTab: boolean; name?: string; go: (to: string) => void }): boolean {
  const url = new URL(href, window.location.href);
  if (url.protocol === "blob:" || url.protocol === "data:") {
    void shareFile(url.href, opts.name);
    return true;
  }
  // The links of meetings are always on psiprod.com. They have their own page, loaded in place of this one.
  if (/^\/meet(\/|$)/.test(url.pathname) && /^(www\.)?psiprod\.com$|^localhost$/.test(url.hostname) && opts.name === undefined) {
    window.location.assign(url.pathname + url.search);
    return true;
  }
  if (url.origin !== window.location.origin) return false; // the phone opens it in its own app or browser
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/") || opts.name !== undefined) {
    void shareFile(url.href, opts.name);
    return true;
  }
  if (!APP_PATH.test(url.pathname)) {
    void Browser.open({ url: url.href });
    return true;
  }
  if (!opts.newTab) return false;
  opts.go(url.pathname + url.search);
  return true;
}

let started = false;

export function startNative(show: (to: string) => void) {
  if (started) return;
  started = true;
  // From and to a meeting, the page is loaded again: it has its own router.
  const go = (to: string) => (/^\/meet(\/|$)/.test(to) || /^\/meet(\/|$)/.test(window.location.pathname) ? window.location.assign(to) : show(to));

  const follow = (a: HTMLAnchorElement) =>
    open(a.href, { newTab: a.target === "_blank", name: a.hasAttribute("download") ? a.download || undefined : undefined, go });

  // Bubble phase on window: React Router has already taken the links it handles.
  window.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (a && !e.defaultPrevented && follow(a)) e.preventDefault();
  });
  // Downloads made by the code (PDF, CSV) click a link that may not be in the page.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (this.isConnected || !follow(this)) click.call(this);
  };
  const openWindow = window.open.bind(window);
  window.open = (url, target, features) => (url && open(String(url), { newTab: true, go }) ? null : openWindow(url, target, features));
  window.print = () => window.alert(tr("Pour imprimer depuis l'application, téléchargez le PDF puis choisissez Imprimer dans le menu de partage."));

  void App.addListener("backButton", () => {
    const back = [...document.querySelectorAll<HTMLElement>("[data-back]")].find((x) => x.offsetParent);
    if (document.querySelector('[role="dialog"], [aria-modal="true"]')) {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    } else if (back) back.click(); // an open message goes back to its list
    else if ((window.history.state as { idx?: number } | null)?.idx) window.history.back();
    else if (/^\/(app|mail|admin)\/?$/.test(window.location.pathname)) void App.minimizeApp();
    else go("/app");
  });

  if (Capacitor.isPluginAvailable("PushNotifications")) {
    // While the app is open: a call rings at once.
    void PushNotifications.addListener("pushNotificationReceived", ({ data }) => {
      if (String((data as { url?: unknown } | undefined)?.url).startsWith("/chat/")) window.dispatchEvent(new Event(TEAM_NEWS));
    });
    void PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      const url = (notification.data as { url?: unknown } | undefined)?.url;
      if (typeof url === "string" && APP_PATH.test(url.split("?")[0])) go(url);
    });
  }

  const html = document.documentElement;
  void Keyboard.addListener("keyboardWillShow", () => html.classList.add("app-typing"));
  void Keyboard.addListener("keyboardWillHide", () => html.classList.remove("app-typing"));

  let dark: boolean | null = null;
  const bars = () => {
    const now = html.classList.contains("admin-dark");
    if (now === dark) return;
    dark = now;
    void SystemBars.setStyle({ style: now ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  };
  bars();
  new MutationObserver(bars).observe(html, { attributes: true, attributeFilter: ["class"] });
}
