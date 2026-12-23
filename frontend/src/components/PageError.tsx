import { Component, useEffect, useState, type ReactNode } from "react";
import { useRouteError } from "react-router";
import { isMissingFile, pageLang, reloadOnce } from "../lib/stale";

const TEXT = {
  en: { title: "This page could not be opened", body: "Check your connection, then reload the page.", reload: "Reload", home: "Back to home" },
  fr: { title: "Cette page n'a pas pu s'ouvrir", body: "Vérifiez votre connexion, puis rechargez la page.", reload: "Recharger", home: "Retour à l'accueil" },
  ar: { title: "تعذر فتح هذه الصفحة", body: "تحقق من اتصالك ثم أعد تحميل الصفحة.", reload: "إعادة التحميل", home: "العودة إلى الرئيسية" },
};

/** Start page of the application that is open: /admin, /mail, /calendar, /app or the website. */
function homeOf(path: string) {
  const first = path.split("/")[1] || "";
  return ["admin", "mail", "calendar", "app"].includes(first) ? `/${first}` : "/";
}

/** Shown by the router instead of its developer error screen. A page file from an older version reloads the page by itself. */
export function PageError() {
  const error = useRouteError();
  const stale = isMissingFile(error);
  const [waiting, setWaiting] = useState(stale);

  useEffect(() => {
    if (!stale) return;
    if (!reloadOnce()) setWaiting(false);
    // Opened without a connection: continue as soon as it is back.
    const online = () => void reloadOnce();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [stale]);

  if (waiting) return <div className="min-h-screen bg-canvas" />;
  const lang = pageLang();
  const t = TEXT[lang];
  return (
    <main dir={lang === "ar" ? "rtl" : "ltr"} className="grid min-h-screen place-items-center bg-canvas px-6 text-center text-fg">
      <div role="alert" className="max-w-md">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="mt-3 text-fg/60">{t.body}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => window.location.reload()} className="min-h-11 cursor-pointer rounded-full bg-brand-600 px-6 text-sm font-semibold text-white">
            {t.reload}
          </button>
          <a href={homeOf(window.location.pathname)} className="inline-flex min-h-11 items-center rounded-full border border-fg/15 px-6 text-sm font-semibold">
            {t.home}
          </a>
        </div>
      </div>
    </main>
  );
}

/** Extras loaded beside the page (live chat, offers, assistant): when their file is missing, the page stays as it is. */
export class OptionalPart extends Component<{ children: ReactNode }, { missing: boolean; error: unknown }> {
  state = { missing: false, error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { missing: isMissingFile(error), error };
  }

  render() {
    if (this.state.missing) return null;
    if (this.state.error) throw this.state.error;
    return this.props.children;
  }
}
