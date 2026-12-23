/**
 * Each deployment renames the page files, so a tab or app opened before it can ask for a file that no longer exists.
 * Vite reports those failures as "vite:preloadError". Reloading the page opens the current version.
 */
const KEY = "psi_reloaded_at";
const TEXT = {
  en: "PSIPROD has been updated, or the connection was lost. Reload the page and try again.",
  fr: "PSIPROD a été mis à jour, ou la connexion a été perdue. Rechargez la page et réessayez.",
  ar: "تم تحديث PSIPROD أو انقطع الاتصال. أعد تحميل الصفحة وحاول مرة أخرى.",
};

export type PageLang = keyof typeof TEXT;

/** Language of the open page, also outside the translation providers. */
export function pageLang(): PageLang {
  const lang = document.documentElement.lang.slice(0, 2);
  return lang === "fr" || lang === "ar" ? lang : "en";
}

const missing = new WeakSet<object>();

/** Call once, before the first page file is requested. */
export function watchMissingFiles() {
  window.addEventListener("vite:preloadError", (event) => {
    const error = event.payload;
    missing.add(error);
    // Buttons that load a file (PDF, upload) show the message of the error: make it a useful one.
    try {
      error.message = TEXT[pageLang()];
    } catch {
      /* read-only message: keep it */
    }
  });
}

export const isMissingFile = (error: unknown) => typeof error === "object" && error !== null && missing.has(error);

let reloading = false;

/** Reloads the page, at most once every 30 seconds so that it can never loop. False when it did not. */
export function reloadOnce(): boolean {
  if (reloading) return true;
  if (!navigator.onLine) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  reloading = true;
  window.location.reload();
  return true;
}
