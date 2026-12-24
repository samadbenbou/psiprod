import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { setUiLang, tr, UI_LANGS, uiLang, useUiLang } from "../admin/i18n";
import { Logo } from "../components/Logo";
import { AlertsArt, ClientsArt, OfficeArt, WelcomeArt } from "./illustrations";

const KEY = "psi_onboarding";

const SLIDES = [
  { art: WelcomeArt, title: "Tout PSIPROD dans votre poche", text: "Vos e-mails, vos rendez-vous, vos clients et vos ventes, dans une seule application." },
  { art: OfficeArt, title: "Mail et calendrier ensemble", text: "Répondez à vos e-mails et voyez vos prochains rendez-vous dès l'ouverture." },
  { art: ClientsArt, title: "Vos clients, où que vous soyez", text: "Répondez au live chat, envoyez un devis ou une facture, suivez les paiements." },
  { art: AlertsArt, title: "Prévenu tout de suite, connecté d'un regard", text: "Connectez-vous une première fois, puis activez les notifications et Face ID ou l'empreinte dans les réglages." },
];

export function onboardingSeen() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

/** First opening of the mobile app: four illustrated screens, to swipe or to skip. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  useUiLang();
  const [at, setAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const lang = UI_LANGS.findIndex((l) => l.code === uiLang());
  const last = at === SLIDES.length - 1;

  useEffect(() => root.current?.focus(), []);

  const done = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    onDone();
  };
  const show = (i: number, smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches) => {
    track.current?.children[i]?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", inline: "start", block: "nearest" });
  };

  // Arabic reads from the other side: stay on the same screen when the language changes.
  useEffect(() => show(at, false), [lang]);

  // On <body>: the home page is a layer of its own, under the tab bar.
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={tr("Présentation de l'application")}
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && done()}
      className="onboarding fixed inset-0 z-50 flex flex-col bg-surface text-fg outline-none"
    >
      <header className="flex h-14 shrink-0 items-center justify-between px-5">
        <Logo className="h-7 w-auto" />
        <div className="-me-2 flex items-center gap-1 text-sm font-semibold">
          <button type="button" onClick={() => setUiLang(UI_LANGS[(lang + 1) % UI_LANGS.length].code)} className="h-11 min-w-11 rounded-lg px-2" aria-label={tr("Langue de l'interface")}>
            {UI_LANGS[lang].short}
          </button>
          {!last && (
            <button type="button" onClick={done} className="h-11 rounded-lg px-2 text-fg/60">
              {tr("Passer")}
            </button>
          )}
        </div>
      </header>

      {/* scrollLeft is negative from right to left. */}
      <div ref={track} onScroll={(e) => setAt(Math.round(Math.abs(e.currentTarget.scrollLeft) / e.currentTarget.clientWidth))} className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {SLIDES.map(({ art: Art, title, text }, i) => (
          <section key={title} aria-hidden={i !== at} className="flex h-full w-full shrink-0 snap-start snap-always flex-col items-center justify-center gap-6 px-6">
            <div className="min-h-0 w-full max-w-sm flex-[0_1_340px]">
              <Art />
            </div>
            <div className="min-h-37 max-w-sm shrink-0 text-center">
              <h1 className="text-balance text-[26px] font-bold leading-tight tracking-tight">{tr(title)}</h1>
              <p className="mt-3 text-pretty text-[15px] leading-relaxed text-fg/65">{tr(text)}</p>
            </div>
          </section>
        ))}
      </div>

      <footer className="mx-auto flex w-full max-w-sm shrink-0 flex-col items-center gap-5 px-6 pb-6 pt-5">
        <div className="flex gap-2" aria-hidden="true">
          {SLIDES.map((s, i) => (
            <span key={s.title} className={`h-2 rounded-full transition-all duration-300 ${i === at ? "w-6 bg-brand" : "w-2 bg-fg/15"}`} />
          ))}
        </div>
        <button type="button" onClick={() => (last ? done() : show(at + 1))} className="h-13 w-full rounded-xl bg-brand text-base font-semibold text-white active:bg-brand-600">
          {tr(last ? "Commencer" : "Suivant")}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
