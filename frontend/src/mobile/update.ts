/** Updates of the installed app itself. Pages update on their own; this is only for a new Android or iPhone version. */
import { useEffect, useState } from "react";
import { isNative } from "../lib/app-mode";
import { DOWNLOAD_PAGE, isNewer, latestRelease } from "./release";

export type Update = { version: string; url: string; size: number; platform: "android" | "ios"; inApp: boolean };

type Installer = {
  install(options: { url: string }): Promise<void>;
  addListener(event: "progress", fn: (e: { percent: number }) => void): Promise<{ remove: () => Promise<void> }>;
};

let found: Promise<Update | null> | null = null;

async function check(): Promise<Update | null> {
  const [{ Capacitor }, { App }] = await Promise.all([import("@capacitor/core"), import("@capacitor/app")]);
  const platform = Capacitor.getPlatform() === "ios" ? "ios" : "android";
  const [installed, latest] = await Promise.all([App.getInfo(), latestRelease()]);
  if (!latest || !isNewer(latest.version, installed.version) || (platform === "ios" && !latest.iphone)) return null;
  return { version: latest.version, url: latest.url, size: latest.size, platform, inApp: Capacitor.isPluginAvailable("AppUpdate") };
}

/** The version to install, or null. Asked once each time the app starts, and again when it could not be read. */
export function useUpdate() {
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => {
    if (!isNative) return;
    found ??= check();
    found.then(setUpdate, () => (found = null));
  }, []);
  return update;
}

/**
 * Installs the update. Android 1.3.0 and later do it inside the app (AppUpdatePlugin.java), which closes it at the
 * end; older versions open the download page, and iPhones open TestFlight. Throws Error("permission" | "cancelled" | …).
 */
export async function installUpdate(u: Update, onProgress: (percent: number) => void) {
  if (u.platform === "ios") {
    window.location.href = "itms-beta://";
    return;
  }
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  if (!Capacitor.isPluginAvailable("AppUpdate")) {
    window.open(DOWNLOAD_PAGE, "_blank");
    return;
  }
  const installer = registerPlugin<Installer>("AppUpdate");
  const listener = await installer.addListener("progress", (e) => onProgress(e.percent));
  try {
    await installer.install({ url: u.url });
  } finally {
    void listener.remove();
  }
}

const OPEN = "psi-update";
export const openUpdate = () => window.dispatchEvent(new Event(OPEN));
export function onOpenUpdate(fn: () => void) {
  window.addEventListener(OPEN, fn);
  return () => window.removeEventListener(OPEN, fn);
}
